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
  TextureAtlas,
} from '@esotericsoftware/spine-canvas';
import { Eye, EyeOff, Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { GeneratedAssetResponse } from '../api';

interface SpinePreviewProps {
  asset: GeneratedAssetResponse | null;
}

export const SpinePreview: React.FC<SpinePreviewProps> = ({ asset }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedAnim, setSelectedAnim] = useState<string>('idle');
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1.0);
  const [zoom, setZoom] = useState<number>(1.0);
  const [showBones, setShowBones] = useState<boolean>(true);
  const [bgMode, setBgMode] = useState<'checker' | 'dark' | 'scene'>('checker');
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef<{
    skeleton: Skeleton | null;
    animState: AnimationState | null;
    renderer: SkeletonRenderer | null;
  }>({ skeleton: null, animState: null, renderer: null });

  const playingRef = useRef(playing);
  const speedRef = useRef(speed);
  const zoomRef = useRef(zoom);
  const showBonesRef = useRef(showBones);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    showBonesRef.current = showBones;
  }, [showBones]);

  // Load Spine 4.2 asset whenever asset changes
  useEffect(() => {
    if (!asset) {
      stateRef.current = { skeleton: null, animState: null, renderer: null };
      return;
    }

    let cancelled = false;
    setError(null);
    const defaultAnim = asset.animations[0] || 'idle';
    setSelectedAnim(defaultAnim);

    async function loadSpine() {
      try {
        const [jsonRes, atlasRes] = await Promise.all([
          fetch(`${asset!.urls.skeletonJson}?t=${Date.now()}`),
          fetch(`${asset!.urls.atlas}?t=${Date.now()}`),
        ]);
        if (!jsonRes.ok || !atlasRes.ok) {
          throw new Error('無法載入 Spine 4.2 JSON 或 Atlas 檔案');
        }
        const skeletonRaw = await jsonRes.json();
        const atlasText = await atlasRes.text();

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.crossOrigin = 'anonymous';
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('無法載入 Atlas PNG 貼圖'));
          image.src = `${asset!.urls.atlasImage}?t=${Date.now()}`;
        });

        if (cancelled) return;

        const atlas = new TextureAtlas(atlasText);
        const canvasTex = new CanvasTexture(img);
        for (const page of atlas.pages) {
          page.setTexture(canvasTex);
        }

        const loader = new AtlasAttachmentLoader(atlas);
        const skeletonJson = new SkeletonJson(loader);
        const skeletonData = skeletonJson.readSkeletonData(skeletonRaw);

        const skeleton = new Skeleton(skeletonData);
        skeleton.setToSetupPose();
        skeleton.updateWorldTransform(Physics.update);

        const animStateData = new AnimationStateData(skeletonData);
        animStateData.defaultMix = 0.2;
        const animState = new AnimationState(animStateData);

        if (skeletonData.findAnimation(defaultAnim)) {
          animState.setAnimation(0, defaultAnim, true);
        }

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const renderer = new SkeletonRenderer(ctx);
        renderer.triangleRendering = false;

        stateRef.current = { skeleton, animState, renderer };
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Spine 4.2 預覽載入失敗');
      }
    }

    loadSpine();

    return () => {
      cancelled = true;
    };
  }, [asset]);

  // Switch animation smoothly
  useEffect(() => {
    const { animState, skeleton } = stateRef.current;
    if (!animState || !skeleton || !selectedAnim) return;
    if (skeleton.data.findAnimation(selectedAnim)) {
      animState.setAnimation(0, selectedAnim, true);
    }
  }, [selectedAnim]);

  // Render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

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
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const { skeleton, animState, renderer } = stateRef.current;
          if (skeleton && animState && renderer) {
            if (playingRef.current) {
              animState.update(dt * speedRef.current);
              animState.apply(skeleton);
              skeleton.update(dt * speedRef.current);
              skeleton.updateWorldTransform(Physics.update);
            }

            const scale = zoomRef.current * dpr * 0.95;
            const originX = canvas.width / 2;
            const originY = canvas.height * 0.78;

            // Ground grid line
            ctx.save();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
            ctx.lineWidth = dpr;
            ctx.beginPath();
            ctx.moveTo(originX - 220 * scale, originY);
            ctx.lineTo(originX + 220 * scale, originY);
            ctx.stroke();

            // Spine Y-up transform
            ctx.translate(originX, originY);
            ctx.scale(scale, -scale);

            renderer.draw(skeleton);

            // Optional Debug Bone Overlay
            if (showBonesRef.current) {
              for (const bone of skeleton.bones) {
                const bx = bone.worldX;
                const by = bone.worldY;
                const len = bone.data.length || 18;
                const tipX = bx + bone.a * len;
                const tipY = by + bone.c * len;

                // Bone link to parent
                if (bone.parent) {
                  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
                  ctx.lineWidth = 1.5;
                  ctx.setLineDash([4, 4]);
                  ctx.beginPath();
                  ctx.moveTo(bone.parent.worldX, bone.parent.worldY);
                  ctx.lineTo(bx, by);
                  ctx.stroke();
                  ctx.setLineDash([]);
                }

                // Bone body
                ctx.strokeStyle = bone.data.name === 'root' ? '#f59e0b' : '#22d3ee';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(bx, by);
                ctx.lineTo(tipX, tipY);
                ctx.stroke();

                // Joint dot
                ctx.fillStyle = bone.data.name === 'root' ? '#f59e0b' : '#38bdf8';
                ctx.beginPath();
                ctx.arc(bx, by, 4, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const bgClass =
    bgMode === 'checker'
      ? 'checkerboard'
      : bgMode === 'dark'
        ? 'bg-[#0b0d14]'
        : 'bg-gradient-to-b from-[#1a2440] via-[#202d4d] to-[#111827]';

  return (
    <div className="flex flex-col h-full bg-panel rounded-xl border border-border overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border bg-surface">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Spine 4.2 即時預覽
          </span>
          {asset && (
            <span className="text-xs text-slate-400 px-2 py-0.5 rounded bg-panel border border-border">
              {asset.name} · {asset.provider}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowBones((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition ${
              showBones
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'bg-panel text-slate-400 border border-border hover:text-slate-200'
            }`}
            title="顯示/隱藏骨架 Debug 疊層"
          >
            {showBones ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            骨架
          </button>

          <button
            onClick={() => setBgMode((m) => (m === 'checker' ? 'dark' : m === 'dark' ? 'scene' : 'checker'))}
            className="px-2.5 py-1 rounded text-xs bg-panel text-slate-300 border border-border hover:border-slate-500"
          >
            背景: {bgMode === 'checker' ? '透明格' : bgMode === 'dark' ? '純黑' : '場景'}
          </button>

          <button
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
            className="p-1.5 rounded bg-panel text-slate-300 border border-border hover:border-slate-500"
            title="縮小"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs text-slate-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
            className="p-1.5 rounded bg-panel text-slate-300 border border-border hover:border-slate-500"
            title="放大"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              setZoom(1.0);
              setSpeed(1.0);
            }}
            className="p-1.5 rounded bg-panel text-slate-300 border border-border hover:border-slate-500"
            title="重設檢視"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className={`relative flex-1 min-h-[360px] ${bgClass}`}>
        <canvas ref={canvasRef} className="w-full h-full block" />

        {!asset && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
            <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-4">
              <span className="text-2xl">🦴</span>
            </div>
            <h3 className="text-base font-semibold text-slate-200 mb-1">尚未載入 Spine 資產</h3>
            <p className="text-xs text-slate-400 max-w-sm">
              在左側輸入提示詞直接由 AI 生圖並編譯 Spine 4.2，或上傳既有圖片自動拆件生成動畫。
            </p>
          </div>
        )}

        {error && (
          <div className="absolute bottom-4 left-4 right-4 bg-red-950/90 border border-red-500/50 text-red-200 text-xs px-3 py-2 rounded-lg">
            {error}
          </div>
        )}
      </div>

      {/* Bottom Animation Controls */}
      <div className="px-4 py-3 border-t border-border bg-surface flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setPlaying((p) => !p)}
            disabled={!asset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold transition"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? '暫停' : '播放'}
          </button>

          <div className="flex items-center gap-1 flex-wrap">
            {(asset?.animations || []).map((anim) => (
              <button
                key={anim}
                onClick={() => setSelectedAnim(anim)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                  selectedAnim === anim
                    ? 'bg-indigo-500 text-white shadow'
                    : 'bg-panel text-slate-300 border border-border hover:border-slate-500'
                }`}
              >
                {anim}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>速度 {speed.toFixed(1)}x</span>
          <input
            type="range"
            min="0.2"
            max="2.5"
            step="0.1"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="w-24 accent-cyan-400"
          />
        </div>
      </div>
    </div>
  );
};
