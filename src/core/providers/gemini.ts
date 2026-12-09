import sharp from 'sharp';
import {
  AIProviderName,
  AssetCategory,
  ArtStyle,
  DetectedRegion,
  PartSpec,
  ProviderConfig,
  RigPlan,
} from '../types.js';
import { buildDefaultRigPlan } from '../spine/presets.js';
import { BaseAIProvider } from './base.js';

export class GeminiAIProvider extends BaseAIProvider {
  readonly name: AIProviderName = 'gemini';

  constructor(config: ProviderConfig) {
    super(config);
  }

  private get apiKey(): string {
    const key = this.config.apiKey || process.env.GEMINI_API_KEY;
    if (!key) throw new Error('缺少 Gemini API Key（請在介面設定或 .env 填入 GEMINI_API_KEY）');
    return key;
  }

  private get textModel(): string {
    return this.config.textModel || process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
  }

  private get imageModel(): string {
    return this.config.imageModel || process.env.GEMINI_IMAGE_MODEL || 'imagen-3.0-generate-002';
  }

  async planRig(
    prompt: string,
    category: AssetCategory,
    style: ArtStyle,
    name?: string,
    animations?: string[]
  ): Promise<RigPlan> {
    const basePlan = buildDefaultRigPlan(prompt, category, style, name, animations);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.textModel}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const systemInstruction = `You are a 2D Spine game art director. Given a user prompt, refine the color palette and per-part image generation prompts for a ${category} in ${style} style. Return strict JSON with keys: "palette": { "primary", "secondary", "accent", "skin", "outline" } (hex colors) and "partPrompts": { [partId]: string } for parts: ${basePlan.parts.map((p) => p.id).join(', ')}. Each part prompt must specify an isolated 2D game sprite part on a solid pure white background (#FFFFFF) with clean edges and no text.`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${systemInstruction}\n\nUser Prompt: ${prompt}` }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.5 },
        }),
      });

      if (!res.ok) return basePlan;
      const data = (await res.json()) as any;
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return basePlan;

      const parsed = JSON.parse(text);
      if (parsed.palette) {
        basePlan.palette = { ...basePlan.palette, ...parsed.palette };
      }
      if (parsed.partPrompts && typeof parsed.partPrompts === 'object') {
        for (const part of basePlan.parts) {
          if (typeof parsed.partPrompts[part.id] === 'string' && parsed.partPrompts[part.id].trim()) {
            part.prompt = parsed.partPrompts[part.id].trim();
          }
        }
      }
    } catch {
      // Fallback gracefully to default rig plan if text refinement fails
    }

    return basePlan;
  }

  async generatePartImage(part: PartSpec, plan: RigPlan): Promise<Buffer> {
    const fullPrompt = `${part.prompt}, ${plan.style} 2D game art style, single isolated sprite part centered, pure solid white background, crisp outline, flat lighting, game asset ready for Spine rigging, no shadows on floor, no text, no watermark`;
    const raw = await this.generateImageRaw(fullPrompt);
    return sharp(raw)
      .resize(part.width, part.height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  async generateFullImage(plan: RigPlan): Promise<Buffer> {
    const fullPrompt = `${plan.description}, ${plan.style} 2D game ${plan.category} full body standing front-3/4 pose, arms slightly separated from body for rigging, centered on pure solid white background, clean crisp outline, no shadows, no text`;
    const raw = await this.generateImageRaw(fullPrompt);
    return sharp(raw).resize(768, 768, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } }).png().toBuffer();
  }

  private async generateImageRaw(prompt: string): Promise<Buffer> {
    const model = this.imageModel;

    // Support both Imagen (:predict) and Gemini native image generation (:generateContent)
    if (model.startsWith('imagen')) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: '1:1' },
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Gemini Imagen API 錯誤 (${res.status}): ${err}`);
      }
      const data = (await res.json()) as any;
      const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
      if (!b64) throw new Error('Gemini Imagen 未回傳圖片資料');
      return Buffer.from(b64, 'base64');
    } else {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Gemini Image API 錯誤 (${res.status}): ${err}`);
      }
      const data = (await res.json()) as any;
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p: any) => p.inlineData?.data);
      if (!imgPart) throw new Error('Gemini Image 未回傳 inlineData 圖片');
      return Buffer.from(imgPart.inlineData.data, 'base64');
    }
  }

  async detectImageParts(imageBuffer: Buffer, category: AssetCategory): Promise<DetectedRegion[] | null> {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.textModel}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const b64 = imageBuffer.toString('base64');
      const roles =
        category === 'character'
          ? 'head, torso, arm_l, arm_r, leg_l, leg_r, weapon'
          : category === 'creature'
            ? 'head, body, wing_l, wing_r, tail'
            : 'base, body, accessory';

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Detect bounding boxes for 2D Spine rigging parts (${roles}) in this image. Return strict JSON array: [{"role":"head","name":"head","x":0.2,"y":0.05,"width":0.6,"height":0.3}] where x,y,width,height are normalized 0..1 from top-left.`,
                },
                { inlineData: { mimeType: 'image/png', data: b64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      });

      if (!res.ok) return null;
      const data = (await res.json()) as any;
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length === 0) return null;
      return parsed as DetectedRegion[];
    } catch {
      return null;
    }
  }
}
