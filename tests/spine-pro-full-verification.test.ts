import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { writePsd } from 'ag-psd';
import {
  AnimationState,
  AnimationStateData,
  AtlasAttachmentLoader,
  Physics,
  Skeleton,
  SkeletonBinary,
  SkeletonJson,
  Skin,
  Texture,
  TextureAtlas,
} from '../web/node_modules/@esotericsoftware/spine-canvas/dist/index.js';
import { createApp } from '../src/server/index.js';
import { exportSpine42Binary } from '../src/core/spine/binaryExporter.js';
import {
  applyWeightsBrush,
  computeAutoWeights,
  computeBoneWorldTransforms,
  computeSkeletonMetrics,
  convertRegionToMesh,
  decodeMeshVertices,
  delaunayTriangulate,
  deleteMeshVertex,
  isMeshWeighted,
  sampleCurveSegment,
  solveTwoBoneIK,
  weldMeshVertices,
} from '../web/src/editor/spineMath.js';
import { SpineSkeletonData } from '../web/src/editor/types.js';

/** Minimal headless Texture stub so official Spine 4.2 TextureAtlas loads in Node.js */
class HeadlessTexture extends Texture {
  constructor() {
    super({ width: 512, height: 512 } as any);
  }
  setFilters() {}
  setWraps() {}
  dispose() {}
}

