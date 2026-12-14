import React, { useEffect, useRef, useState } from 'react';
import { Flag, Music, Play, Square, Upload, Volume2 } from 'lucide-react';
import {
  AudioFileItem,
  GeneratedAssetResponse,
  listAudioFiles,
  uploadAudioFile,
} from '../../api';
import { SpineStore } from '../useSpineStore';
import { getAnimationDuration } from '../spineMath';

interface AudioPanelProps {
  store: SpineStore;
  asset: GeneratedAssetResponse | null;
}

export const AudioPanel: React.FC<AudioPanelProps> = ({ store, asset }) => {
  const [files, setFiles] = useState<AudioFileItem[]>([]);
  const [selected, setSelected] = useState<AudioFileItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [syncPlay, setSyncPlay] = useState(true);
  const [volume, setVolume] = useState(0.85);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [audioDuration, setAudioDuration] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!asset) {
      setFiles([]);
      setSelected(null);
      return;
    }
    listAudioFiles(asset.id).then((list) => {
      setFiles(list);
      if (list.length > 0 && !selected) setSelected(list[0]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.id]);

  // Decode waveform peaks via Web Audio API whenever selected audio changes
  useEffect(() => {
    if (!selected) {
      setPeaks([]);
      setAudioDuration(0);
      return;
    }
    let cancelled = false;
    async function decode() {
      try {
        const res = await fetch(selected!.url);
        const buf = await res.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = new AudioCtx();
        const audioBuf = await ctx.decodeAudioData(buf);
        if (cancelled) {
          ctx.close();
          return;
        }
        setAudioDuration(audioBuf.duration);
        const ch = audioBuf.getChannelData(0);
        const bars = 180;
        const step = Math.max(1, Math.floor(ch.length / bars));
        const out: number[] = [];
        for (let i = 0; i < bars; i++) {
          let max = 0;
          const start = i * step;
          for (let j = 0; j < step && start + j < ch.length; j += 4) {
            const v = Math.abs(ch[start + j]);
            if (v > max) max = v;
          }
          out.push(max);
        }
        setPeaks(out);
        ctx.close();
      } catch {
        setPeaks([]);
      }
    }
    decode();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  // Sync HTMLAudioElement playback with Spine timeline
  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !selected || !syncPlay) return;
    el.volume = volume;
    if (store.playing && store.mode === 'animate') {
      if (Math.abs(el.currentTime - store.currentTime) > 0.25) {
        el.currentTime = Math.min(store.currentTime, el.duration || store.currentTime);
      }
      if (el.paused) el.play().catch(() => {});
    } else if (!el.paused) {
      el.pause();
    }
  }, [store.playing, store.mode, store.currentTime, selected, syncPlay, volume]);

  // Render waveform canvas + red playhead
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, w, h);

    // Center line
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (peaks.length > 0) {
      const barW = w / peaks.length;
      ctx.fillStyle = '#4c8fe3';
      peaks.forEach((p, idx) => {
        const bh = Math.max(2, p * (h - 14));
        ctx.fillRect(idx * barW, (h - bh) / 2, Math.max(1, barW - 1), bh);
      });
    }

    // Playhead synced to animation duration
    const animDur = Math.max(
      getAnimationDuration(store.skeletonData.animations[store.activeAnimation]),
      audioDuration || 1
    );
    const px = (store.currentTime / animDur) * w;
    ctx.strokeStyle = '#d94d4d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }, [peaks, store.currentTime, store.activeAnimation, store.skeletonData.animations, audioDuration]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !asset) return;
    setUploading(true);
    try {
      const uploaded = await uploadAudioFile(asset.id, file);
      setFiles((prev) => [uploaded, ...prev.filter((f) => f.name !== uploaded.name)]);
      setSelected(uploaded);
    } catch (err) {
      console.error(err);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const bindAudioToEventKey = () => {
    if (!selected) return;
    const evName = selected.name.replace(/\.[^.]+$/, '');
    store.updateEvent(evName, { audio: selected.name, volume });
    if (store.mode !== 'animate') store.setMode('animate');
    store.keyEventAtCurrentTime(evName);
  };

  return (
    <div className="flex h-full bg-spine-panel text-[11px] overflow-hidden">
      {/* Hidden synced HTML5 audio element */}
      <audio ref={audioElRef} src={selected?.url} preload="auto" />

      {/* Left: Audio Library */}
      <div className="w-56 border-r border-spine-border flex flex-col">
        <div className="h-6 px-2 bg-spine-header border-b border-spine-border flex items-center justify-between text-[10px]">
          <span className="font-semibold text-white flex items-center gap-1">
            <Music className="w-3 h-3 text-spine-setup" />
            Audio Tracks ({files.length})
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/wav,audio/ogg,.mp3,.wav,.ogg"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={!asset || uploading}
            className="spine-btn px-1.5 py-0 text-[9px] flex items-center gap-0.5 disabled:opacity-40"
          >
            <Upload className="w-2.5 h-2.5" />
            {uploading ? '...' : 'Upload'}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
          {files.length === 0 && (
            <div className="p-2 text-[10px] text-spine-muted">
              尚未上傳音訊。支援 MP3 / WAV / OGG，可與時間軸同步播放並顯示波形。
            </div>
          )}
          {files.map((f) => (
            <button
              key={f.name}
              onClick={() => setSelected(f)}
              className={`w-full text-left px-2 py-1 rounded-sm truncate text-[10px] ${
                selected?.name === f.name
                  ? 'bg-spine-setup/30 text-white'
                  : 'hover:bg-white/5 text-spine-muted'
              }`}
            >
              🔊 {f.name}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Waveform & Sync Controls */}
      <div className="flex-1 p-2.5 flex flex-col gap-2 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              const el = audioElRef.current;
              if (!el || !selected) return;
              el.volume = volume;
              el.currentTime = 0;
              el.play().catch(() => {});
            }}
            disabled={!selected}
            className="spine-btn flex items-center gap-1 disabled:opacity-40"
          >
            <Play className="w-3 h-3 text-spine-green" />
            試聽
          </button>
          <button
            onClick={() => audioElRef.current?.pause()}
            disabled={!selected}
            className="spine-btn flex items-center gap-1 disabled:opacity-40"
          >
            <Square className="w-3 h-3 text-spine-animate" />
            停止
          </button>

          <label className="flex items-center gap-1 text-[10px] text-spine-muted">
            <Volume2 className="w-3 h-3" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-16 accent-spine-setup"
            />
          </label>

          <label className="flex items-center gap-1 text-[10px] text-spine-text cursor-pointer">
            <input
              type="checkbox"
              checked={syncPlay}
              onChange={(e) => setSyncPlay(e.target.checked)}
            />
            與動畫時間軸同步播放
          </label>

          <button
            onClick={bindAudioToEventKey}
            disabled={!selected}
            className="spine-btn ml-auto text-spine-key flex items-center gap-1 disabled:opacity-40"
          >
            <Flag className="w-3 h-3" />
            綁定 Event 並於目前幀 Key
          </button>
        </div>

        <div className="flex-1 border border-spine-border rounded-sm overflow-hidden bg-spine-input relative">
          <canvas ref={waveCanvasRef} width={720} height={110} className="w-full h-full block" />
          {!selected && (
            <div className="absolute inset-0 flex items-center justify-center text-[10px] text-spine-muted">
              請上傳並選取音訊以顯示波形
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
