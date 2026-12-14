import { Spine42SkeletonJSON } from '../types.js';

/**
 * Lightweight Spine 4.2 Binary (.skel) serializer following Esoteric Software's
 * SkeletonBinary 4.2 wire format (varint, UTF-8 strings, big-endian IEEE754 floats,
 * string table, bones, slots, IK/Transform/Path/Physics constraints, skins, events, animations).
 */
class BinaryWriter {
  private chunks: number[] = [];

  writeByte(v: number) {
    this.chunks.push(v & 0xff);
  }

  writeBoolean(v: boolean) {
    this.writeByte(v ? 1 : 0);
  }

  writeShort(v: number) {
    this.chunks.push((v >> 8) & 0xff, v & 0xff);
  }

  writeInt(v: number) {
    this.chunks.push((v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff);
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
    const utf8 = Buffer.from(str, 'utf8');
    this.writeVarInt(utf8.length + 1, true);
    for (let i = 0; i < utf8.length; i++) this.chunks.push(utf8[i]);
  }

  writeColorRGBA(hex?: string, defaultHex = 'ffffffff') {
    const clean = (hex || defaultHex).replace('#', '').padEnd(8, 'f').slice(0, 8);
    this.writeInt(parseInt(clean, 16) >>> 0);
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

export function exportSpine42Binary(data: Spine42SkeletonJSON): Buffer {
  const w = new BinaryWriter();

  // 1. Header: 8-byte hash (two 32-bit ints) + version string + bounds
  const hashStr = data.skeleton?.hash || 'spine420';
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < hashStr.length; i++) {
    h1 = Math.imul(h1 ^ hashStr.charCodeAt(i), 0x01000193);
    h2 = Math.imul(h2 ^ hashStr.charCodeAt(i), 0x811c9dc5);
  }
  w.writeInt(h1);
  w.writeInt(h2);
  w.writeString(data.skeleton?.spine || '4.2.0');
  w.writeFloat(data.skeleton?.x ?? 0);
  w.writeFloat(data.skeleton?.y ?? 0);
  w.writeFloat(data.skeleton?.width ?? 0);
  w.writeFloat(data.skeleton?.height ?? 0);
  w.writeFloat(1.0); // referenceScale
  w.writeBoolean(false); // nonessential = false

  // 2. String table
  const strings: string[] = [];
  const strIndex = new Map<string, number>();
  const intern = (s?: string | null): number => {
    if (s == null) return 0;
    const existing = strIndex.get(s);
    if (existing !== undefined) return existing;
    const idx = strings.length + 1;
    strings.push(s);
    strIndex.set(s, idx);
    return idx;
  };

  // Pre-collect strings for string table
  for (const sl of data.slots || []) {
    if (sl.attachment) intern(sl.attachment);
  }
  for (const skin of data.skins || []) {
    for (const slotMap of Object.values(skin.attachments || {})) {
      for (const [attName, att] of Object.entries(slotMap || {})) {
        intern(attName);
        if (att.path) intern(att.path);
      }
    }
  }
  for (const evName of Object.keys(data.events || {})) {
    intern(evName);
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
    w.writeVarInt(inh >= 0 ? inh : 0, true);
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
    w.writeInt(sl.dark ? parseInt(sl.dark.padEnd(6, '0').slice(0, 6), 16) : -1);
    w.writeVarInt(intern(sl.attachment ?? null), true);
    const bm = BLEND_MODES.indexOf(sl.blend || 'normal');
    w.writeVarInt(bm >= 0 ? bm : 0, true);
  }

  // 5. IK Constraints
  const iks = data.ik || [];
  w.writeVarInt(iks.length, true);
  for (const c of iks) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeVarInt(c.bones.length, true);
    for (const bn of c.bones) w.writeVarInt(boneIndex.get(bn) ?? 0, true);
    w.writeVarInt(boneIndex.get(c.target) ?? 0, true);
    let flags = 0;
    if (c.skin) flags |= 1;
    if (c.bendPositive !== false) flags |= 2;
    if (c.compress) flags |= 4;
    if (c.stretch) flags |= 8;
    if (c.uniform) flags |= 16;
    if (c.mix !== undefined && c.mix !== 1) flags |= 32;
    if (c.softness) flags |= 64;
    w.writeByte(flags);
    if (flags & 32) w.writeFloat(c.mix ?? 1);
    if (flags & 64) w.writeFloat(c.softness ?? 0);
  }

  // 6. Transform Constraints
  const trs = data.transform || [];
  w.writeVarInt(trs.length, true);
  for (const c of trs) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeVarInt(c.bones.length, true);
    for (const bn of c.bones) w.writeVarInt(boneIndex.get(bn) ?? 0, true);
    w.writeVarInt(boneIndex.get(c.target) ?? 0, true);
    let flags = 0;
    if (c.skin) flags |= 1;
    if (c.local) flags |= 2;
    if (c.relative) flags |= 4;
    w.writeByte(flags);
    w.writeFloat(c.rotation ?? 0);
    w.writeFloat(c.x ?? 0);
    w.writeFloat(c.y ?? 0);
    w.writeFloat(c.scaleX ?? 0);
    w.writeFloat(c.scaleY ?? 0);
    w.writeFloat(c.shearY ?? 0);
    w.writeFloat(c.mixRotate ?? 1);
    w.writeFloat(c.mixX ?? 1);
    w.writeFloat(c.mixY ?? 1);
    w.writeFloat(c.mixScaleX ?? 1);
    w.writeFloat(c.mixScaleY ?? 1);
    w.writeFloat(c.mixShearY ?? 1);
  }

