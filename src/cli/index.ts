#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Command } from 'commander';
import sharp from 'sharp';
import { packSpineAtlas } from '../core/image/atlas.js';
import { importPsdToSpine42 } from '../core/image/psdImporter.js';
import { SpineGeneratorPipeline } from '../core/pipeline.js';
import { exportSpine42Binary } from '../core/spine/binaryExporter.js';
import { AIProviderName, ArtStyle, AssetCategory, PartImage } from '../core/types.js';
import { startServer } from '../server/index.js';

const program = new Command();

program
  .name('spine-gen')
  .description('AI 直接生圖並編譯 Spine 4.2 骨架與動畫工具 (Text-to-Spine & Image-to-Spine)')
  .version('1.0.0');

program
  .command('generate')
  .description('透過文字提示詞 (Prompt) 讓 AI 生圖並生成 Spine 4.2 專案')
  .argument('<prompt>', '角色、怪物或道具描述，例如 "火焰騎士，手持光劍"')
  .option('-n, --name <name>', '專案名稱')
  .option('-c, --category <category>', '物件類型: character | creature | prop', 'character')
  .option('-s, --style <style>', '畫風: anime | chibi | fantasy | scifi | cartoon | pixel', 'anime')
  .option('-p, --provider <provider>', 'AI 供應商: mock | gemini | openai | comfyui', process.env.AI_PROVIDER || 'mock')
  .option('-m, --mode <mode>', '生圖模式: parts (分部位生成) | sheet (整圖生成後自動拆件)', 'parts')
  .option('-a, --animations <list>', '動畫列表（逗號分隔），如 idle,walk,attack,jump')
  .option('--api-key <key>', '覆蓋環境變數中的 API Key')
  .option('--base-url <url>', '自訂 API 或 ComfyUI URL')
  .option('-o, --out <dir>', '輸出資料夾', './output')
  .action(async (prompt: string, opts) => {
    const pipeline = new SpineGeneratorPipeline(path.resolve(opts.out));
    const animations = opts.animations
      ? String(opts.animations).split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    console.log(`\n✨ 開始生成 Spine 4.2 資產...`);
    console.log(`   Prompt: ${prompt}`);
    console.log(`   類型: ${opts.category} | 畫風: ${opts.style} | 供應商: ${opts.provider}\n`);

    const asset = await pipeline.generateFromText(
      {
        prompt,
        name: opts.name,
        category: opts.category as AssetCategory,
        style: opts.style as ArtStyle,
        animations,
        generationMode: opts.mode === 'sheet' ? 'sheet' : 'parts',
        providerConfig: {
          provider: opts.provider as AIProviderName,
          apiKey: opts.apiKey,
          baseUrl: opts.baseUrl,
        },
      },
      (ev) => {
        console.log(`[${String(ev.progress).padStart(3, ' ')}%] ${ev.message}`);
      }
    );

    console.log(`\n✅ 生成成功！`);
    console.log(`   📂 專案目錄: ${asset.outputDir}`);
    console.log(`   📦 ZIP 套件: ${asset.zipPath}`);
    console.log(`   🦴 骨架數: ${asset.skeletonJson.bones.length} | 動畫: ${Object.keys(asset.skeletonJson.animations).join(', ')}\n`);
  });

program
  .command('from-image')
  .description('上傳既有圖片自動去背、拆件並生成 Spine 4.2 專案 (Image-to-Spine)')
  .argument('<imagePath>', '輸入圖片路徑 (PNG/JPG/WebP)')
  .option('-n, --name <name>', '專案名稱')
  .option('-c, --category <category>', '物件類型: character | creature | prop', 'character')
  .option('-p, --provider <provider>', '視覺辨識輔助供應商: mock | gemini | openai', 'mock')
  .option('--no-remove-bg', '跳過自動去背（若圖片已去背）')
  .option('--api-key <key>', '覆蓋環境變數中的 API Key')
  .option('-o, --out <dir>', '輸出資料夾', './output')
  .action(async (imagePath: string, opts) => {
    const absImg = path.resolve(imagePath);
    const buffer = await fs.readFile(absImg);
    const pipeline = new SpineGeneratorPipeline(path.resolve(opts.out));

    console.log(`\n🖼️  開始圖生 Spine 4.2...`);
    console.log(`   圖片: ${absImg} | 類型: ${opts.category}\n`);

    const asset = await pipeline.generateFromImage(
      {
        imageBuffer: buffer,
        name: opts.name || path.parse(absImg).name,
        category: opts.category as AssetCategory,
        removeBackground: opts.removeBg !== false,
        providerConfig: {
          provider: opts.provider as AIProviderName,
          apiKey: opts.apiKey,
        },
      },
      (ev) => {
        console.log(`[${String(ev.progress).padStart(3, ' ')}%] ${ev.message}`);
      }
    );

    console.log(`\n✅ 圖生 Spine 成功！`);
    console.log(`   📂 專案目錄: ${asset.outputDir}`);
    console.log(`   📦 ZIP 套件: ${asset.zipPath}\n`);
  });

