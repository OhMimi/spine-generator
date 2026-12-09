import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  GeneratedSpineAsset,
  GenerateImageToSpineRequest,
  GenerateTextToSpineRequest,
  PartImage,
  ProgressEvent,
} from './types.js';
import { packSpineAtlas } from './image/atlas.js';
import { removeSolidBackground, segmentImageIntoParts } from './image/segmentation.js';
import { createAIProvider } from './providers/index.js';
import { buildSpine42Skeleton } from './spine/builder.js';
import { exportSpineAsset } from './spine/exporter.js';
import { buildDefaultRigPlan } from './spine/presets.js';

export type ProgressCallback = (event: ProgressEvent) => void;

export class SpineGeneratorPipeline {
  private outputBaseDir: string;

  constructor(outputBaseDir = './output') {
    this.outputBaseDir = outputBaseDir;
  }

  /**
   * Text-to-Spine pipeline:
   * 1. AI plans rig, color palette, and per-part prompts
   * 2. AI generates isolated part sprites (or a full sheet + auto-segmentation)
   * 3. Background cleanup + Texture Atlas packing (.png + .atlas)
   * 4. Spine 4.2 skeleton & animation compilation (.json)
   * 5. Disk & ZIP export
   */
  async generateFromText(
    req: GenerateTextToSpineRequest,
    onProgress?: ProgressCallback
  ): Promise<GeneratedSpineAsset> {
    const emit = (step: string, progress: number, message: string) =>
      onProgress?.({ step, progress, message });

    const provider = createAIProvider(req.providerConfig);
    const id = `${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

    emit('plan', 10, `使用 ${provider.name} 規劃骨架與拆件結構...`);
    const plan = await provider.planRig(
      req.prompt,
      req.category,
      req.style,
      req.name,
      req.animations
    );

    let parts: PartImage[] = [];

    if (req.generationMode === 'sheet') {
      emit('generate', 30, 'AI 生成完整角色/物件原畫...');
      const fullImg = await provider.generateFullImage(plan);
      emit('segment', 55, '去背並自動拆解部位...');
      const detected = await provider.detectImageParts?.(fullImg, plan.category);
      parts = await segmentImageIntoParts(fullImg, plan, {
        removeBackground: true,
        detectedRegions: detected,
      });
    } else {
      const total = plan.parts.length;
      for (let i = 0; i < total; i++) {
        const spec = plan.parts[i];
        const pct = 20 + Math.round(((i + 1) / total) * 45);
        emit('generate', pct, `生成部位圖片 (${i + 1}/${total}): ${spec.name}`);

        let rawPng = await provider.generatePartImage(spec, plan);
        if (provider.name !== 'mock') {
          rawPng = await removeSolidBackground(rawPng);
        }
        const meta = await sharp(rawPng).metadata();
        parts.push({
          spec,
          pngBuffer: rawPng,
          width: meta.width || spec.width,
          height: meta.height || spec.height,
        });
      }
    }

    emit('atlas', 75, '打包 Spine 4.2 Texture Atlas...');
    const atlas = await packSpineAtlas(parts, 'skeleton.png');

    emit('spine', 88, '編譯 Spine 4.2 骨架與動態動畫...');
    const skeletonJson = buildSpine42Skeleton(plan, parts);

    const asset: GeneratedSpineAsset = {
      id,
      name: plan.name,
      category: plan.category,
      style: plan.style,
      provider: provider.name,
      createdAt: new Date().toISOString(),
      rigPlan: plan,
      skeletonJson,
      atlasText: atlas.atlasText,
      atlasPng: atlas.pngBuffer,
      parts,
    };

    emit('export', 95, '匯出 Spine 4.2 專案檔與 ZIP 壓縮包...');
    const { outputDir, zipPath } = await exportSpineAsset(asset, this.outputBaseDir);
    asset.outputDir = outputDir;
    asset.zipPath = zipPath;

    emit('done', 100, '生成完成！');
    return asset;
  }

  /**
   * Image-to-Spine pipeline:
   * 1. Optional Vision AI part bounding box detection (Gemini/OpenAI)
   * 2. Auto background removal & part slicing
   * 3. Texture Atlas packing + Spine 4.2 compilation + ZIP export
   */
  async generateFromImage(
    req: GenerateImageToSpineRequest,
    onProgress?: ProgressCallback
  ): Promise<GeneratedSpineAsset> {
    const emit = (step: string, progress: number, message: string) =>
      onProgress?.({ step, progress, message });

    const provider = createAIProvider(req.providerConfig);
    const id = `${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

    emit('plan', 15, '建立骨架模板...');
    const plan = buildDefaultRigPlan(
      req.name || 'uploaded_image',
      req.category,
      'anime',
      req.name || 'uploaded_sprite',
      req.animations
    );

    emit('analyze', 35, '分析圖片部位與去背拆件...');
    const detected = await provider.detectImageParts?.(req.imageBuffer, req.category);
    const parts = await segmentImageIntoParts(req.imageBuffer, plan, {
      removeBackground: req.removeBackground !== false,
      detectedRegions: detected,
    });

    emit('atlas', 70, '打包 Spine 4.2 Texture Atlas...');
    const atlas = await packSpineAtlas(parts, 'skeleton.png');

    emit('spine', 85, '編譯 Spine 4.2 骨架與動態動畫...');
    const skeletonJson = buildSpine42Skeleton(plan, parts);

    const asset: GeneratedSpineAsset = {
      id,
      name: plan.name,
      category: plan.category,
      style: plan.style,
      provider: provider.name,
      createdAt: new Date().toISOString(),
      rigPlan: plan,
      skeletonJson,
      atlasText: atlas.atlasText,
      atlasPng: atlas.pngBuffer,
      parts,
    };

    emit('export', 95, '匯出 Spine 4.2 專案檔與 ZIP 壓縮包...');
    const { outputDir, zipPath } = await exportSpineAsset(asset, this.outputBaseDir);
    asset.outputDir = outputDir;
    asset.zipPath = zipPath;

    emit('done', 100, '圖生 Spine 完成！');
    return asset;
  }
}
