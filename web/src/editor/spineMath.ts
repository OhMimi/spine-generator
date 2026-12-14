import {
  CurveValue,
  SpineAnimation,
  SpineAttachment,
  SpineBone,
  SpineSkeletonData,
} from './types';

export interface BoneWorldTransform {
  name: string;
  worldX: number;
  worldY: number;
  a: number;
  b: number;
  c: number;
  d: number;
  worldRotation: number;
  worldScaleX: number;
  worldScaleY: number;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Computes Spine 4.2 world transform matrices for all bones in setup pose.
 */
export function computeBoneWorldTransforms(bones: SpineBone[]): Map<string, BoneWorldTransform> {
  const map = new Map<string, BoneWorldTransform>();

  for (const bone of bones) {
    const lx = bone.x ?? 0;
    const ly = bone.y ?? 0;
    const rot = bone.rotation ?? 0;
    const sx = bone.scaleX ?? 1;
    const sy = bone.scaleY ?? 1;
    const shx = bone.shearX ?? 0;
    const shy = bone.shearY ?? 0;

    const radX = degToRad(rot + shx);
    const radY = degToRad(rot + 90 + shy);
    const la = Math.cos(radX) * sx;
    const lb = Math.cos(radY) * sy;
    const lc = Math.sin(radX) * sx;
    const ld = Math.sin(radY) * sy;

    const parent = bone.parent ? map.get(bone.parent) : undefined;
    if (!parent) {
      map.set(bone.name, {
        name: bone.name,
        worldX: lx,
        worldY: ly,
        a: la,
        b: lb,
        c: lc,
        d: ld,
        worldRotation: rot,
        worldScaleX: sx,
        worldScaleY: sy,
      });
    } else {
      const worldX = parent.a * lx + parent.b * ly + parent.worldX;
      const worldY = parent.c * lx + parent.d * ly + parent.worldY;
      const a = parent.a * la + parent.b * lc;
      const b = parent.a * lb + parent.b * ld;
      const c = parent.c * la + parent.d * lc;
      const d = parent.c * lb + parent.d * ld;
      map.set(bone.name, {
        name: bone.name,
        worldX,
        worldY,
        a,
        b,
        c,
        d,
        worldRotation: radToDeg(Math.atan2(c, a)),
        worldScaleX: Math.hypot(a, c),
        worldScaleY: Math.hypot(b, d),
      });
    }
  }

  return map;
}

export function worldToLocal(
  parent: BoneWorldTransform | undefined,
  wx: number,
  wy: number
): { x: number; y: number } {
  if (!parent) return { x: wx, y: wy };
  const dx = wx - parent.worldX;
  const dy = wy - parent.worldY;
  const det = parent.a * parent.d - parent.b * parent.c;
  if (Math.abs(det) < 1e-8) return { x: dx, y: dy };
  const invDet = 1 / det;
  return {
    x: (dx * parent.d - dy * parent.b) * invDet,
    y: (dy * parent.a - dx * parent.c) * invDet,
  };
}

export function localToWorld(
  bone: BoneWorldTransform | undefined,
  lx: number,
  ly: number
): { x: number; y: number } {
  if (!bone) return { x: lx, y: ly };
  return {
    x: bone.a * lx + bone.b * ly + bone.worldX,
    y: bone.c * lx + bone.d * ly + bone.worldY,
  };
}

/**
 * Converts a Region attachment into a Spine 4.2 Mesh attachment with a subdivided grid.
 * Spine UVs have (0,0) at top-left, (1,1) at bottom-right; local coords are Y-up centered around (x, y).
 */
export function convertRegionToMesh(
  region: SpineAttachment,
  cols = 3,
  rows = 3
): SpineAttachment {
  const w = region.width ?? 100;
  const h = region.height ?? 100;
  const ox = region.x ?? 0;
  const oy = region.y ?? 0;
  const rotRad = degToRad(region.rotation ?? 0);
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const sx = region.scaleX ?? 1;
  const sy = region.scaleY ?? 1;

  const transformPt = (px: number, py: number): [number, number] => {
    const spx = px * sx;
    const spy = py * sy;
    return [
      round2(ox + spx * cos - spy * sin),
      round2(oy + spx * sin + spy * cos),
    ];
  };

  // Spine places hull vertices first (perimeter in order), then internal vertices
  const hullPoints: Array<{ gx: number; gy: number }> = [];
  // Top edge (left to right)
  for (let c = 0; c <= cols; c++) hullPoints.push({ gx: c, gy: 0 });
  // Right edge (top+1 to bottom)
  for (let r = 1; r <= rows; r++) hullPoints.push({ gx: cols, gy: r });
  // Bottom edge (right-1 to left)
  for (let c = cols - 1; c >= 0; c--) hullPoints.push({ gx: c, gy: rows });
  // Left edge (bottom-1 to top+1)
  for (let r = rows - 1; r >= 1; r--) hullPoints.push({ gx: 0, gy: r });

  const innerPoints: Array<{ gx: number; gy: number }> = [];
  for (let r = 1; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      innerPoints.push({ gx: c, gy: r });
    }
  }

