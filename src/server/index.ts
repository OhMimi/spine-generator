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
import { importPsdToSpine42 } from '../core/image/psdImporter.js';
import { exportSpine42Binary } from '../core/spine/binaryExporter.js';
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

  // List & Upload Audio files (MP3/WAV/OGG) for Spine Pro Audio View
  app.get('/api/assets/:id/audio', async (req, res) => {
    try {
      const id = safeId(String(req.params.id));
      const audioDir = path.join(outputDir, id, 'audio');
      await fs.mkdir(audioDir, { recursive: true });
      const files = (await fs.readdir(audioDir)).filter((f) =>
        /\.(mp3|wav|ogg|m4a|webm)$/i.test(f)
      );
      res.json({
        files: files.map((name) => ({
          name,
          url: `/api/assets/${id}/audio/${encodeURIComponent(name)}`,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '讀取音訊列表失敗' });
    }
  });

  app.post('/api/assets/:id/audio', upload.single('audio'), async (req, res) => {
    try {
      const id = safeId(String(req.params.id));
      if (!req.file) {
        res.status(400).json({ error: '請上傳 MP3/WAV/OGG 音訊檔案' });
        return;
      }
      const audioDir = path.join(outputDir, id, 'audio');
      await fs.mkdir(audioDir, { recursive: true });
      const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      await fs.writeFile(path.join(audioDir, safeName), req.file.buffer);
      res.json({
        ok: true,
        name: safeName,
        url: `/api/assets/${id}/audio/${encodeURIComponent(safeName)}`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '上傳音訊失敗' });
    }
  });

  // Export Spine 4.2 Binary (.skel)
  app.post('/api/assets/:id/export-skel', async (req, res) => {
    try {
      const skeletonJson = req.body;
      if (!skeletonJson || !Array.isArray(skeletonJson.bones)) {
        res.status(400).json({ error: '無效的 Spine 4.2 JSON 資料' });
        return;
      }
      const skelBuf = exportSpine42Binary(skeletonJson);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="skeleton.skel"`);
      res.send(skelBuf);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '匯出 .skel 失敗' });
    }
  });

  // Import existing Spine 4.2 ZIP package (skeleton.json + .atlas + .png + optional images/)
  app.post('/api/assets/import-spine', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: '請上傳 Spine 4.2 ZIP 壓縮檔' });
        return;
      }
      const zip = await JSZip.loadAsync(req.file.buffer);
      const entries = Object.values(zip.files).filter((f) => !f.dir);
      const jsonEntry = entries.find((f) => f.name.endsWith('.json') && !f.name.includes('metadata'));
      const atlasEntry = entries.find((f) => f.name.endsWith('.atlas') || f.name.endsWith('.atlas.txt'));
      const pngEntry = entries.find(
        (f) => f.name.endsWith('.png') && !f.name.includes('/images/') && !f.name.startsWith('images/')
      );

      if (!jsonEntry || !atlasEntry || !pngEntry) {
        res.status(400).json({ error: 'ZIP 中需包含 .json、.atlas 與對應的 Atlas .png 貼圖' });
        return;
      }

      const id = `imp_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 6)}`;
      const dir = path.join(outputDir, id);
      const imagesDir = path.join(dir, 'images');
      await fs.mkdir(imagesDir, { recursive: true });

      const jsonStr = await jsonEntry.async('string');
      const skeletonJson = JSON.parse(jsonStr);
      let atlasText = await atlasEntry.async('string');
      const pngBuf = await pngEntry.async('nodebuffer');

      // Normalize first atlas page filename to skeleton.png
      const lines = atlasText.split(/\r?\n/);
      const firstNonEmpty = lines.findIndex((l) => l.trim().length > 0);
      if (firstNonEmpty >= 0) lines[firstNonEmpty] = 'skeleton.png';
      atlasText = lines.join('\n');

      await fs.writeFile(path.join(dir, 'skeleton.json'), JSON.stringify(skeletonJson, null, 2), 'utf-8');
      await fs.writeFile(path.join(dir, 'skeleton.atlas'), atlasText, 'utf-8');
      await fs.writeFile(path.join(dir, 'skeleton.png'), pngBuf);

      const parts: any[] = [];
      for (const f of entries) {
        if ((f.name.startsWith('images/') || f.name.includes('/images/')) && f.name.endsWith('.png')) {
          const base = path.basename(f.name);
          const buf = await f.async('nodebuffer');
          await fs.writeFile(path.join(imagesDir, base), buf);
          const m = await sharp(buf).metadata();
          const pName = path.parse(base).name;
          parts.push({
            id: pName,
            name: pName,
            role: 'accessory',
            boneName: 'root',
            width: m.width || 64,
            height: m.height || 64,
          });
        }
      }

      const assetName = path.parse(req.file.originalname).name || id;
      const meta = {
        id,
        name: assetName,
        category: 'character',
        style: 'anime',
        provider: 'import',
        createdAt: new Date().toISOString(),
        animations: Object.keys(skeletonJson.animations || {}),
        parts,
      };
      await fs.writeFile(path.join(dir, 'metadata.json'), JSON.stringify(meta, null, 2), 'utf-8');
      await rebuildAssetZip(dir, assetName);

      res.json({
        ...meta,
        parts: parts.map((p) => ({ ...p, url: `/api/assets/${id}/images/${p.name}.png` })),
        urls: {
          skeletonJson: `/api/assets/${id}/skeleton.json`,
          atlas: `/api/assets/${id}/skeleton.atlas`,
          atlasImage: `/api/assets/${id}/skeleton.png`,
          downloadZip: `/api/assets/${id}/download`,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '匯入 Spine ZIP 失敗' });
    }
  });

  // Import Photoshop .psd layers directly into a Spine 4.2 project
  app.post('/api/assets/import-psd', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: '請上傳 Photoshop .psd 檔案' });
        return;
      }
      const assetName = path.parse(req.file.originalname).name || 'psd_import';
      const result = await importPsdToSpine42(req.file.buffer, assetName);

      const id = `psd_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 6)}`;
      const dir = path.join(outputDir, id);
      const imagesDir = path.join(dir, 'images');
      await fs.mkdir(imagesDir, { recursive: true });

      await Promise.all([
        fs.writeFile(path.join(dir, 'skeleton.json'), JSON.stringify(result.skeletonJson, null, 2), 'utf-8'),
        fs.writeFile(path.join(dir, 'skeleton.atlas'), result.atlasText, 'utf-8'),
        fs.writeFile(path.join(dir, 'skeleton.png'), result.atlasPng),
        ...result.parts.map((p) =>
          fs.writeFile(path.join(imagesDir, `${p.spec.name}.png`), p.pngBuffer)
        ),
      ]);

      const meta = {
        id,
        name: assetName,
        category: 'character',
        style: 'anime',
        provider: 'psd',
        createdAt: new Date().toISOString(),
        animations: Object.keys(result.skeletonJson.animations || {}),
        parts: result.parts.map((p) => ({
          id: p.spec.id,
          name: p.spec.name,
          role: p.spec.role,
          boneName: p.spec.boneName,
          width: p.width,
          height: p.height,
        })),
      };
      await fs.writeFile(path.join(dir, 'metadata.json'), JSON.stringify(meta, null, 2), 'utf-8');
      await rebuildAssetZip(dir, assetName);

      res.json({
        ...meta,
        parts: meta.parts.map((p) => ({ ...p, url: `/api/assets/${id}/images/${p.name}.png` })),
        urls: {
          skeletonJson: `/api/assets/${id}/skeleton.json`,
          atlas: `/api/assets/${id}/skeleton.atlas`,
          atlasImage: `/api/assets/${id}/skeleton.png`,
          downloadZip: `/api/assets/${id}/download`,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'PSD 拆圖層匯入失敗' });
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
