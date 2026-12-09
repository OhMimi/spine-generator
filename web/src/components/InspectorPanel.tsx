import React, { useEffect, useState } from 'react';
import { Code2, Download, Layers, LayoutGrid } from 'lucide-react';
import { GeneratedAssetResponse } from '../api';

interface InspectorPanelProps {
  asset: GeneratedAssetResponse | null;
  history: GeneratedAssetResponse[];
  onSelectHistory: (asset: GeneratedAssetResponse) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  asset,
  history,
  onSelectHistory,
}) => {
  const [tab, setTab] = useState<'parts' | 'atlas' | 'json' | 'history'>('parts');
  const [jsonText, setJsonText] = useState<string>('');

  useEffect(() => {
    if (!asset || tab !== 'json') return;
    fetch(asset.urls.skeletonJson)
      .then((r) => r.text())
      .then(setJsonText)
      .catch(() => setJsonText('無法載入 JSON'));
  }, [asset, tab]);

  return (
    <div className="flex flex-col h-full bg-panel rounded-xl border border-border overflow-hidden">
      {/* Header Tabs */}
      <div className="grid grid-cols-4 border-b border-border bg-surface text-[11px] font-medium">
        <button
          onClick={() => setTab('parts')}
          className={`py-2.5 flex items-center justify-center gap-1 ${
            tab === 'parts' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          拆件
        </button>
        <button
          onClick={() => setTab('atlas')}
          className={`py-2.5 flex items-center justify-center gap-1 ${
            tab === 'atlas' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          圖集
        </button>
        <button
          onClick={() => setTab('json')}
          className={`py-2.5 flex items-center justify-center gap-1 ${
            tab === 'json' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          JSON
        </button>
        <button
          onClick={() => setTab('history')}
          className={`py-2.5 flex items-center justify-center gap-1 ${
            tab === 'history' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          紀錄 ({history.length})
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {tab === 'history' ? (
          <div className="space-y-2">
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">尚無歷史紀錄</p>
            ) : (
              history.map((item) => (
                <button
                  key={item.id}
                  onClick={() => onSelectHistory(item)}
                  className={`w-full text-left p-2.5 rounded-lg border transition ${
                    asset?.id === item.id
                      ? 'bg-cyan-500/10 border-cyan-500/50'
                      : 'bg-surface border-border hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-100 truncate">{item.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {item.category} · {item.provider} · {item.animations.length} 個動畫
                  </div>
                </button>
              ))
            )}
          </div>
        ) : !asset ? (
          <div className="text-xs text-slate-500 text-center py-12">
            生成後可在此檢視拆件圖層、Texture Atlas 與 Spine 4.2 JSON。
          </div>
        ) : tab === 'parts' ? (
          <div className="grid grid-cols-2 gap-2.5">
            {asset.parts.map((part) => (
              <div
                key={part.id}
                className="rounded-lg border border-border bg-surface p-2 flex flex-col items-center"
              >
                <div className="w-full h-20 checkerboard rounded flex items-center justify-center p-1 mb-1.5">
                  <img
                    src={`${part.url}?t=${asset.id}`}
                    alt={part.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="text-xs font-medium text-slate-200">{part.name}</div>
                <div className="text-[10px] text-slate-400">
                  {part.width}×{part.height} · bone: {part.boneName}
                </div>
              </div>
            ))}
          </div>
        ) : tab === 'atlas' ? (
          <div className="space-y-2">
            <div className="rounded-lg border border-border checkerboard p-2">
              <img
                src={`${asset.urls.atlasImage}?t=${asset.id}`}
                alt="Spine Atlas"
                className="w-full object-contain rounded"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              Spine 4.2 Texture Atlas (`skeleton.png` + `skeleton.atlas`)，已自動打包所有部位與 4px 邊距。
            </p>
          </div>
        ) : (
          <pre className="text-[11px] font-mono text-cyan-200/90 bg-[#0b0d14] p-3 rounded-lg border border-border overflow-x-auto whitespace-pre">
            {jsonText || '載入中...'}
          </pre>
        )}
      </div>

      {/* Export Footer */}
      <div className="p-3.5 border-t border-border bg-surface space-y-2">
        <a
          href={asset ? asset.urls.downloadZip : undefined}
          className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition ${
            asset
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-panel text-slate-500 border border-border pointer-events-none'
          }`}
        >
          <Download className="w-4 h-4" />
          下載 Spine 4.2 專案包 (.ZIP)
        </a>
        {asset && (
          <div className="text-[10px] text-slate-400 text-center">
            內含 skeleton.json · skeleton.atlas · skeleton.png · images/*.png
          </div>
        )}
      </div>
    </div>
  );
};
