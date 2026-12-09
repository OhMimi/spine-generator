import {
  RigPlan,
  Spine42Animation,
  Spine42BoneTimeline,
} from '../types.js';

function hasBone(boneSet: Set<string>, name: string): boolean {
  return boneSet.has(name);
}

function addBoneTimeline(
  anim: Spine42Animation,
  boneSet: Set<string>,
  boneName: string,
  timeline: Spine42BoneTimeline
): void {
  if (!hasBone(boneSet, boneName)) return;
  if (!anim.bones) anim.bones = {};
  anim.bones[boneName] = timeline;
}

function buildIdleAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.6, x: 0, y: 5 },
      { time: 1.2, x: 0, y: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'torso', {
    scale: [
      { time: 0, x: 1, y: 1 },
      { time: 0.6, x: 1.02, y: 0.985 },
      { time: 1.2, x: 1, y: 1 },
    ],
    rotate: [
      { time: 0, value: 0 },
      { time: 0.6, value: 2 },
      { time: 1.2, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'body', {
    scale: [
      { time: 0, x: 1, y: 1 },
      { time: 0.6, x: 1.03, y: 0.97 },
      { time: 1.2, x: 1, y: 1 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'head', {
    rotate: [
      { time: 0, value: -2 },
      { time: 0.6, value: 3 },
      { time: 1.2, value: -2 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_l', {
    rotate: [
      { time: 0, value: -6 },
      { time: 0.6, value: 4 },
      { time: 1.2, value: -6 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_r', {
    rotate: [
      { time: 0, value: 6 },
      { time: 0.6, value: -4 },
      { time: 1.2, value: 6 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'weapon', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.6, value: 5 },
      { time: 1.2, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'wing_l', {
    rotate: [
      { time: 0, value: -8 },
      { time: 0.3, value: 14 },
      { time: 0.6, value: -8 },
      { time: 0.9, value: 14 },
      { time: 1.2, value: -8 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'wing_r', {
    rotate: [
      { time: 0, value: 8 },
      { time: 0.3, value: -14 },
      { time: 0.6, value: 8 },
      { time: 0.9, value: -14 },
      { time: 1.2, value: 8 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'tail', {
    rotate: [
      { time: 0, value: -10 },
      { time: 0.6, value: 12 },
      { time: 1.2, value: -10 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'accessory', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.6, x: 0, y: 12 },
      { time: 1.2, x: 0, y: 0 },
    ],
    rotate: [
      { time: 0, value: -4 },
      { time: 0.6, value: 4 },
      { time: 1.2, value: -4 },
    ],
  });

  return anim;
}

function buildWalkAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.2, x: 0, y: 10 },
      { time: 0.4, x: 0, y: 0 },
      { time: 0.6, x: 0, y: 10 },
      { time: 0.8, x: 0, y: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'torso', {
    rotate: [
      { time: 0, value: -4 },
      { time: 0.2, value: -1 },
      { time: 0.4, value: -4 },
      { time: 0.6, value: -1 },
      { time: 0.8, value: -4 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'head', {
    rotate: [
      { time: 0, value: 3 },
      { time: 0.2, value: -2 },
      { time: 0.4, value: 3 },
      { time: 0.6, value: -2 },
      { time: 0.8, value: 3 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'leg_l', {
    rotate: [
      { time: 0, value: 28 },
      { time: 0.2, value: 0 },
      { time: 0.4, value: -28 },
      { time: 0.6, value: 0 },
      { time: 0.8, value: 28 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'leg_r', {
    rotate: [
      { time: 0, value: -28 },
      { time: 0.2, value: 0 },
      { time: 0.4, value: 28 },
      { time: 0.6, value: 0 },
      { time: 0.8, value: -28 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_l', {
    rotate: [
      { time: 0, value: -24 },
      { time: 0.4, value: 24 },
      { time: 0.8, value: -24 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_r', {
    rotate: [
      { time: 0, value: 24 },
      { time: 0.4, value: -24 },
      { time: 0.8, value: 24 },
    ],
  });

  return anim;
}

function buildAttackAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.16, x: -16, y: -4 },
      { time: 0.3, x: 26, y: 6 },
      { time: 0.5, x: 14, y: 0 },
      { time: 0.7, x: 0, y: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'torso', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: 16 },
      { time: 0.3, value: -18 },
      { time: 0.5, value: -6 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'body', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: 14 },
      { time: 0.3, value: -20 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'head', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: -8 },
      { time: 0.3, value: 12 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_r', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: 95 },
      { time: 0.3, value: -65 },
      { time: 0.5, value: -35 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'weapon', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: 32 },
      { time: 0.3, value: -48 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_l', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: -24 },
      { time: 0.3, value: 28 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'wing_l', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: 30 },
      { time: 0.3, value: -26 },
      { time: 0.7, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'wing_r', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.16, value: -30 },
      { time: 0.3, value: 26 },
      { time: 0.7, value: 0 },
    ],
  });

  return anim;
}

function buildJumpAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.14, x: 0, y: -14 },
      { time: 0.42, x: 0, y: 72 },
      { time: 0.72, x: 0, y: -10 },
      { time: 0.9, x: 0, y: 0 },
    ],
    scale: [
      { time: 0, x: 1, y: 1 },
      { time: 0.14, x: 1.12, y: 0.88 },
      { time: 0.32, x: 0.92, y: 1.1 },
      { time: 0.72, x: 1.1, y: 0.9 },
      { time: 0.9, x: 1, y: 1 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_l', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.14, value: -25 },
      { time: 0.42, value: -115 },
      { time: 0.9, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'arm_r', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.14, value: 25 },
      { time: 0.42, value: 115 },
      { time: 0.9, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'leg_l', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.42, value: 22 },
      { time: 0.9, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'leg_r', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.42, value: -22 },
      { time: 0.9, value: 0 },
    ],
  });

  return anim;
}

function buildHitAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.1, x: -20, y: 6 },
      { time: 0.28, x: -8, y: 0 },
      { time: 0.45, x: 0, y: 0 },
    ],
    rotate: [
      { time: 0, value: 0 },
      { time: 0.1, value: 14 },
      { time: 0.45, value: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'head', {
    rotate: [
      { time: 0, value: 0 },
      { time: 0.12, value: 18 },
      { time: 0.45, value: 0 },
    ],
  });

  return anim;
}

function buildFloatAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.5, x: 0, y: 22 },
      { time: 1.0, x: 0, y: 0 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'wing_l', {
    rotate: [
      { time: 0, value: -20 },
      { time: 0.25, value: 26 },
      { time: 0.5, value: -20 },
      { time: 0.75, value: 26 },
      { time: 1.0, value: -20 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'wing_r', {
    rotate: [
      { time: 0, value: 20 },
      { time: 0.25, value: -26 },
      { time: 0.5, value: 20 },
      { time: 0.75, value: -26 },
      { time: 1.0, value: 20 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'accessory', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.5, x: 0, y: 18 },
      { time: 1.0, x: 0, y: 0 },
    ],
    scale: [
      { time: 0, x: 1, y: 1 },
      { time: 0.5, x: 1.08, y: 1.08 },
      { time: 1.0, x: 1, y: 1 },
    ],
  });

  return anim;
}

function buildSwayAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'body', {
    rotate: [
      { time: 0, value: -8 },
      { time: 0.75, value: 8 },
      { time: 1.5, value: -8 },
    ],
  });

  addBoneTimeline(anim, boneSet, 'accessory', {
    rotate: [
      { time: 0, value: -12 },
      { time: 0.75, value: 12 },
      { time: 1.5, value: -12 },
    ],
  });

  return anim;
}

function buildBounceAnimation(boneSet: Set<string>): Spine42Animation {
  const anim: Spine42Animation = { bones: {} };

  addBoneTimeline(anim, boneSet, 'hip', {
    translate: [
      { time: 0, x: 0, y: 0 },
      { time: 0.2, x: 0, y: 0 },
      { time: 0.45, x: 0, y: 42 },
      { time: 0.7, x: 0, y: 0 },
      { time: 0.9, x: 0, y: 0 },
    ],
    scale: [
      { time: 0, x: 1, y: 1 },
      { time: 0.2, x: 1.18, y: 0.82 },
      { time: 0.45, x: 0.9, y: 1.12 },
      { time: 0.7, x: 1.14, y: 0.86 },
      { time: 0.9, x: 1, y: 1 },
    ],
  });

  return anim;
}

export function generateSpine42Animations(
  plan: RigPlan,
  boneNames: string[]
): Record<string, Spine42Animation> {
  const boneSet = new Set(boneNames);
  const animations: Record<string, Spine42Animation> = {};

  for (const rawName of plan.animations) {
    const name = rawName.toLowerCase().trim();
    switch (name) {
      case 'idle':
        animations[name] = buildIdleAnimation(boneSet);
        break;
      case 'walk':
        animations[name] = buildWalkAnimation(boneSet);
        break;
      case 'attack':
        animations[name] = buildAttackAnimation(boneSet);
        break;
      case 'jump':
        animations[name] = buildJumpAnimation(boneSet);
        break;
      case 'hit':
        animations[name] = buildHitAnimation(boneSet);
        break;
      case 'float':
        animations[name] = buildFloatAnimation(boneSet);
        break;
      case 'sway':
        animations[name] = buildSwayAnimation(boneSet);
        break;
      case 'bounce':
        animations[name] = buildBounceAnimation(boneSet);
        break;
      default:
        animations[name] = buildIdleAnimation(boneSet);
        break;
    }
  }

  return animations;
}
