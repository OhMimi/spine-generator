import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import JSZip from 'jszip';
import multer from 'multer';
import sharp from 'sharp';
import { packSpineAtlas } from '../core/image/atlas.js';
import { SpineGeneratorPipeline } from '../core/pipeline.js';
import {
  AIProviderName,
  ArtStyle,
  AssetCategory,
  PartImage,
  ProviderConfig,
} from '../core/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const OUTPUT_DIR = path.resolve(PROJECT_ROOT, process.env.OUTPUT_DIR || './output');
const PORT = Number(process.env.PORT || 3456);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
});

export function createApp(outputDir = OUTPUT_DIR) {
  const app = express();
  const pipeline = new SpineGeneratorPipeline(outputDir);

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      spineVersion: '4.2.0',
      providers: ['mock', 'gemini', 'openai', 'comfyui'],
    });
  });

  // List generated assets
  app.get('/api/assets', async (_req, res) => {
    try {
      await fs.mkdir(outputDir, { recursive: true });
      const entries = await fs.readdir(outputDir, { withFileTypes: true });
      const list = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const metaPath = path.join(outputDir, entry.name, 'metadata.json');
        try {
          const raw = await fs.readFile(metaPath, 'utf-8');
          list.push(JSON.parse(raw));
        } catch {
          // skip incomplete folders
        }
      }
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      res.json({ assets: list });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '讀取列表失敗' });
    }
  });

  // Text-to-Spine
  app.post('/api/generate', async (req, res) => {
    try {
      const {
        prompt,
        name,
        category = 'character',
        style = 'anime',
        animations,
        generationMode = 'parts',
        provider = 'mock',
        apiKey,
        baseUrl,
        textModel,
        imageModel,
        comfyCheckpoint,
      } = req.body || {};

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: '請輸入角色或物件的提示詞 (prompt)' });
        return;
      }

      const providerConfig: ProviderConfig = {
        provider: provider as AIProviderName,
        apiKey: apiKey || undefined,
        baseUrl: baseUrl || undefined,
        textModel: textModel || undefined,
        imageModel: imageModel || undefined,
        comfyCheckpoint: comfyCheckpoint || undefined,
      };

      const asset = await pipeline.generateFromText({
        prompt: prompt.trim(),
        name,
        category: category as AssetCategory,
        style: style as ArtStyle,
        animations: Array.isArray(animations) ? animations : undefined,
        generationMode: generationMode === 'sheet' ? 'sheet' : 'parts',
        providerConfig,
      });

      res.json({
        id: asset.id,
        name: asset.name,
        category: asset.category,
        style: asset.style,
        provider: asset.provider,
        createdAt: asset.createdAt,
        animations: Object.keys(asset.skeletonJson.animations),
        bones: asset.skeletonJson.bones,
        parts: asset.parts.map((p) => ({
          id: p.spec.id,
          name: p.spec.name,
          role: p.spec.role,
          boneName: p.spec.boneName,
          width: p.width,
          height: p.height,
          url: `/api/assets/${asset.id}/images/${p.spec.name}.png`,
        })),
        urls: {
          skeletonJson: `/api/assets/${asset.id}/skeleton.json`,
          atlas: `/api/assets/${asset.id}/skeleton.atlas`,
          atlasImage: `/api/assets/${asset.id}/skeleton.png`,
          downloadZip: `/api/assets/${asset.id}/download`,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '生成失敗' });
    }
  });

  // Image-to-Spine
  app.post('/api/image-to-spine', upload.single('image'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: '請上傳一張圖片 (PNG/JPG/WebP)' });
        return;
      }

      const {
        name,
        category = 'character',
        provider = 'mock',
        apiKey,
        baseUrl,
        textModel,
        removeBackground = 'true',
        animations,
      } = req.body || {};

      let parsedAnimations: string[] | undefined;
      if (typeof animations === 'string' && animations.trim()) {
        try {
          parsedAnimations = JSON.parse(animations);
        } catch {
          parsedAnimations = animations.split(',').map((s: string) => s.trim()).filter(Boolean);
        }
      }

      const asset = await pipeline.generateFromImage({
        imageBuffer: req.file.buffer,
        name: name || path.parse(req.file.originalname).name,
        category: category as AssetCategory,
        animations: parsedAnimations,
        removeBackground: removeBackground !== 'false',
        providerConfig: {
          provider: provider as AIProviderName,
          apiKey: apiKey || undefined,
          baseUrl: baseUrl || undefined,
          textModel: textModel || undefined,
        },
      });

      res.json({
        id: asset.id,
        name: asset.name,
        category: asset.category,
        style: asset.style,
        provider: asset.provider,
        createdAt: asset.createdAt,
        animations: Object.keys(asset.skeletonJson.animations),
        bones: asset.skeletonJson.bones,
        parts: asset.parts.map((p) => ({
          id: p.spec.id,
          name: p.spec.name,
          role: p.spec.role,
          boneName: p.spec.boneName,
          width: p.width,
          height: p.height,
          url: `/api/assets/${asset.id}/images/${p.spec.name}.png`,
        })),
        urls: {
          skeletonJson: `/api/assets/${asset.id}/skeleton.json`,
          atlas: `/api/assets/${asset.id}/skeleton.atlas`,
          atlasImage: `/api/assets/${asset.id}/skeleton.png`,
          downloadZip: `/api/assets/${asset.id}/download`,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '圖生 Spine 失敗' });
    }
  });

  // Safe asset file serving
  const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');

  async function rebuildAssetZip(dir: string, assetName: string) {
    const zip = new JSZip();
    const jsonStr = await fs.readFile(path.join(dir, 'skeleton.json'), 'utf-8');
    const atlasStr = await fs.readFile(path.join(dir, 'skeleton.atlas'), 'utf-8');
    const atlasPng = await fs.readFile(path.join(dir, 'skeleton.png'));
    zip.file('skeleton.json', jsonStr);
    zip.file('skeleton.atlas', atlasStr);
    zip.file('skeleton.png', atlasPng);

    const imagesDir = path.join(dir, 'images');
    try {
      const imgs = await fs.readdir(imagesDir);
      const imgFolder = zip.folder('images');
      if (imgFolder) {
        for (const f of imgs) {
          if (f.endsWith('.png')) {
            imgFolder.file(f, await fs.readFile(path.join(imagesDir, f)));
          }
        }
      }
    } catch {
      // no images folder
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const existingFiles = await fs.readdir(dir);
    const existingZip = existingFiles.find((f) => f.endsWith('.zip'));
    const zipFilename = existingZip || `${assetName || 'spine_asset'}_spine42.zip`;
    await fs.writeFile(path.join(dir, zipFilename), zipBuffer);
    return zipFilename;
  }

  // Save edited Spine 4.2 skeleton.json back to disk & rebuild ZIP
  app.put('/api/assets/:id/skeleton', async (req, res) => {
    try {
      const id = safeId(req.params.id);
      const dir = path.join(outputDir, id);
      const skeletonJson = req.body;
      if (!skeletonJson || !Array.isArray(skeletonJson.bones)) {
        res.status(400).json({ error: '無效的 Spine 4.2 skeleton.json 資料' });
        return;
      }

      await fs.writeFile(
        path.join(dir, 'skeleton.json'),
        JSON.stringify(skeletonJson, null, 2),
        'utf-8'
      );

      let assetName = id;
      const metaPath = path.join(dir, 'metadata.json');
      try {
        const meta = JSON.parse(await fs.readFile(metaPath, 'utf-8'));
        assetName = meta.name || id;
        meta.animations = Object.keys(skeletonJson.animations || {});
        meta.updatedAt = new Date().toISOString();
        await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf-8');
      } catch {
        // ignore missing metadata
      }

      await rebuildAssetZip(dir, assetName);
      res.json({ ok: true, id, animations: Object.keys(skeletonJson.animations || {}) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '儲存 Skeleton 失敗' });
    }
  });

  // Upload a new part image & repack texture atlas
  app.post('/api/assets/:id/images', upload.single('image'), async (req, res) => {
    try {
      const id = safeId(String(req.params.id));
      const dir = path.join(outputDir, id);
      if (!req.file) {
        res.status(400).json({ error: '請上傳 PNG/JPG/WebP 圖片' });
        return;
      }

      const rawName = (req.body?.name || path.parse(req.file.originalname).name || 'part')
        .replace(/[^a-zA-Z0-9_-]/g, '_');
      const imagesDir = path.join(dir, 'images');
      await fs.mkdir(imagesDir, { recursive: true });

      const pngBuffer = await sharp(req.file.buffer).ensureAlpha().png().toBuffer();
      const meta = await sharp(pngBuffer).metadata();
      await fs.writeFile(path.join(imagesDir, `${rawName}.png`), pngBuffer);

      // Repack all images in images/ into skeleton.atlas + skeleton.png
      const imgFiles = (await fs.readdir(imagesDir)).filter((f) => f.endsWith('.png'));
      const parts: PartImage[] = [];
      for (const f of imgFiles) {
        const buf = await fs.readFile(path.join(imagesDir, f));
        const m = await sharp(buf).metadata();
        const partName = path.parse(f).name;
        parts.push({
          spec: {
            id: partName,
            name: partName,
            role: 'accessory',
            boneName: 'root',
            parentBone: 'root',
            zIndex: 0,
            width: m.width || 64,
            height: m.height || 64,
            pivotX: 0.5,
            pivotY: 0.5,
            boneX: 0,
            boneY: 0,
            boneLength: 32,
            prompt: '',
          },
          pngBuffer: buf,
          width: m.width || 64,
          height: m.height || 64,
        });
      }

      const atlas = await packSpineAtlas(parts, 'skeleton.png');
      await fs.writeFile(path.join(dir, 'skeleton.atlas'), atlas.atlasText, 'utf-8');
      await fs.writeFile(path.join(dir, 'skeleton.png'), atlas.pngBuffer);

      // Update metadata.json parts list
      const metaPath = path.join(dir, 'metadata.json');
      let assetName = id;
      try {
        const assetMeta = JSON.parse(await fs.readFile(metaPath, 'utf-8'));
        assetName = assetMeta.name || id;
        assetMeta.parts = parts.map((p) => ({
          id: p.spec.id,
          name: p.spec.name,
          role: p.spec.role,
          boneName: p.spec.boneName,
          width: p.width,
          height: p.height,
        }));
        await fs.writeFile(metaPath, JSON.stringify(assetMeta, null, 2), 'utf-8');
      } catch {
        // ignore
      }

      await rebuildAssetZip(dir, assetName);

      res.json({
        ok: true,
        name: rawName,
        width: meta.width || 64,
        height: meta.height || 64,
        atlasText: atlas.atlasText,
        url: `/api/assets/${id}/images/${rawName}.png`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '上傳圖片並重打包 Atlas 失敗' });
    }
  });

  app.get('/api/assets/:id/download', async (req, res) => {
    try {
      const dir = path.join(outputDir, safeId(req.params.id));
      const files = await fs.readdir(dir);
      const zipFile = files.find((f) => f.endsWith('.zip'));
      if (!zipFile) {
        res.status(404).json({ error: '找不到 ZIP 檔案' });
        return;
      }
      res.download(path.join(dir, zipFile), zipFile);
    } catch {
      res.status(404).json({ error: '找不到指定資產' });
    }
  });

  app.use('/api/assets', express.static(outputDir));

  // Serve built Web UI in production
  const webDist = path.join(PROJECT_ROOT, 'web', 'dist');
  app.use(express.static(webDist));

  return app;
}

export function startServer(port = PORT, outputDir = OUTPUT_DIR) {
  const app = createApp(outputDir);
  return app.listen(port, () => {
    console.log(`\n🚀 AI Spine 4.2 Generator API Server 已啟動: http://localhost:${port}`);
    console.log(`📁 輸出目錄: ${outputDir}\n`);
  });
}

// Direct entry point
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startServer();
}
