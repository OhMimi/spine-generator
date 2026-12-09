import {
  AIProviderName,
  AssetCategory,
  ArtStyle,
  DetectedRegion,
  PartSpec,
  ProviderConfig,
  RigPlan,
} from '../types.js';

export interface AIProvider {
  readonly name: AIProviderName;

  /** Plan rig hierarchy, palette, and per-part prompts from user text */
  planRig(
    prompt: string,
    category: AssetCategory,
    style: ArtStyle,
    name?: string,
    animations?: string[]
  ): Promise<RigPlan>;

  /** Generate a single part PNG (preferably transparent background) */
  generatePartImage(part: PartSpec, plan: RigPlan): Promise<Buffer>;

  /** Generate a full composite sprite image (used in 'sheet' mode) */
  generateFullImage(plan: RigPlan): Promise<Buffer>;

  /** Optional: use multimodal vision AI to detect semantic part bounding boxes on an uploaded image */
  detectImageParts?(imageBuffer: Buffer, category: AssetCategory): Promise<DetectedRegion[] | null>;
}

export abstract class BaseAIProvider implements AIProvider {
  abstract readonly name: AIProviderName;
  protected config: ProviderConfig;

  constructor(config: ProviderConfig) {
    this.config = config;
  }

  abstract planRig(
    prompt: string,
    category: AssetCategory,
    style: ArtStyle,
    name?: string,
    animations?: string[]
  ): Promise<RigPlan>;

  abstract generatePartImage(part: PartSpec, plan: RigPlan): Promise<Buffer>;
  abstract generateFullImage(plan: RigPlan): Promise<Buffer>;

  async detectImageParts(_imageBuffer: Buffer, _category: AssetCategory): Promise<DetectedRegion[] | null> {
    return null;
  }
}