  const allPoints = [...hullPoints, ...innerPoints];
  const gridToIndex = new Map<string, number>();
  const uvs: number[] = [];
  const vertices: number[] = [];

  allPoints.forEach((pt, idx) => {
    gridToIndex.set(`${pt.gx},${pt.gy}`, idx);
    const u = pt.gx / cols;
    const v = pt.gy / rows;
    uvs.push(round2(u), round2(v));
    const lx = (u - 0.5) * w;
    const ly = (0.5 - v) * h; // Y-up
    const [vx, vy] = transformPt(lx, ly);
    vertices.push(vx, vy);
  });

  const triangles: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i00 = gridToIndex.get(`${c},${r}`)!;
      const i10 = gridToIndex.get(`${c + 1},${r}`)!;
      const i01 = gridToIndex.get(`${c},${r + 1}`)!;
      const i11 = gridToIndex.get(`${c + 1},${r + 1}`)!;
      triangles.push(i00, i01, i10);
      triangles.push(i10, i01, i11);
    }
  }

  // Spine edges store vertex indices * 2
  const edges: number[] = [];
  for (let i = 0; i < hullPoints.length; i++) {
    const next = (i + 1) % hullPoints.length;
    edges.push(i * 2, next * 2);
  }

  return {
    type: 'mesh',
    path: region.path,
    color: region.color,
    width: w,
    height: h,
    uvs,
    vertices,
    triangles,
    hull: hullPoints.length,
    edges,
  };
}

/**
 * Checks whether a mesh attachment uses weighted vertices (vertices.length > uvs.length).
 */
export function isMeshWeighted(att: SpineAttachment): boolean {
  if (!att.uvs || !att.vertices) return false;
  return att.vertices.length > att.uvs.length;
}

export interface DecodedMeshVertex {
  index: number;
  u: number;
  v: number;
  /** World-space position for editing */
  worldX: number;
  worldY: number;
  /** Weights if weighted: array of { boneIndex, localX, localY, weight } */
  weights: Array<{ boneIndex: number; x: number; y: number; weight: number }>;
}

/**
 * Decodes either unweighted or weighted Spine 4.2 mesh vertices into world coordinates & weight entries.
 */
