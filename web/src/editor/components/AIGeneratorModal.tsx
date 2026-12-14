import React, { useRef, useState } from 'react';
import { FileArchive, FolderOpen, Layers, Sparkles, X } from 'lucide-react';
import { GeneratedAssetResponse, importPsdFile, importSpineZip } from '../../api';
import { ControlPanel } from '../../components/ControlPanel';

interface AIGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  history: GeneratedAssetResponse[];
  currentAssetId?: string;
  onSelectAsset: (asset: GeneratedAssetResponse) => void;
  onGenerated: (asset: GeneratedAssetResponse) => void;
}

export const AIGeneratorModal: React.FC<AIGeneratorModalProps> = ({
  open,
  onClose,
  history,
  currentAssetId,
  onSelectAsset,
  onGenerated,
}) => {
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const psdInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportError(null);
    try {
      const asset = await importSpineZip(file);
      onGenerated(asset);
      onClose();
    } catch (err: any) {
      setImportError(err?.message || '匯入 Spine ZIP 失敗');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleImportPsd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportError(null);
    try {
      const asset = await importPsdFile(file);
      onGenerated(asset);
      onClose();
    } catch (err: any) {
      setImportError(err?.message || '匯入 PSD 失敗');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl h-[82vh] bg-spine-panel border border-spine-borderLight rounded-sm shadow-2xl flex flex-col overflow-hidden">
        <div className="h-9 px-3 bg-spine-header border-b border-spine-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Sparkles className="w-4 h-4 text-spine-setup" />
            AI Spine 4.2 生成器 & 專案資產庫
          </div>
          <button onClick={onClose} className="text-spine-muted hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left: AI Generator (Text-to-Spine & Image-to-Spine) */}
          <div className="md:col-span-7 overflow-y-auto p-3 border-r border-spine-border">
            <ControlPanel
              onGenerated={(asset) => {
                onGenerated(asset);
                onClose();
              }}
            />
          </div>

          {/* Right: Project Asset History & Direct Import */}
          <div className="md:col-span-5 flex flex-col overflow-hidden bg-spine-input">
            <div className="p-2 bg-spine-header/60 border-b border-spine-border space-y-1.5 shrink-0">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  ref={zipInputRef}
                  type="file"
                  accept=".zip"
                  onChange={handleImportZip}
                  className="hidden"
                />
                <input
                  ref={psdInputRef}
                  type="file"
                  accept=".psd"
                  onChange={handleImportPsd}
                  className="hidden"
                />
                <button
                  onClick={() => zipInputRef.current?.click()}
                  disabled={importing}
                  className="spine-btn py-1.5 flex items-center justify-center gap-1 text-[10px] text-cyan-300"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  {importing ? '匯入中...' : '匯入 Spine ZIP'}
                </button>
                <button
                  onClick={() => psdInputRef.current?.click()}
                  disabled={importing}
                  className="spine-btn py-1.5 flex items-center justify-center gap-1 text-[10px] text-purple-300"
                >
                  <Layers className="w-3.5 h-3.5" />
                  {importing ? '解析中...' : '匯入 PSD 圖層'}
                </button>
              </div>
              {importError && (
                <div className="text-[10px] text-red-300 bg-red-950/60 border border-red-500/40 px-2 py-1 rounded-sm">
                  {importError}
                </div>
              )}
            </div>

            <div className="h-7 px-3 bg-spine-header/80 border-b border-spine-border flex items-center gap-1.5 text-[11px] font-semibold text-white shrink-0">
              <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
              已生成資產 ({history.length})
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {history.length === 0 && (
                <div className="p-4 text-center text-[11px] text-spine-muted">
                  尚無已生成的 Spine 資產，請在左側使用 AI 生成。
                </div>
              )}
              {history.map((item) => {
                const active = item.id === currentAssetId;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectAsset(item);
                      onClose();
                    }}
                    className={`w-full text-left p-2 rounded-sm border transition ${
                      active
                        ? 'bg-spine-setup/25 border-spine-setup text-white'
                        : 'bg-spine-panel border-spine-border hover:border-spine-borderLight text-spine-text'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="truncate">{item.name}</span>
                      <span className="text-[10px] text-spine-muted uppercase">
                        {item.provider}
                      </span>
                    </div>
                    <div className="text-[10px] text-spine-muted mt-0.5 flex items-center gap-2">
                      <span>{item.category}</span>
                      <span>·</span>
                      <span>{item.parts.length} parts</span>
                      <span>·</span>
                      <span>{item.animations.length} anims</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
