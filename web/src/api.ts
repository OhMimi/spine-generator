export type AIProviderName = 'mock' | 'gemini' | 'openai' | 'comfyui';
export type AssetCategory = 'character' | 'creature' | 'prop';
export type ArtStyle = 'anime' | 'chibi' | 'fantasy' | 'scifi' | 'cartoon' | 'pixel';

export interface AssetPartInfo {
  id: string;
  name: string;
  role: string;
  boneName: string;
  width: number;
  height: number;
  url: string;
}

export interface BoneInfo {
  name: string;
  parent?: string;
  x?: number;
  y?: number;
  length?: number;
}

export interface GeneratedAssetResponse {
  id: string;
  name: string;
  category: AssetCategory;
  style: ArtStyle;
  provider: AIProviderName;
  createdAt: string;
  animations: string[];
  bones?: BoneInfo[];
  parts: AssetPartInfo[];
  urls: {
    skeletonJson: string;
    atlas: string;
    atlasImage: string;
    downloadZip: string;
  };
}

export interface TextToSpinePayload {
  prompt: string;
  name?: string;
  category: AssetCategory;
  style: ArtStyle;
  generationMode: 'parts' | 'sheet';
  provider: AIProviderName;
  apiKey?: string;
  baseUrl?: string;
  textModel?: string;
  imageModel?: string;
  comfyCheckpoint?: string;
}

export async function generateFromText(payload: TextToSpinePayload): Promise<GeneratedAssetResponse> {
  const res = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '生成失敗');
  return data;
}

export async function generateFromImage(formData: FormData): Promise<GeneratedAssetResponse> {
  const res = await fetch('/api/image-to-spine', {
    method: 'POST',
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '圖生 Spine 失敗');
  return data;
}

export async function listAssets(): Promise<GeneratedAssetResponse[]> {
  const res = await fetch('/api/assets');
  if (!res.ok) return [];
  const data = await res.json();
  return (data.assets || []).map((item: any) => ({
    ...item,
    parts: (item.parts || []).map((p: any) => ({
      ...p,
      url: `/api/assets/${item.id}/images/${p.name}.png`,
    })),
    urls: {
      skeletonJson: `/api/assets/${item.id}/skeleton.json`,
      atlas: `/api/assets/${item.id}/skeleton.atlas`,
      atlasImage: `/api/assets/${item.id}/skeleton.png`,
      downloadZip: `/api/assets/${item.id}/download`,
    },
  }));
}