export function decodeMeshVertices(
  att: SpineAttachment,
  slotBoneName: string,
  bones: SpineBone[],
  boneWorld: Map<string, BoneWorldTransform>
): DecodedMeshVertex[] {
  const uvs = att.uvs || [];
  const verts = att.vertices || [];
  const count = Math.floor(uvs.length / 2);
  const result: DecodedMeshVertex[] = [];
  const slotTransform = boneWorld.get(slotBoneName);

  if (!isMeshWeighted(att)) {
    for (let i = 0; i < count; i++) {
      const lx = verts[i * 2] ?? 0;
      const ly = verts[i * 2 + 1] ?? 0;
      const wp = localToWorld(slotTransform, lx, ly);
      result.push({
        index: i,
        u: uvs[i * 2],
        v: uvs[i * 2 + 1],
        worldX: wp.x,
        worldY: wp.y,
        weights: [],
      });
    }
    return result;
  }

  let ptr = 0;
  for (let i = 0; i < count; i++) {
    const boneCount = verts[ptr++] || 0;
    let wx = 0;
    let wy = 0;
    const weights: DecodedMeshVertex['weights'] = [];
    for (let b = 0; b < boneCount; b++) {
      const boneIndex = verts[ptr++];
      const bx = verts[ptr++];
      const by = verts[ptr++];
      const w = verts[ptr++];
      const bone = bones[boneIndex];
      const bt = bone ? boneWorld.get(bone.name) : undefined;
      const pt = localToWorld(bt, bx, by);
      wx += pt.x * w;
      wy += pt.y * w;
      weights.push({ boneIndex, x: bx, y: by, weight: w });
    }
    result.push({
      index: i,
      u: uvs[i * 2],
      v: uvs[i * 2 + 1],
      worldX: wx,
      worldY: wy,
      weights,
    });
  }
  return result;
}

/**
 * Encodes DecodedMeshVertex[] back into Spine 4.2 `vertices` array.
 */
export function encodeMeshVertices(
  decoded: DecodedMeshVertex[],
  weighted: boolean,
  slotBoneName: string,
  boneWorld: Map<string, BoneWorldTransform>
): number[] {
  if (!weighted) {
    const slotTransform = boneWorld.get(slotBoneName);
    const out: number[] = [];
    for (const v of decoded) {
      const lp = worldToLocal(slotTransform, v.worldX, v.worldY);
      out.push(round2(lp.x), round2(lp.y));
    }
    return out;
  }

  const out: number[] = [];
  for (const v of decoded) {
    const valid = v.weights.filter((w) => w.weight > 0.0001);
    out.push(valid.length);
    for (const w of valid) {
      out.push(w.boneIndex, round2(w.x), round2(w.y), Math.round(w.weight * 10000) / 10000);
    }
  }
  return out;
}

/**
 * Spine Pro Auto-Weights: binds mesh vertices to the given boneIndices using smooth inverse-distance falloff.
 */
export function computeAutoWeights(
  att: SpineAttachment,
  boundBoneIndices: number[],
  slotBoneName: string,
  bones: SpineBone[],
  boneWorld: Map<string, BoneWorldTransform>
): number[] {
  if (boundBoneIndices.length === 0) return att.vertices || [];
  const decoded = decodeMeshVertices(att, slotBoneName, bones, boneWorld);

  const updated = decoded.map((v) => {
    const rawWeights: Array<{ boneIndex: number; raw: number; x: number; y: number }> = [];
    let sum = 0;

    for (const bIdx of boundBoneIndices) {
      const bone = bones[bIdx];
      if (!bone) continue;
      const bt = boneWorld.get(bone.name);
      if (!bt) continue;

      // Distance from vertex to bone segment [origin -> tip]
      const len = Math.max(bone.length || 20, 10);
      const ax = bt.worldX;
      const ay = bt.worldY;
      const bx = ax + bt.a * len;
      const by = ay + bt.c * len;

      const abx = bx - ax;
      const aby = by - ay;
      const abLenSq = abx * abx + aby * aby || 1;
      const t = clamp(((v.worldX - ax) * abx + (v.worldY - ay) * aby) / abLenSq, 0, 1);
      const px = ax + t * abx;
      const py = ay + t * aby;
      const dist = Math.hypot(v.worldX - px, v.worldY - py);
      const raw = 1 / Math.pow(dist + 8, 2.2);
      const lp = worldToLocal(bt, v.worldX, v.worldY);
      rawWeights.push({ boneIndex: bIdx, raw, x: lp.x, y: lp.y });
      sum += raw;
    }

    const weights = rawWeights
      .map((rw) => ({
        boneIndex: rw.boneIndex,
        x: rw.x,
        y: rw.y,
        weight: sum > 0 ? rw.raw / sum : 1 / rawWeights.length,
      }))
      .filter((w) => w.weight >= 0.01);

    // Re-normalize after pruning
    const wSum = weights.reduce((a, b) => a + b.weight, 0) || 1;
    weights.forEach((w) => (w.weight = w.weight / wSum));

    return { ...v, weights };
  });

  return encodeMeshVertices(updated, true, slotBoneName, boneWorld);
}

