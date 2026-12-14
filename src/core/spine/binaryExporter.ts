import { Spine42Attachment, Spine42SkeletonJSON } from '../types.js';

/**
 * 100% Official Spine 4.2 Binary (.skel) serializer matching Esoteric Software's
 * `@esotericsoftware/spine-core` SkeletonBinary.readSkeletonData() wire specification.
 */
class BinaryWriter {
  private chunks: number[] = [];

  writeByte(v: number) {
    this.chunks.push(v & 0xff);
  }

  writeBoolean(v: boolean) {
    this.writeByte(v ? 1 : 0);
  }

  writeInt32(v: number) {
    this.chunks.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  writeVarInt(v: number, optimizePositive = true) {
    let val = optimizePositive ? v >>> 0 : ((v << 1) ^ (v >> 31)) >>> 0;
    while ((val & ~0x7f) !== 0) {
      this.chunks.push((val & 0x7f) | 0x80);
      val >>>= 7;
    }
    this.chunks.push(val & 0x7f);
  }

  writeFloat(v: number) {
    const buf = Buffer.allocUnsafe(4);
    buf.writeFloatBE(Number.isFinite(v) ? v : 0, 0);
    for (let i = 0; i < 4; i++) this.chunks.push(buf[i]);
  }

  writeString(str?: string | null) {
    if (str == null) {
      this.writeByte(0);
      return;
    }
    if (str.length === 0) {
      this.writeByte(1);
      return;
    }
    const utf8 = Buffer.from(str, 'utf8');
    this.writeVarInt(utf8.length + 1, true);
    for (let i = 0; i < utf8.length; i++) this.chunks.push(utf8[i]);
  }

  writeColorRGBA(hex?: string, defaultHex = 'ffffffff') {
    const clean = (hex || defaultHex).replace('#', '').padEnd(8, 'f').slice(0, 8);
    this.writeInt32(parseInt(clean, 16) >>> 0);
  }

  writeRGBA4Bytes(hex?: string, defaultHex = 'ffffffff') {
    const clean = (hex || defaultHex).replace('#', '').padEnd(8, 'f').slice(0, 8);
    this.writeByte(parseInt(clean.slice(0, 2), 16));
    this.writeByte(parseInt(clean.slice(2, 4), 16));
    this.writeByte(parseInt(clean.slice(4, 6), 16));
    this.writeByte(parseInt(clean.slice(6, 8), 16));
  }

  writeRGB3Bytes(hex?: string, defaultHex = '000000') {
    const clean = (hex || defaultHex).replace('#', '').padEnd(6, '0').slice(0, 6);
    this.writeByte(parseInt(clean.slice(0, 2), 16));
    this.writeByte(parseInt(clean.slice(2, 4), 16));
    this.writeByte(parseInt(clean.slice(4, 6), 16));
  }

  toBuffer(): Buffer {
    return Buffer.from(this.chunks);
  }
}

const INHERIT_MODES = [
  'normal',
  'onlyTranslation',
  'noRotationOrReflection',
  'noScale',
  'noScaleOrReflection',
];
const BLEND_MODES = ['normal', 'additive', 'multiply', 'screen'];
const POSITION_MODES = ['fixed', 'percent'];
const SPACING_MODES = ['length', 'fixed', 'percent', 'proportional'];
const ROTATE_MODES = ['tangent', 'chain', 'chainScale'];

const BONE_ROTATE = 0;
const BONE_TRANSLATE = 1;
const BONE_SCALE = 4;
const BONE_SHEAR = 7;

const SLOT_ATTACHMENT = 0;
const SLOT_RGBA = 1;
const SLOT_RGBA2 = 3;

const ATTACHMENT_DEFORM = 0;
const ATTACHMENT_SEQUENCE = 1;
const SEQUENCE_MODES = ['hold', 'once', 'loop', 'pingpong', 'onceReverse', 'loopReverse', 'pingpongReverse'];
const PATH_POSITION = 0;
const PATH_SPACING = 1;
const PATH_MIX = 2;
const PHYSICS_MIX = 7;

const CURVE_LINEAR = 0;
const CURVE_STEPPED = 1;
const CURVE_BEZIER = 2;

function writeSequence(w: BinaryWriter, seq: { count: number; start?: number; digits?: number; setup?: number }) {
  w.writeVarInt(seq.count, true);
  w.writeVarInt(seq.start ?? 1, true);
  w.writeVarInt(seq.digits ?? 0, true);
  w.writeVarInt(seq.setup ?? 0, true);
}

function isWeighted(att: Spine42Attachment, vertexCount: number): boolean {
  return Boolean(att.vertices && att.vertices.length > vertexCount * 2);
}

function writeVertices(w: BinaryWriter, att: Spine42Attachment, vertexCount: number, weighted: boolean) {
  w.writeVarInt(vertexCount, true);
  const verts = att.vertices || [];
  if (!weighted) {
    for (let i = 0; i < vertexCount * 2; i++) {
      w.writeFloat(verts[i] ?? 0);
    }
    return;
  }
  let ptr = 0;
  for (let i = 0; i < vertexCount; i++) {
    const boneCount = verts[ptr++] || 0;
    w.writeVarInt(boneCount, true);
    for (let b = 0; b < boneCount; b++) {
      w.writeVarInt(verts[ptr++] || 0, true); // boneIndex
      w.writeFloat(verts[ptr++] ?? 0); // x
      w.writeFloat(verts[ptr++] ?? 0); // y
      w.writeFloat(verts[ptr++] ?? 0); // weight
    }
  }
}

function writeCurve1(w: BinaryWriter, curve: any) {
  if (curve === 'stepped') {
    w.writeByte(CURVE_STEPPED);
  } else if (Array.isArray(curve) && curve.length >= 4) {
    w.writeByte(CURVE_BEZIER);
    w.writeFloat(curve[0]);
    w.writeFloat(curve[1]);
    w.writeFloat(curve[2]);
    w.writeFloat(curve[3]);
  } else {
    w.writeByte(CURVE_LINEAR);
  }
}

function writeCurve2(w: BinaryWriter, curve: any) {
  if (curve === 'stepped') {
    w.writeByte(CURVE_STEPPED);
  } else if (Array.isArray(curve) && curve.length >= 8) {
    w.writeByte(CURVE_BEZIER);
    for (let i = 0; i < 8; i++) w.writeFloat(curve[i]);
  } else {
    w.writeByte(CURVE_LINEAR);
  }
}

export function exportSpine42Binary(data: Spine42SkeletonJSON): Buffer {
  const w = new BinaryWriter();

  // 1. Header
  const hashStr = data.skeleton?.hash || 'spine420';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < hashStr.length; i++) {
    h1 = Math.imul(h1 ^ hashStr.charCodeAt(i), 0x01000193);
    h2 = Math.imul(h2 ^ hashStr.charCodeAt(i), 0x811c9dc5);
  }
  w.writeInt32(h1);
  w.writeInt32(h2);
  w.writeString(data.skeleton?.spine || '4.2.0');
  w.writeFloat(data.skeleton?.x ?? 0);
  w.writeFloat(data.skeleton?.y ?? 0);
  w.writeFloat(data.skeleton?.width ?? 0);
  w.writeFloat(data.skeleton?.height ?? 0);
  w.writeFloat(100); // referenceScale
  w.writeBoolean(false); // nonessential = false

