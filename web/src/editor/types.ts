export type EditorMode = 'setup' | 'animate';

export type TransformTool =
  | 'pose'
  | 'rotate'
  | 'translate'
  | 'scale'
  | 'shear'
  | 'create'
  | 'weights'
  | 'mesh';

export type CoordinateSpace = 'local' | 'parent' | 'world';

export type BottomViewTab =
  | 'dopesheet'
  | 'graph'
  | 'weights'
  | 'meshes'
  | 'audio'
  | 'preview'
  | 'ghosting'
  | 'skins'
  | 'metrics';

export interface SpineBone {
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
}

export interface SpineSlot {
  name: string;
  bone: string;
  attachment?: string;
  color?: string;
  dark?: string;
  blend?: 'normal' | 'additive' | 'multiply' | 'screen';
}

export type AttachmentType =
  | 'region'
  | 'mesh'
  | 'linkedmesh'
  | 'boundingbox'
  | 'path'
  | 'clipping'
  | 'point';

export interface SpineSequence {
  count: number;
  start?: number;
  digits?: number;
  setup?: number;
}

export interface SpineAttachment {
  type?: AttachmentType;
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
  sequence?: SpineSequence;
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

export interface SpineSkin {
  name: string;
  bones?: string[];
  ik?: string[];
  transform?: string[];
  path?: string[];
  physics?: string[];
  attachments: Record<string, Record<string, SpineAttachment>>;
}

export interface SpineIkConstraint {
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

export interface SpineTransformConstraint {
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

export interface SpinePathConstraint {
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

export interface SpinePhysicsConstraint {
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
}

export interface SpineEventData {
  int?: number;
  float?: number;
  string?: string;
  audio?: string;
  volume?: number;
  balance?: number;
}

export type CurveValue = 'stepped' | number[];

export interface SpineBoneTimeline {
  rotate?: Array<{ time?: number; value?: number; curve?: CurveValue }>;
  translate?: Array<{ time?: number; x?: number; y?: number; curve?: CurveValue }>;
  scale?: Array<{ time?: number; x?: number; y?: number; curve?: CurveValue }>;
  shear?: Array<{ time?: number; x?: number; y?: number; curve?: CurveValue }>;
}

export interface SpineSlotTimeline {
  attachment?: Array<{ time?: number; name?: string | null }>;
  rgba?: Array<{ time?: number; color: string; curve?: CurveValue }>;
  rgba2?: Array<{ time?: number; light: string; dark: string; curve?: CurveValue }>;
}

export interface SpineAnimation {
  bones?: Record<string, SpineBoneTimeline>;
  slots?: Record<string, SpineSlotTimeline>;
  ik?: Record<string, Array<{ time?: number; mix?: number; softness?: number; bendPositive?: boolean; compress?: boolean; stretch?: boolean; curve?: CurveValue }>>;
  transform?: Record<string, Array<{ time?: number; mixRotate?: number; mixX?: number; mixY?: number; mixScaleX?: number; mixScaleY?: number; mixShearY?: number; curve?: CurveValue }>>;
  path?: Record<string, Record<string, Array<Record<string, any>>>>;
  physics?: Record<string, Record<string, Array<Record<string, any>>>>;
  attachments?: Record<
    string,
    Record<
      string,
      Record<
        string,
        {
          deform?: Array<{ time?: number; offset?: number; vertices?: number[]; curve?: CurveValue }>;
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

export interface SpineSkeletonData {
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
  bones: SpineBone[];
  slots: SpineSlot[];
  ik?: SpineIkConstraint[];
  transform?: SpineTransformConstraint[];
  path?: SpinePathConstraint[];
  physics?: SpinePhysicsConstraint[];
  skins: SpineSkin[];
  events?: Record<string, SpineEventData>;
  animations: Record<string, SpineAnimation>;
}

export type SelectionTarget =
  | { type: 'bone'; name: string }
  | { type: 'slot'; name: string }
  | { type: 'attachment'; skin: string; slot: string; name: string }
  | { type: 'ik'; name: string }
  | { type: 'transform'; name: string }
  | { type: 'path'; name: string }
  | { type: 'physics'; name: string }
  | { type: 'event'; name: string }
  | { type: 'skin'; name: string }
  | { type: 'animation'; name: string }
  | null;

export interface GhostingConfig {
  enabled: boolean;
  beforeFrames: number;
  afterFrames: number;
  stepFrames: number;
  opacity: number;
  beforeColor: string;
  afterColor: string;
  showBones: boolean;
  showImages: boolean;
}

export interface PreviewTrack {
  trackIndex: number;
  animation: string;
  loop: boolean;
  alpha: number;
  speed: number;
}

export interface MeshEditConfig {
  mode: 'modify' | 'create' | 'delete';
  showHull: boolean;
  showEdges: boolean;
  showVertices: boolean;
  showWeights: boolean;
  deform: boolean;
}

export interface WeightsConfig {
  mode: 'direct' | 'add' | 'remove' | 'smooth' | 'replace';
  strength: number;
  radius: number;
  selectedBoneIndex: number;
  selectedVertices: number[];
  overlayPie: boolean;
}

export interface VisibilityOptions {
  bones: boolean;
  images: boolean;
  boneNames: boolean;
  constraints: boolean;
  paths: boolean;
  boundingBoxes: boolean;
  clipping: boolean;
  grid: boolean;
  axes: boolean;
  rulers: boolean;
}

export interface SelectabilityOptions {
  bones: boolean;
  images: boolean;
  others: boolean;
}

export interface CompensationOptions {
  images: boolean;
  bones: boolean;
}

export interface SelectedKeyframe {
  category: 'bone' | 'slot' | 'ik' | 'transform' | 'path' | 'physics' | 'event' | 'drawOrder' | 'deform';
  targetName: string;
  property: string; // e.g. 'rotate' | 'translate' | 'scale' | 'shear' | 'attachment' | 'rgba' | 'deform' | 'mix'
  time: number;
}

export const SPINE_BONE_PALETTE = [
  '#e06c75',
  '#98c379',
  '#e5c07b',
  '#61afef',
  '#c678dd',
  '#56b6c2',
  '#d19a66',
  '#f07178',
  '#82aaff',
  '#c3e88d',
];