/**
 * Bowyer-Watson Delaunay Triangulation for 2D points (used by Meshes View -> Triangulate).
 */
export function delaunayTriangulate(points: Array<{ x: number; y: number }>): number[] {
  const n = points.length;
  if (n < 3) return [];

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const dx = maxX - minX || 100;
  const dy = maxY - minY || 100;
  const dmax = Math.max(dx, dy) * 10;
  const midx = (minX + maxX) / 2;
  const midy = (minY + maxY) / 2;

  const all = [
    ...points,
    { x: midx - dmax, y: midy - dmax },
    { x: midx, y: midy + dmax * 2 },
    { x: midx + dmax * 2, y: midy - dmax },
  ];

  let triangles: Array<[number, number, number]> = [[n, n + 1, n + 2]];

  const inCircumcircle = (
    p: { x: number; y: number },
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number }
  ) => {
    const ax = a.x - p.x;
    const ay = a.y - p.y;
    const bx = b.x - p.x;
    const by = b.y - p.y;
    const cx = c.x - p.x;
    const cy = c.y - p.y;
    const det =
      (ax * ax + ay * ay) * (bx * cy - cx * by) -
      (bx * bx + by * by) * (ax * cy - cx * ay) +
      (cx * cx + cy * cy) * (ax * by - bx * ay);
    const orient = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    return orient > 0 ? det > 0 : det < 0;
  };

  for (let i = 0; i < n; i++) {
    const p = all[i];
    const bad: Array<[number, number, number]> = [];
    for (const tri of triangles) {
      if (inCircumcircle(p, all[tri[0]], all[tri[1]], all[tri[2]])) {
        bad.push(tri);
      }
    }

    const edgeCounts = new Map<string, [number, number]>();
    const addEdge = (u: number, v: number) => {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (edgeCounts.has(key)) {
        edgeCounts.delete(key);
      } else {
        edgeCounts.set(key, [u, v]);
      }
    };

    for (const tri of bad) {
      addEdge(tri[0], tri[1]);
      addEdge(tri[1], tri[2]);
      addEdge(tri[2], tri[0]);
    }

    triangles = triangles.filter((t) => !bad.includes(t));
    for (const [u, v] of edgeCounts.values()) {
      triangles.push([u, v, i]);
    }
  }

  const out: number[] = [];
  for (const [a, b, c] of triangles) {
    if (a < n && b < n && c < n) {
      out.push(a, b, c);
    }
  }
  return out;
}

/**
 * Computes total duration (in seconds) of a Spine 4.2 animation.
 */
export function getAnimationDuration(anim?: SpineAnimation): number {
  if (!anim) return 1.0;
  let maxTime = 0;

  const scan = (arr?: Array<{ time?: number }>) => {
    if (!arr) return;
    for (const k of arr) {
      if ((k.time ?? 0) > maxTime) maxTime = k.time ?? 0;
    }
  };

  if (anim.bones) {
    for (const tl of Object.values(anim.bones)) {
      scan(tl.rotate);
      scan(tl.translate);
      scan(tl.scale);
      scan(tl.shear);
    }
  }
  if (anim.slots) {
    for (const tl of Object.values(anim.slots)) {
      scan(tl.attachment);
      scan(tl.rgba);
      scan(tl.rgba2);
    }
  }
  if (anim.ik) {
    for (const arr of Object.values(anim.ik)) scan(arr);
  }
  if (anim.transform) {
    for (const arr of Object.values(anim.transform)) scan(arr);
  }
  if (anim.drawOrder) scan(anim.drawOrder);
  if (anim.events) scan(anim.events);

  if (anim.attachments) {
    for (const skin of Object.values(anim.attachments)) {
      for (const slot of Object.values(skin)) {
        for (const att of Object.values(slot)) {
          scan(att.deform);
        }
      }
    }
  }

  return maxTime > 0 ? maxTime : 1.0;
}

