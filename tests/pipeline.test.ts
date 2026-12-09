import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { SpineGeneratorPipeline } from '../src/core/pipeline.js';

const tmpDir = path.join(os.tmpdir(), `spine-gen-test-${Date.now()}`);

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('SpineGeneratorPipeline (Spine 4.2)', () => {
  it('generates a valid Spine 4.2 character asset from text (parts mode)', async () => {
    const pipeline = new SpineGeneratorPipeline(tmpDir);
    const asset = await pipeline.generateFromText({
      prompt: '火焰騎士，紅金盔甲與長劍',
      name: 'fire_knight',
      category: 'character',
      style: 'anime',
      generationMode: 'parts',
      providerConfig: { provider: 'mock' },
    });

    // Verify Spine 4.2 JSON schema
    expect(asset.skeletonJson.skeleton.spine).toBe('4.2.0');
    expect(Array.isArray(asset.skeletonJson.skins)).toBe(true);
    expect(asset.skeletonJson.skins[0].name).toBe('default');

    // Verify topological order of bones (every parent appears before its children)
    const seen = new Set<string>();
    for (const bone of asset.skeletonJson.bones) {
      if (bone.parent) {
        expect(seen.has(bone.parent)).toBe(true);
      }
      seen.add(bone.name);
    }

    // Verify animations exist and use Spine 4.2 `value` key for rotate
    expect(asset.skeletonJson.animations.idle).toBeDefined();
    expect(asset.skeletonJson.animations.walk).toBeDefined();
    expect(asset.skeletonJson.animations.attack).toBeDefined();
    const headRotate = asset.skeletonJson.animations.idle.bones?.head?.rotate;
    expect(headRotate && headRotate.length).toBeGreaterThan(0);
    expect(headRotate?.[0]).toHaveProperty('value');

    // Verify Spine 4.2 Atlas format
    expect(asset.atlasText).toContain('skeleton.png');
    expect(asset.atlasText).toContain('bounds:');
    expect(asset.atlasText).toContain('head');
    expect(asset.atlasText).toContain('torso');

    // Verify ZIP bundle contents
    expect(asset.zipPath).toBeTruthy();
    const zipBuf = await fs.readFile(asset.zipPath!);
    const zip = await JSZip.loadAsync(zipBuf);
    expect(zip.file('skeleton.json')).toBeTruthy();
    expect(zip.file('skeleton.atlas')).toBeTruthy();
    expect(zip.file('skeleton.png')).toBeTruthy();
    expect(zip.file('images/head.png')).toBeTruthy();
    expect(zip.file('images/torso.png')).toBeTruthy();
  });

  it('generates a valid Spine 4.2 creature asset in sheet mode', async () => {
    const pipeline = new SpineGeneratorPipeline(tmpDir);
    const asset = await pipeline.generateFromText({
      prompt: '暗影紫色飛龍',
      category: 'creature',
      style: 'fantasy',
      generationMode: 'sheet',
      providerConfig: { provider: 'mock' },
    });

    expect(asset.parts.length).toBeGreaterThanOrEqual(5);
    expect(asset.skeletonJson.animations.float).toBeDefined();
    expect(asset.skeletonJson.animations.attack).toBeDefined();
  });

  it('converts an uploaded opaque-background image into a Spine 4.2 prop (Image-to-Spine)', async () => {
    const pipeline = new SpineGeneratorPipeline(tmpDir);
    // Create a synthetic PNG with white background and a colored crystal in the middle
    const sampleSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
      <rect width="256" height="256" fill="#ffffff"/>
      <polygon points="128,24 200,128 128,232 56,128" fill="#3b82f6"/>
    </svg>`;
    const samplePng = await sharp(Buffer.from(sampleSvg)).png().toBuffer();

    const asset = await pipeline.generateFromImage({
      imageBuffer: samplePng,
      name: 'magic_crystal',
      category: 'prop',
      removeBackground: true,
      providerConfig: { provider: 'mock' },
    });

    expect(asset.skeletonJson.skeleton.spine).toBe('4.2.0');
    expect(asset.parts.map((p) => p.spec.name)).toEqual(expect.arrayContaining(['base', 'body', 'accessory']));
    expect(asset.skeletonJson.animations.sway).toBeDefined();
    expect(asset.skeletonJson.animations.bounce).toBeDefined();
  });
});
