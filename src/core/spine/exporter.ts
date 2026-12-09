import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { GeneratedSpineAsset } from '../types.js';

/**
 * Writes the complete Spine 4.2 project to disk:
 * - skeleton.json
 * - skeleton.atlas
 * - skeleton.png
 * - images/<part>.png
 * - metadata.json
 * - <name>_spine42.zip (ready to import into Spine 4.2 Editor or Unity/Godot/Cocos)
 */
export async function exportSpineAsset(
  asset: GeneratedSpineAsset,
  outputBaseDir: string
): Promise<{ outputDir: string; zipPath: string }> {
  const outputDir = path.join(outputBaseDir, asset.id);
  const imagesDir = path.join(outputDir, 'images');
  await fs.mkdir(imagesDir, { recursive: true });

  const jsonStr = JSON.stringify(asset.skeletonJson, null, 2);

  await Promise.all([
    fs.writeFile(path.join(outputDir, 'skeleton.json'), jsonStr, 'utf-8'),
    fs.writeFile(path.join(outputDir, 'skeleton.atlas'), asset.atlasText, 'utf-8'),
    fs.writeFile(path.join(outputDir, 'skeleton.png'), asset.atlasPng),
    fs.writeFile(
      path.join(outputDir, 'metadata.json'),
      JSON.stringify(
        {
          id: asset.id,
          name: asset.name,
          category: asset.category,
          style: asset.style,
          provider: asset.provider,
          createdAt: asset.createdAt,
          animations: Object.keys(asset.skeletonJson.animations),
          parts: asset.parts.map((p) => ({
            id: p.spec.id,
            name: p.spec.name,
            role: p.spec.role,
            boneName: p.spec.boneName,
            width: p.width,
            height: p.height,
          })),
        },
        null,
        2
      ),
      'utf-8'
    ),
    ...asset.parts.map((p) =>
      fs.writeFile(path.join(imagesDir, `${p.spec.name}.png`), p.pngBuffer)
    ),
  ]);

  // Build ZIP bundle
  const zip = new JSZip();
  zip.file('skeleton.json', jsonStr);
  zip.file('skeleton.atlas', asset.atlasText);
  zip.file('skeleton.png', asset.atlasPng);
  const imgFolder = zip.folder('images');
  if (imgFolder) {
    for (const p of asset.parts) {
      imgFolder.file(`${p.spec.name}.png`, p.pngBuffer);
    }
  }

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const zipFilename = `${asset.name || 'spine_asset'}_spine42.zip`;
  const zipPath = path.join(outputDir, zipFilename);
  await fs.writeFile(zipPath, zipBuffer);

  return { outputDir, zipPath };
}