/**
 * Evaluates a cubic Bezier segment for Spine 4.2 Graph Editor visualization.
 */
export function sampleCurveSegment(
  t0: number,
  v0: number,
  t1: number,
  v1: number,
  curve: CurveValue | undefined,
  steps = 20
): Array<{ t: number; v: number }> {
  if (curve === 'stepped') {
    return [
      { t: t0, v: v0 },
      { t: t1, v: v0 },
      { t: t1, v: v1 },
    ];
  }
  if (!Array.isArray(curve) || curve.length < 4) {
    return [
      { t: t0, v: v0 },
      { t: t1, v: v1 },
    ];
  }

  const [cx1, cy1, cx2, cy2] = curve;
  const pts: Array<{ t: number; v: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const inv = 1 - u;
    const t =
      inv * inv * inv * t0 +
      3 * inv * inv * u * cx1 +
      3 * inv * u * u * cx2 +
      u * u * u * t1;
    const v =
      inv * inv * inv * v0 +
      3 * inv * inv * u * cy1 +
      3 * inv * u * u * cy2 +
      u * u * u * v1;
    pts.push({ t, v });
  }
  return pts;
}

/**
 * Creates a default empty Spine 4.2 skeleton.
 */
export function createEmptySkeleton(name = 'NewSkeleton'): SpineSkeletonData {
  return {
    skeleton: {
      hash: 'spine42pro',
      spine: '4.2.0',
      x: -100,
      y: 0,
      width: 200,
      height: 200,
      fps: 30,
      images: './images/',
      audio: '',
    },
    bones: [{ name: 'root' }],
    slots: [],
    ik: [],
    transform: [],
    path: [],
    physics: [],
    skins: [{ name: 'default', attachments: {} }],
    events: {},
    animations: {
      animation: { bones: {} },
    },
  };
}

/**
 * Returns bound bone indices for a weighted mesh attachment.
 */