describe('Spine 4.2 Professional — Official Runtime & Full Feature Verification', () => {
  /* =========================================================================
   * 1. SPINE PRO MATH ENGINE VERIFICATION
   * ========================================================================= */
  describe('1. Spine Pro Math Engine (Mesh, Delaunay, Weights, 2-Bone IK, Curves)', () => {
    it('converts a Region into a valid Spine 4.2 Mesh and runs Delaunay triangulation', () => {
      const mesh = convertRegionToMesh(
        { type: 'region', path: 'torso', x: 0, y: 0, width: 120, height: 160 },
        3,
        3
      );
      expect(mesh.type).toBe('mesh');
      expect(mesh.hull).toBe(12); // 3x3 grid perimeter has 12 hull points
      expect(mesh.uvs?.length).toBe(32); // 16 vertices * 2
      expect(mesh.vertices?.length).toBe(32);
      expect((mesh.triangles?.length || 0) % 3).toBe(0);

      // Verify all UVs are normalized in [0, 1]
      for (const u of mesh.uvs || []) {
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThanOrEqual(1);
      }

      // Re-triangulate via Bowyer-Watson Delaunay
      const pts = [];
      for (let i = 0; i < (mesh.vertices?.length || 0); i += 2) {
        pts.push({ x: mesh.vertices![i], y: mesh.vertices![i + 1] });
      }
      const tris = delaunayTriangulate(pts);
      expect(tris.length).toBeGreaterThanOrEqual(18 * 3);
      for (const idx of tris) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(pts.length);
      }

      // Verify deleteMeshVertex removes 1 vertex and re-triangulates
      const afterDel = deleteMeshVertex(mesh, 15);
      expect(afterDel).not.toBeNull();
      expect(afterDel!.uvs!.length).toBe(30); // 15 vertices * 2
      expect(afterDel!.triangles!.length).toBeGreaterThanOrEqual(3);

      // Verify weldMeshVertices merges close vertices
      const dupMesh = {
        ...mesh,
        uvs: [...mesh.uvs!, mesh.uvs![0], mesh.uvs![1]],
        vertices: [...mesh.vertices!, mesh.vertices![0] + 2, mesh.vertices![1] + 2],
      };
      const welded = weldMeshVertices(dupMesh, 10);
      expect(welded).not.toBeNull();
      expect(welded!.uvs!.length).toBeLessThan(dupMesh.uvs.length);
    });

    it('computes normalized Auto Weights and applies Weights Brush strokes', () => {
      const bones = [
        { name: 'root', x: 0, y: 0, length: 0 },
        { name: 'upper', parent: 'root', x: 0, y: 0, length: 60, rotation: 90 },
        { name: 'lower', parent: 'upper', x: 60, y: 0, length: 60, rotation: 0 },
      ];
      const world = computeBoneWorldTransforms(bones);
      const mesh = convertRegionToMesh({ type: 'region', width: 60, height: 120, x: 0, y: 60 }, 2, 3);

      const weightedVerts = computeAutoWeights(mesh, [1, 2], 'upper', bones, world);
      const weightedMesh = { ...mesh, vertices: weightedVerts };
      expect(isMeshWeighted(weightedMesh)).toBe(true);

      const decoded = decodeMeshVertices(weightedMesh, 'upper', bones, world);
      expect(decoded.length).toBe(12);
      for (const v of decoded) {
        const sum = v.weights.reduce((acc, w) => acc + w.weight, 0);
        expect(sum).toBeCloseTo(1.0, 2);
      }

      // Apply Weights Brush ('replace' and 'add')
      const painted = applyWeightsBrush(
        weightedMesh,
        'upper',
        bones,
        world,
        0,
        60,
        200,
        2,
        'add',
        0.8
      );
      expect(painted).not.toBeNull();
      const afterPaint = decodeMeshVertices({ ...mesh, vertices: painted! }, 'upper', bones, world);
      for (const v of afterPaint) {
        const sum = v.weights.reduce((acc, w) => acc + w.weight, 0);
        expect(sum).toBeCloseTo(1.0, 2);
      }
    });

    it('solves 2-Bone IK accurately so end-effector reaches target coordinates', () => {
      const L1 = 60;
      const L2 = 50;
      const tx = 70;
      const ty = 45;
      const { parentWorldDeg, childLocalDeg } = solveTwoBoneIK(0, 0, L1, L2, tx, ty, true);

      const r1 = (parentWorldDeg * Math.PI) / 180;
      const r2 = ((parentWorldDeg + childLocalDeg) * Math.PI) / 180;
      const endX = Math.cos(r1) * L1 + Math.cos(r2) * L2;
      const endY = Math.sin(r1) * L1 + Math.sin(r2) * L2;

      expect(endX).toBeCloseTo(tx, 1);
      expect(endY).toBeCloseTo(ty, 1);
    });

    it('samples Linear, Stepped, and Cubic Bezier animation curves', () => {
      const linear = sampleCurveSegment(0, 0, 1, 100, undefined);
      expect(linear).toEqual([
        { t: 0, v: 0 },
        { t: 1, v: 100 },
      ]);

      const stepped = sampleCurveSegment(0, 0, 1, 100, 'stepped');
      expect(stepped).toEqual([
        { t: 0, v: 0 },
        { t: 1, v: 0 },
        { t: 1, v: 100 },
      ]);

      const bezier = sampleCurveSegment(0, 0, 1, 100, [0.42, 0, 0.58, 100], 10);
      expect(bezier.length).toBe(11);
      expect(bezier[0]).toEqual({ t: 0, v: 0 });
      expect(bezier[10]).toEqual({ t: 1, v: 100 });
      expect(bezier[5].v).toBeCloseTo(50, 0);
    });
  });

  /* =========================================================================
   * 2. OFFICIAL @esotericsoftware/spine-canvas 4.2 RUNTIME VERIFICATION
   * ========================================================================= */
  describe('2. Official Spine 4.2 Runtime Parse & Simulation Check', () => {
    it('loads, simulates, and mixes every Spine 4.2 Pro feature inside official SkeletonJson & Skeleton', () => {
      const bones = [
        { name: 'root' },
        { name: 'hip', parent: 'root', x: 0, y: 80, length: 40 },
        { name: 'arm_upper', parent: 'hip', x: 20, y: 30, length: 50, rotation: -30 },
        { name: 'arm_lower', parent: 'arm_upper', x: 50, y: 0, length: 45, rotation: 20 },
        { name: 'ik_target', parent: 'root', x: 90, y: 110, length: 15 },
        { name: 'cape', parent: 'hip', x: -15, y: 25, length: 55, rotation: -110 },
        { name: 'follower', parent: 'root', x: 0, y: 0, length: 25 },
        { name: 'path_bone', parent: 'root', x: 0, y: 0, length: 30 },
        { name: 'armor_crest', parent: 'hip', x: 0, y: 40, length: 20, skin: true },
      ];
      const world = computeBoneWorldTransforms(bones);
      const baseMesh = convertRegionToMesh({ type: 'region', path: 'torso', width: 80, height: 100 }, 2, 2);
      const weightedVerts = computeAutoWeights(baseMesh, [1, 2], 'hip', bones, world);
      const unweightedMesh = convertRegionToMesh({ type: 'region', path: 'cape', width: 60, height: 90 }, 2, 2);

      const skeletonJsonData: SpineSkeletonData = {
        skeleton: {
          hash: 'pro_verify',
          spine: '4.2.0',
          x: -100,
          y: 0,
          width: 200,
          height: 200,
          fps: 30,
          images: './images/',
          audio: './audio/',
        },
        bones,
        slots: [
          { name: 'clip_slot', bone: 'root', attachment: 'mask_clip' },
          { name: 'torso_slot', bone: 'hip', attachment: 'torso_mesh', color: 'ffffffff', dark: '112233', blend: 'normal' },
          { name: 'cape_slot', bone: 'cape', attachment: 'cape_region', blend: 'additive' },
          { name: 'path_slot', bone: 'root', attachment: 'motion_path' },
          { name: 'bbox_slot', bone: 'hip', attachment: 'hitbox' },
          { name: 'point_slot', bone: 'arm_lower', attachment: 'muzzle_point' },
          { name: 'crest_slot', bone: 'armor_crest', attachment: 'crest_placeholder' },
        ],
        ik: [
          {
            name: 'arm_ik',
            order: 0,
            bones: ['arm_upper', 'arm_lower'],
            target: 'ik_target',
            mix: 1,
            softness: 4,
            bendPositive: true,
            compress: true,
            stretch: true,
          },
        ],
        transform: [
          {
            name: 'follow_tr',
            order: 1,
            bones: ['follower'],
            target: 'hip',
            rotation: 15,
            x: 10,
            y: -5,
            mixRotate: 0.8,
            mixX: 0.5,
            mixY: 0.5,
          },
        ],
        path: [
          {
            name: 'follow_path',
            order: 2,
            bones: ['path_bone'],
            target: 'path_slot',
            positionMode: 'percent',
            spacingMode: 'length',
            rotateMode: 'tangent',
            position: 0.35,
            spacing: 0,
            mixRotate: 1,
            mixX: 1,
            mixY: 1,
          },
        ],
        physics: [
          {
            name: 'cape_physics',
            order: 3,
            bone: 'cape',
            rotate: 1,
            inertia: 0.6,
            strength: 120,
            damping: 0.85,
            mass: 1,
            wind: 2,
            gravity: 1,
            mix: 1,
          },
        ],
        skins: [
          {
            name: 'default',
            attachments: {
              clip_slot: {
                mask_clip: {
                  type: 'clipping',
                  end: 'cape_slot',
                  vertexCount: 4,
                  vertices: [-120, -20, 120, -20, 120, 220, -120, 220],
                },
              },
              torso_slot: {
                torso_mesh: { ...baseMesh, vertices: weightedVerts },
              },
              cape_slot: {
                cape_region: {
                  type: 'region',
                  path: 'cape_seq_',
                  x: 0,
                  y: 0,
                  width: 60,
                  height: 90,
                  sequence: { count: 2, start: 1, digits: 2, setup: 0 },
                },
                cape_ffd: unweightedMesh,
              },
              path_slot: {
                motion_path: {
                  type: 'path',
                  closed: false,
                  constantSpeed: true,
                  vertexCount: 6,
                  lengths: [120],
                  vertices: [-80, 0, -60, 0, -20, 40, 20, 40, 60, 0, 80, 0],
                },
              },
              bbox_slot: {
                hitbox: {
                  type: 'boundingbox',
                  vertexCount: 4,
                  vertices: [-30, -40, 30, -40, 30, 40, -30, 40],
                },
              },
              point_slot: {
                muzzle_point: { type: 'point', x: 45, y: 0, rotation: 0 },
              },
            },
          },
          {
            name: 'gold_armor',
            bones: ['armor_crest'],
            attachments: {
              torso_slot: {
                torso_linked: {
                  type: 'linkedmesh',
                  skin: 'default',
                  parent: 'torso_mesh',
                  path: 'torso',
                  width: 80,
                  height: 100,
                  timelines: true,
                },
              },
              crest_slot: {
                crest_placeholder: {
                  type: 'region',
                  path: 'cape',
                  width: 40,
                  height: 40,
                },
              },
            },
          },
        ],
        events: {
          slash_sfx: { int: 1, float: 0.5, string: 'hit', audio: 'slash.wav', volume: 0.9, balance: 0 },
        },
        animations: {
          action: {
            bones: {
              hip: {
                rotate: [
                  { time: 0, value: 0, curve: [0.2, 0, 0.3, 12] },
                  { time: 0.5, value: 12, curve: 'stepped' },
                  { time: 1.0, value: 0 },
                ],
                translate: [
                  { time: 0, x: 0, y: 0, curve: [0.15, 0, 0.35, 10, 0.15, 0, 0.35, 15] },
                  { time: 0.5, x: 10, y: 15 },
                  { time: 1.0, x: 0, y: 0 },
                ],
                shear: [
                  { time: 0, x: 0, y: 0, curve: [0.2, 0, 0.3, 5, 0.2, 0, 0.3, -3] },
                  { time: 0.5, x: 5, y: -3 },
                ],
              },
              ik_target: {
                translate: [
                  { time: 0, x: 0, y: 0 },
                  { time: 0.5, x: 25, y: 30 },
                  { time: 1.0, x: 0, y: 0 },
                ],
              },
            },
            slots: {
              torso_slot: {
                rgba2: [
                  { time: 0, light: 'ffffffff', dark: '000000' },
                  { time: 0.5, light: 'ffeeccff', dark: '221100' },
                ],
              },
              cape_slot: {
                rgba: [
                  { time: 0, color: 'ffffffff' },
                  { time: 0.5, color: 'ff8844ff' },
                  { time: 1.0, color: 'ffffffff' },
                ],
              },
            },
            attachments: {
              default: {
                torso_slot: {
                  torso_mesh: {
                    deform: [
                      { time: 0, offset: 0, vertices: [0, 0, 0, 0] },
                      { time: 0.5, offset: 0, vertices: [3, -2, 1, 4] },
                    ],
                  },
                },
                cape_slot: {
                  cape_region: {
                    sequence: [
                      { time: 0, mode: 'loop', index: 0, delay: 0.1 },
                      { time: 0.5, mode: 'hold', index: 1, delay: 0.1 },
                    ],
                  },
                  cape_ffd: {
                    deform: [
                      { time: 0, offset: 0, vertices: [0, 0, 0, 0] },
                      { time: 0.5, offset: 0, vertices: [8, -4, -6, 5] },
                      { time: 1.0, offset: 0, vertices: [0, 0, 0, 0] },
                    ],
                  },
                },
              },
            },
            drawOrder: [
              { time: 0, offsets: [] },
              { time: 0.5, offsets: [{ slot: 'torso_slot', offset: 1 }] },
            ],
            ik: {
              arm_ik: [
                { time: 0, mix: 1, softness: 4, bendPositive: true },
                { time: 0.5, mix: 0.5, softness: 8, bendPositive: false },
              ],
            },
            transform: {
              follow_tr: [
                { time: 0, mixRotate: 0.8, mixX: 0.5, mixY: 0.5 },
                { time: 0.5, mixRotate: 1, mixX: 1, mixY: 1 },
              ],
            },
            events: [{ time: 0.25, name: 'slash_sfx', string: 'crit' }],
          },
        },
      };

      // Build matching Spine 4.2 Atlas (including sequence frames cape_seq_01, cape_seq_02)
      const atlasText = [
        'skeleton.png',
        'size:512,512',
        'filter:Linear,Linear',
        'pma:false',
        'torso',
        '  bounds:4,4,80,100',
        'cape',
        '  bounds:90,4,60,90',
        'cape_seq_01',
        '  bounds:160,4,60,90',
        'cape_seq_02',
        '  bounds:230,4,60,90',
        '',
      ].join('\n');

      const atlas = new TextureAtlas(atlasText);
      const tex = new HeadlessTexture();
      for (const page of atlas.pages) page.setTexture(tex);

      const loader = new AtlasAttachmentLoader(atlas);
      const parser = new SkeletonJson(loader);
      const runtimeData = parser.readSkeletonData(skeletonJsonData);

      // Verify every Pro feature parsed cleanly into the official Spine 4.2 Runtime!
      expect(runtimeData.bones.length).toBe(9);
      expect(runtimeData.slots.length).toBe(7);
      expect(runtimeData.ikConstraints.length).toBe(1);
      expect(runtimeData.transformConstraints.length).toBe(1);
      expect(runtimeData.pathConstraints.length).toBe(1);
      expect(runtimeData.physicsConstraints.length).toBe(1);
      expect(runtimeData.skins.length).toBe(2);
      expect(runtimeData.events.length).toBe(1);
      expect(runtimeData.animations.length).toBe(1);

      // Combine multiple skins (Skins View behavior)
      const skeleton = new Skeleton(runtimeData);
      const combinedSkin = new Skin('combined');
      combinedSkin.addSkin(runtimeData.defaultSkin!);
      combinedSkin.addSkin(runtimeData.findSkin('gold_armor')!);
      skeleton.setSkin(combinedSkin);
      skeleton.setSlotsToSetupPose();
      skeleton.setToSetupPose();

      // Simulate animation + Physics + IK + Transform + Path across frames
      const stateData = new AnimationStateData(runtimeData);
      const state = new AnimationState(stateData);
      state.setAnimation(0, 'action', true);

      const triggeredEvents: string[] = [];
      state.addListener({
        event: (_entry, ev) => triggeredEvents.push(ev.data.name),
      });

      for (let frame = 0; frame < 30; frame++) {
        const dt = 1 / 30;
        state.update(dt);
        state.apply(skeleton);
        skeleton.update(dt);
        skeleton.updateWorldTransform(Physics.update);
        for (const b of skeleton.bones) {
          expect(Number.isFinite(b.worldX)).toBe(true);
          expect(Number.isFinite(b.worldY)).toBe(true);
        }
      }

      // Verify Event fired during playback
      expect(triggeredEvents).toContain('slash_sfx');

      // Verify Metrics helper
      const metrics = computeSkeletonMetrics(skeletonJsonData, ['default', 'gold_armor']);
      expect(metrics.ik).toBe(1);
      expect(metrics.transform).toBe(1);
      expect(metrics.path).toBe(1);
      expect(metrics.physics).toBe(1);
      expect(metrics.clippingCount).toBe(1);
      expect(metrics.weightedMeshCount).toBe(1);
      expect(metrics.meshCount).toBe(3); // torso_mesh + cape_ffd + torso_linked

      // ALSO verify 100% official Spine 4.2 SkeletonBinary (.skel) round-trip!
      const skelBinaryBuf = exportSpine42Binary(skeletonJsonData as any);
      const binaryParser = new SkeletonBinary(loader);
      const binaryRuntimeData = binaryParser.readSkeletonData(new Uint8Array(skelBinaryBuf));

      expect(binaryRuntimeData.bones.length).toBe(runtimeData.bones.length);
      expect(binaryRuntimeData.slots.length).toBe(runtimeData.slots.length);
      expect(binaryRuntimeData.ikConstraints.length).toBe(1);
      expect(binaryRuntimeData.transformConstraints.length).toBe(1);
      expect(binaryRuntimeData.pathConstraints.length).toBe(1);
      expect(binaryRuntimeData.physicsConstraints.length).toBe(1);
      expect(binaryRuntimeData.skins.length).toBe(2);
      expect(binaryRuntimeData.events.length).toBe(1);
      expect(binaryRuntimeData.animations.length).toBe(1);

      // Simulate binary-loaded skeleton across 15 frames with Physics + IK + Deform + DrawOrder + Events
      const binSkeleton = new Skeleton(binaryRuntimeData);
      const binCombined = new Skin('bin_combined');
      binCombined.addSkin(binaryRuntimeData.defaultSkin!);
      binCombined.addSkin(binaryRuntimeData.findSkin('gold_armor')!);
      binSkeleton.setSkin(binCombined);
      binSkeleton.setSlotsToSetupPose();
      binSkeleton.setToSetupPose();

      const binState = new AnimationState(new AnimationStateData(binaryRuntimeData));
      binState.setAnimation(0, 'action', true);
      const binEvents: string[] = [];
      binState.addListener({ event: (_e, ev) => binEvents.push(ev.data.name) });
      for (let f = 0; f < 15; f++) {
        binState.update(1 / 30);
        binState.apply(binSkeleton);
        binSkeleton.update(1 / 30);
        binSkeleton.updateWorldTransform(Physics.update);
        for (const b of binSkeleton.bones) {
          expect(Number.isFinite(b.worldX)).toBe(true);
          expect(Number.isFinite(b.worldY)).toBe(true);
        }
      }
      expect(binEvents).toContain('slash_sfx');
    });
  });

  /* =========================================================================
   * 3. FULL BACKEND REST API INTEGRATION VERIFICATION
   * ========================================================================= */
  describe('3. Full Backend REST API (Save, Atlas Repack, Audio, .skel, ZIP Import, PSD Import)', () => {
    let tmpDir = '';
    let server: ReturnType<ReturnType<typeof createApp>['listen']>;
    let baseUrl = '';
    let createdAssetId = '';

    beforeAll(async () => {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spine-pro-e2e-'));
      const app = createApp(tmpDir);
      await new Promise<void>((resolve) => {
        server = app.listen(0, () => {
          const { port } = server.address() as AddressInfo;
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await fs.rm(tmpDir, { recursive: true, force: true });
    });

    it('generates an asset, saves Pro skeleton edits, repacks Atlas, uploads Audio, exports .skel, and re-imports ZIP', async () => {
      // 1. Generate base asset via mock AI
      const genRes = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Cyberpunk Knight',
          category: 'character',
          style: 'anime',
          provider: 'mock',
        }),
      });
      expect(genRes.status).toBe(200);
      const asset = await genRes.json();
      createdAssetId = asset.id;
      expect(createdAssetId).toBeTruthy();

      // 2. Fetch skeleton.json, add a Spine 4.2 Physics Constraint, and PUT save back
      const skelJson = await fetch(`${baseUrl}${asset.urls.skeletonJson}`).then((r) => r.json());
      skelJson.physics = [
        { name: 'cape_phys', order: 0, bone: skelJson.bones[1]?.name || 'root', inertia: 0.5, strength: 100, damping: 0.85, mix: 1 },
      ];
      const saveRes = await fetch(`${baseUrl}/api/assets/${createdAssetId}/skeleton`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(skelJson),
      });
      expect(saveRes.status).toBe(200);

      // Verify saved on disk
      const reloaded = await fetch(`${baseUrl}${asset.urls.skeletonJson}`).then((r) => r.json());
      expect(reloaded.physics?.length).toBe(1);
      expect(reloaded.physics[0].name).toBe('cape_phys');

      // 3. Upload a new PNG part image & verify Texture Atlas repacked
      const newPartPng = await sharp({
        create: { width: 48, height: 48, channels: 4, background: { r: 255, g: 120, b: 0, alpha: 1 } },
      })
        .png()
        .toBuffer();
      const imgForm = new FormData();
      imgForm.append('image', new Blob([new Uint8Array(newPartPng)], { type: 'image/png' }), 'shield.png');
      imgForm.append('name', 'shield');
      const imgRes = await fetch(`${baseUrl}/api/assets/${createdAssetId}/images`, {
        method: 'POST',
        body: imgForm,
      });
      expect(imgRes.status).toBe(200);
      const imgData = await imgRes.json();
      expect(imgData.name).toBe('shield');
      expect(imgData.atlasText).toContain('shield');

      // 4. Upload Audio file & verify list endpoint
      const dummyWav = Buffer.from('RIFF$\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00D\xac\x00\x00\x88X\x01\x00\x02\x00\x10\x00data\x00\x00\x00\x00', 'binary');
      const audForm = new FormData();
      audForm.append('audio', new Blob([new Uint8Array(dummyWav)], { type: 'audio/wav' }), 'swing.wav');
      const audRes = await fetch(`${baseUrl}/api/assets/${createdAssetId}/audio`, {
        method: 'POST',
        body: audForm,
      });
      expect(audRes.status).toBe(200);
      const audList = await fetch(`${baseUrl}/api/assets/${createdAssetId}/audio`).then((r) => r.json());
      expect(audList.files.some((f: any) => f.name === 'swing.wav')).toBe(true);

      // 5. Export Binary .skel
      const skelBinRes = await fetch(`${baseUrl}/api/assets/${createdAssetId}/export-skel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reloaded),
      });
      expect(skelBinRes.status).toBe(200);
      const skelBuf = Buffer.from(await skelBinRes.arrayBuffer());
      expect(skelBuf.length).toBeGreaterThan(50);
      expect(skelBuf.toString('utf8')).toContain('4.2.0');

      // 6. Download ZIP and re-import via POST /api/assets/import-spine
      const zipRes = await fetch(`${baseUrl}${asset.urls.downloadZip}`);
      expect(zipRes.status).toBe(200);
      const zipBuf = Buffer.from(await zipRes.arrayBuffer());
      const impForm = new FormData();
      impForm.append('file', new Blob([new Uint8Array(zipBuf)], { type: 'application/zip' }), 'reimport.zip');
      const impRes = await fetch(`${baseUrl}/api/assets/import-spine`, {
        method: 'POST',
        body: impForm,
      });
      expect(impRes.status).toBe(200);
      const impAsset = await impRes.json();
      expect(impAsset.id).not.toBe(createdAssetId);
      expect(impAsset.provider).toBe('import');

      // 7. Import a real multi-layer Photoshop .psd via POST /api/assets/import-psd
      const layerPixels = new Uint8ClampedArray(32 * 32 * 4).fill(200);
      const psdArrayBuf = writePsd({
        width: 128,
        height: 128,
        children: [
          {
            name: 'head_layer',
            left: 48,
            top: 10,
            bottom: 42,
            right: 80,
            imageData: { width: 32, height: 32, data: layerPixels } as any,
          },
          {
            name: 'body_layer',
            left: 48,
            top: 44,
            bottom: 76,
            right: 80,
            imageData: { width: 32, height: 32, data: layerPixels } as any,
          },
        ],
      });
      const psdForm = new FormData();
      psdForm.append('file', new Blob([new Uint8Array(psdArrayBuf)], { type: 'application/octet-stream' }), 'hero.psd');
      const psdRes = await fetch(`${baseUrl}/api/assets/import-psd`, {
        method: 'POST',
        body: psdForm,
      });
      expect(psdRes.status).toBe(200);
      const psdAsset = await psdRes.json();
      expect(psdAsset.provider).toBe('psd');
      expect(psdAsset.parts.map((p: any) => p.name)).toEqual(['head_layer', 'body_layer']);
      const psdSkel = await fetch(`${baseUrl}${psdAsset.urls.skeletonJson}`).then((r) => r.json());
      expect(psdSkel.bones.map((b: any) => b.name)).toEqual(['root', 'head_layer', 'body_layer']);
    });
  });
});
