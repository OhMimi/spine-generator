import sharp from 'sharp';
import { AtlasRegion, AtlasResult, PartImage } from '../types.js';

function nextPowerOfTwo(n: number): number {
  let p = 64;
  while (p < n) p *= 2;
  return p;
}

/**
 * Packs multiple part PNGs into a single Texture Atlas PNG and generates
 * a valid Spine 4.2 `.atlas` descriptor file.
 */
export async function packSpineAtlas(
  parts: PartImage[],
  pageName = 'skeleton.png',
  padding = 4
): Promise<AtlasResult> {
  // Sort tallest first for clean shelf packing
  const sorted = [...parts].sort((a, b) => b.height - a.height || b.width - a.width);

  const totalArea = sorted.reduce(
    (acc, p) => acc + (p.width + padding * 2) * (p.height + padding * 2),
    0
  );
  const maxPartW = Math.max(...sorted.map((p) => p.width + padding * 2), 64);
  const targetWidth = Math.max(nextPowerOfTwo(Math.ceil(Math.sqrt(totalArea * 1.25))), nextPowerOfTwo(maxPartW));

  let cursorX = padding;
  let cursorY = padding;
  let rowHeight = 0;

  const placements: Array<{ part: PartImage; x: number; y: number }> = [];

  for (const part of sorted) {
    if (cursorX + part.width + padding > targetWidth) {
      cursorX = padding;
      cursorY += rowHeight + padding;
      rowHeight = 0;
    }
    placements.push({ part, x: cursorX, y: cursorY });
    cursorX += part.width + padding;
    if (part.height > rowHeight) rowHeight = part.height;
  }

  const atlasWidth = targetWidth;
  const atlasHeight = nextPowerOfTwo(cursorY + rowHeight + padding);

  const composites: sharp.OverlayOptions[] = placements.map(({ part, x, y }) => ({
    input: part.pngBuffer,
    left: x,
    top: y,
  }));

  const pngBuffer = await sharp({
    create: {
      width: atlasWidth,
      height: atlasHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png()
    .toBuffer();

  const regions: AtlasRegion[] = placements.map(({ part, x, y }) => ({
    name: part.spec.name,
    x,
    y,
    width: part.width,
    height: part.height,
    origWidth: part.width,
    origHeight: part.height,
    offsetX: 0,
    offsetY: 0,
  }));

  // Emit Spine 4.2 native .atlas format
  const lines: string[] = [
    pageName,
    `size:${atlasWidth},${atlasHeight}`,
    'filter:Linear,Linear',
    'pma:false',
  ];

  for (const r of regions) {
    lines.push(r.name);
    lines.push(`  bounds:${r.x},${r.y},${r.width},${r.height}`);
  }

  return {
    pageName,
    pngBuffer,
    atlasText: lines.join('\n') + '\n',
    width: atlasWidth,
    height: atlasHeight,
    regions,
  };
}
