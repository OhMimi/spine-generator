import React from 'react';
import { FolderOpen, Sparkles, X } from 'lucide-react';
import { GeneratedAssetResponse } from '../../api';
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
  if (!open) return null;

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

          {/* Right: Project Asset History */}
          <div className="md:col-span-5 flex flex-col overflow-hidden bg-spine-input">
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
