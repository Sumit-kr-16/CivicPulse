import sharp from 'sharp';
import { GEMINI_API_KEY, GEMINI_MODEL } from '../config/env.js';
import { detectWithYolo, YOLO_CLASS_MAPPING } from './yoloTriageService.js';

function heuristicSeverity({ issueTitle = '', description = '', category = '', severity = 'Medium' }) {
  const text = `${issueTitle} ${description} ${category}`.toLowerCase();
  if (
    text.includes('collapse') ||
    text.includes('electrocution') ||
    text.includes('live wire') ||
    text.includes('sewage overflow') ||
    text.includes('flood') ||
    text.includes('fire') ||
    text.includes('manhole')
  ) {
    return 'Critical Crisis';
  }
  if (
    text.includes('pothole') ||
    text.includes('water main') ||
    text.includes('broken pipe') ||
    text.includes('traffic signal') ||
    text.includes('dark street')
  ) {
    return 'High';
  }
  return severity || 'Medium';
}

async function runLocalHeuristicTriage({ imageBuffer, issueTitle, category, description, severity }) {
  let width = 0;
  let height = 0;
  let avgStdDev = 20;
  let dominantTone = 'neutral';

  if (imageBuffer) {
    try {
      const meta = await sharp(imageBuffer).metadata();
      width = meta.width || 0;
      height = meta.height || 0;
      const stats = await sharp(imageBuffer).stats();
      const channels = stats.channels || [];
      if (channels.length >= 3) {
        avgStdDev = channels.slice(0, 3).reduce((acc, c) => acc + (c.stdev || 0), 0) / 3;
        const [r, g, b] = channels.map(c => c.mean || 0);
        if (r > g + 25 && r > b + 25) dominantTone = 'warm-alert';
        else if (b > r + 20 && b > g + 10) dominantTone = 'water-cool';
      }
    } catch {
      // Keep safe defaults if buffer inspection fails
    }
  }

  const isTinyOrBlank = imageBuffer && (width < 10 || height < 10);
  const suggestedSeverity = heuristicSeverity({ issueTitle, description, category, severity });

  return {
    engine: 'local-heuristic',
    model: 'sharp-stats-v1',
    isValidCivicPhoto: !isTinyOrBlank,
    rejectionReason: isTinyOrBlank ? 'Image resolution is too small to verify civic evidence.' : null,
    suggestedCategory: category || 'General Municipal',
    suggestedSeverity,
    blurScore: Math.round(avgStdDev * 10) / 10,
    dominantTone,
    redactionBoxes: [],
    analyzedAt: new Date().toISOString()
  };
}

/**
 * Analyze uploaded civic evidence via:
 * 1) Local YOLO11s 10-class civic detector (civic_10cls_best.pt)
 * 2) Gemini Vision (when GEMINI_API_KEY is set & NODE_ENV !== 'test') for authenticity + redaction
 * 3) Deterministic local sharp heuristic fallback
 */
