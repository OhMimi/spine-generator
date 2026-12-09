import sharp from 'sharp';
import {
  AIProviderName,
  AssetCategory,
  ArtStyle,
  PartSpec,
  ProviderConfig,
  RigPlan,
} from '../types.js';
import { buildDefaultRigPlan } from '../spine/presets.js';
import { BaseAIProvider } from './base.js';

/**
 * Local ComfyUI HTTP API Provider.
 * Submits a standard txt2img workflow to ComfyUI and fetches the resulting PNG.
 */
export class ComfyUIProvider extends BaseAIProvider {
  readonly name: AIProviderName = 'comfyui';

  constructor(config: ProviderConfig) {
    super(config);
  }

  private get baseUrl(): string {
    return (this.config.baseUrl || process.env.COMFYUI_URL || 'http://127.0.0.1:8188').replace(/\/+$/, '');
  }

  private get checkpoint(): string {
    return this.config.comfyCheckpoint || process.env.COMFYUI_CHECKPOINT || 'v1-5-pruned-emaonly.safetensors';
  }

  async planRig(
    prompt: string,
    category: AssetCategory,
    style: ArtStyle,
    name?: string,
    animations?: string[]
  ): Promise<RigPlan> {
    return buildDefaultRigPlan(prompt, category, style, name, animations);
  }

  async generatePartImage(part: PartSpec, plan: RigPlan): Promise<Buffer> {
    const prompt = `${part.prompt}, ${plan.style} 2D game sprite part, isolated on solid white background, crisp outline, flat lighting`;
    const raw = await this.runWorkflow(prompt, 512, 512);
    return sharp(raw)
      .resize(part.width, part.height, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .png()
      .toBuffer();
  }

  async generateFullImage(plan: RigPlan): Promise<Buffer> {
    const prompt = `${plan.description}, ${plan.style} 2D game ${plan.category}, full body front standing pose, isolated on solid white background, clean outline`;
    const raw = await this.runWorkflow(prompt, 768, 768);
    return sharp(raw).png().toBuffer();
  }

  private async runWorkflow(positivePrompt: string, width: number, height: number): Promise<Buffer> {
    const seed = Math.floor(Math.random() * 1_000_000_000);
    const workflow = {
      '3': {
        class_type: 'KSampler',
        inputs: {
          seed,
          steps: 20,
          cfg: 7.5,
          sampler_name: 'euler',
          scheduler: 'normal',
          denoise: 1,
          model: ['4', 0],
          positive: ['6', 0],
          negative: ['7', 0],
          latent_image: ['5', 0],
        },
      },
      '4': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: this.checkpoint },
      },
      '5': {
        class_type: 'EmptyLatentImage',
        inputs: { width, height, batch_size: 1 },
      },
      '6': {
        class_type: 'CLIPTextEncode',
        inputs: { text: positivePrompt, clip: ['4', 1] },
      },
      '7': {
        class_type: 'CLIPTextEncode',
        inputs: { text: 'text, watermark, blurry, complex background, cropped, multiple views', clip: ['4', 1] },
      },
      '8': {
        class_type: 'VAEDecode',
        inputs: { samples: ['3', 0], vae: ['4', 2] },
      },
      '9': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'spine_gen', images: ['8', 0] },
      },
    };

    const queueRes = await fetch(`${this.baseUrl}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow }),
    });

    if (!queueRes.ok) {
      throw new Error(`無法連線到 ComfyUI (${this.baseUrl}): HTTP ${queueRes.status}`);
    }

    const { prompt_id: promptId } = (await queueRes.json()) as { prompt_id: string };

    // Poll history until finished (timeout 120s)
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const histRes = await fetch(`${this.baseUrl}/history/${promptId}`);
      if (!histRes.ok) continue;
      const hist = (await histRes.json()) as any;
      const entry = hist[promptId];
      if (!entry?.outputs) continue;

      for (const nodeOut of Object.values(entry.outputs) as any[]) {
        const img = nodeOut?.images?.[0];
        if (img?.filename) {
          const viewUrl = `${this.baseUrl}/view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder || '')}&type=${encodeURIComponent(img.type || 'output')}`;
          const imgRes = await fetch(viewUrl);
          if (!imgRes.ok) throw new Error('下載 ComfyUI 圖片失敗');
          return Buffer.from(await imgRes.arrayBuffer());
        }
      }
    }

    throw new Error('ComfyUI 圖片生成逾時（120秒）');
  }
}
