import React, { useState } from 'react';
import { Camera, Download, FileJson, Package, Save, Video, X } from 'lucide-react';
import { GeneratedAssetResponse, saveSkeletonJson } from '../../api';
import { SpineStore } from '../useSpineStore';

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

          <button
            onClick={handleDownloadJson}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white transition"
          >
            <FileJson className="w-4 h-4 text-spine-key shrink-0" />
            <div className="text-left">
              <div className="font-semibold">匯出 Spine 4.2 JSON</div>
              <div className="text-[10px] text-spine-muted">
                相容 Spine 4.2 Editor 與 Unity / Godot / Cocos Runtime
              </div>
            </div>
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={handleSnapshotPng}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              匯出 PNG 截圖
            </button>
            <button
              onClick={handleRecordWebM}
              disabled={recording}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-spine-control hover:bg-spine-controlHover border border-spine-border text-white disabled:opacity-50"
            >
              <Video className="w-3.5 h-3.5 text-spine-animate" />
              {recording ? '錄製中 (3s)...' : '匯出 WebM 影片'}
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