export async function analyzeCivicEvidence({
  imageBuffer = null,
  mimeType = 'image/webp',
  issueTitle = '',
  category = '',
  description = '',
  severity = 'Medium'
}) {
  const canUseGemini = Boolean(GEMINI_API_KEY) && process.env.NODE_ENV !== 'test';

  if (!imageBuffer) {
    return runLocalHeuristicTriage({ imageBuffer, issueTitle, category, description, severity });
  }

  const runGemini = async () => {
    const hasReportedIssue = Boolean(String(issueTitle || '').trim());
    const prompt =
      `You are a strict municipal civic-grievance vision verification AI.\n` +
      `User's Reported Issue Title: "${issueTitle || 'Not specified'}"\n` +
      `User's Reported Category: "${category || 'Not specified'}"\n` +
      `Carefully inspect every detail of the photo and return ONLY valid JSON with these exact keys:\n` +
      `- isValidCivicPhoto (boolean: MUST be false if the image is anime, cartoon, illustration, AI-generated art, meme, screenshot, photo of a monitor/screen, selfie, indoor room, or a clean/normal scene with NO visible civic problem)\n` +
      `- matchesReportedIssue (boolean: ${hasReportedIssue ? `true ONLY if the visible civic problem in the photo actually matches "${issueTitle}" (${category}); false if the photo shows a different problem or no problem` : 'true if a real civic problem is visible'})\n` +
      `- whatIsInPhoto (string: concise 1-sentence description of what is actually visible in the photo)\n` +
      `- rejectionReason (string or null: if isValidCivicPhoto is false OR matchesReportedIssue is false, explain clearly why so the citizen knows what to fix)\n` +
      `- confidence (number between 0 and 1 indicating certainty of your visual assessment)\n` +
      `- suggestedCategory (string: best matching municipal category)\n` +
      `- suggestedSeverity ("Low" | "Medium" | "High" | "Critical Crisis")\n` +
      `- redactionBoxes (array of [ymin, xmin, ymax, xmax] normalized 0..1000 for any visible human faces or vehicle license plates)`;

    let geminiBuffer = imageBuffer;
    let geminiMime = mimeType;
    try {
      geminiBuffer = await sharp(imageBuffer)
        .rotate()
        .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      geminiMime = 'image/jpeg';
    } catch {
      // Keep original buffer if resize fails
    }

    const modelsToTry = Array.from(new Set([GEMINI_MODEL, 'gemini-flash-latest']));
    let lastErr = null;
    for (const modelName of modelsToTry) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: geminiMime,
                    data: geminiBuffer.toString('base64')
                  }
                }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1
          }
        })
      });

      if (res.ok) {
        const payload = await res.json();
        const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        return JSON.parse(rawText);
      }
      lastErr = new Error(`Gemini API HTTP ${res.status} (${modelName})`);
      if (![404, 429, 500, 503].includes(res.status)) {
        throw lastErr;
      }
    }
    throw lastErr || new Error('Gemini API request failed');
  };

  const [yoloRes, geminiResult] = await Promise.all([
    detectWithYolo(imageBuffer),
    canUseGemini
      ? runGemini().catch(err => {
          console.warn('[AI TRIAGE FALLBACK]', err.message);
          return null;
        })
      : Promise.resolve(null)
  ]);

  const yoloChecked = Boolean(yoloRes);
  const yoloDetections = Array.isArray(yoloRes?.detections) ? yoloRes.detections : [];
  const topYolo = yoloDetections.length > 0 ? yoloDetections[0] : null;
  const mappedYolo = topYolo ? YOLO_CLASS_MAPPING[topYolo.className] || {} : null;

  // 1) If Gemini explicitly rejects authenticity OR reports an issue mismatch
  if (geminiResult && (geminiResult.isValidCivicPhoto === false || geminiResult.matchesReportedIssue === false)) {
    const isInvalid = geminiResult.isValidCivicPhoto === false;
    return {
      engine: topYolo ? 'yolo11s+gemini-vision' : 'gemini-vision',
      model: topYolo ? `civic_10cls_best.pt + ${GEMINI_MODEL}` : GEMINI_MODEL,
      isValidCivicPhoto: !isInvalid,
      matchesReportedIssue: geminiResult.matchesReportedIssue !== false && !isInvalid,
      whatIsInPhoto: geminiResult.whatIsInPhoto || null,
      rejectionReason:
        geminiResult.rejectionReason ||
        (isInvalid
          ? 'Uploaded image is not a valid real-world civic issue photo.'
          : `Photo does not match the reported issue "${issueTitle}".`),
      detectedClass: topYolo?.className || null,
      confidence: typeof geminiResult.confidence === 'number' ? geminiResult.confidence : topYolo?.confidence || null,
      suggestedCategory: geminiResult.suggestedCategory || mappedYolo?.category || category || 'General Municipal',
      suggestedSeverity: geminiResult.suggestedSeverity || mappedYolo?.severity || severity || 'Medium',
      redactionBoxes: Array.isArray(geminiResult.redactionBoxes) ? geminiResult.redactionBoxes : [],
      yoloChecked,
      detections: yoloDetections,
      analyzedAt: new Date().toISOString()
    };
  }

  // 2) If both YOLO11s detected a civic issue AND Gemini verified authenticity + match
  if (topYolo && geminiResult) {
    return {
      engine: 'yolo11s+gemini-vision',
      model: `civic_10cls_best.pt + ${GEMINI_MODEL}`,
      isValidCivicPhoto: true,
      matchesReportedIssue: true,
      whatIsInPhoto: geminiResult.whatIsInPhoto || topYolo.className,
      rejectionReason: null,
      detectedClass: topYolo.className,
      confidence: topYolo.confidence,
      detections: yoloDetections,
      suggestedCategory: mappedYolo.category || geminiResult.suggestedCategory || category || 'General Municipal',
      suggestedSeverity: mappedYolo.severity || geminiResult.suggestedSeverity || severity || 'Medium',
      suggestedIssueHint: mappedYolo.issueHint || topYolo.className,
      redactionBoxes: Array.isArray(geminiResult.redactionBoxes) ? geminiResult.redactionBoxes : [],
      yoloChecked: true,
      analyzedAt: new Date().toISOString()
    };
  }

  // 3) YOLO11s only (no Gemini key or Gemini unavailable)
  if (topYolo) {
    const categoryMismatch =
      Boolean(category) &&
      Boolean(mappedYolo.category) &&
      mappedYolo.category.toLowerCase() !== category.toLowerCase();
    return {
      engine: 'yolo11s-civic-10cls',
      model: 'civic_10cls_best.pt',
      isValidCivicPhoto: true,
      matchesReportedIssue: !categoryMismatch,
      whatIsInPhoto: topYolo.className,
      rejectionReason: categoryMismatch
        ? `YOLO11s detected "${topYolo.className}" (${mappedYolo.category}), which does not match "${category}".`
        : null,
      detectedClass: topYolo.className,
      confidence: topYolo.confidence,
      detections: yoloDetections,
      suggestedCategory: mappedYolo.category || category || 'General Municipal',
      suggestedSeverity: mappedYolo.severity || severity || 'Medium',
      suggestedIssueHint: mappedYolo.issueHint || topYolo.className,
      redactionBoxes: [],
      yoloChecked: true,
      analyzedAt: new Date().toISOString()
    };
  }

  // 4) Gemini Vision only (YOLO11s found 0 detections of the 10 classes)
  if (geminiResult) {
    return {
      engine: 'gemini-vision',
      model: GEMINI_MODEL,
      isValidCivicPhoto: true,
      matchesReportedIssue: true,
      whatIsInPhoto: geminiResult.whatIsInPhoto || null,
      rejectionReason: null,
      confidence: typeof geminiResult.confidence === 'number' ? geminiResult.confidence : null,
      suggestedCategory: geminiResult.suggestedCategory || category || 'General Municipal',
      suggestedSeverity: geminiResult.suggestedSeverity || severity || 'Medium',
      redactionBoxes: Array.isArray(geminiResult.redactionBoxes) ? geminiResult.redactionBoxes : [],
      yoloChecked,
      detections: yoloDetections,
      analyzedAt: new Date().toISOString()
    };
  }

  const fallback = await runLocalHeuristicTriage({ imageBuffer, issueTitle, category, description, severity });
  return {
    ...fallback,
    matchesReportedIssue: canUseGemini ? null : fallback.isValidCivicPhoto,
    verificationUnavailable: canUseGemini,
    yoloChecked,
    detections: yoloDetections
  };
}

