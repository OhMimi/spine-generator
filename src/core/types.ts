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
  transform?: 'normal' | 'onlyTranslation' | 'noRotationOrReflection' | 'noScale' | 'noScaleOrReflection';
  inherit?: 'normal' | 'onlyTranslation' | 'noRotationOrReflection' | 'noScale' | 'noScaleOrReflection';
  skin?: boolean;
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  shearX?: number;
  shearY?: number;
  color?: string;
  icon?: string;
}

export interface Spine42Slot {
  name: string;
  bone: string;
  attachment?: string;
  color?: string;
  dark?: string;
  blend?: 'normal' | 'additive' | 'multiply' | 'screen';
}

export interface Spine42Sequence {
  count: number;
  start?: number;
  digits?: number;
  setup?: number;
}

export interface Spine42Attachment {
  type?: 'region' | 'mesh' | 'linkedmesh' | 'boundingbox' | 'path' | 'clipping' | 'point';
  name?: string;
  path?: string;
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  width?: number;
  height?: number;
  color?: string;
  sequence?: Spine42Sequence;
  // Mesh / LinkedMesh
  uvs?: number[];
  triangles?: number[];
  vertices?: number[];
  hull?: number;
  edges?: number[];
  skin?: string;
  parent?: string;
  timelines?: boolean;
  // Path / BoundingBox / Clipping
  vertexCount?: number;
  closed?: boolean;
  constantSpeed?: boolean;
  lengths?: number[];
  end?: string;
}

export interface Spine42Skin {
  name: string;
  bones?: string[];
  ik?: string[];
  transform?: string[];
  path?: string[];
  physics?: string[];
  attachments: Record<string, Record<string, Spine42Attachment>>;
}

export interface Spine42IkConstraint {
  name: string;
  order?: number;
  skin?: boolean;
  bones: string[];
  target: string;
  mix?: number;
  softness?: number;
  bendPositive?: boolean;
  compress?: boolean;
  stretch?: boolean;
  uniform?: boolean;
}

export interface Spine42TransformConstraint {
  name: string;
  order?: number;
  skin?: boolean;
  bones: string[];
  target: string;
  rotation?: number;
  x?: number;
  y?: number;
  scaleX?: number;
  scaleY?: number;
  shearY?: number;
  mixRotate?: number;
  mixX?: number;
  mixY?: number;
  mixScaleX?: number;
  mixScaleY?: number;
  mixShearY?: number;
  local?: boolean;
  relative?: boolean;
}

export interface Spine42PathConstraint {
  name: string;
  order?: number;
  skin?: boolean;
  bones: string[];
  target: string;
  positionMode?: 'fixed' | 'percent';
  spacingMode?: 'length' | 'fixed' | 'percent' | 'proportional';
  rotateMode?: 'tangent' | 'chain' | 'chainScale';
  rotation?: number;
  position?: number;
  spacing?: number;
  mixRotate?: number;
  mixX?: number;
  mixY?: number;
}

export interface Spine42PhysicsConstraint {
  name: string;
  order?: number;
  skin?: boolean;
  bone: string;
  x?: number;
  y?: number;
  rotate?: number;
  scaleX?: number;
  shearX?: number;
  limit?: number;
  fps?: number;
  inertia?: number;
  strength?: number;
  damping?: number;
  mass?: number;
  wind?: number;
  gravity?: number;
  mix?: number;
  inertiaGlobal?: boolean;
  strengthGlobal?: boolean;
  dampingGlobal?: boolean;
  massGlobal?: boolean;
  windGlobal?: boolean;
  gravityGlobal?: boolean;
  mixGlobal?: boolean;
}

export interface Spine42EventData {
  int?: number;
  float?: number;
  string?: string;
  audio?: string;
  volume?: number;
  balance?: number;
}

export interface Spine42RotateKey {
  time?: number;
  value?: number;
  curve?: 'stepped' | number[];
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

export interface Spine42ShearKey {
  time?: number;
  x?: number;
  y?: number;
  curve?: 'stepped' | number[];
}

export interface Spine42BoneTimeline {
  rotate?: Spine42RotateKey[];
  translate?: Spine42TranslateKey[];
  translatex?: Spine42RotateKey[];
  translatey?: Spine42RotateKey[];
  scale?: Spine42ScaleKey[];
  scalex?: Spine42RotateKey[];
  scaley?: Spine42RotateKey[];
  shear?: Spine42ShearKey[];
  shearx?: Spine42RotateKey[];
  sheary?: Spine42RotateKey[];
}

export interface Spine42SlotTimeline {
  attachment?: Array<{ time?: number; name?: string | null }>;
  rgba?: Array<{ time?: number; color: string; curve?: 'stepped' | number[] }>;
  rgb?: Array<{ time?: number; color: string; curve?: 'stepped' | number[] }>;
  alpha?: Array<{ time?: number; value: number; curve?: 'stepped' | number[] }>;
  rgba2?: Array<{ time?: number; light: string; dark: string; curve?: 'stepped' | number[] }>;
  rgb2?: Array<{ time?: number; light: string; dark: string; curve?: 'stepped' | number[] }>;
}

export interface Spine42Animation {
  bones?: Record<string, Spine42BoneTimeline>;
  slots?: Record<string, Spine42SlotTimeline>;
  ik?: Record<string, Array<{ time?: number; mix?: number; softness?: number; bendPositive?: boolean; compress?: boolean; stretch?: boolean; curve?: 'stepped' | number[] }>>;
  transform?: Record<string, Array<{ time?: number; mixRotate?: number; mixX?: number; mixY?: number; mixScaleX?: number; mixScaleY?: number; mixShearY?: number; curve?: 'stepped' | number[] }>>;
  path?: Record<string, Record<string, Array<Record<string, any>>>>;
  physics?: Record<string, Record<string, Array<Record<string, any>>>>;
  attachments?: Record<
    string,
    Record<
      string,
      Record<
        string,
        {
          deform?: Array<{ time?: number; offset?: number; vertices?: number[]; curve?: 'stepped' | number[] }>;
          sequence?: Array<{
            time?: number;
            mode?: 'hold' | 'once' | 'loop' | 'pingpong' | 'onceReverse' | 'loopReverse' | 'pingpongReverse';
            index?: number;
            delay?: number;
          }>;
        }
      >
    >
  >;
  drawOrder?: Array<{ time?: number; offsets?: Array<{ slot: string; offset: number }> }>;
  events?: Array<{ time?: number; name: string; int?: number; float?: number; string?: string; volume?: number; balance?: number }>;
}

export interface Spine42SkeletonJSON {
  skeleton: {
    hash: string;
    spine: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fps?: number;
    images: string;
    audio: string;
  };
  bones: Spine42Bone[];
  slots: Spine42Slot[];
  ik?: Spine42IkConstraint[];
  transform?: Spine42TransformConstraint[];
  path?: Spine42PathConstraint[];
  physics?: Spine42PhysicsConstraint[];
  skins: Spine42Skin[];
  events?: Record<string, Spine42EventData>;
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
