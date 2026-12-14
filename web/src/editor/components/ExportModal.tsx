import React, { useState } from 'react';
import JSZip from 'jszip';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { Binary, Camera, Download, FileJson, Film, Images, Package, Save, Video, X } from 'lucide-react';
import { exportBinarySkel, GeneratedAssetResponse, saveSkeletonJson } from '../../api';
import { SpineStore } from '../useSpineStore';
import { getAnimationDuration } from '../spineMath';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  store: SpineStore;
  asset: GeneratedAssetResponse | null;
  canvas: HTMLCanvasElement | null;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  store,
  asset,
  canvas,
}) => {
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const [exportingSeq, setExportingSeq] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSaveToServer = async () => {
    if (!asset) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      await saveSkeletonJson(asset.id, store.skeletonData);
      store.setDirty(false);
      setStatusMsg('已成功儲存至伺服器並重新封裝 Spine 4.2 ZIP！');
    } catch (err: any) {
      setStatusMsg(`儲存失敗：${err?.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(store.skeletonData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${asset?.name || 'skeleton'}_spine42.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSkel = async () => {
    if (!asset) return;
    setStatusMsg('正在編譯 Spine 4.2 Binary (.skel)...');
    try {
      const blob = await exportBinarySkel(asset.id, store.skeletonData);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${asset.name || 'skeleton'}_spine42.skel`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('已成功匯出 Spine 4.2 二進位 .skel 檔案！');
    } catch (err: any) {
      setStatusMsg(`匯出 .skel 失敗：${err?.message}`);
    }
  };

  const handleExportPngSequence = async () => {
    if (!canvas) return;
    setExportingSeq(true);
    setStatusMsg('正在擷取 PNG Sequence 連續影格...');
    const wasPlaying = store.playing;
    store.setPlaying(false);
    if (store.mode !== 'animate') store.setMode('animate');

    try {
      const anim = store.skeletonData.animations[store.activeAnimation];
      const dur = Math.max(getAnimationDuration(anim), 0.5);
      const totalFrames = Math.min(60, Math.max(8, Math.round(dur * 24)));
      const zip = new JSZip();

      for (let i = 0; i < totalFrames; i++) {
        store.setCurrentTime((i / totalFrames) * dur);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const dataUrl = canvas.toDataURL('image/png');
        const base64 = dataUrl.split(',')[1];
        zip.file(`frame_${String(i).padStart(4, '0')}.png`, base64, { base64: true });
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${asset?.name || 'spine'}_${store.activeAnimation || 'anim'}_png_seq.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`已成功匯出 ${totalFrames} 幀 PNG Sequence ZIP！`);
    } catch (err: any) {
      setStatusMsg(`匯出失敗：${err?.message}`);
    } finally {
      store.setPlaying(wasPlaying);
      setExportingSeq(false);
    }
  };

  const handleExportGif = async () => {
    if (!canvas) return;
    setExportingSeq(true);
    setStatusMsg('正在編碼 GIF 動畫...');
    const wasPlaying = store.playing;
    store.setPlaying(false);
    if (store.mode !== 'animate') store.setMode('animate');

    try {
      const anim = store.skeletonData.animations[store.activeAnimation];
      const dur = Math.max(getAnimationDuration(anim), 0.5);
      const fpsGif = 15;
      const totalFrames = Math.min(45, Math.max(8, Math.round(dur * fpsGif)));
      const outW = 360;
      const outH = Math.round((canvas.height / Math.max(canvas.width, 1)) * outW) || 360;

      const tmp = document.createElement('canvas');
      tmp.width = outW;
      tmp.height = outH;
      const tctx = tmp.getContext('2d')!;
      const gif = GIFEncoder();

      for (let i = 0; i < totalFrames; i++) {
        store.setCurrentTime((i / totalFrames) * dur);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        tctx.clearRect(0, 0, outW, outH);
        tctx.drawImage(canvas, 0, 0, outW, outH);
        const { data } = tctx.getImageData(0, 0, outW, outH);
        const palette = quantize(data, 128);
        const index = applyPalette(data, palette);
        gif.writeFrame(index, outW, outH, { palette, delay: Math.round(1000 / fpsGif) });
      }
      gif.finish();
      const blob = new Blob([new Uint8Array(gif.bytes())], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${asset?.name || 'spine'}_${store.activeAnimation || 'anim'}.gif`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`已成功匯出 ${totalFrames} 幀 GIF 動畫！`);
    } catch (err: any) {
      setStatusMsg(`GIF 匯出失敗：${err?.message}`);
    } finally {
      store.setPlaying(wasPlaying);
      setExportingSeq(false);
    }
  };

  const handleSnapshotPng = () => {
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${asset?.name || 'spine'}_frame.png`;
    a.click();
  };

  const handleRecordWebM = () => {
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setStatusMsg('此瀏覽器不支援 Canvas WebM 錄影');
      return;
    }
    setRecording(true);
    setStatusMsg('正在錄製 3 秒 WebM 動畫影片...');
    if (store.mode !== 'animate') store.setMode('animate');
    store.setPlaying(true);

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${asset?.name || 'spine'}_${store.activeAnimation || 'anim'}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setRecording(false);
      setStatusMsg('WebM 動畫影片已匯出完成！');
    };
    recorder.start();
    setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, 3000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-spine-panel border border-spine-borderLight rounded-sm shadow-2xl overflow-hidden">
        <div className="h-8 px-3 bg-spine-header border-b border-spine-border flex items-center justify-between">
          <span className="text-xs font-semibold text-white">Export — Spine 4.2 Professional</span>
          <button onClick={onClose} className="text-spine-muted hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5 text-xs">
          <button
            onClick={handleSaveToServer}
            disabled={!asset || saving}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-sm bg-spine-setup/25 hover:bg-spine-setup/40 border border-spine-setup text-white disabled:opacity-40 transition"
          >
            <Save className="w-4 h-4 shrink-0" />
            <div className="text-left">
              <div className="font-semibold">儲存專案並重建 Spine 4.2 ZIP</div>
              <div className="text-[10px] text-blue-200/80">
                將所有骨架、Mesh、權重、約束與動畫寫回伺服器
              </div>
            </div>
          </button>

          {asset && (
            <a
              href={asset.urls.downloadZip}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white transition"
            >
              <Package className="w-4 h-4 text-spine-green shrink-0" />
              <div className="text-left flex-1">
                <div className="font-semibold">下載完整 Spine 4.2 ZIP 封裝</div>
                <div className="text-[10px] text-spine-muted">
                  含 skeleton.json + skeleton.atlas + skeleton.png + images/*.png
                </div>
              </div>
              <Download className="w-3.5 h-3.5 text-spine-muted" />
            </a>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleDownloadJson}
              className="flex items-center gap-2 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white transition"
            >
              <FileJson className="w-4 h-4 text-spine-key shrink-0" />
              <div className="text-left">
                <div className="font-semibold">Spine 4.2 JSON</div>
                <div className="text-[9px] text-spine-muted">文字格式</div>
              </div>
            </button>

            <button
              onClick={handleDownloadSkel}
              disabled={!asset}
              className="flex items-center gap-2 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white disabled:opacity-40 transition"
            >
              <Binary className="w-4 h-4 text-purple-400 shrink-0" />
              <div className="text-left">
                <div className="font-semibold">Binary (.skel)</div>
                <div className="text-[9px] text-spine-muted">二進位格式</div>
              </div>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={handleSnapshotPng}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              PNG 截圖
            </button>
            <button
              onClick={handleExportPngSequence}
              disabled={exportingSeq}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white disabled:opacity-50"
            >
              <Images className="w-3.5 h-3.5 text-emerald-400" />
              PNG Sequence ZIP
            </button>
            <button
              onClick={handleExportGif}
              disabled={exportingSeq}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white disabled:opacity-50"
            >
              <Film className="w-3.5 h-3.5 text-amber-400" />
              GIF 動畫
            </button>
            <button
              onClick={handleRecordWebM}
              disabled={recording}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white disabled:opacity-50"
            >
              <Video className="w-3.5 h-3.5 text-spine-animate" />
              {recording ? '錄製中 (3s)...' : 'WebM 影片'}
            </button>
          </div>

          {statusMsg && (
            <div className="p-2 rounded-sm bg-spine-input border border-spine-border text-[11px] text-spine-green">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
