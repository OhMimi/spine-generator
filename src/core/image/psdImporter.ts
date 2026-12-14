import { initializeCanvas, Layer, readPsd } from 'ag-psd';
import sharp from 'sharp';
import { packSpineAtlas } from './atlas.js';
import { PartImage, Spine42SkeletonJSON } from '../types.js';

// Register lightweight headless ImageData factory so ag-psd works in Node.js without node-canvas
initializeCanvas(
  () => {
    throw new Error('Canvas not needed when useImageData is enabled');
  },
  (width: number, height: number) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as any
);

interface ExtractedLayer {
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
  pngBuffer: Buffer;
}

function sanitizeLayerName(raw: string, used: Set<string>): string {
  const base = (raw || 'layer').replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]/g, '_') || 'layer';
  let name = base;
  let i = 2;
  while (used.has(name)) {
    name = `${base}_${i++}`;
  }
  used.add(name);
  return name;
}

/**
 * Parses a Photoshop .psd file, extracts every visible image layer with exact
 * coordinates, packs them into a Spine 4.2 Texture Atlas, and produces a ready-to-rig
 * Spine 4.2 Skeleton JSON (1 bone + 1 slot + 1 region attachment per layer).
 */
export async function importPsdToSpine42(
  psdBuffer: Buffer,
  projectName = 'psd_import'
): Promise<{
  skeletonJson: Spine42SkeletonJSON;
  atlasText: string;
  atlasPng: Buffer;
  parts: PartImage[];
}> {
  const psd = readPsd(psdBuffer, {
    skipCompositeImageData: true,
    skipThumbnail: true,
    useImageData: true,
  });

  const docW = psd.width || 512;
  const docH = psd.height || 512;
  const usedNames = new Set<string>();
  const extracted: ExtractedLayer[] = [];

  async function walk(layers?: Layer[]) {
    if (!layers) return;
    for (const layer of layers) {
      if (layer.hidden) continue;
      if (layer.children && layer.children.length > 0) {
        await walk(layer.children);
        continue;
      }
      const imgData = layer.imageData;
      if (!imgData || !imgData.width || !imgData.height || !imgData.data) continue;

      const rawRGBA = Buffer.from(
        imgData.data.buffer,
        imgData.data.byteOffset,
        imgData.data.byteLength
      );
      const pngBuffer = await sharp(rawRGBA, {
        raw: { width: imgData.width, height: imgData.height, channels: 4 },
      })
        .png()
        .toBuffer();

      const name = sanitizeLayerName(layer.name || 'layer', usedNames);
      extracted.push({
        name,
        left: layer.left ?? 0,
        top: layer.top ?? 0,
        width: imgData.width,
        height: imgData.height,
        pngBuffer,
      });
    }
  }

  await walk(psd.children);

  if (extracted.length === 0) {
    throw new Error('PSD 中找不到任何可見的像素圖層');
  }

  const parts: PartImage[] = extracted.map((l, idx) => ({
    spec: {
      id: l.name,
      name: l.name,
      role: 'accessory',
      boneName: l.name,
      parentBone: 'root',
      zIndex: idx,
      width: l.width,
      height: l.height,
      pivotX: 0.5,
      pivotY: 0.5,
      boneX: Math.round(l.left + l.width / 2 - docW / 2),
      boneY: Math.round(docH - (l.top + l.height / 2)),
      boneLength: Math.max(24, Math.round(Math.min(l.width, l.height) * 0.45)),
      prompt: '',
    },
    pngBuffer: l.pngBuffer,
    width: l.width,
    height: l.height,
  }));

  const atlas = await packSpineAtlas(parts, 'skeleton.png');

  const bones: Spine42SkeletonJSON['bones'] = [{ name: 'root' }];
  const slots: Spine42SkeletonJSON['slots'] = [];
  const attachments: Record<string, Record<string, any>> = {};

  for (const p of parts) {
    bones.push({
      name: p.spec.boneName,
      parent: 'root',
      x: p.spec.boneX,
      y: p.spec.boneY,
      length: p.spec.boneLength,
    });
    slots.push({
      name: p.spec.name,
      bone: p.spec.boneName,
      attachment: p.spec.name,
    });
    attachments[p.spec.name] = {
      [p.spec.name]: {
        type: 'region',
        path: p.spec.name,
        x: 0,
        y: 0,
        width: p.width,
        height: p.height,
      },
    };
  }

  const skeletonJson: Spine42SkeletonJSON = {
    skeleton: {
      hash: `psd_${Date.now().toString(36)}`,
      spine: '4.2.0',
      x: -Math.round(docW / 2),
      y: 0,
      width: docW,
      height: docH,
      fps: 30,
      images: './images/',
      audio: './audio/',
    },
    bones,
    slots,
    ik: [],
    transform: [],
    path: [],
    physics: [],
    skins: [{ name: 'default', attachments }],
    events: {},
    animations: {
      idle: { bones: {} },
    },
  };

  void projectName;
  return {
    skeletonJson,
    atlasText: atlas.atlasText,
    atlasPng: atlas.pngBuffer,
    parts,
  };
}
