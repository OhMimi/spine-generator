import { describe, expect, it } from 'vitest';
import { exportSpine42Binary } from '../src/core/spine/binaryExporter.js';
import { Spine42SkeletonJSON } from '../src/core/types.js';

describe('Spine 4.2 Pro Binary (.skel) Exporter', () => {
  it('serializes a full Spine 4.2 Pro skeleton with IK/Transform/Path/Physics constraints and meshes', () => {
    const sample: Spine42SkeletonJSON = {
      skeleton: {
        hash: 'test42pro',
        spine: '4.2.0',
        x: -100,
        y: 0,
        width: 200,
        height: 200,
        fps: 30,
        images: './images/',
        audio: './audio/',
      },
      bones: [
        { name: 'root' },
        { name: 'body', parent: 'root', x: 0, y: 50, length: 60 },
        { name: 'arm', parent: 'body', x: 20, y: 40, length: 45 },
      ],
      slots: [{ name: 'body_slot', bone: 'body', attachment: 'body_mesh', blend: 'normal' }],
      ik: [{ name: 'arm_ik', order: 0, bones: ['body', 'arm'], target: 'root', mix: 0.8 }],
      transform: [{ name: 'arm_tr', order: 1, bones: ['arm'], target: 'body', mixRotate: 0.5 }],
      path: [{ name: 'trail', order: 2, bones: ['arm'], target: 'body_slot', position: 0.25 }],
      physics: [{ name: 'hair_phys', order: 3, bone: 'arm', inertia: 0.6, strength: 120, damping: 0.85 }],
      skins: [
        {
          name: 'default',
          attachments: {
            body_slot: {
              body_mesh: {
                type: 'mesh',
                width: 100,
                height: 100,
                uvs: [0, 0, 1, 0, 1, 1, 0, 1],
                vertices: [-50, 50, 50, 50, 50, -50, -50, -50],
                triangles: [0, 1, 2, 0, 2, 3],
                hull: 4,
              },
            },
          },
        },
      ],
      events: { hit: { int: 1, float: 0.5, string: 'slash', audio: 'slash.wav', volume: 0.9 } },
      animations: {
        idle: {
          bones: {
            body: {
              rotate: [{ time: 0, value: 0 }, { time: 0.5, value: 12 }],
            },
          },
        },
      },
    };

    const buf = exportSpine42Binary(sample);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(80);
    // Contains Spine version string "4.2.0"
    expect(buf.toString('utf8')).toContain('4.2.0');
    // Contains constraint & bone names
    expect(buf.toString('utf8')).toContain('hair_phys');
    expect(buf.toString('utf8')).toContain('arm_ik');
  });
});
