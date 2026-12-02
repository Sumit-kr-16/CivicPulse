import sharp from 'sharp';
import { GEMINI_API_KEY, GEMINI_MODEL } from '../config/env.js';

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
 * Analyze uploaded civic evidence via Gemini Vision (when GEMINI_API_KEY is set, 8s timeout)
 * with automatic fallback to deterministic local sharp heuristic.
 */
export async function analyzeCivicEvidence({
  imageBuffer = null,
  mimeType = 'image/webp',
  issueTitle = '',
  category = '',
  description = '',
  severity = 'Medium'
}) {
  if (!GEMINI_API_KEY || !imageBuffer) {
    return runLocalHeuristicTriage({ imageBuffer, issueTitle, category, description, severity });
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

    const prompt =
      `You are a municipal civic-grievance vision triage assistant.\n` +
      `Reported Title: "${issueTitle}"\nReported Category: "${category}"\n` +
      `Return ONLY valid JSON with keys:\n` +
      `- isValidCivicPhoto (boolean: false if clearly blank, meme, or unrelated selfie)\n` +
      `- rejectionReason (string or null)\n` +
      `- suggestedCategory (string)\n` +
      `- suggestedSeverity ("Low" | "Medium" | "High" | "Critical Crisis")\n` +
      `- redactionBoxes (array of [ymin, xmin, ymax, xmax] normalized 0..1000 for any visible human faces or vehicle license plates)`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: imageBuffer.toString('base64')
                }
              }
            ]
          }
        ],
        generationConfig: {
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      throw new Error(`Gemini API HTTP ${res.status}`);
    }

    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    return {
      engine: 'gemini-vision',
      model: GEMINI_MODEL,
      isValidCivicPhoto: parsed.isValidCivicPhoto !== false,
      rejectionReason: parsed.rejectionReason || null,
      suggestedCategory: parsed.suggestedCategory || category || 'General Municipal',
      suggestedSeverity: parsed.suggestedSeverity || severity || 'Medium',
      redactionBoxes: Array.isArray(parsed.redactionBoxes) ? parsed.redactionBoxes : [],
      analyzedAt: new Date().toISOString()
    };
  } catch (err) {
    console.warn('[AI TRIAGE FALLBACK]', err.message);
    return runLocalHeuristicTriage({ imageBuffer, issueTitle, category, description, severity });
  }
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