/**
 * Verify a Field Worker's "After" repair photo using YOLO11s + Gemini Vision.
 * Checks that the photo is a genuine outdoor/site photo AND that the reported civic issue
 * is actually resolved/absent (not fake or still unfixed).
 */
export async function verifyRepairPhoto({
  imageBuffer = null,
  mimeType = 'image/webp',
  issueTitle = '',
  category = ''
}) {
  if (!imageBuffer) {
    return {
      engine: 'local-heuristic',
      model: 'sharp-stats-v1',
      isValidCivicPhoto: false,
      isRepaired: false,
      rejectionReason: 'After-repair image is required.',
      analyzedAt: new Date().toISOString()
    };
  }

  const canUseGemini = Boolean(GEMINI_API_KEY) && process.env.NODE_ENV !== 'test';

  const runGeminiRepairCheck = async () => {
    let geminiBuffer = imageBuffer;
    let geminiMime = mimeType;
    try {
      geminiBuffer = await sharp(imageBuffer)
        .rotate()
        .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      geminiMime = 'image/jpeg';
    } catch {
      // keep original
    }

    const prompt =
      `You are a municipal field-repair verification AI inspecting an "AFTER REPAIR" photo.\n` +
      `Original Reported Issue: "${issueTitle || 'Civic issue'}" (${category || 'General Municipal'})\n` +
      `Return ONLY valid JSON with these exact keys:\n` +
      `- isRealSitePhoto (boolean: false if anime, cartoon, illustration, meme, screenshot, photo of a screen, selfie, or unrelated indoor scene)\n` +
      `- isIssueFixed (boolean: true if the site appears repaired, cleaned, or free of the reported defect; false if the reported defect is still clearly unfixed)\n` +
      `- whatIsInPhoto (string: concise 1-sentence description of what is visible)\n` +
      `- rejectionReason (string or null: clear reason if isRealSitePhoto is false or isIssueFixed is false)\n` +
      `- confidence (number 0..1)\n` +
      `- redactionBoxes (array of [ymin, xmin, ymax, xmax] normalized 0..1000 for faces or license plates)`;

    const modelsToTry = Array.from(new Set([GEMINI_MODEL, 'gemini-flash-latest']));
    for (const modelName of modelsToTry) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inlineData: { mimeType: geminiMime, data: geminiBuffer.toString('base64') } }
              ]
            }
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
        })
      });
      if (res.ok) {
        const payload = await res.json();
        return JSON.parse(payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
      }
      if (![404, 429, 500, 503].includes(res.status)) break;
    }
    return null;
  };

  const [yoloRes, geminiRes] = await Promise.all([
    detectWithYolo(imageBuffer),
    canUseGemini ? runGeminiRepairCheck().catch(() => null) : Promise.resolve(null)
  ]);

  const yoloChecked = Boolean(yoloRes);
  const yoloDetections = Array.isArray(yoloRes?.detections) ? yoloRes.detections : [];
  const topYolo = yoloDetections.length > 0 ? yoloDetections[0] : null;

  if (geminiRes) {
    const isReal = geminiRes.isRealSitePhoto !== false;
    const isFixed = geminiRes.isIssueFixed !== false;
    const ok = isReal && isFixed;
    return {
      engine: yoloChecked ? 'yolo11s+gemini-vision' : 'gemini-vision',
      model: yoloChecked ? `civic_10cls_best.pt + ${GEMINI_MODEL}` : GEMINI_MODEL,
      isValidCivicPhoto: ok,
      isRepaired: ok,
      whatIsInPhoto: geminiRes.whatIsInPhoto || null,
      rejectionReason: ok
        ? null
        : geminiRes.rejectionReason ||
          (!isReal
            ? 'After-photo does not appear to be a real-world site photograph.'
            : `AI still detects the original issue ("${issueTitle}") in the After-photo.`),
      confidence: typeof geminiRes.confidence === 'number' ? geminiRes.confidence : null,
      redactionBoxes: Array.isArray(geminiRes.redactionBoxes) ? geminiRes.redactionBoxes : [],
      yoloChecked,
      detections: yoloDetections,
      analyzedAt: new Date().toISOString()
    };
  }

  // Fallback when Gemini is unavailable: flag if YOLO11s still sees a high-confidence defect
  if (topYolo && topYolo.confidence >= 0.65) {
    return {
      engine: 'yolo11s-civic-10cls',
      model: 'civic_merged_best.pt',
      isValidCivicPhoto: false,
      isRepaired: false,
      whatIsInPhoto: topYolo.className,
      rejectionReason: `YOLO11s still detects "${topYolo.className}" (${Math.round(topYolo.confidence * 100)}%) in the After-photo.`,
      confidence: topYolo.confidence,
      redactionBoxes: [],
      yoloChecked: true,
      detections: yoloDetections,
      analyzedAt: new Date().toISOString()
    };
  }

  return {
    engine: 'local-heuristic',
    model: 'sharp-stats-v1',
    isValidCivicPhoto: true,
    isRepaired: true,
    whatIsInPhoto: null,
    rejectionReason: null,
    redactionBoxes: [],
    yoloChecked,
    detections: yoloDetections,
    analyzedAt: new Date().toISOString()
  };
}

