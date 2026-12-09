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

export class OpenAIProvider extends BaseAIProvider {
  readonly name: AIProviderName = 'openai';

  constructor(config: ProviderConfig) {
    super(config);
  }

  private get apiKey(): string {
    const key = this.config.apiKey || process.env.OPENAI_API_KEY;
    if (!key) throw new Error('缺少 OpenAI API Key（請在介面設定或 .env 填入 OPENAI_API_KEY）');
    return key;
  }

  private get baseUrl(): string {
    return (this.config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  }

  private get textModel(): string {
    return this.config.textModel || process.env.OPENAI_TEXT_MODEL || 'gpt-4o-mini';
  }

  private get imageModel(): string {
    return this.config.imageModel || process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';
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
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.textModel,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `You are a 2D Spine game art director. Return JSON with "palette": { "primary", "secondary", "accent", "skin", "outline" } and "partPrompts": { [partId]: string } for parts: ${basePlan.parts.map((p) => p.id).join(', ')}.`,
            },
            { role: 'user', content: `Style: ${style}, Category: ${category}, Prompt: ${prompt}` },
          ],
        }),
      });

      if (!res.ok) return basePlan;
      const data = (await res.json()) as any;
      const content = data?.choices?.[0]?.message?.content;
      if (!content) return basePlan;

      const parsed = JSON.parse(content);
      if (parsed.palette) basePlan.palette = { ...basePlan.palette, ...parsed.palette };
      if (parsed.partPrompts) {
        for (const part of basePlan.parts) {
          if (typeof parsed.partPrompts[part.id] === 'string') {
            part.prompt = parsed.partPrompts[part.id];
          }
        }
      }
    } catch {
      // Fallback gracefully
    }

    return basePlan;
  }

  async generatePartImage(part: PartSpec, plan: RigPlan): Promise<Buffer> {
    const fullPrompt = `${part.prompt}, ${plan.style} 2D game sprite part, transparent background, centered, crisp lineart, no text`;
    const raw = await this.generateImageRaw(fullPrompt, true);
    return sharp(raw)
      .resize(part.width, part.height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  async generateFullImage(plan: RigPlan): Promise<Buffer> {
    const fullPrompt = `${plan.description}, ${plan.style} 2D game ${plan.category}, full body front-3/4 standing pose with separated limbs for Spine rigging, transparent background, clean outline`;
    const raw = await this.generateImageRaw(fullPrompt, true);
    return sharp(raw)
      .resize(768, 768, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  private async generateImageRaw(prompt: string, transparent: boolean): Promise<Buffer> {
    const body: Record<string, unknown> = {
      model: this.imageModel,
      prompt,
      size: '1024x1024',
    };

    if (this.imageModel.startsWith('gpt-image')) {
      body.background = transparent ? 'transparent' : 'opaque';
      body.output_format = 'png';
    } else {
      body.response_format = 'b64_json';
    }

    const res = await fetch(`${this.baseUrl}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`OpenAI Image API 錯誤 (${res.status}): ${err}`);
    }

    const data = (await res.json()) as any;
    const item = data?.data?.[0];
    if (item?.b64_json) {
      return Buffer.from(item.b64_json, 'base64');
    }
    if (item?.url) {
      const imgRes = await fetch(item.url);
      return Buffer.from(await imgRes.arrayBuffer());
    }
    throw new Error('OpenAI Image API 未回傳圖片');
  }

  async detectImageParts(imageBuffer: Buffer, category: AssetCategory): Promise<DetectedRegion[] | null> {
    try {
      const b64 = imageBuffer.toString('base64');
      const roles =
        category === 'character'
          ? 'head, torso, arm_l, arm_r, leg_l, leg_r, weapon'
          : category === 'creature'
            ? 'head, body, wing_l, wing_r, tail'
            : 'base, body, accessory';

      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.textModel,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `Detect bounding boxes for 2D Spine rigging parts (${roles}). Return JSON object {"parts":[{"role":"head","name":"head","x":0.2,"y":0.05,"width":0.6,"height":0.3}]} with normalized 0..1 coords.`,
                },
                {
                  type: 'image_url',
                  image_url: { url: `data:image/png;base64,${b64}` },
                },
              ],
            },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as any;
      const parsed = JSON.parse(data?.choices?.[0]?.message?.content || '{}');
      return Array.isArray(parsed.parts) ? (parsed.parts as DetectedRegion[]) : null;
    } catch {
      return null;
    }
  }
}
