# AI Spine 4.2 Generator Studio

一套整合 **AI 直接生圖 + 自動去背拆件 + 骨架綁定 + 動畫編譯 + 即時預覽** 的 **Spine 4.2** 完整開發工具（含核心引擎 / REST API / Web Studio / CLI）。

## 功能特色

- **Text-to-Spine（文字生圖直接產出 Spine）**
  - 支援 **分部位生成 (`parts`)** 與 **整圖生成後自動拆件 (`sheet`)** 兩種模式
  - 內建三種遊戲資產模板：
    - `character`（2D 遊戲角色：頭、身體、左右手、左右腳、武器 + `idle / walk / attack / jump / hit`）
    - `creature`（怪物 / 生物：頭、身體、左右翼、尾巴 + `idle / float / attack / hit`）
    - `prop`（道具 / 場景物件：底座、主體、浮空飾品 + `idle / float / sway / bounce`）
- **Image-to-Spine（上傳圖片自動轉 Spine）**
  - 自動邊界 Flood-Fill 去背與羽化
  - 支援 Gemini / OpenAI 視覺模型自動辨識各部位 Bounding Box，無視覺模型時自動啟用比例拆件
- **多供應商可切換架構**
  - `mock`：離線測試模式（免 API Key，內建向量轉 PNG 2D 遊戲美術引擎，開箱即用）
  - `gemini`：Google Gemini 2.5 Flash + Imagen 3 / Gemini Image API
  - `openai`：OpenAI GPT-4o-mini + `gpt-image-1`（支援原生透明背景）
  - `comfyui`：本地 ComfyUI HTTP Workflow API（支援 SD / Flux 模型）
- **官方 Spine 4.2 Runtime 即時預覽 & 一鍵匯出**
  - Web Studio 內建官方 `@esotericsoftware/spine-canvas@4.2.120` 渲染器，支援切換動畫、播放速度、縮放與骨架 Debug 疊層
  - 一鍵下載 ZIP，內含 `skeleton.json`、`skeleton.atlas`、`skeleton.png` 與 `images/*.png`，可直接匯入 Spine 4.2 Editor 或 Unity / Godot / Cocos

## 快速開始

### 1. 安裝相依套件

```bash
npm install
npm --prefix web install
```

### 2. 設定 API Key（選填）

複製 `.env.example` 為 `.env`，填入你想使用的供應商金鑰（不填也能直接使用 `mock` 離線模式測試）：

```bash
cp .env.example .env
```

### 3. 啟動 Web Studio（推薦）

```bash
npm run dev
```

啟動後開啟瀏覽器前往：http://localhost:5173

### 4. 使用 CLI 命令列工具

```bash
# 文字直接生成 Spine 4.2（離線測試模式）
npm run cli -- generate "火焰騎士，身穿紅金盔甲，手持烈焰長劍" --category character --style anime --provider mock

# 使用 Google Gemini / Imagen 生成
npm run cli -- generate "寒冰精靈法師" --category character --provider gemini --api-key YOUR_KEY

# 使用 OpenAI gpt-image-1 生成
npm run cli -- generate "暗影飛龍" --category creature --provider openai --api-key YOUR_KEY

# 上傳既有圖片自動轉 Spine 4.2
npm run cli -- from-image ./my-hero.png --category character --provider mock
```

### 5. 建置與執行自動化測試

```bash
npm test
npm run build
npm start
```