const MULTILINGUAL_GLOSSARY = [
  ['गड्ढा', 'pothole'],
  ['सड़क', 'road'],
  ['नाली', 'drainage'],
  ['पानी', 'water'],
  ['कचरा', 'garbage'],
  ['कूड़ा', 'waste'],
  ['बिजली', 'electricity'],
  ['बत्ती', 'streetlight'],
  ['स्ट्रीट लाइट', 'streetlight'],
  ['खंभा', 'electric pole'],
  ['सीवर', 'sewer'],
  ['पाइप', 'water pipe'],
  ['टूटा', 'broken'],
  ['बंद', 'blocked / not working'],
  ['खराब', 'damaged / malfunctioning'],
  ['gaddha', 'pothole'],
  ['sadak', 'road'],
  ['naali', 'drainage'],
  ['paani', 'water'],
  ['kachra', 'garbage'],
  ['batti', 'streetlight'],
  ['kharab', 'damaged']
];

function runLocalVoiceNlp({ transcript = '', languageCode = 'en-IN', languageName = 'English (India)', issueTitle = '' }) {
  const cleaned = String(transcript)
    .replace(/\b(um+|uh+|ah+|erm+|actually|basically|matlab|मतलब|वो|अरे)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return {
      engine: 'local-nlp',
      normalizedDescription: '',
      originalTranscript: '',
      detectedLanguage: languageName,
      suggestedSeverity: 'Medium',
      hints: []
    };
  }

  const lower = cleaned.toLowerCase();
  const hints = [];
  for (const [term, en] of MULTILINGUAL_GLOSSARY) {
    if (lower.includes(term.toLowerCase()) && !hints.includes(en)) {
      hints.push(en);
    }
  }

  const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  const formatted = /[.!?।]$/.test(capitalized) ? capitalized : `${capitalized}.`;
  const isNonEnglish = !String(languageCode).toLowerCase().startsWith('en');
  const contextNote =
    isNonEnglish && hints.length > 0
      ? ` [Detected civic terms (${languageName}): ${hints.join(', ')}]`
      : '';

  return {
    engine: 'local-nlp',
    normalizedDescription: `${formatted}${contextNote}`,
    originalTranscript: cleaned,
    detectedLanguage: languageName,
    suggestedSeverity: heuristicSeverity({ issueTitle, description: `${cleaned} ${hints.join(' ')}` }),
    hints
  };
}