export function getMeshBoundBoneIndices(att: SpineAttachment): number[] {
  if (!isMeshWeighted(att) || !att.vertices || !att.uvs) return [];
  const set = new Set<number>();
  const verts = att.vertices;
  const count = Math.floor(att.uvs.length / 2);
  let ptr = 0;
  for (let i = 0; i < count; i++) {
    const bc = verts[ptr++] || 0;
    for (let b = 0; b < bc; b++) {
      const bIdx = verts[ptr++];
      set.add(bIdx);
      ptr += 3; // x, y, weight
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Computes Spine Pro Metrics for the current skeleton.
 */
export function computeSkeletonMetrics(data: SpineSkeletonData, activeSkins: string[]) {
  let totalVertices = 0;
  let totalTriangles = 0;
  let meshCount = 0;
  let regionCount = 0;
  let clippingCount = 0;
  let pathCount = 0;
  let bboxCount = 0;
  let pointCount = 0;
  let weightedMeshCount = 0;

  const skinSet = new Set(['default', ...activeSkins]);
  for (const skin of data.skins || []) {
    if (!skinSet.has(skin.name)) continue;
    for (const slotMap of Object.values(skin.attachments || {})) {
      for (const att of Object.values(slotMap || {})) {
        const type = att.type || 'region';
        if (type === 'region') {
          regionCount++;
          totalVertices += 4;
          totalTriangles += 2;
        } else if (type === 'mesh' || type === 'linkedmesh') {
          meshCount++;
          if (isMeshWeighted(att)) weightedMeshCount++;
          totalVertices += Math.floor((att.uvs?.length || 0) / 2);
          totalTriangles += Math.floor((att.triangles?.length || 0) / 3);
        } else if (type === 'clipping') {
          clippingCount++;
        } else if (type === 'path') {
          pathCount++;
        } else if (type === 'boundingbox') {
          bboxCount++;
        } else if (type === 'point') {
          pointCount++;
        }
      }
    }
  }

  let totalKeyframes = 0;
  for (const anim of Object.values(data.animations || {})) {
    for (const tl of Object.values(anim.bones || {})) {
      totalKeyframes +=
        (tl.rotate?.length || 0) +
        (tl.translate?.length || 0) +
        (tl.scale?.length || 0) +
        (tl.shear?.length || 0);
    }
    for (const tl of Object.values(anim.slots || {})) {
      totalKeyframes +=
        (tl.attachment?.length || 0) + (tl.rgba?.length || 0) + (tl.rgba2?.length || 0);
    }
    totalKeyframes += (anim.events?.length || 0) + (anim.drawOrder?.length || 0);
  }

  return {
    bones: data.bones?.length || 0,
    slots: data.slots?.length || 0,
    skins: data.skins?.length || 0,
    animations: Object.keys(data.animations || {}).length,
    ik: data.ik?.length || 0,
    transform: data.transform?.length || 0,
    path: data.path?.length || 0,
    physics: data.physics?.length || 0,
    events: Object.keys(data.events || {}).length,
    regionCount,
    meshCount,
    weightedMeshCount,
    clippingCount,
    pathCount,
    bboxCount,
    pointCount,
    totalVertices,
    totalTriangles,
    totalKeyframes,
  };
}

/**
 * Analytic 2-bone Inverse Kinematics solver (used by the interactive Pose tool).
 * Given parent world origin (px, py), lengths L1, L2, and target (tx, ty),
 * returns world angles (parentWorldDeg, childLocalDeg).
 */
export function solveTwoBoneIK(
  px: number,
  py: number,
  L1: number,
  L2: number,
  tx: number,
  ty: number,
  bendPositive = true
): { parentWorldDeg: number; childLocalDeg: number } {
  const dx = tx - px;
  const dy = ty - py;
  const len1 = Math.max(L1, 1);
  const len2 = Math.max(L2, 1);
  const dist = clamp(Math.hypot(dx, dy), Math.abs(len1 - len2) + 0.001, len1 + len2 - 0.001);

  const baseAngle = Math.atan2(dy, dx);
  const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
  const cosB = clamp((len1 * len1 + len2 * len2 - dist * dist) / (2 * len1 * len2), -1, 1);

  const angleA = Math.acos(cosA);
  const angleB = Math.acos(cosB);
  const dir = bendPositive ? 1 : -1;

  const parentWorldRad = baseAngle - dir * angleA;
  const childLocalRad = dir * (Math.PI - angleB);

  return {
    parentWorldDeg: round2(radToDeg(parentWorldRad)),
    childLocalDeg: round2(radToDeg(childLocalRad)),
  };
}

/**
 * Spine Pro Auto-Trace: samples a part image's alpha channel on an offscreen canvas,
 * traces the tight contour hull using radial ray-marching from the alpha centroid,
 * adds interior points, and Delaunay-triangulates into a tight Spine 4.2 Mesh!
 */
export async function traceImageToMesh(
  imageUrl: string,
  width: number,
  height: number,
  hullSamples = 16,
  alphaThreshold = 20
): Promise<SpineAttachment> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('無法載入圖片進行輪廓描邊'));
    im.src = imageUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 不可用');
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, img.width, img.height);

  // Compute alpha centroid
  let sumX = 0,
    sumY = 0,
    count = 0;
  for (let y = 0; y < img.height; y += 2) {
    for (let x = 0; x < img.width; x += 2) {
      if (data[(y * img.width + x) * 4 + 3] > alphaThreshold) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }
  const cx = count > 0 ? sumX / count : img.width / 2;
  const cy = count > 0 ? sumY / count : img.height / 2;
  const maxR = Math.hypot(img.width, img.height);

  // Radial raycast outward from centroid to find furthest opaque pixel along each ray
  const hullPts: Array<{ u: number; v: number; x: number; y: number }> = [];
  for (let i = 0; i < hullSamples; i++) {
    const angle = (i / hullSamples) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let bestR = 4;
    for (let r = 4; r < maxR; r += 2) {
      const px = Math.round(cx + dx * r);
      const py = Math.round(cy + dy * r);
      if (px < 0 || py < 0 || px >= img.width || py >= img.height) break;
      if (data[(py * img.width + px) * 4 + 3] > alphaThreshold) {
        bestR = r;
      }
    }
    // Slight 3px padding outward so edges aren't clipped
    const fx = clamp(cx + dx * (bestR + 3), 0, img.width);
    const fy = clamp(cy + dy * (bestR + 3), 0, img.height);
    const u = fx / img.width;
    const v = fy / img.height;
    hullPts.push({
      u: round2(u),
      v: round2(v),
      x: round2((u - 0.5) * width),
      y: round2((0.5 - v) * height),
    });
  }

  // Add centroid + 4 inner ring vertices for smooth deformation
  const innerPts: Array<{ u: number; v: number; x: number; y: number }> = [];
  const cu = cx / img.width;
  const cv = cy / img.height;
  innerPts.push({
    u: round2(cu),
    v: round2(cv),
    x: round2((cu - 0.5) * width),
    y: round2((0.5 - cv) * height),
  });
  for (let i = 0; i < 4; i++) {
    const h = hullPts[Math.floor((i * hullPts.length) / 4)];
    const u = (cu + h.u) / 2;
    const v = (cv + h.v) / 2;
    innerPts.push({
      u: round2(u),
      v: round2(v),
      x: round2((u - 0.5) * width),
      y: round2((0.5 - v) * height),
    });
  }

  const all = [...hullPts, ...innerPts];
  const uvs: number[] = [];
  const vertices: number[] = [];
  for (const p of all) {
    uvs.push(p.u, p.v);
    vertices.push(p.x, p.y);
  }

  const triangles = delaunayTriangulate(all.map((p) => ({ x: p.x, y: p.y })));
  const edges: number[] = [];
  for (let i = 0; i < hullPts.length; i++) {
    edges.push(i * 2, ((i + 1) % hullPts.length) * 2);
  }

  return {
    type: 'mesh',
    width,
    height,
    uvs,
    vertices,
    triangles,
    hull: hullPts.length,
    edges,
  };
}

/**
 * Applies a Weights Brush stroke at (brushWorldX, brushWorldY) to a mesh attachment.
 */
export function applyWeightsBrush(
  att: SpineAttachment,
  slotBoneName: string,
  bones: SpineBone[],
  boneWorld: Map<string, BoneWorldTransform>,
  brushWorldX: number,
  brushWorldY: number,
  radius: number,
  targetBoneIndex: number,
  mode: 'direct' | 'add' | 'remove' | 'smooth' | 'replace',
  strength: number
): number[] | null {
  const decoded = decodeMeshVertices(att, slotBoneName, bones, boneWorld);
  let changed = false;
  const targetBone = bones[targetBoneIndex];
  const targetBt = targetBone ? boneWorld.get(targetBone.name) : undefined;
  if (!targetBone || !targetBt) return null;

  // Ensure unweighted mesh converts to weighted first (bound 100% to slot's bone)
  const slotBoneIdx = Math.max(0, bones.findIndex((b) => b.name === slotBoneName));
  const slotBt = boneWorld.get(slotBoneName);
  for (const v of decoded) {
    if (v.weights.length === 0) {
      const lp = worldToLocal(slotBt, v.worldX, v.worldY);
      v.weights = [{ boneIndex: slotBoneIdx, x: lp.x, y: lp.y, weight: 1 }];
    }
  }

  for (const v of decoded) {
    const dist = Math.hypot(v.worldX - brushWorldX, v.worldY - brushWorldY);
    if (dist > radius) continue;
    changed = true;
    const falloff = 1 - dist / radius;
    const delta = strength * falloff * 0.35;

    let entry = v.weights.find((w) => w.boneIndex === targetBoneIndex);
    if (!entry && mode !== 'remove') {
      const lp = worldToLocal(targetBt, v.worldX, v.worldY);
      entry = { boneIndex: targetBoneIndex, x: lp.x, y: lp.y, weight: 0 };
      v.weights.push(entry);
    }

    if (mode === 'replace') {
      const lp = worldToLocal(targetBt, v.worldX, v.worldY);
      v.weights = [{ boneIndex: targetBoneIndex, x: lp.x, y: lp.y, weight: 1 }];
      continue;
    }

    if (entry) {
      if (mode === 'add' || mode === 'direct') {
        entry.weight = clamp(entry.weight + delta, 0, 1);
      } else if (mode === 'remove') {
        entry.weight = clamp(entry.weight - delta, 0, 1);
      } else if (mode === 'smooth') {
        entry.weight = clamp(entry.weight * (1 - delta) + 0.5 * delta, 0, 1);
      }
    }

    // Re-normalize remaining weights so sum === 1
    v.weights = v.weights.filter((w) => w.weight > 0.005);
    if (v.weights.length === 0) {
      const lp = worldToLocal(slotBt, v.worldX, v.worldY);
      v.weights = [{ boneIndex: slotBoneIdx, x: lp.x, y: lp.y, weight: 1 }];
    } else {
      const sum = v.weights.reduce((a, b) => a + b.weight, 0) || 1;
      v.weights.forEach((w) => (w.weight /= sum));
    }
  }

  if (!changed) return null;
  return encodeMeshVertices(decoded, true, slotBoneName, boneWorld);
}

/**
 * Deletes a vertex from an unweighted mesh attachment and re-triangulates via Delaunay.
 */
export function deleteMeshVertex(att: SpineAttachment, vertexIndex: number): SpineAttachment | null {
  if (!att.uvs || !att.vertices || isMeshWeighted(att)) return null;
  const count = Math.floor(att.uvs.length / 2);
  if (count <= 3 || vertexIndex < 0 || vertexIndex >= count) return null;

  const newUvs: number[] = [];
  const newVerts: number[] = [];
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    if (i === vertexIndex) continue;
    newUvs.push(att.uvs[i * 2], att.uvs[i * 2 + 1]);
    const vx = att.vertices[i * 2];
    const vy = att.vertices[i * 2 + 1];
    newVerts.push(vx, vy);
    pts.push({ x: vx, y: vy });
  }
  const triangles = delaunayTriangulate(pts);
  const hull = Math.min(att.hull ?? pts.length, pts.length);
  return {
    ...att,
    uvs: newUvs,
    vertices: newVerts,
    triangles: triangles.length >= 3 ? triangles : att.triangles,
    hull,
  };
}

