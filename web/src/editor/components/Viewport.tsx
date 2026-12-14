import React, { useEffect, useRef, useState } from 'react';
import {
  AnimationState,
  AnimationStateData,
  AtlasAttachmentLoader,
  CanvasTexture,
  Physics,
  Skeleton,
  SkeletonJson,
  SkeletonRenderer,
  Skin,
  TextureAtlas,
} from '@esotericsoftware/spine-canvas';
import { GeneratedAssetResponse } from '../../api';
import { SpineStore } from '../useSpineStore';
import { SPINE_BONE_PALETTE } from '../types';
import {
  applyWeightsBrush,
  computeBoneWorldTransforms,
  decodeMeshVertices,
  delaunayTriangulate,
  deleteMeshVertex,
  encodeMeshVertices,
  getAnimationDuration,
  isMeshWeighted,
  radToDeg,
  round2,
  solveTwoBoneIK,
  worldToLocal,
} from '../spineMath';

interface ViewportProps {
  store: SpineStore;
  asset: GeneratedAssetResponse | null;
  atlasVersion: number;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
}

interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
}

export const Viewport: React.FC<ViewportProps> = ({
  store,
  asset,
  atlasVersion,
  onCanvasReady,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [camera, setCamera] = useState<CameraState>({ panX: 0, panY: 110, zoom: 1.0 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const [hoverBone, setHoverBone] = useState<string | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const cursorWorldRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  // Loaded TextureAtlas cached per asset/atlasVersion
  const atlasRef = useRef<TextureAtlas | null>(null);
  const runtimeRef = useRef<{
    skeleton: Skeleton | null;
    animState: AnimationState | null;
    renderer: SkeletonRenderer | null;
  }>({ skeleton: null, animState: null, renderer: null });

  // Always keep latest store in ref for 60fps loop
  const storeRef = useRef(store);
  storeRef.current = store;

  // Drag interaction ref
  const dragRef = useRef<{
    kind:
      | 'none'
      | 'pan'
      | 'rotate'
      | 'translate'
      | 'scale'
      | 'shear'
      | 'pose'
      | 'createBone'
      | 'meshVertex'
      | 'pathVertex'
      | 'paintWeight';
    startScreenX: number;
    startScreenY: number;
    startWorldX: number;
    startWorldY: number;
    startPanX: number;
    startPanY: number;
    boneName?: string;
    initialVal?: { x: number; y: number; rotation: number; scaleX: number; scaleY: number; shearX: number; shearY: number };
    vertexIndex?: number;
    previewCreate?: { x0: number; y0: number; x1: number; y1: number };
  }>({
    kind: 'none',
    startScreenX: 0,
    startScreenY: 0,
    startWorldX: 0,
    startWorldY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  useEffect(() => {
    onCanvasReady?.(canvasRef.current);
  }, [onCanvasReady]);

  // Spacebar pan key listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // 1. Load Texture Atlas whenever asset or atlasVersion changes
  useEffect(() => {
    if (!asset) {
      atlasRef.current = null;
      runtimeRef.current = { skeleton: null, animState: null, renderer: null };
      return;
    }
    let cancelled = false;
    setRuntimeError(null);

    async function loadAtlas() {
      try {
        const atlasRes = await fetch(`${asset!.urls.atlas}?v=${atlasVersion}&t=${Date.now()}`);
        if (!atlasRes.ok) throw new Error('無法載入 skeleton.atlas');
        const atlasText = await atlasRes.text();

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.crossOrigin = 'anonymous';
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('無法載入 skeleton.png'));
          image.src = `${asset!.urls.atlasImage}?v=${atlasVersion}&t=${Date.now()}`;
        });
        if (cancelled) return;

        const atlas = new TextureAtlas(atlasText);
        const canvasTex = new CanvasTexture(img);
        for (const page of atlas.pages) {
          page.setTexture(canvasTex);
        }
        atlasRef.current = atlas;
        rebuildRuntimeSkeleton();
      } catch (err: any) {
        if (!cancelled) setRuntimeError(err?.message || 'Atlas 載入失敗');
      }
    }

    loadAtlas();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.id, atlasVersion]);

  // 2. Rebuild Spine 4.2 Skeleton runtime whenever skeletonData revision or pinnedSkins changes
  const rebuildRuntimeSkeleton = () => {
    const atlas = atlasRef.current;
    const canvas = canvasRef.current;
    if (!atlas || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      const s = storeRef.current;
      const loader = new AtlasAttachmentLoader(atlas);
      const skeletonJson = new SkeletonJson(loader);
      // Clean empty constraint arrays so Spine 4.2 parser stays happy
      const payload = JSON.parse(JSON.stringify(s.skeletonData));
      const skeletonData = skeletonJson.readSkeletonData(payload);

      const skeleton = new Skeleton(skeletonData);
      // Apply combined pinned skins
      const combined = new Skin('__combined__');
      for (const skinName of s.pinnedSkins) {
        const found = skeletonData.findSkin(skinName);
        if (found) combined.addSkin(found);
      }
      if (skeletonData.defaultSkin) {
        combined.addSkin(skeletonData.defaultSkin);
      }
      skeleton.setSkin(combined);
      skeleton.setSlotsToSetupPose();
      skeleton.setToSetupPose();
      skeleton.updateWorldTransform(Physics.update);

      const animStateData = new AnimationStateData(skeletonData);
      animStateData.defaultMix = 0.15;
      const animState = new AnimationState(animStateData);

      const renderer = new SkeletonRenderer(ctx);
      renderer.triangleRendering = true;

      runtimeRef.current = { skeleton, animState, renderer };
      setRuntimeError(null);
    } catch (err: any) {
      setRuntimeError(err?.message || 'Spine 4.2 Skeleton 編譯錯誤');
    }
  };

  useEffect(() => {
    rebuildRuntimeSkeleton();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.revision, store.pinnedSkins]);

  // Helper: screen (CSS px relative to canvas) <-> Spine world coordinates (Y-up)
  const screenToWorld = (sx: number, sy: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    const cx = rect.width / 2 + cam.panX;
    const cy = rect.height / 2 + cam.panY;
    return {
      x: (sx - cx) / cam.zoom,
      y: -(sy - cy) / cam.zoom,
    };
  };

  // 3. Main 60fps Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();

    const drawBoneShape = (
      ctx: CanvasRenderingContext2D,
      bx: number,
      by: number,
      a: number,
      c: number,
      len: number,
      color: string,
      selected: boolean,
      hovered: boolean,
      isRoot: boolean,
      zoom: number
    ) => {
      const invZ = 1 / Math.max(zoom, 0.25);
      if (isRoot) {
        const r = 10 * invZ;
        ctx.strokeStyle = selected ? '#4c8fe3' : '#e6c54c';
        ctx.lineWidth = 1.6 * invZ;
        ctx.beginPath();
        ctx.moveTo(bx - r, by);
        ctx.lineTo(bx + r, by);
        ctx.moveTo(bx, by - r);
        ctx.lineTo(bx, by + r);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 5 * invZ, 0, Math.PI * 2);
        ctx.stroke();
        return;
      }

      const boneLen = Math.max(len || 0, 14 * invZ);
      const angle = Math.atan2(c, a);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const halfW = Math.min(Math.max(boneLen * 0.14, 4.5 * invZ), 11 * invZ);
      const shoulder = Math.min(boneLen * 0.22, 12 * invZ);

      const p0x = bx;
      const p0y = by;
      const p1x = bx + cos * shoulder - sin * halfW;
      const p1y = by + sin * shoulder + cos * halfW;
      const p2x = bx + cos * boneLen;
      const p2y = by + sin * boneLen;
      const p3x = bx + cos * shoulder + sin * halfW;
      const p3y = by + sin * shoulder - cos * halfW;

      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(p3x, p3y);
      ctx.closePath();

      ctx.fillStyle = selected
        ? 'rgba(76, 143, 227, 0.48)'
        : hovered
          ? 'rgba(255, 255, 255, 0.28)'
          : `${color}55`;
      ctx.fill();

      ctx.strokeStyle = selected ? '#6cb0ff' : hovered ? '#ffffff' : color;
      ctx.lineWidth = (selected ? 2.0 : 1.3) * invZ;
      ctx.stroke();

      // Joint circle
      ctx.beginPath();
      ctx.arc(bx, by, 3.2 * invZ, 0, Math.PI * 2);
      ctx.fillStyle = selected ? '#ffffff' : color;
      ctx.fill();
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;

      const s = storeRef.current;
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const targetW = Math.max(1, Math.round(rect.width * dpr));
        const targetH = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const cam = cameraRef.current;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#232323';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const originX = (rect.width / 2 + cam.panX) * dpr;
          const originY = (rect.height / 2 + cam.panY) * dpr;
          const scale = cam.zoom * dpr;

          // --- Grid & Axes ---
          if (s.visibility.grid) {
            const stepWorld = cam.zoom < 0.5 ? 100 : cam.zoom > 2 ? 25 : 50;
            const stepPx = stepWorld * scale;
            const startX = ((originX % stepPx) + stepPx) % stepPx;
            const startY = ((originY % stepPx) + stepPx) % stepPx;

            ctx.strokeStyle = 'rgba(255,255,255,0.045)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let x = startX; x < canvas.width; x += stepPx) {
              ctx.moveTo(x, 0);
              ctx.lineTo(x, canvas.height);
            }
            for (let y = startY; y < canvas.height; y += stepPx) {
              ctx.moveTo(0, y);
              ctx.lineTo(canvas.width, y);
            }
            ctx.stroke();
          }

          if (s.visibility.axes) {
            ctx.lineWidth = 1.2 * dpr;
            // X axis (red)
            ctx.strokeStyle = 'rgba(217, 77, 77, 0.55)';
            ctx.beginPath();
            ctx.moveTo(0, originY);
            ctx.lineTo(canvas.width, originY);
            ctx.stroke();
            // Y axis (green)
            ctx.strokeStyle = 'rgba(91, 194, 105, 0.55)';
            ctx.beginPath();
            ctx.moveTo(originX, 0);
            ctx.lineTo(originX, canvas.height);
            ctx.stroke();
          }

          // --- Update Spine 4.2 Runtime Pose ---
          const { skeleton, renderer } = runtimeRef.current;
          const activeAnimObj = s.skeletonData.animations[s.activeAnimation];
          const duration = getAnimationDuration(activeAnimObj);

          let evalTime = s.currentTime;
          if (s.mode === 'animate' && s.playing) {
            evalTime = s.currentTime + dt * s.speed * s.playDirection;
            if (evalTime > duration) {
              evalTime = s.loop ? evalTime % duration : duration;
              if (!s.loop) s.setPlaying(false);
            } else if (evalTime < 0) {
              evalTime = s.loop ? duration + (evalTime % duration) : 0;
              if (!s.loop) s.setPlaying(false);
            }
            s.setCurrentTime(evalTime);
          }

          // Enter Spine World Space (Y-up)
          ctx.save();
          ctx.translate(originX, originY);
          ctx.scale(scale, -scale);

          if (skeleton && renderer) {
            // Apply Ghosting (Onion Skinning) in Animate mode
            if (s.mode === 'animate' && s.ghosting.enabled && s.activeAnimation) {
              const spAnim = skeleton.data.findAnimation(s.activeAnimation);
              if (spAnim) {
                const frameSec = 1 / (s.fps || 30);
                const offsets: Array<{ delta: number; color: string }> = [];
                for (let i = s.ghosting.beforeFrames; i >= 1; i--) {
                  offsets.push({
                    delta: -i * s.ghosting.stepFrames * frameSec,
                    color: s.ghosting.beforeColor,
                  });
                }
                for (let i = 1; i <= s.ghosting.afterFrames; i++) {
                  offsets.push({
                    delta: i * s.ghosting.stepFrames * frameSec,
                    color: s.ghosting.afterColor,
                  });
                }

                for (const g of offsets) {
                  let gt = evalTime + g.delta;
                  if (s.loop && duration > 0) gt = ((gt % duration) + duration) % duration;
                  else gt = Math.max(0, Math.min(duration, gt));

                  skeleton.setToSetupPose();
                  spAnim.apply(skeleton, gt, gt, s.loop, [], 1, 0, 0);
                  skeleton.updateWorldTransform(Physics.pose);

                  if (s.ghosting.showImages) {
                    ctx.save();
                    ctx.globalAlpha = s.ghosting.opacity * 0.65;
                    renderer.draw(skeleton);
                    ctx.restore();
                  }

                  if (s.ghosting.showBones) {
                    ctx.save();
                    ctx.globalAlpha = s.ghosting.opacity;
                    for (const bone of skeleton.bones) {
                      if (bone.data.name === 'root') continue;
                      drawBoneShape(
                        ctx,
                        bone.worldX,
                        bone.worldY,
                        bone.a,
                        bone.c,
                        bone.data.length,
                        g.color,
                        false,
                        false,
                        false,
                        cam.zoom
                      );
                    }
                    ctx.restore();
                  }
                }
              }
            }

            // Apply actual current pose
            skeleton.setToSetupPose();
            if (s.bottomTab === 'preview' && s.mode === 'animate') {
              // Multi-Track Preview Mixing
              for (const tr of s.previewTracks) {
                if (!tr.animation) continue;
                const spAnim = skeleton.data.findAnimation(tr.animation);
                if (spAnim) {
                  const tTime = (evalTime * tr.speed) % (spAnim.duration || 1);
                  spAnim.apply(skeleton, tTime, tTime, tr.loop, [], tr.alpha, 0, 0);
                }
              }
              skeleton.update(dt);
              skeleton.updateWorldTransform(Physics.update);
            } else if (s.mode === 'animate' && s.activeAnimation) {
              const spAnim = skeleton.data.findAnimation(s.activeAnimation);
              if (spAnim) {
                spAnim.apply(skeleton, evalTime, evalTime, s.loop, [], 1, 0, 0);
              }
              skeleton.update(dt * (s.playing ? s.speed : 0));
              skeleton.updateWorldTransform(s.playing ? Physics.update : Physics.pose);
            } else {
              skeleton.updateWorldTransform(Physics.reset);
            }

            // Hide any slots hidden in the Tree
            for (const slot of skeleton.slots) {
              if (s.hiddenNodes.has(`slot:${slot.data.name}`)) {
                slot.color.a = 0;
              }
            }

            // Draw Skeleton Images/Meshes
            if (s.visibility.images) {
              renderer.draw(skeleton);
            }

            // --- Draw Constraints Overlays (IK, Path, BoundingBox, Clipping) ---
            if (s.visibility.constraints) {
              const invZ = 1 / Math.max(cam.zoom, 0.25);
              for (const ik of s.skeletonData.ik || []) {
                const targetBone = skeleton.findBone(ik.target);
                if (!targetBone) continue;
                const isSel = s.selection?.type === 'ik' && s.selection.name === ik.name;
                ctx.strokeStyle = isSel ? '#f08b36' : '#e6c54c';
                ctx.lineWidth = 1.5 * invZ;
                const r = 8 * invZ;
                ctx.beginPath();
                ctx.moveTo(targetBone.worldX - r, targetBone.worldY);
                ctx.lineTo(targetBone.worldX, targetBone.worldY + r);
                ctx.lineTo(targetBone.worldX + r, targetBone.worldY);
                ctx.lineTo(targetBone.worldX, targetBone.worldY - r);
                ctx.closePath();
                ctx.stroke();

                const firstBone = skeleton.findBone(ik.bones[0]);
                if (firstBone) {
                  ctx.setLineDash([4 * invZ, 4 * invZ]);
                  ctx.beginPath();
                  ctx.moveTo(firstBone.worldX, firstBone.worldY);
                  ctx.lineTo(targetBone.worldX, targetBone.worldY);
                  ctx.stroke();
                  ctx.setLineDash([]);
                }
              }
            }

            // --- Draw Selected Attachment Overlays (Mesh / Weights / Path / BoundingBox / Clipping) ---
            if (s.selection?.type === 'attachment') {
              const sel = s.selection;
              const selSkin = s.skeletonData.skins.find((sk) => sk.name === sel.skin);
              const att = selSkin?.attachments?.[sel.slot]?.[sel.name];
              const slotDef = s.skeletonData.slots.find((sl) => sl.name === sel.slot);
              const invZ = 1 / Math.max(cam.zoom, 0.25);

              if (att && slotDef) {
                const boneWorld = computeBoneWorldTransforms(s.skeletonData.bones);
                if (att.type === 'mesh') {
                  const decoded = decodeMeshVertices(att, slotDef.bone, s.skeletonData.bones, boneWorld);
                  const tris = att.triangles || [];

                  // Wireframe triangles
                  if (s.meshEdit.showEdges) {
                    ctx.strokeStyle = 'rgba(240, 139, 54, 0.75)';
                    ctx.lineWidth = 1 * invZ;
                    ctx.beginPath();
                    for (let i = 0; i < tris.length; i += 3) {
                      const a = decoded[tris[i]];
                      const b = decoded[tris[i + 1]];
                      const c = decoded[tris[i + 2]];
                      if (!a || !b || !c) continue;
                      ctx.moveTo(a.worldX, a.worldY);
                      ctx.lineTo(b.worldX, b.worldY);
                      ctx.lineTo(c.worldX, c.worldY);
                      ctx.closePath();
                    }
                    ctx.stroke();
                  }

                  // Hull outline
                  if (s.meshEdit.showHull && att.hull && att.hull >= 3) {
                    ctx.strokeStyle = '#5bc269';
                    ctx.lineWidth = 1.6 * invZ;
                    ctx.beginPath();
                    for (let i = 0; i < att.hull; i++) {
                      const v = decoded[i];
                      if (!v) continue;
                      if (i === 0) ctx.moveTo(v.worldX, v.worldY);
                      else ctx.lineTo(v.worldX, v.worldY);
                    }
                    ctx.closePath();
                    ctx.stroke();
                  }

                  // Vertices & Weight Pie Charts
                  if (s.meshEdit.showVertices) {
                    const weighted = isMeshWeighted(att);
                    for (const v of decoded) {
                      const r = (weighted && s.weightsConfig.overlayPie ? 5.5 : 3.5) * invZ;
                      if (weighted && s.weightsConfig.overlayPie && v.weights.length > 0) {
                        let startAng = 0;
                        for (const w of v.weights) {
                          const sweep = w.weight * Math.PI * 2;
                          ctx.beginPath();
                          ctx.moveTo(v.worldX, v.worldY);
                          ctx.arc(v.worldX, v.worldY, r, startAng, startAng + sweep);
                          ctx.closePath();
                          ctx.fillStyle =
                            SPINE_BONE_PALETTE[w.boneIndex % SPINE_BONE_PALETTE.length];
                          ctx.fill();
                          startAng += sweep;
                        }
                        ctx.strokeStyle = '#111111';
                        ctx.lineWidth = 0.8 * invZ;
                        ctx.beginPath();
                        ctx.arc(v.worldX, v.worldY, r, 0, Math.PI * 2);
                        ctx.stroke();
                      } else {
                        ctx.beginPath();
                        ctx.arc(v.worldX, v.worldY, r, 0, Math.PI * 2);
                        ctx.fillStyle = '#f08b36';
                        ctx.fill();
                        ctx.strokeStyle = '#111111';
                        ctx.lineWidth = 0.8 * invZ;
                        ctx.stroke();
                      }
                    }
                  }
                } else if (att.type === 'path' && att.vertices && s.visibility.paths) {
                  const bt = boneWorld.get(slotDef.bone);
                  const pts: Array<{ x: number; y: number }> = [];
                  for (let i = 0; i < att.vertices.length; i += 2) {
                    const lx = att.vertices[i];
                    const ly = att.vertices[i + 1];
                    pts.push(
                      bt
                        ? {
                            x: bt.a * lx + bt.b * ly + bt.worldX,
                            y: bt.c * lx + bt.d * ly + bt.worldY,
                          }
                        : { x: lx, y: ly }
                    );
                  }
                  ctx.strokeStyle = '#ff79c6';
                  ctx.lineWidth = 2 * invZ;
                  ctx.beginPath();
                  for (let i = 1; i + 3 < pts.length; i += 3) {
                    const p0 = pts[i];
                    const c1 = pts[i + 1];
                    const c2 = pts[i + 2];
                    const p1 = pts[i + 3];
                    if (i === 1) ctx.moveTo(p0.x, p0.y);
                    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
                  }
                  ctx.stroke();

                  pts.forEach((p, idx) => {
                    const isAnchor = idx % 3 === 1;
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, (isAnchor ? 4.5 : 3) * invZ, 0, Math.PI * 2);
                    ctx.fillStyle = isAnchor ? '#ff79c6' : '#ffffff';
                    ctx.fill();
                  });
                } else if (
                  (att.type === 'boundingbox' || att.type === 'clipping') &&
                  att.vertices
                ) {
                  const bt = boneWorld.get(slotDef.bone);
                  const pts: Array<{ x: number; y: number }> = [];
                  for (let i = 0; i < att.vertices.length; i += 2) {
                    const lx = att.vertices[i];
                    const ly = att.vertices[i + 1];
                    pts.push(
                      bt
                        ? {
                            x: bt.a * lx + bt.b * ly + bt.worldX,
                            y: bt.c * lx + bt.d * ly + bt.worldY,
                          }
                        : { x: lx, y: ly }
                    );
                  }
                  ctx.strokeStyle = att.type === 'clipping' ? '#e55454' : '#5bc269';
                  ctx.lineWidth = 1.6 * invZ;
                  ctx.beginPath();
                  pts.forEach((p, idx) => {
                    if (idx === 0) ctx.moveTo(p.x, p.y);
                    else ctx.lineTo(p.x, p.y);
                  });
                  ctx.closePath();
                  ctx.stroke();
                  pts.forEach((p) => {
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, 4 * invZ, 0, Math.PI * 2);
                    ctx.fillStyle = att.type === 'clipping' ? '#e55454' : '#5bc269';
                    ctx.fill();
                  });
                }
              }
            }

            // --- Draw Bones Overlay ---
            if (s.visibility.bones) {
              const invZ = 1 / Math.max(cam.zoom, 0.25);
              for (let i = 0; i < skeleton.bones.length; i++) {
                const bone = skeleton.bones[i];
                if (s.hiddenNodes.has(`bone:${bone.data.name}`)) continue;
                const isSel = s.selection?.type === 'bone' && s.selection.name === bone.data.name;
                const isHov = hoverBone === bone.data.name;
                const boneDef = s.skeletonData.bones.find((b) => b.name === bone.data.name);
                const boneColor = boneDef?.color
                  ? `#${boneDef.color.slice(0, 6)}`
                  : '#b0b8c4';

                // Parent dashed link
                if (bone.parent && bone.parent.data.name !== 'root') {
                  ctx.strokeStyle = 'rgba(200, 210, 225, 0.28)';
                  ctx.lineWidth = 1 * invZ;
                  ctx.setLineDash([3 * invZ, 3 * invZ]);
                  ctx.beginPath();
                  ctx.moveTo(bone.parent.worldX, bone.parent.worldY);
                  ctx.lineTo(bone.worldX, bone.worldY);
                  ctx.stroke();
                  ctx.setLineDash([]);
                }

                drawBoneShape(
                  ctx,
                  bone.worldX,
                  bone.worldY,
                  bone.a,
                  bone.c,
                  bone.data.length,
                  boneColor,
                  isSel,
                  isHov,
                  bone.data.name === 'root',
                  cam.zoom
                );

                // Bone name label (flip Y back for crisp text)
                if (s.visibility.boneNames || isSel) {
                  ctx.save();
                  ctx.translate(bone.worldX, bone.worldY);
                  ctx.scale(1, -1);
                  ctx.font = `${10 * invZ}px sans-serif`;
                  ctx.fillStyle = isSel ? '#6cb0ff' : 'rgba(220,220,220,0.75)';
                  ctx.fillText(bone.data.name, 7 * invZ, -6 * invZ);
                  ctx.restore();
                }

                // Interactive Transform Gizmo on selected bone
                if (isSel && s.tool !== 'mesh' && s.tool !== 'weights' && s.tool !== 'create') {
                  const gx = bone.worldX;
                  const gy = bone.worldY;
                  if (s.tool === 'rotate') {
                    ctx.strokeStyle = 'rgba(91, 194, 105, 0.75)';
                    ctx.lineWidth = 1.4 * invZ;
                    ctx.beginPath();
                    ctx.arc(gx, gy, 32 * invZ, 0, Math.PI * 2);
                    ctx.stroke();
                  } else if (s.tool === 'translate') {
                    const axisLen = 42 * invZ;
                    ctx.lineWidth = 2 * invZ;
                    // X arrow (red)
                    ctx.strokeStyle = '#e55454';
                    ctx.beginPath();
                    ctx.moveTo(gx, gy);
                    ctx.lineTo(gx + axisLen, gy);
                    ctx.stroke();
                    // Y arrow (green)
                    ctx.strokeStyle = '#5bc269';
                    ctx.beginPath();
                    ctx.moveTo(gx, gy);
                    ctx.lineTo(gx, gy + axisLen);
                    ctx.stroke();
                  } else if (s.tool === 'scale' || s.tool === 'shear') {
                    const axisLen = 36 * invZ;
                    ctx.lineWidth = 1.8 * invZ;
                    ctx.strokeStyle = '#f08b36';
                    ctx.beginPath();
                    ctx.moveTo(gx, gy);
                    ctx.lineTo(gx + axisLen, gy);
                    ctx.moveTo(gx, gy);
                    ctx.lineTo(gx, gy + axisLen);
                    ctx.stroke();
                    ctx.fillStyle = '#f08b36';
                    ctx.fillRect(gx + axisLen - 3 * invZ, gy - 3 * invZ, 6 * invZ, 6 * invZ);
                    ctx.fillRect(gx - 3 * invZ, gy + axisLen - 3 * invZ, 6 * invZ, 6 * invZ);
                  }
                }
              }
            }

            // Create-bone drag preview
            if (dragRef.current.kind === 'createBone' && dragRef.current.previewCreate) {
              const p = dragRef.current.previewCreate;
              const invZ = 1 / Math.max(cam.zoom, 0.25);
              ctx.strokeStyle = '#4c8fe3';
              ctx.lineWidth = 2 * invZ;
              ctx.beginPath();
              ctx.moveTo(p.x0, p.y0);
              ctx.lineTo(p.x1, p.y1);
              ctx.stroke();
            }

            // Weights Brush Cursor Circle
            if (s.tool === 'weights') {
              const invZ = 1 / Math.max(cam.zoom, 0.25);
              const cw = cursorWorldRef.current;
              const bColor =
                SPINE_BONE_PALETTE[s.weightsConfig.selectedBoneIndex % SPINE_BONE_PALETTE.length];
              ctx.strokeStyle = bColor;
              ctx.lineWidth = 1.5 * invZ;
              ctx.setLineDash([4 * invZ, 3 * invZ]);
              ctx.beginPath();
              ctx.arc(cw.x, cw.y, s.weightsConfig.radius, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }

          ctx.restore();

          // --- Top & Left Spine Rulers ---
          if (s.visibility.rulers) {
            ctx.fillStyle = 'rgba(30, 30, 30, 0.85)';
            ctx.fillRect(0, 0, canvas.width, 18 * dpr);
            ctx.fillRect(0, 0, 18 * dpr, canvas.height);
            ctx.strokeStyle = '#151515';
            ctx.lineWidth = dpr;
            ctx.beginPath();
            ctx.moveTo(0, 18 * dpr);
            ctx.lineTo(canvas.width, 18 * dpr);
            ctx.moveTo(18 * dpr, 0);
            ctx.lineTo(18 * dpr, canvas.height);
            ctx.stroke();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [hoverBone]);

  // --- Pointer Interactions ---
  const findBoneAtWorld = (wx: number, wy: number): string | null => {
    const { skeleton } = runtimeRef.current;
    if (!skeleton || !store.selectability.bones) return null;
    const hitRadius = 14 / Math.max(cameraRef.current.zoom, 0.3);
    // Reverse order so child bones are picked before parents
    for (let i = skeleton.bones.length - 1; i >= 0; i--) {
      const b = skeleton.bones[i];
      if (store.hiddenNodes.has(`bone:${b.data.name}`)) continue;
      if (store.lockedNodes.has(`bone:${b.data.name}`)) continue;
      const distJoint = Math.hypot(wx - b.worldX, wy - b.worldY);
      if (distJoint <= hitRadius) return b.data.name;

      // Also check along bone segment
      const len = b.data.length || 24;
      const tx = b.worldX + b.a * len;
      const ty = b.worldY + b.c * len;
      const abx = tx - b.worldX;
      const aby = ty - b.worldY;
      const abLenSq = abx * abx + aby * aby || 1;
      const t = Math.max(0, Math.min(1, ((wx - b.worldX) * abx + (wy - b.worldY) * aby) / abLenSq));
      const px = b.worldX + t * abx;
      const py = b.worldY + t * aby;
      if (Math.hypot(wx - px, wy - py) <= hitRadius * 0.7) return b.data.name;
    }
    return null;
  };

  const findAttachmentAtWorld = (wx: number, wy: number): { skin: string; slot: string; name: string } | null => {
    const { skeleton } = runtimeRef.current;
    if (!skeleton || !store.selectability.images) return null;
    const activeSkinObj =
      store.skeletonData.skins.find((sk) => sk.name === store.activeSkin) ||
      store.skeletonData.skins[0];
    if (!activeSkinObj) return null;
    // Reverse draw order so topmost image is picked first
    for (let i = skeleton.drawOrder.length - 1; i >= 0; i--) {
      const slot = skeleton.drawOrder[i];
      if (store.hiddenNodes.has(`slot:${slot.data.name}`)) continue;
      const attName = slot.data.attachmentName;
      if (!attName) continue;
      const attDef = activeSkinObj.attachments?.[slot.data.name]?.[attName];
      if (!attDef) continue;
      const hw = (attDef.width ?? 80) / 2;
      const hh = (attDef.height ?? 80) / 2;
      const bone = slot.bone;
      const cx = bone.worldX + bone.a * (attDef.x ?? 0) + bone.b * (attDef.y ?? 0);
      const cy = bone.worldY + bone.c * (attDef.x ?? 0) + bone.d * (attDef.y ?? 0);
      if (Math.abs(wx - cx) <= hw && Math.abs(wy - cy) <= hh) {
        return { skin: activeSkinObj.name, slot: slot.data.name, name: attName };
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld(sx, sy);
    e.currentTarget.setPointerCapture(e.pointerId);

    // Pan with Right-click, Middle-click, or Space + Left-click
    if (e.button === 1 || e.button === 2 || (e.button === 0 && spacePressed)) {
      dragRef.current = {
        kind: 'pan',
        startScreenX: sx,
        startScreenY: sy,
        startWorldX: world.x,
        startWorldY: world.y,
        startPanX: cameraRef.current.panX,
        startPanY: cameraRef.current.panY,
      };
      return;
    }

    if (e.button !== 0) return;

    // Weights Brush painting
    if (store.tool === 'weights' && store.selection?.type === 'attachment') {
      const sel = store.selection;
      const skin = store.skeletonData.skins.find((sk) => sk.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      const slotDef = store.skeletonData.slots.find((sl) => sl.name === sel.slot);
      if (att && att.type === 'mesh' && slotDef) {
        store.snapshotBeforeDrag();
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const painted = applyWeightsBrush(
          att,
          slotDef.bone,
          store.skeletonData.bones,
          boneWorld,
          world.x,
          world.y,
          store.weightsConfig.radius,
          store.weightsConfig.selectedBoneIndex,
          store.weightsConfig.mode,
          store.weightsConfig.strength
        );
        if (painted) {
          store.updateAttachment(sel.skin, sel.slot, sel.name, { vertices: painted }, true);
        }
        dragRef.current = {
          kind: 'paintWeight',
          startScreenX: sx,
          startScreenY: sy,
          startWorldX: world.x,
          startWorldY: world.y,
          startPanX: 0,
          startPanY: 0,
        };
        return;
      }
    }

    // Path / Clipping / BoundingBox vertex dragging
    if (store.selection?.type === 'attachment') {
      const sel = store.selection;
      const skin = store.skeletonData.skins.find((sk) => sk.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      const slotDef = store.skeletonData.slots.find((sl) => sl.name === sel.slot);
      if (
        att &&
        (att.type === 'path' || att.type === 'clipping' || att.type === 'boundingbox') &&
        att.vertices &&
        slotDef
      ) {
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const bt = boneWorld.get(slotDef.bone);
        const hitR = 11 / Math.max(cameraRef.current.zoom, 0.3);
        for (let i = 0; i < att.vertices.length; i += 2) {
          const lx = att.vertices[i];
          const ly = att.vertices[i + 1];
          const wx = bt ? bt.a * lx + bt.b * ly + bt.worldX : lx;
          const wy = bt ? bt.c * lx + bt.d * ly + bt.worldY : ly;
          if (Math.hypot(wx - world.x, wy - world.y) <= hitR) {
            store.snapshotBeforeDrag();
            dragRef.current = {
              kind: 'pathVertex',
              startScreenX: sx,
              startScreenY: sy,
              startWorldX: world.x,
              startWorldY: world.y,
              startPanX: 0,
              startPanY: 0,
              vertexIndex: i / 2,
            };
            return;
          }
        }
      }
    }

    // Mesh vertex editing
    if (store.tool === 'mesh' && store.selection?.type === 'attachment') {
      const sel = store.selection;
      const skin = store.skeletonData.skins.find((sk) => sk.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      const slotDef = store.skeletonData.slots.find((sl) => sl.name === sel.slot);
      if (att && att.type === 'mesh' && slotDef) {
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const decoded = decodeMeshVertices(att, slotDef.bone, store.skeletonData.bones, boneWorld);
        const hitR = 10 / Math.max(cameraRef.current.zoom, 0.3);

        if (store.meshEdit.mode === 'create' && !isMeshWeighted(att)) {
          // Add new vertex at click & auto-triangulate
          const lp = worldToLocal(boneWorld.get(slotDef.bone), world.x, world.y);
          const w = att.width || 100;
          const h = att.height || 100;
          const u = Math.max(0, Math.min(1, lp.x / w + 0.5));
          const v = Math.max(0, Math.min(1, 0.5 - lp.y / h));
          const newUvs = [...(att.uvs || []), round2(u), round2(v)];
          const newVerts = [...(att.vertices || []), round2(lp.x), round2(lp.y)];
          const pts = [];
          for (let i = 0; i < newVerts.length; i += 2) {
            pts.push({ x: newVerts[i], y: newVerts[i + 1] });
          }
          const tris = delaunayTriangulate(pts);
          store.updateAttachment(sel.skin, sel.slot, sel.name, {
            uvs: newUvs,
            vertices: newVerts,
            triangles: tris.length >= 3 ? tris : att.triangles,
          });
          return;
        }

        const hitIdx = decoded.findIndex(
          (v) => Math.hypot(v.worldX - world.x, v.worldY - world.y) <= hitR
        );
        if (hitIdx >= 0) {
          if (store.meshEdit.mode === 'delete') {
            const updated = deleteMeshVertex(att, hitIdx);
            if (updated) {
              store.updateAttachment(sel.skin, sel.slot, sel.name, {
                uvs: updated.uvs,
                vertices: updated.vertices,
                triangles: updated.triangles,
                hull: updated.hull,
              });
            }
            return;
          }
          store.snapshotBeforeDrag();
          dragRef.current = {
            kind: 'meshVertex',
            startScreenX: sx,
            startScreenY: sy,
            startWorldX: world.x,
            startWorldY: world.y,
            startPanX: 0,
            startPanY: 0,
            vertexIndex: hitIdx,
          };
          return;
        }
      }
    }

    // Create Bone tool
    if (store.tool === 'create') {
      dragRef.current = {
        kind: 'createBone',
        startScreenX: sx,
        startScreenY: sy,
        startWorldX: world.x,
        startWorldY: world.y,
        startPanX: 0,
        startPanY: 0,
        previewCreate: { x0: world.x, y0: world.y, x1: world.x, y1: world.y },
      };
      return;
    }

    // Check bone hit (or fallback to image/attachment selection when selectability.images is on)
    const hitBone = findBoneAtWorld(world.x, world.y);
    if (!hitBone && store.selectability.images) {
      const hitAtt = findAttachmentAtWorld(world.x, world.y);
      if (hitAtt) {
        store.setSelection({ type: 'attachment', ...hitAtt });
        return;
      }
    }
    let activeBoneName =
      hitBone || (store.selection?.type === 'bone' ? store.selection.name : null);
    if (hitBone) {
      store.setSelection({ type: 'bone', name: hitBone });
    }

    if (activeBoneName && !store.lockedNodes.has(`bone:${activeBoneName}`)) {
      const boneDef = store.skeletonData.bones.find((b) => b.name === activeBoneName);
      if (boneDef) {
        store.snapshotBeforeDrag();
        const kind =
          store.tool === 'rotate' ||
          store.tool === 'translate' ||
          store.tool === 'scale' ||
          store.tool === 'shear' ||
          store.tool === 'pose'
            ? store.tool
            : 'rotate';
        dragRef.current = {
          kind,
          startScreenX: sx,
          startScreenY: sy,
          startWorldX: world.x,
          startWorldY: world.y,
          startPanX: 0,
          startPanY: 0,
          boneName: activeBoneName,
          initialVal: {
            x: boneDef.x ?? 0,
            y: boneDef.y ?? 0,
            rotation: boneDef.rotation ?? 0,
            scaleX: boneDef.scaleX ?? 1,
            scaleY: boneDef.scaleY ?? 1,
            shearX: boneDef.shearX ?? 0,
            shearY: boneDef.shearY ?? 0,
          },
        };
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld(sx, sy);
    cursorWorldRef.current = world;
    setCursorWorld({ x: round2(world.x), y: round2(world.y) });

    const d = dragRef.current;
    if (d.kind === 'none') {
      setHoverBone(findBoneAtWorld(world.x, world.y));
      return;
    }

    if (d.kind === 'pan') {
      setCamera((prev) => ({
        ...prev,
        panX: d.startPanX + (sx - d.startScreenX),
        panY: d.startPanY + (sy - d.startScreenY),
      }));
      return;
    }

    if (d.kind === 'createBone') {
      d.previewCreate = { x0: d.startWorldX, y0: d.startWorldY, x1: world.x, y1: world.y };
      return;
    }

    if (d.kind === 'paintWeight' && store.selection?.type === 'attachment') {
      const sel = store.selection;
      const skin = store.skeletonData.skins.find((sk) => sk.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      const slotDef = store.skeletonData.slots.find((sl) => sl.name === sel.slot);
      if (att && att.type === 'mesh' && slotDef) {
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const painted = applyWeightsBrush(
          att,
          slotDef.bone,
          store.skeletonData.bones,
          boneWorld,
          world.x,
          world.y,
          store.weightsConfig.radius,
          store.weightsConfig.selectedBoneIndex,
          store.weightsConfig.mode,
          store.weightsConfig.strength
        );
        if (painted) {
          store.updateAttachment(sel.skin, sel.slot, sel.name, { vertices: painted }, true);
        }
      }
      return;
    }

    if (d.kind === 'pathVertex' && d.vertexIndex !== undefined && store.selection?.type === 'attachment') {
      const sel = store.selection;
      const skin = store.skeletonData.skins.find((sk) => sk.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      const slotDef = store.skeletonData.slots.find((sl) => sl.name === sel.slot);
      if (att && att.vertices && slotDef) {
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const bt = boneWorld.get(slotDef.bone);
        const lp = worldToLocal(bt, world.x, world.y);
        const nextVerts = [...att.vertices];
        const idx = d.vertexIndex * 2;
        if (store.mode === 'animate' && store.activeAnimation) {
          // FFD Deform keyframe delta relative to setup vertices
          const deltas = nextVerts.map((v, i) =>
            i === idx ? round2(lp.x - v) : i === idx + 1 ? round2(lp.y - v) : 0
          );
          store.upsertDeformKey(sel.skin, sel.slot, sel.name, deltas, true);
        } else {
          nextVerts[idx] = round2(lp.x);
          nextVerts[idx + 1] = round2(lp.y);
          store.updateAttachment(sel.skin, sel.slot, sel.name, { vertices: nextVerts }, true);
        }
      }
      return;
    }

    if (d.kind === 'meshVertex' && d.vertexIndex !== undefined && store.selection?.type === 'attachment') {
      const sel = store.selection;
      const skin = store.skeletonData.skins.find((sk) => sk.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      const slotDef = store.skeletonData.slots.find((sl) => sl.name === sel.slot);
      if (att && att.type === 'mesh' && slotDef) {
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const decoded = decodeMeshVertices(att, slotDef.bone, store.skeletonData.bones, boneWorld);
        if (decoded[d.vertexIndex]) {
          if (store.mode === 'animate' && store.activeAnimation) {
            const anim = store.skeletonData.animations[store.activeAnimation];
            const existingDef = anim?.attachments?.[sel.skin]?.[sel.slot]?.[sel.name]?.deform?.find(
              (k) => Math.abs((k.time ?? 0) - store.currentTime) < 0.005
            );
            if (!isMeshWeighted(att)) {
              // Unweighted Mesh FFD Deform Keyframe
              const lp = worldToLocal(boneWorld.get(slotDef.bone), world.x, world.y);
              const setupVerts = att.vertices || [];
              const deltas = existingDef?.vertices
                ? [...existingDef.vertices]
                : new Array(setupVerts.length).fill(0);
              deltas[d.vertexIndex * 2] = round2(lp.x - (setupVerts[d.vertexIndex * 2] ?? 0));
              deltas[d.vertexIndex * 2 + 1] = round2(lp.y - (setupVerts[d.vertexIndex * 2 + 1] ?? 0));
              store.upsertDeformKey(sel.skin, sel.slot, sel.name, deltas, true);
            } else {
              // Weighted Mesh FFD Deform Keyframe: 2 floats per bone weight entry in vertex order
              const totalPairs = decoded.reduce((acc, v) => acc + v.weights.length, 0);
              const deltas = existingDef?.vertices && existingDef.vertices.length === totalPairs * 2
                ? [...existingDef.vertices]
                : new Array(totalPairs * 2).fill(0);
              let pairOffset = 0;
              for (let vi = 0; vi < d.vertexIndex; vi++) {
                pairOffset += decoded[vi].weights.length;
              }
              const targetV = decoded[d.vertexIndex];
              targetV.weights.forEach((w, wi) => {
                const bt = boneWorld.get(store.skeletonData.bones[w.boneIndex]?.name || '');
                const lp = worldToLocal(bt, world.x, world.y);
                deltas[(pairOffset + wi) * 2] = round2(lp.x - w.x);
                deltas[(pairOffset + wi) * 2 + 1] = round2(lp.y - w.y);
              });
              store.upsertDeformKey(sel.skin, sel.slot, sel.name, deltas, true);
            }
          } else {
            decoded[d.vertexIndex].worldX = world.x;
            decoded[d.vertexIndex].worldY = world.y;
            if (isMeshWeighted(att)) {
              decoded[d.vertexIndex].weights = decoded[d.vertexIndex].weights.map((w) => {
                const bt = boneWorld.get(store.skeletonData.bones[w.boneIndex]?.name || '');
                const lp = worldToLocal(bt, world.x, world.y);
                return { ...w, x: lp.x, y: lp.y };
              });
            }
            const encoded = encodeMeshVertices(decoded, isMeshWeighted(att), slotDef.bone, boneWorld);
            store.updateAttachment(sel.skin, sel.slot, sel.name, { vertices: encoded }, true);
          }
        }
      }
      return;
    }

    if (d.boneName && d.initialVal) {
      const { skeleton } = runtimeRef.current;
      const spBone = skeleton?.findBone(d.boneName);
      const dx = world.x - d.startWorldX;
      const dy = world.y - d.startWorldY;

      if (d.kind === 'pose') {
        // 2-Bone Interactive Pose IK when bone has a non-root parent
        const boneDef = store.skeletonData.bones.find((b) => b.name === d.boneName);
        const parentDef = boneDef?.parent
          ? store.skeletonData.bones.find((b) => b.name === boneDef.parent)
          : undefined;
        if (boneDef && parentDef && parentDef.name !== 'root') {
          const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
          const pWorld = boneWorld.get(parentDef.name);
          const gpWorld = parentDef.parent ? boneWorld.get(parentDef.parent) : undefined;
          if (pWorld) {
            const L1 = Math.max(parentDef.length || Math.hypot(boneDef.x ?? 0, boneDef.y ?? 0), 12);
            const L2 = Math.max(boneDef.length || 30, 12);
            const solved = solveTwoBoneIK(pWorld.worldX, pWorld.worldY, L1, L2, world.x, world.y, true);
            const parentLocalRot = round2(solved.parentWorldDeg - (gpWorld?.worldRotation ?? 0));
            store.updateBone(parentDef.name, { rotation: parentLocalRot }, true);
            store.updateBone(boneDef.name, { rotation: solved.childLocalDeg }, true);
            return;
          }
        }
        // Fallback 1-bone aim
        const bx = spBone?.worldX ?? 0;
        const by = spBone?.worldY ?? 0;
        const a0 = Math.atan2(d.startWorldY - by, d.startWorldX - bx);
        const a1 = Math.atan2(world.y - by, world.x - bx);
        let deltaDeg = radToDeg(a1 - a0);
        if (deltaDeg > 180) deltaDeg -= 360;
        if (deltaDeg < -180) deltaDeg += 360;
        store.updateBone(d.boneName, { rotation: round2(d.initialVal.rotation + deltaDeg) }, true);
      } else if (d.kind === 'rotate') {
        const bx = spBone?.worldX ?? 0;
        const by = spBone?.worldY ?? 0;
        const a0 = Math.atan2(d.startWorldY - by, d.startWorldX - bx);
        const a1 = Math.atan2(world.y - by, world.x - bx);
        let deltaDeg = radToDeg(a1 - a0);
        if (deltaDeg > 180) deltaDeg -= 360;
        if (deltaDeg < -180) deltaDeg += 360;
        store.updateBone(d.boneName, { rotation: round2(d.initialVal.rotation + deltaDeg) }, true);
      } else if (d.kind === 'translate') {
        // Transform world delta through parent's inverse matrix so cursor tracks 1:1 in Local/Parent/World space
        const boneDef = store.skeletonData.bones.find((b) => b.name === d.boneName);
        const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
        const parentT = boneDef?.parent ? boneWorld.get(boneDef.parent) : undefined;
        let localDx = dx;
        let localDy = dy;
        if (parentT) {
          const det = parentT.a * parentT.d - parentT.b * parentT.c;
          if (Math.abs(det) > 1e-8) {
            localDx = (dx * parentT.d - dy * parentT.b) / det;
            localDy = (dy * parentT.a - dx * parentT.c) / det;
          }
        }
        store.updateBone(
          d.boneName,
          { x: round2(d.initialVal.x + localDx), y: round2(d.initialVal.y + localDy) },
          true
        );
      } else if (d.kind === 'scale') {
        store.updateBone(
          d.boneName,
          {
            scaleX: round2(Math.max(0.05, d.initialVal.scaleX + dx / 80)),
            scaleY: round2(Math.max(0.05, d.initialVal.scaleY + dy / 80)),
          },
          true
        );
      } else if (d.kind === 'shear') {
        store.updateBone(
          d.boneName,
          {
            shearX: round2(d.initialVal.shearX + dx * 0.5),
            shearY: round2(d.initialVal.shearY + dy * 0.5),
          },
          true
        );
      }
    }
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    if (d.kind === 'createBone' && d.previewCreate) {
      const p = d.previewCreate;
      const len = Math.hypot(p.x1 - p.x0, p.y1 - p.y0);
      const parentName =
        store.selection?.type === 'bone' ? store.selection.name : store.skeletonData.bones[0]?.name || 'root';
      const boneWorld = computeBoneWorldTransforms(store.skeletonData.bones);
      const parentT = boneWorld.get(parentName);
      const localStart = worldToLocal(parentT, p.x0, p.y0);
      const worldAngle = radToDeg(Math.atan2(p.y1 - p.y0, p.x1 - p.x0));
      const localRot = worldAngle - (parentT?.worldRotation ?? 0);
      store.addBone(parentName, {
        x: localStart.x,
        y: localStart.y,
        length: Math.max(12, len),
        rotation: len > 4 ? localRot : 0,
      });
    }
    dragRef.current.kind = 'none';
    dragRef.current.previewCreate = undefined;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    setCamera((prev) => ({
      ...prev,
      zoom: Math.max(0.15, Math.min(8, Number((prev.zoom * factor).toFixed(3)))),
    }));
  };

  return (
    <div className="relative flex-1 h-full bg-spine-viewport overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className={`w-full h-full block ${
          spacePressed ? 'cursor-grab' : store.tool === 'create' ? 'cursor-crosshair' : 'cursor-default'
        }`}
      />

      {/* Top-Left Floating Viewport Status HUD */}
      <div className="absolute top-6 left-6 pointer-events-none flex items-center gap-2 text-[10px] font-mono">
        <span
          className={`px-1.5 py-0.5 rounded-sm font-bold tracking-wider ${
            store.mode === 'setup'
              ? 'bg-spine-setup/90 text-white'
              : 'bg-spine-animate/90 text-white'
          }`}
        >
          {store.mode.toUpperCase()}
        </span>
        <span className="px-1.5 py-0.5 rounded-sm bg-black/55 text-spine-text border border-white/10">
          {Math.round(camera.zoom * 100)}%
        </span>
        <span className="px-1.5 py-0.5 rounded-sm bg-black/55 text-spine-muted border border-white/10">
          X:{cursorWorld.x} Y:{cursorWorld.y}
        </span>
        {hoverBone && (
          <span className="px-1.5 py-0.5 rounded-sm bg-spine-setup/25 text-blue-200 border border-spine-setup/40">
            🦴 {hoverBone}
          </span>
        )}
      </div>

      {/* Top-Right Quick Camera Reset */}
      <div className="absolute top-6 right-3 flex items-center gap-1">
        <button
          onClick={() => setCamera({ panX: 0, panY: 110, zoom: 1.0 })}
          className="px-2 py-0.5 text-[10px] bg-black/55 hover:bg-black/80 text-spine-text border border-white/10 rounded-sm"
          title="重設攝影機視角"
        >
          Reset View
        </button>
      </div>

      {!asset && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center p-6">
          <div className="px-5 py-4 rounded bg-spine-panel/90 border border-spine-borderLight shadow-xl max-w-sm">
            <div className="text-sm font-semibold text-white mb-1">Spine 4.2 Professional Studio</div>
            <p className="text-[11px] text-spine-muted">
              點擊上方「AI 生成 / 資產庫」建立或載入角色骨架，即可開始完整骨架綁定、Mesh 網格變形、權重繪製、IK/物理約束與動畫製作。
            </p>
          </div>
        </div>
      )}

      {runtimeError && (
        <div className="absolute bottom-3 left-6 right-6 bg-red-950/90 border border-red-500/60 text-red-200 text-[11px] px-3 py-1.5 rounded-sm">
          Runtime Warning: {runtimeError}
        </div>
      )}
    </div>
  );
};