export async function normalizeVoiceGrievance({
  transcript = '',
  languageCode = 'en-IN',
  languageName = 'English (India)',
  issueTitle = ''
}) {
  const trimmed = String(transcript || '').trim();
  if (!trimmed) {
    return runLocalVoiceNlp({ transcript: '', languageCode, languageName, issueTitle });
  }

  if (!GEMINI_API_KEY) {
    return runLocalVoiceNlp({ transcript: trimmed, languageCode, languageName, issueTitle });
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

    const prompt =
      `You are an Indian municipal grievance NLP assistant. ` +
      `A citizen spoke the following grievance description in ${languageName} (${languageCode})` +
      `${issueTitle ? ` for issue type "${issueTitle}"` : ''}:\n` +
      `"${trimmed}"\n\n` +
      `Tasks:\n` +
      `1. Remove speech-recognition filler words, repetitions, and transcription noise.\n` +
      `2. Translate accurately into clear, formal English suitable for a municipal officer (if already English, refine grammar and clarity while keeping all factual details like landmarks, duration, and severity).\n` +
      `3. Infer severity from ["Low", "Medium", "High", "Critical Crisis"].\n` +
      `Return ONLY valid JSON: { "normalizedDescription": string, "suggestedSeverity": "Low"|"Medium"|"High"|"Critical Crisis", "hints": string[] }`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });

    if (!res.ok) throw new Error(`Gemini NLP HTTP ${res.status}`);
    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    return {
      engine: 'gemini-nlp',
      normalizedDescription: parsed.normalizedDescription || trimmed,
      originalTranscript: trimmed,
      detectedLanguage: languageName,
      suggestedSeverity: parsed.suggestedSeverity || heuristicSeverity({ issueTitle, description: trimmed }),
      hints: Array.isArray(parsed.hints) ? parsed.hints : []
    };
  } catch (err) {
    console.warn('[VOICE NLP FALLBACK]', err.message);
    return runLocalVoiceNlp({ transcript: trimmed, languageCode, languageName, issueTitle });
  }
}