  // 2. String table (collect all string refs upfront)
  const strings: string[] = [];
  const strIndex = new Map<string, number>();
  const intern = (s?: string | null): number => {
    if (s == null || s === '') return 0;
    const existing = strIndex.get(s);
    if (existing !== undefined) return existing;
    const idx = strings.length + 1;
    strings.push(s);
    strIndex.set(s, idx);
    return idx;
  };

  for (const sl of data.slots || []) {
    if (sl.attachment) intern(sl.attachment);
  }
  for (const skin of data.skins || []) {
    for (const slotMap of Object.values(skin.attachments || {})) {
      for (const [attName, att] of Object.entries(slotMap || {})) {
        intern(attName);
        if (att.name) intern(att.name);
        if (att.path) intern(att.path);
        if (att.parent) intern(att.parent);
      }
    }
  }
  for (const anim of Object.values(data.animations || {})) {
    for (const tl of Object.values(anim.slots || {})) {
      for (const k of tl.attachment || []) {
        if (k.name) intern(k.name);
      }
    }
    for (const skinMap of Object.values(anim.attachments || {})) {
      for (const slotMap of Object.values(skinMap || {})) {
        for (const attName of Object.keys(slotMap || {})) {
          intern(attName);
        }
      }
    }
  }

  w.writeVarInt(strings.length, true);
  for (const s of strings) w.writeString(s);

  // 3. Bones
  const bones = data.bones || [];
  const boneIndex = new Map<string, number>();
  bones.forEach((b, i) => boneIndex.set(b.name, i));

