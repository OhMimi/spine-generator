import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { SpineGeneratorPipeline } from '../core/pipeline.js';
import {
  AIProviderName,
  ArtStyle,
  AssetCategory,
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