program
  .command('export-skel')
  .description('將 Spine 4.2 skeleton.json 編譯為官方相容的二進位 .skel 檔案')
  .argument('<jsonPath>', '輸入 skeleton.json 路徑')
  .option('-o, --out <skelPath>', '輸出 .skel 路徑')
  .action(async (jsonPath: string, opts) => {
    const absIn = path.resolve(jsonPath);
    const json = JSON.parse(await fs.readFile(absIn, 'utf-8'));
    const buf = exportSpine42Binary(json);
    const outPath = opts.out ? path.resolve(opts.out) : absIn.replace(/\.json$/i, '.skel');
    await fs.writeFile(outPath, buf);
    console.log(`\n✅ 已匯出 Spine 4.2 Binary (.skel): ${outPath} (${buf.length} bytes)\n`);
  });

program
  .command('pack-atlas')
  .description('將指定資料夾內的所有 PNG 圖片打包為 Spine 4.2 Texture Atlas (.atlas + .png)')
  .argument('<imagesDir>', '輸入圖片資料夾')
  .option('-o, --out <dir>', '輸出資料夾', './atlas_out')
  .option('-n, --name <name>', 'Atlas 檔名（不含副檔名）', 'skeleton')
  .action(async (imagesDir: string, opts) => {
    const absDir = path.resolve(imagesDir);
    const outDir = path.resolve(opts.out);
    await fs.mkdir(outDir, { recursive: true });
    const files = (await fs.readdir(absDir)).filter((f) => f.endsWith('.png'));
    const parts: PartImage[] = [];
    for (const f of files) {
      const buf = await fs.readFile(path.join(absDir, f));
      const m = await sharp(buf).metadata();
      const name = path.parse(f).name;
      parts.push({
        spec: {
          id: name,
          name,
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
          boneLength: 24,
          prompt: '',
        },
        pngBuffer: buf,
        width: m.width || 64,
        height: m.height || 64,
      });
    }
    const atlas = await packSpineAtlas(parts, `${opts.name}.png`);
    await fs.writeFile(path.join(outDir, `${opts.name}.atlas`), atlas.atlasText, 'utf-8');
    await fs.writeFile(path.join(outDir, `${opts.name}.png`), atlas.pngBuffer);
    console.log(
      `\n✅ Texture Atlas 打包完成: ${outDir}/${opts.name}.atlas (${atlas.width}x${atlas.height}, ${parts.length} 張貼圖)\n`
    );
  });

program
  .command('import-psd')
  .description('解析 Photoshop .psd 可見圖層並直接產生 Spine 4.2 skeleton.json + Atlas')
  .argument('<psdPath>', '輸入 .psd 路徑')
  .option('-o, --out <dir>', '輸出資料夾', './psd_out')
  .action(async (psdPath: string, opts) => {
    const absPsd = path.resolve(psdPath);
    const outDir = path.resolve(opts.out);
    await fs.mkdir(path.join(outDir, 'images'), { recursive: true });
    const res = await importPsdToSpine42(await fs.readFile(absPsd), path.parse(absPsd).name);
    await fs.writeFile(path.join(outDir, 'skeleton.json'), JSON.stringify(res.skeletonJson, null, 2));
    await fs.writeFile(path.join(outDir, 'skeleton.atlas'), res.atlasText);
    await fs.writeFile(path.join(outDir, 'skeleton.png'), res.atlasPng);
    for (const p of res.parts) {
      await fs.writeFile(path.join(outDir, 'images', `${p.spec.name}.png`), p.pngBuffer);
    }
    console.log(`\n✅ PSD 匯入完成: ${outDir} (共拆出 ${res.parts.length} 個圖層)\n`);
  });

program
  .command('serve')
  .description('啟動 Web Studio 與 REST API 伺服器')
  .option('-p, --port <port>', '監聽埠號', process.env.PORT || '3456')
  .option('-o, --out <dir>', '輸出資料夾', './output')
  .action((opts) => {
    startServer(Number(opts.port), path.resolve(opts.out));
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(`\n❌ 執行錯誤: ${err?.message || err}\n`);
  process.exit(1);
});