const TRANSLATION_CACHE = new Map();

async function translateSingleViaGtx(text, targetLang) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
    targetLang
  )}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`GTX HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.[0])) return text;
  return data[0].map(seg => seg?.[0] || '').join('') || text;
}

export async function translateBatch({ texts = [], targetLang = 'en', targetLangName = 'English' }) {
  const cleanTexts = Array.isArray(texts)
    ? texts.map(t => String(t ?? '')).filter(t => t.trim().length > 0).slice(0, 80)
    : [];

  if (!cleanTexts.length || targetLang === 'en') {
    const identity = {};
    for (const t of cleanTexts) identity[t] = t;
    return { translations: identity, engine: 'identity' };
  }

  const translations = {};
  const missing = [];
  for (const t of cleanTexts) {
    const cacheKey = `${targetLang}::${t}`;
    if (TRANSLATION_CACHE.has(cacheKey)) {
      translations[t] = TRANSLATION_CACHE.get(cacheKey);
    } else if (!missing.includes(t)) {
      missing.push(t);
    }
  }

  if (missing.length === 0) {
    return { translations, engine: 'cache' };
  }

  if (GEMINI_API_KEY) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        GEMINI_MODEL
      )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

      const prompt =
        `Translate the following UI strings from English into natural, accurate ${targetLangName} (${targetLang}) for an Indian municipal civic grievance portal. ` +
        `Keep ticket IDs, numbers, symbols, and brand name "CivicPulse" intact. ` +
        `Return ONLY a JSON object mapping each exact input string to its translated string.\n` +
        `Inputs:\n${JSON.stringify(missing)}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      });
      if (res.ok) {
        const payload = await res.json();
        const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const parsed = JSON.parse(raw);
        for (const src of missing) {
          const out = typeof parsed[src] === 'string' && parsed[src].trim() ? parsed[src].trim() : src;
          translations[src] = out;
          TRANSLATION_CACHE.set(`${targetLang}::${src}`, out);
        }
        return { translations, engine: 'gemini' };
      }
    } catch (err) {
      console.warn('[TRANSLATE GEMINI FALLBACK]', err.message);
    }
  }

  // Fallback: translate in bounded parallel batches via Google GTX endpoint
  const CONCURRENCY = 8;
  for (let i = 0; i < missing.length; i += CONCURRENCY) {
    const chunk = missing.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async src => {
        try {
          const out = await translateSingleViaGtx(src, targetLang);
          translations[src] = out;
          TRANSLATION_CACHE.set(`${targetLang}::${src}`, out);
        } catch {
          translations[src] = src;
        }
      })
    );
  }

  return { translations, engine: 'gtx' };
}
