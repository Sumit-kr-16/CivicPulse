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
