import React, { useEffect, useState } from 'react';
import { GeneratedAssetResponse, listAssets } from './api';
import { ControlPanel } from './components/ControlPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { SpinePreview } from './components/SpinePreview';

export default function App() {
  const [currentAsset, setCurrentAsset] = useState<GeneratedAssetResponse | null>(null);
  const [history, setHistory] = useState<GeneratedAssetResponse[]>([]);

  useEffect(() => {
    listAssets().then((items) => {
      setHistory(items);
      if (items.length > 0 && !currentAsset) {
        setCurrentAsset(items[0]);
      }
    });
  }, []);

  const handleGenerated = (asset: GeneratedAssetResponse) => {
    setCurrentAsset(asset);
    setHistory((prev) => [asset, ...prev.filter((x) => x.id !== asset.id)]);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0d0f15] text-slate-100">
      {/* Header */}
      <header className="h-14 px-5 border-b border-border bg-panel flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-500 flex items-center justify-center text-slate-950 font-black text-sm">
            SP
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight">AI Spine 4.2 Generator Studio</h1>
            <p className="text-[11px] text-slate-400">
              AI 生圖 · 自動拆件 · 骨架綁定 · Spine 4.2 動畫即時預覽與匯出
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
            Spine 4.2.0
          </span>
        </div>
      </header>

      {/* Main 3-column Studio Workspace */}
      <main className="flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 max-h-[calc(100vh-3.5rem)]">
        <section className="lg:col-span-3 min-h-[500px] lg:min-h-0">
          <ControlPanel onGenerated={handleGenerated} />
        </section>

        <section className="lg:col-span-6 min-h-[500px] lg:min-h-0">
          <SpinePreview asset={currentAsset} />
        </section>

        <section className="lg:col-span-3 min-h-[500px] lg:min-h-0">
          <InspectorPanel
            asset={currentAsset}
            history={history}
            onSelectHistory={setCurrentAsset}
          />
        </section>
      </main>
    </div>
  );
}
