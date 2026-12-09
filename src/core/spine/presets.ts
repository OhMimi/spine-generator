import { AssetCategory, ArtStyle, ColorPalette, PartSpec, RigPlan } from '../types.js';

export const DEFAULT_ANIMATIONS: Record<AssetCategory, string[]> = {
  character: ['idle', 'walk', 'attack', 'jump', 'hit'],
  creature: ['idle', 'float', 'attack', 'hit'],
  prop: ['idle', 'float', 'sway', 'bounce'],
};

export function createCharacterParts(subject: string): PartSpec[] {
  return [
    {
      id: 'leg_l',
      name: 'leg_l',
      role: 'leg_l',
      boneName: 'leg_l',
      parentBone: 'hip',
      zIndex: 10,
      width: 68,
      height: 112,
      pivotX: 0.5,
      pivotY: 0.88,
      boneX: -24,
      boneY: -8,
      boneLength: 88,
      boneRotation: 0,
      prompt: `Left leg and boot of ${subject}, 2D game sprite part, front-3/4 view, isolated on solid transparent background, clean lineart`,
    },
    {
      id: 'arm_l',
      name: 'arm_l',
      role: 'arm_l',
      boneName: 'arm_l',
      parentBone: 'torso',
      zIndex: 15,
      width: 64,
      height: 118,
      pivotX: 0.5,
      pivotY: 0.86,
      boneX: -50,
      boneY: 82,
      boneLength: 86,
      boneRotation: 0,
      prompt: `Left arm and hand of ${subject}, 2D game sprite part, isolated on transparent background, clean lineart`,
    },
    {
      id: 'leg_r',
      name: 'leg_r',
      role: 'leg_r',
      boneName: 'leg_r',
      parentBone: 'hip',
      zIndex: 20,
      width: 68,
      height: 112,
      pivotX: 0.5,
      pivotY: 0.88,
      boneX: 24,
      boneY: -8,
      boneLength: 88,
      boneRotation: 0,
      prompt: `Right leg and boot of ${subject}, 2D game sprite part, front-3/4 view, isolated on transparent background, clean lineart`,
    },
    {
      id: 'torso',
      name: 'torso',
      role: 'torso',
      boneName: 'torso',
      parentBone: 'hip',
      zIndex: 30,
      width: 126,
      height: 138,
      pivotX: 0.5,
      pivotY: 0.14,
      boneX: 0,
      boneY: 6,
      boneLength: 105,
      boneRotation: 0,
      prompt: `Torso armor/outfit of ${subject} without head or arms, 2D game sprite part, front-3/4 view, isolated on transparent background`,
    },
    {
      id: 'head',
      name: 'head',
      role: 'head',
      boneName: 'head',
      parentBone: 'torso',
      zIndex: 40,
      width: 146,
      height: 146,
      pivotX: 0.5,
      pivotY: 0.16,
      boneX: 0,
      boneY: 112,
      boneLength: 96,
      boneRotation: 0,
      prompt: `Head and face of ${subject}, expressive 2D game character sprite part, front-3/4 view, isolated on transparent background`,
    },
    {
      id: 'weapon',
      name: 'weapon',
      role: 'weapon',
      boneName: 'weapon',
      parentBone: 'arm_r',
      zIndex: 45,
      width: 84,
      height: 168,
      pivotX: 0.5,
      pivotY: 0.18,
      boneX: 8,
      boneY: -78,
      boneLength: 125,
      boneRotation: -18,
      prompt: `Signature weapon or held item for ${subject}, 2D game sprite part, upright orientation, isolated on transparent background`,
    },
    {
      id: 'arm_r',
      name: 'arm_r',
      role: 'arm_r',
      boneName: 'arm_r',
      parentBone: 'torso',
      zIndex: 50,
      width: 64,
      height: 118,
      pivotX: 0.5,
      pivotY: 0.86,
      boneX: 50,
      boneY: 82,
      boneLength: 86,
      boneRotation: 0,
      prompt: `Right arm and hand of ${subject}, 2D game sprite part, isolated on transparent background, clean lineart`,
    },
  ];
}

