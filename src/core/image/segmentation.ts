import sharp from 'sharp';
import { AssetCategory, DetectedRegion, PartImage, PartRole, RigPlan } from '../types.js';

/**
 * Removes solid/uniform background (e.g., white/light backdrop from Imagen/ComfyUI)
 * using border flood-fill with soft edge feathering.
 * Preserves images that already have substantial transparency.
 */
export async function removeSolidBackground(
  imageBuffer: Buffer,
  tolerance = 36
): Promise<Buffer> {
  const { data, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const totalPixels = width * height;

  // Check if image already has significant transparency (>15% transparent pixels)
  let transparentCount = 0;
  for (let i = 3; i < data.length; i += channels) {
    if (data[i] < 16) transparentCount++;
  }
  if (transparentCount / totalPixels > 0.15) {
    return sharp(data, { raw: { width, height, channels } }).png().toBuffer();
  }

  // Sample corner pixels to estimate background color
  const sampleCoords = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const [x, y] of sampleCoords) {
    const idx = (y * width + x) * channels;
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR = Math.round(bgR / sampleCoords.length);
  bgG = Math.round(bgG / sampleCoords.length);
  bgB = Math.round(bgB / sampleCoords.length);

  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const colorDist = (idx: number) => {
    const dr = data[idx] - bgR;
    const dg = data[idx + 1] - bgG;
    const db = data[idx + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const enqueueIfBg = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    const idx = p * channels;
    if (colorDist(idx) <= tolerance) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  // Seed all 4 borders
  for (let x = 0; x < width; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  // BFS flood fill
  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    const idx = p * channels;
    data[idx + 3] = 0;

    if (x > 0) enqueueIfBg(x - 1, y);
    if (x < width - 1) enqueueIfBg(x + 1, y);
    if (y > 0) enqueueIfBg(x, y - 1);
    if (y < height - 1) enqueueIfBg(x, y + 1);
  }

  // Soft 1px edge feathering on boundary pixels adjacent to transparent background
  const softTol = tolerance * 1.65;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (visited[p]) continue;
      if (
        visited[p - 1] ||
        visited[p + 1] ||
        visited[p - width] ||
        visited[p + width]
      ) {
        const idx = p * channels;
        const d = colorDist(idx);
        if (d < softTol) {
          const factor = Math.max(0, Math.min(1, (d - tolerance * 0.5) / (softTol - tolerance * 0.5)));
          data[idx + 3] = Math.round(data[idx + 3] * factor);
        }
      }
    }
  }

  return sharp(data, { raw: { width, height, channels } }).png().toBuffer();
}

/**
 * Finds the tight non-transparent bounding box of an RGBA PNG.
 */
async function getForegroundBounds(pngBuffer: Buffer): Promise<{
  left: number;
  top: number;
  width: number;
  height: number;
  imgWidth: number;
  imgHeight: number;
}> {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let minX = info.width;
  let minY = info.height;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const a = data[(y * info.width + x) * info.channels + 3];
      if (a > 12) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) {
    return {
      left: 0,
      top: 0,
      width: info.width,
      height: info.height,
      imgWidth: info.width,
      imgHeight: info.height,
    };
  }

  return {
    left: minX,
    top: minY,
    width: Math.max(1, maxX - minX + 1),
    height: Math.max(1, maxY - minY + 1),
    imgWidth: info.width,
    imgHeight: info.height,
  };
}

/**
 * Default normalized sub-regions (relative to foreground bbox) for automatic slicing
 * when Vision AI bounding boxes are unavailable.
 */
const HEURISTIC_REGIONS: Record<AssetCategory, Partial<Record<PartRole, { x: number; y: number; w: number; h: number }>>> = {
  character: {
    head: { x: 0.2, y: 0.0, w: 0.6, h: 0.34 },
    torso: { x: 0.24, y: 0.3, w: 0.52, h: 0.38 },
    arm_l: { x: 0.0, y: 0.28, w: 0.32, h: 0.36 },
    arm_r: { x: 0.68, y: 0.28, w: 0.32, h: 0.36 },
    leg_l: { x: 0.16, y: 0.64, w: 0.35, h: 0.36 },
    leg_r: { x: 0.49, y: 0.64, w: 0.35, h: 0.36 },
    weapon: { x: 0.72, y: 0.12, w: 0.28, h: 0.52 },
  },
  creature: {
    head: { x: 0.28, y: 0.0, w: 0.46, h: 0.42 },
    body: { x: 0.22, y: 0.34, w: 0.56, h: 0.52 },
    wing_l: { x: 0.0, y: 0.14, w: 0.36, h: 0.52 },
    wing_r: { x: 0.64, y: 0.14, w: 0.36, h: 0.52 },
    tail: { x: 0.0, y: 0.58, w: 0.36, h: 0.38 },
  },
  prop: {
    accessory: { x: 0.18, y: 0.0, w: 0.64, h: 0.36 },
    body: { x: 0.08, y: 0.26, w: 0.84, h: 0.52 },
    base: { x: 0.1, y: 0.72, w: 0.8, h: 0.28 },
  },
};

/**
 * Segments a single full-body image into individual transparent part PNGs matching the RigPlan.
 */
export async function segmentImageIntoParts(
  sourceBuffer: Buffer,
  plan: RigPlan,
  options: { removeBackground?: boolean; detectedRegions?: DetectedRegion[] | null } = {}
): Promise<PartImage[]> {
  const cleaned =
    options.removeBackground !== false
      ? await removeSolidBackground(sourceBuffer)
      : await sharp(sourceBuffer).ensureAlpha().png().toBuffer();

  const bounds = await getForegroundBounds(cleaned);
  const regionMap = new Map<string, DetectedRegion>();
  if (options.detectedRegions) {
    for (const r of options.detectedRegions) {
      regionMap.set(r.role, r);
    }
  }

  const results: PartImage[] = [];

  for (const part of plan.parts) {
    let cropLeft: number;
    let cropTop: number;
    let cropWidth: number;
    let cropHeight: number;

    const detected = regionMap.get(part.role);
    if (detected && detected.width > 0.02 && detected.height > 0.02) {
      cropLeft = Math.round(detected.x * bounds.imgWidth);
      cropTop = Math.round(detected.y * bounds.imgHeight);
      cropWidth = Math.round(detected.width * bounds.imgWidth);
      cropHeight = Math.round(detected.height * bounds.imgHeight);
    } else {
      const hBox = HEURISTIC_REGIONS[plan.category]?.[part.role] || { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
      cropLeft = Math.round(bounds.left + hBox.x * bounds.width);
      cropTop = Math.round(bounds.top + hBox.y * bounds.height);
      cropWidth = Math.round(hBox.w * bounds.width);
      cropHeight = Math.round(hBox.h * bounds.height);
    }

    // Clamp to image bounds
    cropLeft = Math.max(0, Math.min(bounds.imgWidth - 2, cropLeft));
    cropTop = Math.max(0, Math.min(bounds.imgHeight - 2, cropTop));
    cropWidth = Math.max(2, Math.min(bounds.imgWidth - cropLeft, cropWidth));
    cropHeight = Math.max(2, Math.min(bounds.imgHeight - cropTop, cropHeight));

    const partPng = await sharp(cleaned)
      .extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight })
      .resize(part.width, part.height, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();

    results.push({
      spec: part,
      pngBuffer: partPng,
      width: part.width,
      height: part.height,
    });
  }

  return results;
}
