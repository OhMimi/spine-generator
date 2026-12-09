export type AIProviderName = 'mock' | 'gemini' | 'openai' | 'comfyui';

export type AssetCategory = 'character' | 'creature' | 'prop';

export type ArtStyle = 'anime' | 'chibi' | 'fantasy' | 'scifi' | 'cartoon' | 'pixel';

export type PartRole =
  | 'head'
  | 'torso'
  | 'arm_l'
  | 'arm_r'
  | 'leg_l'
  | 'leg_r'
  | 'weapon'
  | 'wing_l'
  | 'wing_r'
  | 'tail'
  | 'base'
  | 'body'
  | 'accessory';

export interface ProviderConfig {
  provider: AIProviderName;
  apiKey?: string;
  baseUrl?: string;
  textModel?: string;
  imageModel?: string;
  comfyCheckpoint?: string;
}

export interface ColorPalette {
  primary: string;
  secondary: string;
  accent: string;
  skin: string;
  outline: string;
}

export interface PartSpec {
  id: string;
  name: string;
  role: PartRole;
  boneName: string;
  parentBone: string;
  /** Render order (lower draws behind) */
  zIndex: number;
  /** Target part dimensions in pixels */
  width: number;
  height: number;
  /** Normalized pivot point within the part image (0..1, origin bottom-left in Spine space) */
  pivotX: number;
  pivotY: number;
  /** Bone local position relative to parent bone in Spine coordinates (Y-up) */
  boneX: number;
  boneY: number;
  /** Bone length for editor visualization */
  boneLength: number;
  /** Initial bone rotation in degrees */
  boneRotation?: number;
  /** Prompt describing this specific part */
  prompt: string;
}

export interface RigPlan {
  name: string;
  description: string;
  category: AssetCategory;
  style: ArtStyle;
  palette: ColorPalette;
  parts: PartSpec[];
  animations: string[];
}

export interface PartImage {
  spec: PartSpec;
  pngBuffer: Buffer;
  width: number;
  height: number;
}

export interface DetectedRegion {
  role: PartRole;
  name: string;
  /** Normalized bounding box [0..1] relative to source image (top-left origin) */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AtlasRegion {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  origWidth: number;
  origHeight: number;
  offsetX: number;
  offsetY: number;
}

export interface AtlasResult {
  pageName: string;
  pngBuffer: Buffer;
  atlasText: string;
  width: number;
  height: number;
  regions: AtlasRegion[];
}

export interface Spine42Bone {
  name: string;
  parent?: string;
  length?: number;
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  color?: string;
}

export interface Spine42Slot {
  name: string;
  bone: string;
  attachment?: string;
  color?: string;
}

export interface Spine42Attachment {
  type?: 'region';
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  width: number;
  height: number;
}

export interface Spine42Skin {
  name: string;
  attachments: Record<string, Record<string, Spine42Attachment>>;
}

export interface Spine42RotateKey {
  time?: number;
  value?: number;
  curve?: 'stepped' | [number, number, number, number];
}

export interface Spine42TranslateKey {
  time?: number;
  x?: number;
  y?: number;
  curve?: 'stepped' | number[];
}

export interface Spine42ScaleKey {
  time?: number;
  x?: number;
  y?: number;
  curve?: 'stepped' | number[];
}

export interface Spine42BoneTimeline {
  rotate?: Spine42RotateKey[];
  translate?: Spine42TranslateKey[];
  scale?: Spine42ScaleKey[];
}

export interface Spine42Animation {
  bones?: Record<string, Spine42BoneTimeline>;
}

export interface Spine42SkeletonJSON {
  skeleton: {
    hash: string;
    spine: string;
    x: number;
    y: number;
    width: number;
    height: number;
    images: string;
    audio: string;
  };
  bones: Spine42Bone[];
  slots: Spine42Slot[];
  skins: Spine42Skin[];
  animations: Record<string, Spine42Animation>;
}

export interface GenerateTextToSpineRequest {
  prompt: string;
  name?: string;
  category: AssetCategory;
  style: ArtStyle;
  animations?: string[];
  /** 'parts' generates each part separately (cleaner rigging); 'sheet' generates 1 full image & segments it (faster/cheaper) */
  generationMode?: 'parts' | 'sheet';
  providerConfig: ProviderConfig;
}

export interface GenerateImageToSpineRequest {
  imageBuffer: Buffer;
  name?: string;
  category: AssetCategory;
  animations?: string[];
  removeBackground?: boolean;
  providerConfig: ProviderConfig;
}

export interface ProgressEvent {
  step: string;
  progress: number; // 0..100
  message: string;
}

export interface GeneratedSpineAsset {
  id: string;
  name: string;
  category: AssetCategory;
  style: ArtStyle;
  provider: AIProviderName;
  createdAt: string;
  rigPlan: RigPlan;
  skeletonJson: Spine42SkeletonJSON;
  atlasText: string;
  atlasPng: Buffer;
  parts: PartImage[];
  outputDir?: string;
  zipPath?: string;
}
