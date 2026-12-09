import crypto from 'node:crypto';
import {
  PartImage,
  RigPlan,
  Spine42Attachment,
  Spine42Bone,
  Spine42SkeletonJSON,
  Spine42Slot,
} from '../types.js';
import { generateSpine42Animations } from './animations.js';

/**
 * Compiles a RigPlan and its rendered PartImages into a fully valid Spine 4.2 JSON skeleton.
 */
export function buildSpine42Skeleton(
  plan: RigPlan,
  parts: PartImage[]
): Spine42SkeletonJSON {
  const hipY = plan.category === 'prop' ? 28 : 112;

  // 1. Build bones in topological order (parent before children)
  const boneMap = new Map<string, Spine42Bone>();
  boneMap.set('root', { name: 'root' });
  boneMap.set('hip', {
    name: 'hip',
    parent: 'root',
    x: 0,
    y: hipY,
    length: 40,
    color: 'ffaa00ff',
  });

  for (const p of parts) {
    boneMap.set(p.spec.boneName, {
      name: p.spec.boneName,
      parent: p.spec.parentBone,
      x: p.spec.boneX,
      y: p.spec.boneY,
      length: p.spec.boneLength,
      rotation: p.spec.boneRotation || 0,
    });
  }

  const orderedBones: Spine42Bone[] = [];
  const visited = new Set<string>();

  const visit = (name: string) => {
    if (visited.has(name)) return;
    const bone = boneMap.get(name);
    if (!bone) return;
    if (bone.parent && boneMap.has(bone.parent)) {
      visit(bone.parent);
    }
    visited.add(name);
    orderedBones.push(bone);
  };

  for (const name of boneMap.keys()) {
    visit(name);
  }

  // 2. Build slots sorted by zIndex ascending (back-to-front draw order)
  const sortedParts = [...parts].sort((a, b) => a.spec.zIndex - b.spec.zIndex);
  const slots: Spine42Slot[] = sortedParts.map((p) => ({
    name: p.spec.name,
    bone: p.spec.boneName,
    attachment: p.spec.name,
  }));

  // 3. Build default skin attachments (Spine 4.x array format)
  const defaultAttachments: Record<string, Record<string, Spine42Attachment>> = {};
  for (const p of sortedParts) {
    const offsetX = Number(((0.5 - p.spec.pivotX) * p.width).toFixed(2));
    const offsetY = Number(((0.5 - p.spec.pivotY) * p.height).toFixed(2));
    defaultAttachments[p.spec.name] = {
      [p.spec.name]: {
        x: offsetX,
        y: offsetY,
        width: p.width,
        height: p.height,
      },
    };
  }

  // 4. Generate Spine 4.2 animations
  const boneNames = orderedBones.map((b) => b.name);
  const animations = generateSpine42Animations(plan, boneNames);

  // 5. Compute deterministic hash
  const hash = crypto
    .createHash('sha1')
    .update(plan.name + JSON.stringify(orderedBones))
    .digest('base64')
    .slice(0, 16);

  return {
    skeleton: {
      hash,
      spine: '4.2.0',
      x: -160,
      y: 0,
      width: 320,
      height: 360,
      images: './images/',
      audio: '',
    },
    bones: orderedBones,
    slots,
    skins: [
      {
        name: 'default',
        attachments: defaultAttachments,
      },
    ],
    animations,
  };
}