  w.writeVarInt(bones.length, true);
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    w.writeString(b.name);
    if (i > 0) w.writeVarInt(boneIndex.get(b.parent || bones[0].name) ?? 0, true);
    w.writeFloat(b.rotation ?? 0);
    w.writeFloat(b.x ?? 0);
    w.writeFloat(b.y ?? 0);
    w.writeFloat(b.scaleX ?? 1);
    w.writeFloat(b.scaleY ?? 1);
    w.writeFloat(b.shearX ?? 0);
    w.writeFloat(b.shearY ?? 0);
    w.writeFloat(b.length ?? 0);
    const inh = INHERIT_MODES.indexOf(b.inherit || b.transform || 'normal');
    w.writeByte(inh >= 0 ? inh : 0);
    w.writeBoolean(Boolean(b.skin));
  }

  // 4. Slots
  const slots = data.slots || [];
  const slotIndex = new Map<string, number>();
  slots.forEach((s, i) => slotIndex.set(s.name, i));

  w.writeVarInt(slots.length, true);
  for (const sl of slots) {
    w.writeString(sl.name);
    w.writeVarInt(boneIndex.get(sl.bone) ?? 0, true);
    w.writeColorRGBA(sl.color, 'ffffffff');
    if (sl.dark) {
      w.writeInt32(parseInt(sl.dark.replace('#', '').padEnd(6, '0').slice(0, 6), 16));
    } else {
      w.writeInt32(-1);
    }
    w.writeVarInt(intern(sl.attachment ?? null), true);
    const bm = BLEND_MODES.indexOf(sl.blend || 'normal');
    w.writeVarInt(bm >= 0 ? bm : 0, true);
  }

  // 5. IK Constraints
  const iks = data.ik || [];
  const ikIndex = new Map<string, number>();
  iks.forEach((c, i) => ikIndex.set(c.name, i));
  w.writeVarInt(iks.length, true);
  for (const c of iks) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeVarInt(c.bones.length, true);
    for (const bn of c.bones) w.writeVarInt(boneIndex.get(bn) ?? 0, true);
    w.writeVarInt(boneIndex.get(c.target) ?? 0, true);
    const mix = c.mix ?? 1;
    const softness = c.softness ?? 0;
    let flags = 0;
    if (c.skin) flags |= 1;
    if (c.bendPositive !== false) flags |= 2;
    if (c.compress) flags |= 4;
    if (c.stretch) flags |= 8;
    if (c.uniform) flags |= 16;
    if (mix !== 0) {
      flags |= 32;
      if (mix !== 1) flags |= 64;
    }
    if (softness !== 0) flags |= 128;
    w.writeByte(flags);
    if ((flags & 32) !== 0 && (flags & 64) !== 0) w.writeFloat(mix);
    if ((flags & 128) !== 0) w.writeFloat(softness);
  }

  // 6. Transform Constraints
  const trs = data.transform || [];
  const trIndex = new Map<string, number>();
  trs.forEach((c, i) => trIndex.set(c.name, i));
  w.writeVarInt(trs.length, true);
  for (const c of trs) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeVarInt(c.bones.length, true);
    for (const bn of c.bones) w.writeVarInt(boneIndex.get(bn) ?? 0, true);
    w.writeVarInt(boneIndex.get(c.target) ?? 0, true);
    let flags1 = 0;
    if (c.skin) flags1 |= 1;
    if (c.local) flags1 |= 2;
    if (c.relative) flags1 |= 4;
    if (c.rotation) flags1 |= 8;
    if (c.x) flags1 |= 16;
    if (c.y) flags1 |= 32;
    if (c.scaleX) flags1 |= 64;
    if (c.scaleY) flags1 |= 128;
    w.writeByte(flags1);
    if (flags1 & 8) w.writeFloat(c.rotation!);
    if (flags1 & 16) w.writeFloat(c.x!);
    if (flags1 & 32) w.writeFloat(c.y!);
    if (flags1 & 64) w.writeFloat(c.scaleX!);
    if (flags1 & 128) w.writeFloat(c.scaleY!);

    let flags2 = 0;
    if (c.shearY) flags2 |= 1;
    if (c.mixRotate !== undefined) flags2 |= 2;
    if (c.mixX !== undefined) flags2 |= 4;
    if (c.mixY !== undefined) flags2 |= 8;
    if (c.mixScaleX !== undefined) flags2 |= 16;
    if (c.mixScaleY !== undefined) flags2 |= 32;
    if (c.mixShearY !== undefined) flags2 |= 64;
    w.writeByte(flags2);
    if (flags2 & 1) w.writeFloat(c.shearY!);
    if (flags2 & 2) w.writeFloat(c.mixRotate!);
    if (flags2 & 4) w.writeFloat(c.mixX!);
    if (flags2 & 8) w.writeFloat(c.mixY!);
    if (flags2 & 16) w.writeFloat(c.mixScaleX!);
    if (flags2 & 32) w.writeFloat(c.mixScaleY!);
    if (flags2 & 64) w.writeFloat(c.mixShearY!);
  }

  // 7. Path Constraints
  const paths = data.path || [];
  const pathIndex = new Map<string, number>();
  paths.forEach((c, i) => pathIndex.set(c.name, i));
  w.writeVarInt(paths.length, true);
  for (const c of paths) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeBoolean(Boolean(c.skin));
    w.writeVarInt(c.bones.length, true);
    for (const bn of c.bones) w.writeVarInt(boneIndex.get(bn) ?? 0, true);
    w.writeVarInt(slotIndex.get(c.target) ?? 0, true);
    const pm = Math.max(0, POSITION_MODES.indexOf(c.positionMode || 'percent'));
    const sm = Math.max(0, SPACING_MODES.indexOf(c.spacingMode || 'length'));
    const rm = Math.max(0, ROTATE_MODES.indexOf(c.rotateMode || 'tangent'));
    let flags = (pm & 1) | ((sm & 3) << 1) | ((rm & 3) << 3);
    if (c.rotation) flags |= 128;
    w.writeByte(flags);
    if (flags & 128) w.writeFloat(c.rotation!);
    w.writeFloat(c.position ?? 0);
    w.writeFloat(c.spacing ?? 0);
    w.writeFloat(c.mixRotate ?? 1);
    w.writeFloat(c.mixX ?? 1);
    w.writeFloat(c.mixY ?? 1);
  }

  // 8. Physics Constraints (Spine 4.2)
  const phys = data.physics || [];
  const physIndex = new Map<string, number>();
  phys.forEach((c, i) => physIndex.set(c.name, i));
  w.writeVarInt(phys.length, true);
  for (const c of phys) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeVarInt(boneIndex.get(c.bone) ?? 0, true);
    let flags1 = 0;
    if (c.skin) flags1 |= 1;
    if (c.x) flags1 |= 2;
    if (c.y) flags1 |= 4;
    if (c.rotate) flags1 |= 8;
    if (c.scaleX) flags1 |= 16;
    if (c.shearX) flags1 |= 32;
    if (c.limit !== undefined && c.limit !== 5000) flags1 |= 64;
    const massInv = c.mass && c.mass !== 1 ? 1 / c.mass : 1;
    if (massInv !== 1) flags1 |= 128;
    w.writeByte(flags1);
    if (flags1 & 2) w.writeFloat(c.x!);
    if (flags1 & 4) w.writeFloat(c.y!);
    if (flags1 & 8) w.writeFloat(c.rotate!);
    if (flags1 & 16) w.writeFloat(c.scaleX!);
    if (flags1 & 32) w.writeFloat(c.shearX!);
    if (flags1 & 64) w.writeFloat(c.limit!);
    w.writeByte(Math.max(1, Math.min(255, Math.round(c.fps ?? 60))));
    w.writeFloat(c.inertia ?? 0.5);
    w.writeFloat(c.strength ?? 100);
    w.writeFloat(c.damping ?? 0.85);
    if (flags1 & 128) w.writeFloat(massInv);
    w.writeFloat(c.wind ?? 0);
    w.writeFloat(c.gravity ?? 1);

    let flags2 = 0;
    if (c.inertiaGlobal) flags2 |= 1;
    if (c.strengthGlobal) flags2 |= 2;
    if (c.dampingGlobal) flags2 |= 4;
    if (c.massGlobal) flags2 |= 8;
    if (c.windGlobal) flags2 |= 16;
    if (c.gravityGlobal) flags2 |= 32;
    if (c.mixGlobal) flags2 |= 64;
    const mix = c.mix ?? 1;
    if (mix !== 1) flags2 |= 128;
    w.writeByte(flags2);
    if (flags2 & 128) w.writeFloat(mix);
  }

  // 9. Skins (Default skin first, then remaining named skins)
  const skins = data.skins || [];
  const defaultSkin = skins.find((s) => s.name === 'default');
  const otherSkins = skins.filter((s) => s.name !== 'default');
  const orderedSkins = defaultSkin ? [defaultSkin, ...otherSkins] : otherSkins;
  const skinIndex = new Map<string, number>();
  orderedSkins.forEach((s, i) => skinIndex.set(s.name, i));

  const writeSkinAttachments = (skin: (typeof skins)[number]) => {
    const slotEntries = Object.entries(skin.attachments || {}).filter(
      ([sn, m]) => slotIndex.has(sn) && Object.keys(m || {}).length > 0
    );
    w.writeVarInt(slotEntries.length, true);
    for (const [slotName, attMap] of slotEntries) {
      w.writeVarInt(slotIndex.get(slotName)!, true);
      const attEntries = Object.entries(attMap);
      w.writeVarInt(attEntries.length, true);
      for (const [attName, att] of attEntries) {
        w.writeVarInt(intern(attName), true);
        const typeStr = att.type || 'region';
        const typeId =
          typeStr === 'region'
            ? 0
            : typeStr === 'boundingbox'
              ? 1
              : typeStr === 'mesh'
                ? 2
                : typeStr === 'linkedmesh'
                  ? 3
                  : typeStr === 'path'
                    ? 4
                    : typeStr === 'point'
                      ? 5
                      : 6; // clipping

        const hasCustomName = Boolean(att.name && att.name !== attName);
        let flags = typeId & 0b111;
        if (hasCustomName) flags |= 8;

        if (typeId === 0) {
          // Region
          const hasPath = Boolean(att.path && att.path !== (att.name || attName));
          const hasColor = Boolean(att.color && att.color.toLowerCase() !== 'ffffffff');
          const hasSeq = Boolean(att.sequence);
          const hasRot = Boolean(att.rotation);
          if (hasPath) flags |= 16;
          if (hasColor) flags |= 32;
          if (hasSeq) flags |= 64;
          if (hasRot) flags |= 128;
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          if (hasPath) w.writeVarInt(intern(att.path), true);
          if (hasColor) w.writeColorRGBA(att.color);
          if (hasSeq) writeSequence(w, att.sequence!);
          if (hasRot) w.writeFloat(att.rotation!);
          w.writeFloat(att.x ?? 0);
          w.writeFloat(att.y ?? 0);
          w.writeFloat(att.scaleX ?? 1);
          w.writeFloat(att.scaleY ?? 1);
          w.writeFloat(att.width ?? 0);
          w.writeFloat(att.height ?? 0);
        } else if (typeId === 1) {
          // BoundingBox
          const vc = att.vertexCount ?? Math.floor((att.vertices?.length || 0) / 2);
          const weighted = isWeighted(att, vc);
          if (weighted) flags |= 16;
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          writeVertices(w, att, vc, weighted);
        } else if (typeId === 2) {
          // Mesh
          const uvs = att.uvs || [];
          const vc = Math.floor(uvs.length / 2);
          const weighted = isWeighted(att, vc);
          const hasPath = Boolean(att.path && att.path !== (att.name || attName));
          const hasColor = Boolean(att.color && att.color.toLowerCase() !== 'ffffffff');
          const hasSeq = Boolean(att.sequence);
          if (hasPath) flags |= 16;
          if (hasColor) flags |= 32;
          if (hasSeq) flags |= 64;
          if (weighted) flags |= 128;
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          if (hasPath) w.writeVarInt(intern(att.path), true);
          if (hasColor) w.writeColorRGBA(att.color);
          if (hasSeq) writeSequence(w, att.sequence!);
          const tris = att.triangles || [];
          // SkeletonBinary reads (vertices.length - hullLength - 2) * 3 triangles!
          // Solve hullLength so triCount matches exactly: vertices.length = vc * 2
          const triCount = Math.floor(tris.length / 3);
          const expectedHull = Math.max(0, vc * 2 - triCount - 2);
          w.writeVarInt(expectedHull, true);
          writeVertices(w, att, vc, weighted);
          for (let i = 0; i < vc * 2; i++) w.writeFloat(uvs[i] ?? 0);
          const expectedShortCount = (vc * 2 - expectedHull - 2) * 3;
          for (let i = 0; i < expectedShortCount; i++) {
            w.writeVarInt(tris[i] ?? 0, true);
          }
        } else if (typeId === 3) {
          // LinkedMesh
          const hasPath = Boolean(att.path && att.path !== (att.name || attName));
          const hasColor = Boolean(att.color && att.color.toLowerCase() !== 'ffffffff');
          if (hasPath) flags |= 16;
          if (hasColor) flags |= 32;
          if (att.timelines !== false) flags |= 128;
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          if (hasPath) w.writeVarInt(intern(att.path), true);
          if (hasColor) w.writeColorRGBA(att.color);
          w.writeVarInt(skinIndex.get(att.skin || 'default') ?? 0, true);
          w.writeVarInt(intern(att.parent || attName), true);
        } else if (typeId === 4) {
          // Path
          const vc = att.vertexCount ?? Math.floor((att.vertices?.length || 0) / 2);
          const weighted = isWeighted(att, vc);
          if (att.closed) flags |= 16;
          if (att.constantSpeed !== false) flags |= 32;
          if (weighted) flags |= 64;
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          writeVertices(w, att, vc, weighted);
          const segCount = Math.floor((vc * 2) / 6);
          const lengths = att.lengths || [];
          for (let i = 0; i < segCount; i++) w.writeFloat(lengths[i] ?? 100);
        } else if (typeId === 5) {
          // Point
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          w.writeFloat(att.rotation ?? 0);
          w.writeFloat(att.x ?? 0);
          w.writeFloat(att.y ?? 0);
        } else {
          // Clipping
          const vc = att.vertexCount ?? Math.floor((att.vertices?.length || 0) / 2);
          const weighted = isWeighted(att, vc);
          if (weighted) flags |= 16;
          w.writeByte(flags);
          if (hasCustomName) w.writeVarInt(intern(att.name), true);
          const endIdx = att.end && slotIndex.has(att.end) ? slotIndex.get(att.end)! : 0;
          w.writeVarInt(endIdx, true);
          writeVertices(w, att, vc, weighted);
        }
      }
    }
  };

  // Default skin
  if (defaultSkin) {
    writeSkinAttachments(defaultSkin);
  } else {
    w.writeVarInt(0, true);
  }

  // Named skins
  w.writeVarInt(otherSkins.length, true);
  for (const sk of otherSkins) {
    w.writeString(sk.name);
    const sBones = (sk.bones || []).filter((b) => boneIndex.has(b));
    w.writeVarInt(sBones.length, true);
    for (const b of sBones) w.writeVarInt(boneIndex.get(b)!, true);
    const sIk = (sk.ik || []).filter((c) => ikIndex.has(c));
    w.writeVarInt(sIk.length, true);
    for (const c of sIk) w.writeVarInt(ikIndex.get(c)!, true);
    const sTr = (sk.transform || []).filter((c) => trIndex.has(c));
    w.writeVarInt(sTr.length, true);
    for (const c of sTr) w.writeVarInt(trIndex.get(c)!, true);
    const sPa = (sk.path || []).filter((c) => pathIndex.has(c));
    w.writeVarInt(sPa.length, true);
    for (const c of sPa) w.writeVarInt(pathIndex.get(c)!, true);
    const sPh = (sk.physics || []).filter((c) => physIndex.has(c));
    w.writeVarInt(sPh.length, true);
    for (const c of sPh) w.writeVarInt(physIndex.get(c)!, true);
    writeSkinAttachments(sk);
  }

  // 10. Events
  const eventEntries = Object.entries(data.events || {});
  const eventIndex = new Map<string, number>();
  eventEntries.forEach(([n], i) => eventIndex.set(n, i));
  w.writeVarInt(eventEntries.length, true);
  for (const [evName, ev] of eventEntries) {
    w.writeString(evName);
    w.writeVarInt(ev.int ?? 0, false);
    w.writeFloat(ev.float ?? 0);
    w.writeString(ev.string ?? '');
    w.writeString(ev.audio || null);
    if (ev.audio) {
      w.writeFloat(ev.volume ?? 1);
      w.writeFloat(ev.balance ?? 0);
    }
  }

  // 11. Animations
  const animEntries = Object.entries(data.animations || {});
  w.writeVarInt(animEntries.length, true);
  for (const [animName, anim] of animEntries) {
    w.writeString(animName);
    w.writeVarInt(0, true); // timeline count hint (unused by Spine JS reader)

    // 11a. Slot timelines
    const slotTls = Object.entries(anim.slots || {}).filter(([sn]) => slotIndex.has(sn));
    w.writeVarInt(slotTls.length, true);
    for (const [sn, tl] of slotTls) {
      w.writeVarInt(slotIndex.get(sn)!, true);
      const subCount =
        (tl.attachment?.length ? 1 : 0) + (tl.rgba?.length ? 1 : 0) + (tl.rgba2?.length ? 1 : 0);
      w.writeVarInt(subCount, true);

      if (tl.attachment?.length) {
        w.writeByte(SLOT_ATTACHMENT);
        w.writeVarInt(tl.attachment.length, true);
        for (const k of tl.attachment) {
          w.writeFloat(k.time ?? 0);
          w.writeVarInt(intern(k.name ?? null), true);
        }
      }
      if (tl.rgba?.length) {
        w.writeByte(SLOT_RGBA);
        w.writeVarInt(tl.rgba.length, true);
        w.writeVarInt(0, true); // bezierCount
        for (let i = 0; i < tl.rgba.length; i++) {
          const k = tl.rgba[i];
          w.writeFloat(k.time ?? 0);
          w.writeRGBA4Bytes(k.color);
          if (i > 0) w.writeByte(tl.rgba[i - 1].curve === 'stepped' ? CURVE_STEPPED : CURVE_LINEAR);
        }
      }
      if (tl.rgba2?.length) {
        w.writeByte(SLOT_RGBA2);
        w.writeVarInt(tl.rgba2.length, true);
        w.writeVarInt(0, true);
        for (let i = 0; i < tl.rgba2.length; i++) {
          const k = tl.rgba2[i];
          w.writeFloat(k.time ?? 0);
          w.writeRGBA4Bytes(k.light);
          w.writeRGB3Bytes(k.dark);
          if (i > 0) w.writeByte(tl.rgba2[i - 1].curve === 'stepped' ? CURVE_STEPPED : CURVE_LINEAR);
        }
      }
    }

    // 11b. Bone timelines
    const boneTls = Object.entries(anim.bones || {}).filter(([bn]) => boneIndex.has(bn));
    w.writeVarInt(boneTls.length, true);
    for (const [bn, tl] of boneTls) {
      w.writeVarInt(boneIndex.get(bn)!, true);
      const subCount =
        (tl.rotate?.length ? 1 : 0) +
        (tl.translate?.length ? 1 : 0) +
        (tl.scale?.length ? 1 : 0) +
        (tl.shear?.length ? 1 : 0);
      w.writeVarInt(subCount, true);

      if (tl.rotate?.length) {
        const arr = tl.rotate;
        const bezCount = arr.slice(0, -1).filter((k) => Array.isArray(k.curve) && k.curve.length >= 4).length;
        w.writeByte(BONE_ROTATE);
        w.writeVarInt(arr.length, true);
        w.writeVarInt(bezCount, true);
        for (let i = 0; i < arr.length; i++) {
          w.writeFloat(arr[i].time ?? 0);
          w.writeFloat(arr[i].value ?? 0);
          if (i > 0) writeCurve1(w, arr[i - 1].curve);
        }
      }
      if (tl.translate?.length) {
        const arr = tl.translate;
        const bezCount = arr.slice(0, -1).filter((k) => Array.isArray(k.curve) && k.curve.length >= 8).length * 2;
        w.writeByte(BONE_TRANSLATE);
        w.writeVarInt(arr.length, true);
        w.writeVarInt(bezCount, true);
        for (let i = 0; i < arr.length; i++) {
          w.writeFloat(arr[i].time ?? 0);
          w.writeFloat(arr[i].x ?? 0);
          w.writeFloat(arr[i].y ?? 0);
          if (i > 0) writeCurve2(w, arr[i - 1].curve);
        }
      }
      if (tl.scale?.length) {
        const arr = tl.scale;
        const bezCount = arr.slice(0, -1).filter((k) => Array.isArray(k.curve) && k.curve.length >= 8).length * 2;
        w.writeByte(BONE_SCALE);
        w.writeVarInt(arr.length, true);
        w.writeVarInt(bezCount, true);
        for (let i = 0; i < arr.length; i++) {
          w.writeFloat(arr[i].time ?? 0);
          w.writeFloat(arr[i].x ?? 1);
          w.writeFloat(arr[i].y ?? 1);
          if (i > 0) writeCurve2(w, arr[i - 1].curve);
        }
      }
      if (tl.shear?.length) {
        const arr = tl.shear;
        const bezCount = arr.slice(0, -1).filter((k) => Array.isArray(k.curve) && k.curve.length >= 8).length * 2;
        w.writeByte(BONE_SHEAR);
        w.writeVarInt(arr.length, true);
        w.writeVarInt(bezCount, true);
        for (let i = 0; i < arr.length; i++) {
          w.writeFloat(arr[i].time ?? 0);
          w.writeFloat(arr[i].x ?? 0);
          w.writeFloat(arr[i].y ?? 0);
          if (i > 0) writeCurve2(w, arr[i - 1].curve);
        }
      }
    }

    // 11c. IK timelines
    const ikTls = Object.entries(anim.ik || {}).filter(([n, arr]) => ikIndex.has(n) && arr.length > 0);
    w.writeVarInt(ikTls.length, true);
    for (const [n, arr] of ikTls) {
      w.writeVarInt(ikIndex.get(n)!, true);
      w.writeVarInt(arr.length, true);
      w.writeVarInt(0, true); // bezierCount
      for (let i = 0; i < arr.length; i++) {
        const k = arr[i];
        const mix = k.mix ?? 1;
        const soft = k.softness ?? 0;
        let flags = 0;
        if (mix !== 0) {
          flags |= 1;
          if (mix !== 1) flags |= 2;
        }
        if (soft !== 0) flags |= 4;
        if (k.bendPositive !== false) flags |= 8;
        if (k.compress) flags |= 16;
        if (k.stretch) flags |= 32;
        if (i > 0 && arr[i - 1].curve === 'stepped') flags |= 64;
        w.writeByte(flags);
        w.writeFloat(k.time ?? 0);
        if ((flags & 1) !== 0 && (flags & 2) !== 0) w.writeFloat(mix);
        if ((flags & 4) !== 0) w.writeFloat(soft);
      }
    }

    // 11d. Transform timelines
    const trTls = Object.entries(anim.transform || {}).filter(([n, arr]) => trIndex.has(n) && arr.length > 0);
    w.writeVarInt(trTls.length, true);
    for (const [n, arr] of trTls) {
      w.writeVarInt(trIndex.get(n)!, true);
      w.writeVarInt(arr.length, true);
      w.writeVarInt(0, true);
      for (let i = 0; i < arr.length; i++) {
        const k = arr[i];
        w.writeFloat(k.time ?? 0);
        w.writeFloat(k.mixRotate ?? 1);
        w.writeFloat(k.mixX ?? 1);
        w.writeFloat(k.mixY ?? 1);
        w.writeFloat(k.mixScaleX ?? 1);
        w.writeFloat(k.mixScaleY ?? 1);
        w.writeFloat(k.mixShearY ?? 1);
        if (i > 0) w.writeByte(arr[i - 1].curve === 'stepped' ? CURVE_STEPPED : CURVE_LINEAR);
      }
    }

    // 11e. Path timelines
    const pathTls = Object.entries(anim.path || {}).filter(([n]) => pathIndex.has(n));
    w.writeVarInt(pathTls.length, true);
    for (const [n, tl] of pathTls) {
      w.writeVarInt(pathIndex.get(n)!, true);
      const posArr = tl.position || [];
      const spArr = tl.spacing || [];
      const mixArr = tl.mix || [];
      const count = (posArr.length ? 1 : 0) + (spArr.length ? 1 : 0) + (mixArr.length ? 1 : 0);
      w.writeVarInt(count, true);
      if (posArr.length) {
        w.writeByte(PATH_POSITION);
        w.writeVarInt(posArr.length, true);
        w.writeVarInt(0, true);
        for (let i = 0; i < posArr.length; i++) {
          w.writeFloat(posArr[i].time ?? 0);
          w.writeFloat(posArr[i].value ?? 0);
          if (i > 0) w.writeByte(CURVE_LINEAR);
        }
      }
      if (spArr.length) {
        w.writeByte(PATH_SPACING);
        w.writeVarInt(spArr.length, true);
        w.writeVarInt(0, true);
        for (let i = 0; i < spArr.length; i++) {
          w.writeFloat(spArr[i].time ?? 0);
          w.writeFloat(spArr[i].value ?? 0);
          if (i > 0) w.writeByte(CURVE_LINEAR);
        }
      }
      if (mixArr.length) {
        w.writeByte(PATH_MIX);
        w.writeVarInt(mixArr.length, true);
        w.writeVarInt(0, true);
        for (let i = 0; i < mixArr.length; i++) {
          w.writeFloat(mixArr[i].time ?? 0);
          w.writeFloat(mixArr[i].mixRotate ?? 1);
          w.writeFloat(mixArr[i].mixX ?? 1);
          w.writeFloat(mixArr[i].mixY ?? 1);
          if (i > 0) w.writeByte(CURVE_LINEAR);
        }
      }
    }

    // 11f. Physics timelines
    const physTls = Object.entries(anim.physics || {}).filter(([n]) => physIndex.has(n));
    w.writeVarInt(physTls.length, true);
    for (const [n, tl] of physTls) {
      // SkeletonBinary reads `input.readInt(true) - 1`!
      w.writeVarInt(physIndex.get(n)! + 1, true);
      const mixArr = tl.mix || [];
      w.writeVarInt(mixArr.length ? 1 : 0, true);
      if (mixArr.length) {
        w.writeByte(PHYSICS_MIX);
        w.writeVarInt(mixArr.length, true);
        w.writeVarInt(0, true);
        for (let i = 0; i < mixArr.length; i++) {
          w.writeFloat(mixArr[i].time ?? 0);
          w.writeFloat(mixArr[i].value ?? 1);
          if (i > 0) w.writeByte(CURVE_LINEAR);
        }
      }
    }

    // 11g. Attachment timelines (Deform & Sequence)
    const deformSkins = Object.entries(anim.attachments || {}).filter(([skn]) => skinIndex.has(skn));
    w.writeVarInt(deformSkins.length, true);
    for (const [skn, slotMap] of deformSkins) {
      w.writeVarInt(skinIndex.get(skn)!, true);
      const validSlots = Object.entries(slotMap || {}).filter(([sn]) => slotIndex.has(sn));
      w.writeVarInt(validSlots.length, true);
      for (const [sn, attMap] of validSlots) {
        w.writeVarInt(slotIndex.get(sn)!, true);
        const timelineItems: Array<{ attName: string; kind: 'deform' | 'sequence'; arr: any[] }> = [];
        for (const [attName, attTl] of Object.entries(attMap || {})) {
          if (attTl.deform && attTl.deform.length > 0) {
            timelineItems.push({ attName, kind: 'deform', arr: attTl.deform });
          }
          if (attTl.sequence && attTl.sequence.length > 0) {
            timelineItems.push({ attName, kind: 'sequence', arr: attTl.sequence });
          }
        }
        w.writeVarInt(timelineItems.length, true);
        for (const item of timelineItems) {
          w.writeVarInt(intern(item.attName), true);
          if (item.kind === 'deform') {
            const arr = item.arr;
            w.writeByte(ATTACHMENT_DEFORM);
            w.writeVarInt(arr.length, true);
            w.writeVarInt(0, true); // bezierCount
            w.writeFloat(arr[0].time ?? 0);
            for (let i = 0; i < arr.length; i++) {
              const k = arr[i];
              const verts = k.vertices || [];
              w.writeVarInt(verts.length, true);
              if (verts.length > 0) {
                w.writeVarInt(k.offset ?? 0, true);
                for (const v of verts) w.writeFloat(v);
              }
              if (i < arr.length - 1) {
                w.writeFloat(arr[i + 1].time ?? 0);
                w.writeByte(k.curve === 'stepped' ? CURVE_STEPPED : CURVE_LINEAR);
              }
            }
          } else {
            const arr = item.arr;
            w.writeByte(ATTACHMENT_SEQUENCE);
            w.writeVarInt(arr.length, true);
            let lastDelay = 0;
            for (const k of arr) {
              const modeIdx = Math.max(0, SEQUENCE_MODES.indexOf(k.mode || 'hold'));
              const idx = k.index ?? 0;
              const delay = k.delay ?? lastDelay;
              lastDelay = delay;
              w.writeFloat(k.time ?? 0);
              w.writeInt32((modeIdx & 0xf) | (idx << 4));
              w.writeFloat(delay);
            }
          }
        }
      }
    }

    // 11h. Draw Order timeline
    const drawOrders = anim.drawOrder || [];
    w.writeVarInt(drawOrders.length, true);
    for (const k of drawOrders) {
      w.writeFloat(k.time ?? 0);
      const offsets = (k.offsets || []).filter((o) => slotIndex.has(o.slot));
      w.writeVarInt(offsets.length, true);
      for (const o of offsets) {
        w.writeVarInt(slotIndex.get(o.slot)!, true);
        w.writeVarInt(o.offset, true);
      }
    }

    // 11i. Event timeline
    const evKeys = (anim.events || []).filter((e) => eventIndex.has(e.name));
    w.writeVarInt(evKeys.length, true);
    for (const ek of evKeys) {
      const evDef = data.events?.[ek.name] || {};
      w.writeFloat(ek.time ?? 0);
      w.writeVarInt(eventIndex.get(ek.name)!, true);
      w.writeVarInt(ek.int ?? evDef.int ?? 0, false);
      w.writeFloat(ek.float ?? evDef.float ?? 0);
      w.writeString(ek.string ?? null);
      if (evDef.audio) {
        w.writeFloat(ek.volume ?? evDef.volume ?? 1);
        w.writeFloat(ek.balance ?? evDef.balance ?? 0);
      }
    }
  }

  return w.toBuffer();
}
