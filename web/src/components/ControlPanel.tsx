import React, { useState } from 'react';
import { ImagePlus, Loader2, Settings2, Sparkles, Wand2 } from 'lucide-react';
import {
  AIProviderName,
  ArtStyle,
  AssetCategory,
  GeneratedAssetResponse,
  generateFromImage,
  generateFromText,
} from '../api';

interface ControlPanelProps {
  onGenerated: (asset: GeneratedAssetResponse) => void;
}

const PROMPT_PRESETS: Array<{ label: string; prompt: string; category: AssetCategory; style: ArtStyle }> = [
  { label: '火焰騎士', prompt: '火焰騎士，身穿紅金盔甲，手持烈焰長劍', category: 'character', style: 'anime' },
  { label: '寒冰法師', prompt: '寒冰精靈法師，藍色長袍與水晶法杖', category: 'character', style: 'fantasy' },
  { label: '暗影飛龍', prompt: '暗影紫色飛龍，雙翼展開與尖尾', category: 'creature', style: 'fantasy' },
  { label: '森林史萊姆', prompt: '發光森林小妖精怪物，翠綠翅膀', category: 'creature', style: 'chibi' },
  { label: '浮空水晶座', prompt: '黃金聖殿浮空水晶寶座，神聖光芒', category: 'prop', style: 'fantasy' },
];

