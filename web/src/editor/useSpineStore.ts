import { useCallback, useRef, useState } from 'react';
import {
  AttachmentType,
  BottomViewTab,
  CompensationOptions,
  CoordinateSpace,
  CurveValue,
  EditorMode,
  GhostingConfig,
  MeshEditConfig,
  PreviewTrack,
  SelectabilityOptions,
  SelectedKeyframe,
  SelectionTarget,
  SpineAttachment,
  SpineBone,
  SpineEventData,
  SpineIkConstraint,
  SpinePathConstraint,
  SpinePhysicsConstraint,
  SpineSkeletonData,
  SpineSlot,
  SpineTransformConstraint,
  TransformTool,
  VisibilityOptions,
  WeightsConfig,
} from './types';
import {
  computeAutoWeights,
  computeBoneWorldTransforms,
  convertRegionToMesh,
  createEmptySkeleton,
  decodeMeshVertices,
  delaunayTriangulate,
  encodeMeshVertices,
  getMeshBoundBoneIndices,
  isMeshWeighted,
  round2,
} from './spineMath';

const MAX_UNDO = 60;

function cloneData<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

function uniqueName(base: string, existing: string[]): string {
  if (!existing.includes(base)) return base;
  let i = 2;
  while (existing.includes(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}

export function useSpineStore() {
  const [skeletonData, setSkeletonData] = useState<SpineSkeletonData>(() => createEmptySkeleton());
  const [revision, setRevision] = useState<number>(1);
  const [dirty, setDirty] = useState<boolean>(false);

  const undoStackRef = useRef<SpineSkeletonData[]>([]);
  const redoStackRef = useRef<SpineSkeletonData[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  // Core Spine Pro modes & tools
  const [mode, setMode] = useState<EditorMode>('setup');
  const [tool, setTool] = useState<TransformTool>('rotate');
  const [coordSpace, setCoordSpace] = useState<CoordinateSpace>('local');
  const [autoKey, setAutoKey] = useState<boolean>(true);
  const [compensation, setCompensation] = useState<CompensationOptions>({
    images: false,
    bones: false,
  });
  const [visibility, setVisibility] = useState<VisibilityOptions>({
    bones: true,
    images: true,
    boneNames: false,
    constraints: true,
    paths: true,
    boundingBoxes: true,
    clipping: true,
    grid: true,
    axes: true,
    rulers: true,
  });
  const [selectability, setSelectability] = useState<SelectabilityOptions>({
    bones: true,
    images: true,
    others: true,
  });

  // Selection & Tree node visibility/lock
  const [selection, setSelection] = useState<SelectionTarget>({ type: 'bone', name: 'root' });
  const [hiddenNodes, setHiddenNodes] = useState<Set<string>>(() => new Set());
  const [lockedNodes, setLockedNodes] = useState<Set<string>>(() => new Set());

  // Skins & Animations
  const [activeSkin, setActiveSkin] = useState<string>('default');
  const [pinnedSkins, setPinnedSkins] = useState<string[]>(['default']);
  const [activeAnimation, setActiveAnimation] = useState<string>('animation');

  // Playback & Timeline
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [playDirection, setPlayDirection] = useState<1 | -1>(1);
  const [loop, setLoop] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1.0);
  const [fps, setFps] = useState<number>(30);
  const [selectedKeys, setSelectedKeys] = useState<SelectedKeyframe[]>([]);
  const [copiedKeys, setCopiedKeys] = useState<any[]>([]);

  // Bottom dock & specialized Pro views
  const [bottomTab, setBottomTab] = useState<BottomViewTab>('dopesheet');
  const [ghosting, setGhosting] = useState<GhostingConfig>({
    enabled: false,
    beforeFrames: 3,
    afterFrames: 2,
    stepFrames: 2,
    opacity: 0.35,
    beforeColor: '#38bdf8',
    afterColor: '#f472b6',
    showBones: true,
    showImages: false,
  });
  const [previewTracks, setPreviewTracks] = useState<PreviewTrack[]>([
    { trackIndex: 0, animation: '', loop: true, alpha: 1, speed: 1 },
    { trackIndex: 1, animation: '', loop: true, alpha: 0.8, speed: 1 },
    { trackIndex: 2, animation: '', loop: false, alpha: 1, speed: 1 },
  ]);
  const [meshEdit, setMeshEdit] = useState<MeshEditConfig>({
    mode: 'modify',
    showHull: true,
    showEdges: true,
    showVertices: true,
    showWeights: true,
    deform: false,
  });
  const [weightsConfig, setWeightsConfig] = useState<WeightsConfig>({
    mode: 'direct',
    strength: 0.5,
    radius: 32,
    selectedBoneIndex: 0,
    selectedVertices: [],
    overlayPie: true,
  });

  // Load new skeleton data from server or file
  const loadSkeleton = useCallback((raw: SpineSkeletonData) => {
    const normalized: SpineSkeletonData = {
      ...raw,
      bones: raw.bones || [{ name: 'root' }],
      slots: raw.slots || [],
      ik: raw.ik || [],
      transform: raw.transform || [],
      path: raw.path || [],
      physics: raw.physics || [],
      skins: raw.skins && raw.skins.length > 0 ? raw.skins : [{ name: 'default', attachments: {} }],
      events: raw.events || {},
      animations:
        raw.animations && Object.keys(raw.animations).length > 0
          ? raw.animations
          : { idle: { bones: {} } },
    };

    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
    setSkeletonData(normalized);
    setRevision((r) => r + 1);
    setDirty(false);
    setSelection({ type: 'bone', name: normalized.bones[0]?.name || 'root' });
    const firstAnim = Object.keys(normalized.animations)[0] || '';
    setActiveAnimation(firstAnim);
    setActiveSkin(normalized.skins[0]?.name || 'default');
    setPinnedSkins([normalized.skins[0]?.name || 'default']);
    setCurrentTime(0);
    setFps(normalized.skeleton?.fps || 30);
    setPreviewTracks([
      { trackIndex: 0, animation: firstAnim, loop: true, alpha: 1, speed: 1 },
      { trackIndex: 1, animation: '', loop: true, alpha: 0.8, speed: 1 },
      { trackIndex: 2, animation: '', loop: false, alpha: 1, speed: 1 },
    ]);
  }, []);

  const pushSnapshot = useCallback((current: SpineSkeletonData) => {
    undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO - 1)), cloneData(current)];
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
  }, []);

  const commitSkeleton = useCallback(
    (mutator: (draft: SpineSkeletonData) => void) => {
      setSkeletonData((prev) => {
        pushSnapshot(prev);
        const draft = cloneData(prev);
        mutator(draft);
        return draft;
      });
      setRevision((r) => r + 1);
      setDirty(true);
    },
    [pushSnapshot]
  );

  // Used during continuous mouse drag (call snapshotBeforeDrag() on pointerdown)
  const snapshotBeforeDrag = useCallback(() => {
    setSkeletonData((prev) => {
      pushSnapshot(prev);
      return prev;
    });
  }, [pushSnapshot]);

  const updateSkeletonTransient = useCallback((mutator: (draft: SpineSkeletonData) => void) => {
    setSkeletonData((prev) => {
      const draft = cloneData(prev);
      mutator(draft);
      return draft;
    });
    setRevision((r) => r + 1);
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    setSkeletonData((current) => {
      const prev = undoStackRef.current.pop()!;
      redoStackRef.current.push(cloneData(current));
      setUndoCount(undoStackRef.current.length);
      setRedoCount(redoStackRef.current.length);
      return prev;
    });
    setRevision((r) => r + 1);
    setDirty(true);
  }, []);

  const redo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    setSkeletonData((current) => {
      const next = redoStackRef.current.pop()!;
      undoStackRef.current.push(cloneData(current));
      setUndoCount(undoStackRef.current.length);
      setRedoCount(redoStackRef.current.length);
      return next;
    });
    setRevision((r) => r + 1);
    setDirty(true);
  }, []);

  // --- Keyframe helpers ---
  const upsertBoneKey = useCallback(
    (
      draft: SpineSkeletonData,
      animName: string,
      boneName: string,
      prop: 'rotate' | 'translate' | 'scale' | 'shear',
      time: number,
      payload: Record<string, any>
    ) => {
      if (!animName || !draft.animations[animName]) return;
      const anim = draft.animations[animName];
      if (!anim.bones) anim.bones = {};
      if (!anim.bones[boneName]) anim.bones[boneName] = {};
      const tl = anim.bones[boneName];
      if (!tl[prop]) tl[prop] = [];
      const arr = tl[prop] as Array<Record<string, any>>;
      const snappedTime = Math.round(time * 1000) / 1000;
      const existing = arr.find((k) => Math.abs((k.time ?? 0) - snappedTime) < 0.005);
      if (existing) {
        Object.assign(existing, payload, { time: snappedTime });
      } else {
        arr.push({ time: snappedTime, ...payload });
        arr.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
      }
    },
    []
  );

  // --- Bones CRUD ---
  const addBone = useCallback(
    (parentName?: string, coords?: { x: number; y: number; length: number; rotation: number }) => {
      let createdName = '';
      commitSkeleton((draft) => {
        const parent = parentName || draft.bones[0]?.name || 'root';
        createdName = uniqueName('bone', draft.bones.map((b) => b.name));
        draft.bones.push({
          name: createdName,
          parent,
          x: round2(coords?.x ?? 0),
          y: round2(coords?.y ?? 20),
          length: round2(coords?.length ?? 40),
          rotation: round2(coords?.rotation ?? 0),
        });
      });
      if (createdName) setSelection({ type: 'bone', name: createdName });
    },
    [commitSkeleton]
  );

  const updateBone = useCallback(
    (boneName: string, patch: Partial<SpineBone>, transient = false) => {
      const fn = (draft: SpineSkeletonData) => {
        const bone = draft.bones.find((b) => b.name === boneName);
        if (!bone) return;

        // If renaming bone, update references across skeleton
        if (patch.name && patch.name !== boneName) {
          const newName = patch.name.trim();
          if (!newName || draft.bones.some((b) => b.name === newName)) return;
          bone.name = newName;
          draft.bones.forEach((b) => {
            if (b.parent === boneName) b.parent = newName;
          });
          draft.slots.forEach((s) => {
            if (s.bone === boneName) s.bone = newName;
          });
          draft.ik?.forEach((c) => {
            c.bones = c.bones.map((n) => (n === boneName ? newName : n));
            if (c.target === boneName) c.target = newName;
          });
          draft.transform?.forEach((c) => {
            c.bones = c.bones.map((n) => (n === boneName ? newName : n));
            if (c.target === boneName) c.target = newName;
          });
          draft.path?.forEach((c) => {
            c.bones = c.bones.map((n) => (n === boneName ? newName : n));
          });
          draft.physics?.forEach((c) => {
            if (c.bone === boneName) c.bone = newName;
          });
          Object.values(draft.animations).forEach((anim) => {
            if (anim.bones && anim.bones[boneName]) {
              anim.bones[newName] = anim.bones[boneName];
              delete anim.bones[boneName];
            }
          });
          setSelection({ type: 'bone', name: newName });
          return;
        }

        if (mode === 'setup') {
          Object.assign(bone, patch);
        } else {
          // In Animate mode, writing transform properties keys the delta relative to setup pose!
          if (patch.rotation !== undefined && activeAnimation) {
            const delta = round2(patch.rotation - (bone.rotation ?? 0));
            upsertBoneKey(draft, activeAnimation, boneName, 'rotate', currentTime, { value: delta });
          }
          if ((patch.x !== undefined || patch.y !== undefined) && activeAnimation) {
            const dx = round2((patch.x ?? bone.x ?? 0) - (bone.x ?? 0));
            const dy = round2((patch.y ?? bone.y ?? 0) - (bone.y ?? 0));
            upsertBoneKey(draft, activeAnimation, boneName, 'translate', currentTime, { x: dx, y: dy });
          }
          if ((patch.scaleX !== undefined || patch.scaleY !== undefined) && activeAnimation) {
            const baseSx = bone.scaleX ?? 1;
            const baseSy = bone.scaleY ?? 1;
            const sx = round2((patch.scaleX ?? baseSx) / (baseSx || 1));
            const sy = round2((patch.scaleY ?? baseSy) / (baseSy || 1));
            upsertBoneKey(draft, activeAnimation, boneName, 'scale', currentTime, { x: sx, y: sy });
          }
          if ((patch.shearX !== undefined || patch.shearY !== undefined) && activeAnimation) {
            const dx = round2((patch.shearX ?? bone.shearX ?? 0) - (bone.shearX ?? 0));
            const dy = round2((patch.shearY ?? bone.shearY ?? 0) - (bone.shearY ?? 0));
            upsertBoneKey(draft, activeAnimation, boneName, 'shear', currentTime, { x: dx, y: dy });
          }
          // Non-animated metadata still applies to bone
          if (patch.color !== undefined) bone.color = patch.color;
          if (patch.length !== undefined) bone.length = patch.length;
          if (patch.inherit !== undefined) bone.inherit = patch.inherit;
          if (patch.skin !== undefined) bone.skin = patch.skin;
        }
      };

      if (transient) updateSkeletonTransient(fn);
      else commitSkeleton(fn);
    },
    [mode, activeAnimation, currentTime, commitSkeleton, updateSkeletonTransient, upsertBoneKey]
  );

  const deleteBone = useCallback(
    (boneName: string) => {
      if (boneName === 'root') return;
      commitSkeleton((draft) => {
        const bone = draft.bones.find((b) => b.name === boneName);
        const parent = bone?.parent || 'root';
        draft.bones = draft.bones.filter((b) => b.name !== boneName);
        draft.bones.forEach((b) => {
          if (b.parent === boneName) b.parent = parent;
        });
        draft.slots.forEach((s) => {
          if (s.bone === boneName) s.bone = parent;
        });
      });
      setSelection({ type: 'bone', name: 'root' });
    },
    [commitSkeleton]
  );

  // --- Slots CRUD ---
  const addSlot = useCallback(
    (boneName?: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        const bone = boneName || draft.bones[0]?.name || 'root';
        createdName = uniqueName('slot', draft.slots.map((s) => s.name));
        draft.slots.push({ name: createdName, bone });
      });
      if (createdName) setSelection({ type: 'slot', name: createdName });
    },
    [commitSkeleton]
  );

  const updateSlot = useCallback(
    (slotName: string, patch: Partial<SpineSlot>) => {
      commitSkeleton((draft) => {
        const slot = draft.slots.find((s) => s.name === slotName);
        if (!slot) return;
        if (mode === 'animate' && activeAnimation && autoKey) {
          const anim = draft.animations[activeAnimation];
          if (anim) {
            if (!anim.slots) anim.slots = {};
            if (!anim.slots[slotName]) anim.slots[slotName] = {};
            if (patch.attachment !== undefined) {
              const arr = (anim.slots[slotName].attachment = anim.slots[slotName].attachment || []);
              const t = Math.round(currentTime * 1000) / 1000;
              const existing = arr.find((k) => Math.abs((k.time ?? 0) - t) < 0.005);
              if (existing) existing.name = patch.attachment || null;
              else {
                arr.push({ time: t, name: patch.attachment || null });
                arr.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
              }
            }
            if (patch.color !== undefined) {
              const arr = (anim.slots[slotName].rgba = anim.slots[slotName].rgba || []);
              const t = Math.round(currentTime * 1000) / 1000;
              const existing = arr.find((k) => Math.abs((k.time ?? 0) - t) < 0.005);
              if (existing) existing.color = patch.color;
              else {
                arr.push({ time: t, color: patch.color });
                arr.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
              }
            }
          }
        }
        Object.assign(slot, patch);
      });
    },
    [mode, activeAnimation, autoKey, currentTime, commitSkeleton]
  );

  const reorderSlot = useCallback(
    (slotName: string, direction: -1 | 1) => {
      commitSkeleton((draft) => {
        const idx = draft.slots.findIndex((s) => s.name === slotName);
        if (idx < 0) return;
        const targetIdx = idx + direction;
        if (targetIdx < 0 || targetIdx >= draft.slots.length) return;
        const [item] = draft.slots.splice(idx, 1);
        draft.slots.splice(targetIdx, 0, item);
      });
    },
    [commitSkeleton]
  );

  // --- Attachments CRUD & Mesh/Weights Pro Tools ---
  const addAttachment = useCallback(
    (slotName: string, type: AttachmentType, imageName?: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        const skin = draft.skins.find((s) => s.name === activeSkin) || draft.skins[0];
        if (!skin) return;
        if (!skin.attachments[slotName]) skin.attachments[slotName] = {};
        const existingNames = Object.keys(skin.attachments[slotName]);
        createdName = imageName
          ? uniqueName(imageName, existingNames)
          : uniqueName(type, existingNames);

        let att: SpineAttachment;
        if (type === 'region') {
          att = { type: 'region', path: imageName || createdName, x: 0, y: 0, width: 100, height: 100 };
        } else if (type === 'mesh') {
          att = convertRegionToMesh(
            { type: 'region', path: imageName || createdName, width: 100, height: 100 },
            3,
            3
          );
        } else if (type === 'path') {
          // Spine 4.2 Cubic Bezier path: 3 points * 3 (handleIn, vertex, handleOut) * 2 coords = 18 numbers
          att = {
            type: 'path',
            closed: false,
            constantSpeed: true,
            vertexCount: 9,
            lengths: [100, 200],
            vertices: [-80, 0, -60, 0, -30, 30, -20, 60, 0, 60, 20, 60, 40, 30, 60, 0, 80, 0],
          };
        } else if (type === 'boundingbox') {
          att = {
            type: 'boundingbox',
            vertexCount: 4,
            vertices: [-40, -40, 40, -40, 40, 40, -40, 40],
          };
        } else if (type === 'clipping') {
          att = {
            type: 'clipping',
            vertexCount: 4,
            vertices: [-60, -60, 60, -60, 60, 60, -60, 60],
          };
        } else if (type === 'point') {
          att = { type: 'point', x: 0, y: 0, rotation: 0, color: 'f1f100ff' };
        } else {
          att = { type: 'region', width: 64, height: 64 };
        }

        skin.attachments[slotName][createdName] = att;
        const slot = draft.slots.find((s) => s.name === slotName);
        if (slot) slot.attachment = createdName;
      });
      if (createdName) {
        setSelection({ type: 'attachment', skin: activeSkin, slot: slotName, name: createdName });
      }
    },
    [activeSkin, commitSkeleton]
  );

  const updateAttachment = useCallback(
    (
      skinName: string,
      slotName: string,
      attName: string,
      patch: Partial<SpineAttachment>,
      transient = false
    ) => {
      const fn = (draft: SpineSkeletonData) => {
        const skin = draft.skins.find((s) => s.name === skinName);
        const att = skin?.attachments?.[slotName]?.[attName];
        if (!att) return;
        Object.assign(att, patch);
      };
      if (transient) updateSkeletonTransient(fn);
      else commitSkeleton(fn);
    },
    [commitSkeleton, updateSkeletonTransient]
  );

  const convertAttachmentToMesh = useCallback(
    (skinName: string, slotName: string, attName: string, cols = 3, rows = 3) => {
      commitSkeleton((draft) => {
        const skin = draft.skins.find((s) => s.name === skinName);
        const att = skin?.attachments?.[slotName]?.[attName];
        if (!att) return;
        skin.attachments[slotName][attName] = convertRegionToMesh(att, cols, rows);
      });
    },
    [commitSkeleton]
  );

  const triangulateSelectedMesh = useCallback(
    (skinName: string, slotName: string, attName: string) => {
      commitSkeleton((draft) => {
        const skin = draft.skins.find((s) => s.name === skinName);
        const att = skin?.attachments?.[slotName]?.[attName];
        if (!att || att.type !== 'mesh') return;
        const slot = draft.slots.find((s) => s.name === slotName);
        if (!slot) return;
        const boneWorld = computeBoneWorldTransforms(draft.bones);
        const decoded = decodeMeshVertices(att, slot.bone, draft.bones, boneWorld);
        const pts = decoded.map((v) => ({ x: v.worldX, y: v.worldY }));
        const tris = delaunayTriangulate(pts);
        if (tris.length >= 3) {
          att.triangles = tris;
        }
      });
    },
    [commitSkeleton]
  );

  const applyAutoWeights = useCallback(
    (skinName: string, slotName: string, attName: string, boneIndices: number[]) => {
      commitSkeleton((draft) => {
        const skin = draft.skins.find((s) => s.name === skinName);
        const att = skin?.attachments?.[slotName]?.[attName];
        if (!att || att.type !== 'mesh') return;
        const slot = draft.slots.find((s) => s.name === slotName);
        if (!slot) return;
        const boneWorld = computeBoneWorldTransforms(draft.bones);
        att.vertices = computeAutoWeights(att, boneIndices, slot.bone, draft.bones, boneWorld);
      });
    },
    [commitSkeleton]
  );

  const smoothOrPruneWeights = useCallback(
    (skinName: string, slotName: string, attName: string, action: 'smooth' | 'prune' | 'normalize') => {
      commitSkeleton((draft) => {
        const skin = draft.skins.find((s) => s.name === skinName);
        const att = skin?.attachments?.[slotName]?.[attName];
        if (!att || att.type !== 'mesh' || !isMeshWeighted(att)) return;
        const slot = draft.slots.find((s) => s.name === slotName);
        if (!slot) return;
        const boneWorld = computeBoneWorldTransforms(draft.bones);
        const decoded = decodeMeshVertices(att, slot.bone, draft.bones, boneWorld);

        if (action === 'prune') {
          for (const v of decoded) {
            if (v.weights.length > 1) {
              v.weights = v.weights.filter((w) => w.weight >= 0.05);
            }
            const sum = v.weights.reduce((a, b) => a + b.weight, 0) || 1;
            v.weights.forEach((w) => (w.weight /= sum));
          }
        } else if (action === 'normalize') {
          for (const v of decoded) {
            const sum = v.weights.reduce((a, b) => a + b.weight, 0) || 1;
            v.weights.forEach((w) => (w.weight /= sum));
          }
        } else if (action === 'smooth') {
          // Average weights with adjacent vertices via triangles
          const neighbors = new Map<number, Set<number>>();
          const tris = att.triangles || [];
          for (let i = 0; i < tris.length; i += 3) {
            const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
            for (const [u, v] of [[a, b], [b, c], [c, a]]) {
              if (!neighbors.has(u)) neighbors.set(u, new Set());
              if (!neighbors.has(v)) neighbors.set(v, new Set());
              neighbors.get(u)!.add(v);
              neighbors.get(v)!.add(u);
            }
          }
          const boneIndices = getMeshBoundBoneIndices(att);
          const nextWeights = decoded.map((v, idx) => {
            const nbs = Array.from(neighbors.get(idx) || []);
            if (nbs.length === 0) return v.weights;
            const acc = new Map<number, number>();
            for (const bi of boneIndices) {
              const selfW = v.weights.find((w) => w.boneIndex === bi)?.weight ?? 0;
              let nbSum = 0;
              for (const nIdx of nbs) {
                nbSum += decoded[nIdx].weights.find((w) => w.boneIndex === bi)?.weight ?? 0;
              }
              const blended = selfW * 0.6 + (nbSum / nbs.length) * 0.4;
              if (blended > 0.01) acc.set(bi, blended);
            }
            const sum = Array.from(acc.values()).reduce((a, b) => a + b, 0) || 1;
            return Array.from(acc.entries()).map(([boneIndex, rawW]) => {
              const existing = v.weights.find((w) => w.boneIndex === boneIndex);
              if (existing) return { ...existing, weight: rawW / sum };
              const bt = boneWorld.get(draft.bones[boneIndex]?.name || '');
              const dx = v.worldX - (bt?.worldX || 0);
              const dy = v.worldY - (bt?.worldY || 0);
              return { boneIndex, x: dx, y: dy, weight: rawW / sum };
            });
          });
          decoded.forEach((v, idx) => (v.weights = nextWeights[idx]));
        }

        att.vertices = encodeMeshVertices(decoded, true, slot.bone, boneWorld);
      });
    },
    [commitSkeleton]
  );

  // --- Constraints CRUD (IK, Transform, Path, Physics) ---
  const addIkConstraint = useCallback(
    (boneNames: string[], targetName: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        if (!draft.ik) draft.ik = [];
        createdName = uniqueName('ik', draft.ik.map((c) => c.name));
        draft.ik.push({
          name: createdName,
          order: draft.ik.length,
          bones: boneNames,
          target: targetName,
          mix: 1,
          softness: 0,
          bendPositive: true,
          compress: false,
          stretch: false,
          uniform: false,
        });
      });
      if (createdName) setSelection({ type: 'ik', name: createdName });
    },
    [commitSkeleton]
  );

  const updateIkConstraint = useCallback(
    (name: string, patch: Partial<SpineIkConstraint>) => {
      commitSkeleton((draft) => {
        const c = draft.ik?.find((x) => x.name === name);
        if (c) Object.assign(c, patch);
      });
    },
    [commitSkeleton]
  );

  const addTransformConstraint = useCallback(
    (boneNames: string[], targetName: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        if (!draft.transform) draft.transform = [];
        createdName = uniqueName('transform', draft.transform.map((c) => c.name));
        draft.transform.push({
          name: createdName,
          order: (draft.ik?.length || 0) + draft.transform.length,
          bones: boneNames,
          target: targetName,
          mixRotate: 1,
          mixX: 1,
          mixY: 1,
          mixScaleX: 0,
          mixScaleY: 0,
          mixShearY: 0,
          local: false,
          relative: false,
        });
      });
      if (createdName) setSelection({ type: 'transform', name: createdName });
    },
    [commitSkeleton]
  );

  const updateTransformConstraint = useCallback(
    (name: string, patch: Partial<SpineTransformConstraint>) => {
      commitSkeleton((draft) => {
        const c = draft.transform?.find((x) => x.name === name);
        if (c) Object.assign(c, patch);
      });
    },
    [commitSkeleton]
  );

  const addPathConstraint = useCallback(
    (boneNames: string[], targetSlotName: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        if (!draft.path) draft.path = [];
        createdName = uniqueName('path', draft.path.map((c) => c.name));
        draft.path.push({
          name: createdName,
          order: (draft.ik?.length || 0) + (draft.transform?.length || 0) + draft.path.length,
          bones: boneNames,
          target: targetSlotName,
          positionMode: 'percent',
          spacingMode: 'length',
          rotateMode: 'tangent',
          position: 0,
          spacing: 0,
          mixRotate: 1,
          mixX: 1,
          mixY: 1,
        });
      });
      if (createdName) setSelection({ type: 'path', name: createdName });
    },
    [commitSkeleton]
  );

  const updatePathConstraint = useCallback(
    (name: string, patch: Partial<SpinePathConstraint>) => {
      commitSkeleton((draft) => {
        const c = draft.path?.find((x) => x.name === name);
        if (c) Object.assign(c, patch);
      });
    },
    [commitSkeleton]
  );

  const addPhysicsConstraint = useCallback(
    (boneName: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        if (!draft.physics) draft.physics = [];
        createdName = uniqueName('physics', draft.physics.map((c) => c.name));
        draft.physics.push({
          name: createdName,
          order:
            (draft.ik?.length || 0) +
            (draft.transform?.length || 0) +
            (draft.path?.length || 0) +
            draft.physics.length,
          bone: boneName,
          x: 0,
          y: 0,
          rotate: 1,
          scaleX: 0,
          shearX: 0,
          limit: 5000,
          fps: 60,
          inertia: 0.5,
          strength: 100,
          damping: 0.85,
          mass: 1,
          wind: 0,
          gravity: 1,
          mix: 1,
        });
      });
      if (createdName) setSelection({ type: 'physics', name: createdName });
    },
    [commitSkeleton]
  );

  const updatePhysicsConstraint = useCallback(
    (name: string, patch: Partial<SpinePhysicsConstraint>) => {
      commitSkeleton((draft) => {
        const c = draft.physics?.find((x) => x.name === name);
        if (c) Object.assign(c, patch);
      });
    },
    [commitSkeleton]
  );

  const deleteConstraint = useCallback(
    (type: 'ik' | 'transform' | 'path' | 'physics', name: string) => {
      commitSkeleton((draft) => {
        if (type === 'ik' && draft.ik) draft.ik = draft.ik.filter((c) => c.name !== name);
        if (type === 'transform' && draft.transform)
          draft.transform = draft.transform.filter((c) => c.name !== name);
        if (type === 'path' && draft.path) draft.path = draft.path.filter((c) => c.name !== name);
        if (type === 'physics' && draft.physics)
          draft.physics = draft.physics.filter((c) => c.name !== name);
      });
      setSelection(null);
    },
    [commitSkeleton]
  );

  // --- Events CRUD ---
  const addEvent = useCallback(() => {
    let createdName = '';
    commitSkeleton((draft) => {
      if (!draft.events) draft.events = {};
      createdName = uniqueName('event', Object.keys(draft.events));
      draft.events[createdName] = { int: 0, float: 0, string: '' };
    });
    if (createdName) setSelection({ type: 'event', name: createdName });
  }, [commitSkeleton]);

  const updateEvent = useCallback(
    (name: string, patch: Partial<SpineEventData>) => {
      commitSkeleton((draft) => {
        if (!draft.events) draft.events = {};
        draft.events[name] = { ...(draft.events[name] || {}), ...patch };
      });
    },
    [commitSkeleton]
  );

  const keyEventAtCurrentTime = useCallback(
    (eventName: string) => {
      if (!activeAnimation) return;
      commitSkeleton((draft) => {
        const anim = draft.animations[activeAnimation];
        if (!anim) return;
        if (!anim.events) anim.events = [];
        const evData = draft.events?.[eventName] || {};
        const t = Math.round(currentTime * 1000) / 1000;
        anim.events.push({
          time: t,
          name: eventName,
          ...(evData.int ? { int: evData.int } : {}),
          ...(evData.float ? { float: evData.float } : {}),
          ...(evData.string ? { string: evData.string } : {}),
        });
        anim.events.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
      });
    },
    [activeAnimation, currentTime, commitSkeleton]
  );

  // --- Skins CRUD ---
  const addSkin = useCallback(
    (duplicateFrom?: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        createdName = uniqueName(
          duplicateFrom ? `${duplicateFrom}_copy` : 'skin',
          draft.skins.map((s) => s.name)
        );
        const src = duplicateFrom ? draft.skins.find((s) => s.name === duplicateFrom) : null;
        draft.skins.push(
          src
            ? { ...cloneData(src), name: createdName }
            : { name: createdName, attachments: {} }
        );
      });
      if (createdName) {
        setActiveSkin(createdName);
        setPinnedSkins((prev) => Array.from(new Set([...prev, createdName])));
        setSelection({ type: 'skin', name: createdName });
      }
    },
    [commitSkeleton]
  );

  const deleteSkin = useCallback(
    (skinName: string) => {
      if (skinName === 'default') return;
      commitSkeleton((draft) => {
        draft.skins = draft.skins.filter((s) => s.name !== skinName);
      });
      setActiveSkin('default');
      setPinnedSkins((prev) => prev.filter((s) => s !== skinName));
    },
    [commitSkeleton]
  );

  // --- Animations CRUD ---
  const addAnimation = useCallback(
    (duplicateFrom?: string) => {
      let createdName = '';
      commitSkeleton((draft) => {
        createdName = uniqueName(
          duplicateFrom ? `${duplicateFrom}_copy` : 'animation',
          Object.keys(draft.animations)
        );
        draft.animations[createdName] =
          duplicateFrom && draft.animations[duplicateFrom]
            ? cloneData(draft.animations[duplicateFrom])
            : { bones: {} };
      });
      if (createdName) {
        setActiveAnimation(createdName);
        setSelection({ type: 'animation', name: createdName });
      }
    },
    [commitSkeleton]
  );

  const renameAnimation = useCallback(
    (oldName: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed || trimmed === oldName) return;
      commitSkeleton((draft) => {
        if (!draft.animations[oldName] || draft.animations[trimmed]) return;
        draft.animations[trimmed] = draft.animations[oldName];
        delete draft.animations[oldName];
      });
      if (activeAnimation === oldName) setActiveAnimation(trimmed);
    },
    [activeAnimation, commitSkeleton]
  );

  const deleteAnimation = useCallback(
    (animName: string) => {
      commitSkeleton((draft) => {
        if (Object.keys(draft.animations).length <= 1) return;
        delete draft.animations[animName];
      });
      if (activeAnimation === animName) {
        const remaining = Object.keys(skeletonData.animations).filter((k) => k !== animName);
        setActiveAnimation(remaining[0] || '');
      }
    },
    [activeAnimation, skeletonData.animations, commitSkeleton]
  );

  // --- Dopesheet & Graph Keyframe Actions ---
  const keySelectedBone = useCallback(
    (props: Array<'rotate' | 'translate' | 'scale' | 'shear'> = ['rotate', 'translate', 'scale']) => {
      if (!activeAnimation || selection?.type !== 'bone') return;
      const boneName = selection.name;
      commitSkeleton((draft) => {
        for (const prop of props) {
          if (prop === 'rotate') {
            upsertBoneKey(draft, activeAnimation, boneName, 'rotate', currentTime, { value: 0 });
          } else if (prop === 'translate') {
            upsertBoneKey(draft, activeAnimation, boneName, 'translate', currentTime, { x: 0, y: 0 });
          } else if (prop === 'scale') {
            upsertBoneKey(draft, activeAnimation, boneName, 'scale', currentTime, { x: 1, y: 1 });
          } else if (prop === 'shear') {
            upsertBoneKey(draft, activeAnimation, boneName, 'shear', currentTime, { x: 0, y: 0 });
          }
        }
      });
    },
    [activeAnimation, selection, currentTime, commitSkeleton, upsertBoneKey]
  );

  const moveKeyframe = useCallback(
    (key: SelectedKeyframe, newTime: number) => {
      if (!activeAnimation) return;
      const snapped = Math.max(0, Math.round(newTime * fps) / fps);
      commitSkeleton((draft) => {
        const anim = draft.animations[activeAnimation];
        if (!anim) return;
        if (key.category === 'bone') {
          const arr = (anim.bones?.[key.targetName] as any)?.[key.property] as
            | Array<{ time?: number }>
            | undefined;
          const item = arr?.find((k) => Math.abs((k.time ?? 0) - key.time) < 0.005);
          if (item && arr) {
            item.time = snapped;
            arr.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
          }
        } else if (key.category === 'slot') {
          const arr = (anim.slots?.[key.targetName] as any)?.[key.property] as
            | Array<{ time?: number }>
            | undefined;
          const item = arr?.find((k) => Math.abs((k.time ?? 0) - key.time) < 0.005);
          if (item && arr) {
            item.time = snapped;
            arr.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
          }
        } else if (key.category === 'event' && anim.events) {
          const item = anim.events.find(
            (k) => k.name === key.targetName && Math.abs((k.time ?? 0) - key.time) < 0.005
          );
          if (item) {
            item.time = snapped;
            anim.events.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
          }
        }
      });
    },
    [activeAnimation, fps, commitSkeleton]
  );

  const deleteKeyframes = useCallback(
    (keys: SelectedKeyframe[]) => {
      if (!activeAnimation || keys.length === 0) return;
      commitSkeleton((draft) => {
        const anim = draft.animations[activeAnimation];
        if (!anim) return;
        for (const key of keys) {
          if (key.category === 'bone' && anim.bones?.[key.targetName]) {
            const tl = anim.bones[key.targetName] as any;
            if (Array.isArray(tl[key.property])) {
              tl[key.property] = tl[key.property].filter(
                (k: any) => Math.abs((k.time ?? 0) - key.time) >= 0.005
              );
              if (tl[key.property].length === 0) delete tl[key.property];
            }
          } else if (key.category === 'slot' && anim.slots?.[key.targetName]) {
            const tl = anim.slots[key.targetName] as any;
            if (Array.isArray(tl[key.property])) {
              tl[key.property] = tl[key.property].filter(
                (k: any) => Math.abs((k.time ?? 0) - key.time) >= 0.005
              );
              if (tl[key.property].length === 0) delete tl[key.property];
            }
          } else if (key.category === 'event' && anim.events) {
            anim.events = anim.events.filter(
              (k) => !(k.name === key.targetName && Math.abs((k.time ?? 0) - key.time) < 0.005)
            );
          }
        }
      });
      setSelectedKeys([]);
    },
    [activeAnimation, commitSkeleton]
  );

  const setKeyframeCurve = useCallback(
    (key: SelectedKeyframe, curve: CurveValue | undefined) => {
      if (!activeAnimation) return;
      commitSkeleton((draft) => {
        const anim = draft.animations[activeAnimation];
        if (!anim) return;
        let arr: Array<Record<string, any>> | undefined;
        if (key.category === 'bone') {
          arr = (anim.bones?.[key.targetName] as any)?.[key.property];
        } else if (key.category === 'slot') {
          arr = (anim.slots?.[key.targetName] as any)?.[key.property];
        }
        const item = arr?.find((k) => Math.abs((k.time ?? 0) - key.time) < 0.005);
        if (item) {
          if (curve === undefined) delete item.curve;
          else item.curve = curve;
        }
      });
    },
    [activeAnimation, commitSkeleton]
  );

  const cleanupRedundantKeys = useCallback(() => {
    if (!activeAnimation) return;
    commitSkeleton((draft) => {
      const anim = draft.animations[activeAnimation];
      if (!anim?.bones) return;
      for (const tl of Object.values(anim.bones)) {
        for (const prop of ['rotate', 'translate', 'scale', 'shear'] as const) {
          const arr = tl[prop] as Array<Record<string, any>> | undefined;
          if (!arr || arr.length <= 2) continue;
          const cleaned = [arr[0]];
          for (let i = 1; i < arr.length - 1; i++) {
            const prev = JSON.stringify({ ...arr[i - 1], time: 0 });
            const cur = JSON.stringify({ ...arr[i], time: 0 });
            const next = JSON.stringify({ ...arr[i + 1], time: 0 });
            if (!(prev === cur && cur === next)) {
              cleaned.push(arr[i]);
            }
          }
          cleaned.push(arr[arr.length - 1]);
          (tl as any)[prop] = cleaned;
        }
      }
    });
  }, [activeAnimation, commitSkeleton]);

  const toggleNodeHidden = useCallback((key: string) => {
    setHiddenNodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleNodeLocked = useCallback((key: string) => {
    setLockedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  return {
    skeletonData,
    revision,
    dirty,
    setDirty,
    loadSkeleton,
    commitSkeleton,
    snapshotBeforeDrag,
    updateSkeletonTransient,
    undo,
    redo,
    canUndo: undoCount > 0,
    canRedo: redoCount > 0,

    mode,
    setMode,
    tool,
    setTool,
    coordSpace,
    setCoordSpace,
    autoKey,
    setAutoKey,
    compensation,
    setCompensation,
    visibility,
    setVisibility,
    selectability,
    setSelectability,

    selection,
    setSelection,
    hiddenNodes,
    toggleNodeHidden,
    lockedNodes,
    toggleNodeLocked,

    activeSkin,
    setActiveSkin,
    pinnedSkins,
    setPinnedSkins,
    activeAnimation,
    setActiveAnimation,

    currentTime,
    setCurrentTime,
    playing,
    setPlaying,
    playDirection,
    setPlayDirection,
    loop,
    setLoop,
    speed,
    setSpeed,
    fps,
    setFps,
    selectedKeys,
    setSelectedKeys,
    copiedKeys,
    setCopiedKeys,

    bottomTab,
    setBottomTab,
    ghosting,
    setGhosting,
    previewTracks,
    setPreviewTracks,
    meshEdit,
    setMeshEdit,
    weightsConfig,
    setWeightsConfig,

    // Mutations
    addBone,
    updateBone,
    deleteBone,
    addSlot,
    updateSlot,
    reorderSlot,
    addAttachment,
    updateAttachment,
    convertAttachmentToMesh,
    triangulateSelectedMesh,
    applyAutoWeights,
    smoothOrPruneWeights,
    addIkConstraint,
    updateIkConstraint,
    addTransformConstraint,
    updateTransformConstraint,
    addPathConstraint,
    updatePathConstraint,
    addPhysicsConstraint,
    updatePhysicsConstraint,
    deleteConstraint,
    addEvent,
    updateEvent,
    keyEventAtCurrentTime,
    addSkin,
    deleteSkin,
    addAnimation,
    renameAnimation,
    deleteAnimation,
    keySelectedBone,
    moveKeyframe,
    deleteKeyframes,
    setKeyframeCurve,
    cleanupRedundantKeys,
  };
}

export type SpineStore = ReturnType<typeof useSpineStore>;