/**
 * Spine Pro Mesh Weld: merges unweighted mesh vertices closer than `tolerance` pixels
 * and re-triangulates via Delaunay.
 */
export function weldMeshVertices(att: SpineAttachment, tolerance = 12): SpineAttachment | null {
  if (!att.uvs || !att.vertices || isMeshWeighted(att)) return null;
  const count = Math.floor(att.uvs.length / 2);
  if (count <= 3) return null;

  const kept: Array<{ u: number; v: number; x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const x = att.vertices[i * 2];
    const y = att.vertices[i * 2 + 1];
    const u = att.uvs[i * 2];
    const v = att.uvs[i * 2 + 1];
    const near = kept.find((p) => Math.hypot(p.x - x, p.y - y) <= tolerance);
    if (near) {
      near.x = round2((near.x + x) / 2);
      near.y = round2((near.y + y) / 2);
      near.u = round2((near.u + u) / 2);
      near.v = round2((near.v + v) / 2);
    } else {
      kept.push({ u, v, x, y });
    }
  }
  if (kept.length < 3 || kept.length === count) return null;

  const newUvs: number[] = [];
  const newVerts: number[] = [];
  for (const p of kept) {
    newUvs.push(p.u, p.v);
    newVerts.push(p.x, p.y);
  }
  const triangles = delaunayTriangulate(kept.map((p) => ({ x: p.x, y: p.y })));
  return {
    ...att,
    uvs: newUvs,
    vertices: newVerts,
    triangles: triangles.length >= 3 ? triangles : att.triangles,
    hull: Math.min(att.hull ?? kept.length, kept.length),
  };
}