export const ControlPanel: React.FC<ControlPanelProps> = ({ onGenerated }) => {
  const [modeTab, setModeTab] = useState<'text' | 'image'>('text');
  const [prompt, setPrompt] = useState('火焰騎士，身穿紅金盔甲，手持烈焰長劍');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AssetCategory>('character');
  const [style, setStyle] = useState<ArtStyle>('anime');
  const [generationMode, setGenerationMode] = useState<'parts' | 'sheet'>('parts');

  // Image-to-Spine state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeBackground, setRemoveBackground] = useState(true);

  // Multi-provider settings
  const [provider, setProvider] = useState<AIProviderName>('mock');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [imageModel, setImageModel] = useState('');
  const [comfyCheckpoint, setComfyCheckpoint] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (modeTab === 'text') {
        const res = await generateFromText({
          prompt,
          name: name || undefined,
          category,
          style,
          generationMode,
          provider,
          apiKey: apiKey || undefined,
          baseUrl: baseUrl || undefined,
          imageModel: imageModel || undefined,
          comfyCheckpoint: comfyCheckpoint || undefined,
        });
        onGenerated(res);
      } else {
        if (!selectedFile) {
          throw new Error('請先選擇要轉換的圖片');
        }
        const fd = new FormData();
        fd.append('image', selectedFile);
        if (name) fd.append('name', name);
        fd.append('category', category);
        fd.append('provider', provider);
        fd.append('removeBackground', String(removeBackground));
        if (apiKey) fd.append('apiKey', apiKey);
        if (baseUrl) fd.append('baseUrl', baseUrl);

        const res = await generateFromImage(fd);
        onGenerated(res);
      }
    } catch (err: any) {
      setError(err?.message || '執行失敗');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col h-full bg-panel rounded-xl border border-border overflow-hidden"
    >
      {/* Mode Tabs */}
      <div className="grid grid-cols-2 border-b border-border bg-surface">
        <button
          type="button"
          onClick={() => setModeTab('text')}
          className={`flex items-center justify-center gap-1.5 py-3 text-xs font-semibold transition ${
            modeTab === 'text'
              ? 'text-cyan-400 border-b-2 border-cyan-400 bg-panel/60'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          文字生圖 + Spine
        </button>
        <button
          type="button"
          onClick={() => setModeTab('image')}
          className={`flex items-center justify-center gap-1.5 py-3 text-xs font-semibold transition ${
            modeTab === 'image'
              ? 'text-cyan-400 border-b-2 border-cyan-400 bg-panel/60'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ImagePlus className="w-3.5 h-3.5" />
          上傳圖片轉 Spine
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {modeTab === 'text' ? (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                角色 / 物件描述 (Prompt)
              </label>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="輸入中文或英文描述，例如：賽博龐克女劍士，紫色短髮，手持霓虹武士刀..."
                className="w-full rounded-lg bg-surface border border-border px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400 resize-none"
                required
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {PROMPT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPrompt(preset.prompt);
                      setCategory(preset.category);
                      setStyle(preset.style);
                    }}
                    className="px-2 py-0.5 rounded bg-surface border border-border text-[11px] text-slate-300 hover:border-cyan-500/60 hover:text-cyan-300 transition"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">物件類型</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AssetCategory)}
                  className="w-full rounded-lg bg-surface border border-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                >
                  <option value="character">2D 遊戲角色 (Character)</option>
                  <option value="creature">怪物 / 生物 (Creature)</option>
                  <option value="prop">道具 / 場景物件 (Prop)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">美術風格</label>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as ArtStyle)}
                  className="w-full rounded-lg bg-surface border border-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                >
                  <option value="anime">日系動漫 (Anime)</option>
                  <option value="chibi">Q版二頭身 (Chibi)</option>
                  <option value="fantasy">奇幻厚塗 (Fantasy)</option>
                  <option value="scifi">科幻賽博 (Sci-Fi)</option>
                  <option value="cartoon">美式卡通 (Cartoon)</option>
                  <option value="pixel">像素風格 (Pixel)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">拆件生成策略</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGenerationMode('parts')}
                  className={`py-2 px-2.5 rounded-lg border text-xs text-left transition ${
                    generationMode === 'parts'
                      ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                      : 'bg-surface border-border text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-semibold">分部位生成</div>
                  <div className="text-[10px] opacity-75">關節邊緣最乾淨</div>
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationMode('sheet')}
                  className={`py-2 px-2.5 rounded-lg border text-xs text-left transition ${
                    generationMode === 'sheet'
                      ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                      : 'bg-surface border-border text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-semibold">整圖自動拆件</div>
                  <div className="text-[10px] opacity-75">較省 API 額度</div>
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                上傳角色 / 物件圖片 (PNG / JPG / WebP)
              </label>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-border hover:border-cyan-400/70 rounded-xl p-4 cursor-pointer bg-surface/60 transition">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="preview"
                    className="max-h-36 object-contain rounded mb-2"
                  />
                ) : (
                  <ImagePlus className="w-8 h-8 text-slate-500 mb-2" />
                )}
                <span className="text-xs text-slate-300">
                  {selectedFile ? selectedFile.name : '點擊選擇圖片檔案'}
                </span>
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">目標骨架類型</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AssetCategory)}
                className="w-full rounded-lg bg-surface border border-border px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="character">2D 遊戲角色 (頭/身體/四肢/武器)</option>
                <option value="creature">怪物 / 生物 (頭/身體/雙翼/尾巴)</option>
                <option value="prop">道具 / 物件 (底座/主體/浮空飾品)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={removeBackground}
                onChange={(e) => setRemoveBackground(e.target.checked)}
                className="accent-cyan-400"
              />
              自動去背（移除純白或純色背景）
            </label>
          </>
        )}

        {/* Project Name */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">專案名稱（選填）</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="自動根據提示詞命名"
            className="w-full rounded-lg bg-surface border border-border px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
          />
        </div>

        {/* Provider Selector */}
        <div className="pt-2 border-t border-border space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-200">AI 模型供應商</label>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center gap-1 text-[11px] text-cyan-400 hover:underline"
            >
              <Settings2 className="w-3 h-3" />
              {showAdvanced ? '隱藏進階設定' : '模型設定'}
            </button>
          </div>

          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as AIProviderName)}
            className="w-full rounded-lg bg-surface border border-border px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
          >
            <option value="mock">離線測試模式 (Mock — 免 API Key，即時生成)</option>
            <option value="gemini">Google Gemini / Imagen API</option>
            <option value="openai">OpenAI GPT + gpt-image-1</option>
            <option value="comfyui">本地 ComfyUI (SD / Flux)</option>
          </select>

          {(provider === 'gemini' || provider === 'openai') && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {provider === 'gemini' ? 'Gemini API Key' : 'OpenAI API Key'}（留空則讀取伺服器 .env）
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-... 或 AIza..."
                className="w-full rounded-lg bg-surface border border-border px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
          )}

          {provider === 'comfyui' && (
            <div className="space-y-2">
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="ComfyUI URL (預設 http://127.0.0.1:8188)"
                className="w-full rounded-lg bg-surface border border-border px-3 py-1.5 text-xs text-slate-100"
              />
              <input
                type="text"
                value={comfyCheckpoint}
                onChange={(e) => setComfyCheckpoint(e.target.value)}
                placeholder="Checkpoint 檔名 (如 dreamshaper_8.safetensors)"
                className="w-full rounded-lg bg-surface border border-border px-3 py-1.5 text-xs text-slate-100"
              />
            </div>
          )}

          {showAdvanced && provider !== 'mock' && (
            <div className="space-y-2 pt-1">
              <input
                type="text"
                value={imageModel}
                onChange={(e) => setImageModel(e.target.value)}
                placeholder={
                  provider === 'gemini'
                    ? '生圖模型 (預設 imagen-3.0-generate-002)'
                    : '生圖模型 (預設 gpt-image-1)'
                }
                className="w-full rounded-lg bg-surface border border-border px-3 py-1.5 text-xs text-slate-100"
              />
            </div>
          )}
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-red-950/70 border border-red-500/50 text-xs text-red-200">
            {error}
          </div>
        )}
      </div>

      {/* Generate CTA */}
      <div className="p-4 border-t border-border bg-surface">
        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-cyan-950/50 transition"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              AI 正在生成並編譯 Spine 4.2...
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              {modeTab === 'text' ? '一鍵生圖並建立 Spine' : '自動拆件並建立 Spine'}
            </>
          )}
        </button>
      </div>
    </form>
  );
};
