import crypto from 'node:crypto';
import sharp from 'sharp';

/**
 * Build clamped Gaussian-blur composite overlays from normalized [ymin, xmin, ymax, xmax] (0..1000) boxes.
 * Safely skips invalid or <4px regions and never throws on malformed coordinates.
 */
export async function buildRedactionOverlays(baseBuffer, redactionBoxes = []) {
  if (!Array.isArray(redactionBoxes) || redactionBoxes.length === 0) return [];
  try {
    const meta = await sharp(baseBuffer).metadata();
    const imgW = meta.width || 0;
    const imgH = meta.height || 0;
    if (imgW < 8 || imgH < 8) return [];

    const overlays = [];
    for (const box of redactionBoxes) {
      if (!Array.isArray(box) || box.length !== 4) continue;
      const [ymin, xmin, ymax, xmax] = box.map(Number);
      if (![ymin, xmin, ymax, xmax].every(Number.isFinite)) continue;

      const left = Math.max(0, Math.min(imgW - 1, Math.floor((xmin / 1000) * imgW)));
      const top = Math.max(0, Math.min(imgH - 1, Math.floor((ymin / 1000) * imgH)));
      const right = Math.max(0, Math.min(imgW, Math.ceil((xmax / 1000) * imgW)));
      const bottom = Math.max(0, Math.min(imgH, Math.ceil((ymax / 1000) * imgH)));

      const width = right - left;
      const height = bottom - top;
      if (width < 4 || height < 4) continue;

      const blurredRegion = await sharp(baseBuffer)
        .extract({ left, top, width, height })
        .blur(18)
        .toBuffer();

      overlays.push({ input: blurredRegion, left, top });
    }
    return overlays;
  } catch (err) {
    console.warn('[REDACTION SKIPPED]', err.message);
    return [];
  }
}

/**
 * Process an uploaded evidence photo in memory:
 * 1. Auto-rotate & resize within maxDimension x maxDimension
 * 2. Apply clamped Gaussian blur redactions (if redactionBoxes provided)
 * 3. Encode to WebP (quality 80) stripping all raw EXIF/GPS metadata
 */
export async function processEvidenceImage(
  inputBuffer,
  { format = 'webp', quality = 80, maxDimension = 1600, redactionBoxes = [] } = {}
) {
  const orientedBuffer = await sharp(inputBuffer)
    .rotate()
    .resize(maxDimension, maxDimension, {
      fit: 'inside',
      withoutEnlargement: true
    })
    .toBuffer();

  const overlays = await buildRedactionOverlays(orientedBuffer, redactionBoxes);
  let pipeline = sharp(orientedBuffer);
  if (overlays.length > 0) {
    pipeline = pipeline.composite(overlays);
  }

  if (format === 'jpeg' || format === 'jpg') {
    const buffer = await pipeline.jpeg({ quality, mozjpeg: true }).toBuffer();
    const mediaHash = crypto.createHash('sha256').update(buffer).digest('hex');
    return { buffer, ext: 'jpg', contentType: 'image/jpeg', redactedCount: overlays.length, mediaHash };
  }

  const buffer = await pipeline.webp({ quality }).toBuffer();
  const mediaHash = crypto.createHash('sha256').update(buffer).digest('hex');
  return { buffer, ext: 'webp', contentType: 'image/webp', redactedCount: overlays.length, mediaHash };
}
