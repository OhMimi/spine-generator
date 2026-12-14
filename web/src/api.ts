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

export async function saveSkeletonJson(assetId: string, skeletonJson: any): Promise<void> {
  const res = await fetch(`/api/assets/${assetId}/skeleton`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(skeletonJson),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '儲存失敗');
}

export async function uploadPartImage(
  assetId: string,
  file: File,
  name?: string
): Promise<{ name: string; width: number; height: number; atlasText: string; url: string }> {
  const fd = new FormData();
  fd.append('image', file);
  if (name) fd.append('name', name);
  const res = await fetch(`/api/assets/${assetId}/images`, {
    method: 'POST',
    body: fd,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '圖片上傳失敗');
  return data;
}