export function createCreatureParts(subject: string): PartSpec[] {
  return [
    {
      id: 'wing_l',
      name: 'wing_l',
      role: 'wing_l',
      boneName: 'wing_l',
      parentBone: 'body',
      zIndex: 10,
      width: 132,
      height: 118,
      pivotX: 0.85,
      pivotY: 0.35,
      boneX: -48,
      boneY: 66,
      boneLength: 100,
      boneRotation: 12,
      prompt: `Left wing or fin of ${subject}, 2D game monster sprite part, isolated on transparent background`,
    },
    {
      id: 'wing_r',
      name: 'wing_r',
      role: 'wing_r',
      boneName: 'wing_r',
      parentBone: 'body',
      zIndex: 12,
      width: 132,
      height: 118,
      pivotX: 0.15,
      pivotY: 0.35,
      boneX: 48,
      boneY: 66,
      boneLength: 100,
      boneRotation: -12,
      prompt: `Right wing or fin of ${subject}, 2D game monster sprite part, isolated on transparent background`,
    },
    {
      id: 'tail',
      name: 'tail',
      role: 'tail',
      boneName: 'tail',
      parentBone: 'body',
      zIndex: 15,
      width: 108,
      height: 82,
      pivotX: 0.15,
      pivotY: 0.5,
      boneX: -54,
      boneY: 22,
      boneLength: 82,
      boneRotation: -15,
      prompt: `Tail of ${subject}, 2D game monster sprite part, isolated on transparent background`,
    },
    {
      id: 'body',
      name: 'body',
      role: 'body',
      boneName: 'body',
      parentBone: 'hip',
      zIndex: 30,
      width: 168,
      height: 144,
      pivotX: 0.5,
      pivotY: 0.25,
      boneX: 0,
      boneY: 0,
      boneLength: 100,
      boneRotation: 0,
      prompt: `Main body of ${subject} without head or wings, 2D game creature sprite part, isolated on transparent background`,
    },
    {
      id: 'head',
      name: 'head',
      role: 'head',
      boneName: 'head',
      parentBone: 'body',
      zIndex: 40,
      width: 136,
      height: 126,
      pivotX: 0.5,
      pivotY: 0.2,
      boneX: 16,
      boneY: 96,
      boneLength: 86,
      boneRotation: 0,
      prompt: `Head of ${subject}, 2D game monster sprite part, isolated on transparent background`,
    },
  ];
}

export function createPropParts(subject: string): PartSpec[] {
  return [
    {
      id: 'base',
      name: 'base',
      role: 'base',
      boneName: 'base',
      parentBone: 'hip',
      zIndex: 10,
      width: 160,
      height: 76,
      pivotX: 0.5,
      pivotY: 0.2,
      boneX: 0,
      boneY: 0,
      boneLength: 56,
      boneRotation: 0,
      prompt: `Base pedestal or lower part of ${subject}, 2D game prop sprite, isolated on transparent background`,
    },
    {
      id: 'body',
      name: 'body',
      role: 'body',
      boneName: 'body',
      parentBone: 'base',
      zIndex: 20,
      width: 170,
      height: 170,
      pivotX: 0.5,
      pivotY: 0.2,
      boneX: 0,
      boneY: 46,
      boneLength: 120,
      boneRotation: 0,
      prompt: `Main body of ${subject}, 2D game prop sprite, isolated on transparent background`,
    },
    {
      id: 'accessory',
      name: 'accessory',
      role: 'accessory',
      boneName: 'accessory',
      parentBone: 'body',
      zIndex: 30,
      width: 112,
      height: 112,
      pivotX: 0.5,
      pivotY: 0.5,
      boneX: 0,
      boneY: 135,
      boneLength: 68,
      boneRotation: 0,
      prompt: `Floating crystal, emblem, or top ornament of ${subject}, 2D game prop sprite, isolated on transparent background`,
    },
  ];
}

export function pickPaletteFromPrompt(prompt: string): ColorPalette {
  const p = prompt.toLowerCase();
  if (/(fire|flame|dragon|lava|red|火|炎|紅|龍)/.test(p)) {
    return { primary: '#e63946', secondary: '#f4a261', accent: '#ffd166', skin: '#f6d1b8', outline: '#2b1318' };
  }
  if (/(ice|frost|water|blue|mage|ocean|冰|水|藍|法師)/.test(p)) {
    return { primary: '#3a86ff', secondary: '#48cae4', accent: '#caf0f8', skin: '#f7d9c4', outline: '#10203a' };
  }
  if (/(forest|elf|slime|nature|green|毒|森|精靈|綠|史萊姆)/.test(p)) {
    return { primary: '#2a9d8f', secondary: '#80ed99', accent: '#f4d35e', skin: '#f5d0b5', outline: '#142923' };
  }
  if (/(shadow|dark|cyber|purple|void|暗|紫|賽博|黑)/.test(p)) {
    return { primary: '#7209b7', secondary: '#4cc9f0', accent: '#f72585', skin: '#e8d5d0', outline: '#150d26' };
  }
  if (/(gold|holy|knight|paladin|king|金|聖|騎士|寶箱)/.test(p)) {
    return { primary: '#3b82f6', secondary: '#e2e8f0', accent: '#fbbf24', skin: '#f6d2b6', outline: '#1e293b' };
  }
  return { primary: '#6366f1', secondary: '#a855f7', accent: '#f59e0b', skin: '#f6d2b6', outline: '#1e1b4b' };
}

export function buildDefaultRigPlan(
  prompt: string,
  category: AssetCategory,
  style: ArtStyle,
  name?: string,
  animations?: string[]
): RigPlan {
  const safeName =
    (name && name.trim()) ||
    prompt
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) ||
    `spine_${category}`;

  const parts =
    category === 'character'
      ? createCharacterParts(prompt)
      : category === 'creature'
        ? createCreatureParts(prompt)
        : createPropParts(prompt);

  return {
    name: safeName,
    description: prompt,
    category,
    style,
    palette: pickPaletteFromPrompt(prompt),
    parts,
    animations: animations && animations.length > 0 ? animations : DEFAULT_ANIMATIONS[category],
  };
}