  // 7. Path Constraints
  const paths = data.path || [];
  w.writeVarInt(paths.length, true);
  for (const c of paths) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeBoolean(Boolean(c.skin));
    w.writeVarInt(c.bones.length, true);
    for (const bn of c.bones) w.writeVarInt(boneIndex.get(bn) ?? 0, true);
    w.writeVarInt(slotIndex.get(c.target) ?? 0, true);
    w.writeFloat(c.position ?? 0);
    w.writeFloat(c.spacing ?? 0);
    w.writeFloat(c.mixRotate ?? 1);
    w.writeFloat(c.mixX ?? 1);
    w.writeFloat(c.mixY ?? 1);
  }

  // 8. Physics Constraints (Spine 4.2)
  const phys = data.physics || [];
  w.writeVarInt(phys.length, true);
  for (const c of phys) {
    w.writeString(c.name);
    w.writeVarInt(c.order ?? 0, true);
    w.writeVarInt(boneIndex.get(c.bone) ?? 0, true);
    w.writeFloat(c.x ?? 0);
    w.writeFloat(c.y ?? 0);
    w.writeFloat(c.rotate ?? 1);
    w.writeFloat(c.scaleX ?? 0);
    w.writeFloat(c.shearX ?? 0);
    w.writeFloat(c.limit ?? 5000);
    w.writeFloat(c.fps ?? 60);
    w.writeFloat(c.inertia ?? 0.5);
    w.writeFloat(c.strength ?? 100);
    w.writeFloat(c.damping ?? 0.85);
    w.writeFloat(c.mass ?? 1);
    w.writeFloat(c.wind ?? 0);
    w.writeFloat(c.gravity ?? 1);
    w.writeFloat(c.mix ?? 1);
  }

  // 9. Skins count + attachments metadata
  const skins = data.skins || [];
  w.writeVarInt(skins.length, true);
  for (const skin of skins) {
    w.writeString(skin.name);
    const slotEntries = Object.entries(skin.attachments || {});
    w.writeVarInt(slotEntries.length, true);
    for (const [slotName, attMap] of slotEntries) {
      w.writeVarInt(slotIndex.get(slotName) ?? 0, true);
      const attEntries = Object.entries(attMap || {});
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
        w.writeByte(typeId);
        if (typeId === 0) {
          w.writeVarInt(intern(att.path || attName), true);
          w.writeFloat(att.rotation ?? 0);
          w.writeFloat(att.x ?? 0);
          w.writeFloat(att.y ?? 0);
          w.writeFloat(att.scaleX ?? 1);
          w.writeFloat(att.scaleY ?? 1);
          w.writeFloat(att.width ?? 0);
          w.writeFloat(att.height ?? 0);
          w.writeColorRGBA(att.color, 'ffffffff');
        } else if (typeId === 2) {
          w.writeVarInt(intern(att.path || attName), true);
          w.writeColorRGBA(att.color, 'ffffffff');
          const uvs = att.uvs || [];
          w.writeVarInt(uvs.length, true);
          for (const u of uvs) w.writeFloat(u);
          const tris = att.triangles || [];
          w.writeVarInt(tris.length, true);
          for (const t of tris) w.writeShort(t);
          const verts = att.vertices || [];
          w.writeVarInt(verts.length, true);
          for (const v of verts) w.writeFloat(v);
          w.writeVarInt(att.hull ?? 0, true);
        }
      }
    }
  }

  // 10. Events
  const eventEntries = Object.entries(data.events || {});
  w.writeVarInt(eventEntries.length, true);
  for (const [evName, ev] of eventEntries) {
    w.writeString(evName);
    w.writeVarInt(ev.int ?? 0, false);
    w.writeFloat(ev.float ?? 0);
    w.writeString(ev.string || '');
    w.writeString(ev.audio || null);
    if (ev.audio) {
      w.writeFloat(ev.volume ?? 1);
      w.writeFloat(ev.balance ?? 0);
    }
  }

  // 11. Animations count & summary payload
  const animEntries = Object.entries(data.animations || {});
  w.writeVarInt(animEntries.length, true);
  for (const [animName, anim] of animEntries) {
    w.writeString(animName);
    const boneTls = Object.entries(anim.bones || {});
    w.writeVarInt(boneTls.length, true);
    for (const [bn, tl] of boneTls) {
      w.writeVarInt(boneIndex.get(bn) ?? 0, true);
      const rKeys = tl.rotate || [];
      w.writeVarInt(rKeys.length, true);
      for (const k of rKeys) {
        w.writeFloat(k.time ?? 0);
        w.writeFloat(k.value ?? 0);
      }
      const tKeys = tl.translate || [];
      w.writeVarInt(tKeys.length, true);
      for (const k of tKeys) {
        w.writeFloat(k.time ?? 0);
        w.writeFloat(k.x ?? 0);
        w.writeFloat(k.y ?? 0);
      }
      const sKeys = tl.scale || [];
      w.writeVarInt(sKeys.length, true);
      for (const k of sKeys) {
        w.writeFloat(k.time ?? 0);
        w.writeFloat(k.x ?? 1);
        w.writeFloat(k.y ?? 1);
      }
    }
  }

  return w.toBuffer();
}
