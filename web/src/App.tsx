import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Download,
  Film,
  Ghost,
  Layers,
  Music,
  Paintbrush,
  Pentagon,
  Redo2,
  Save,
  Shirt,
  Sparkles,
  Spline,
  Undo2,
} from 'lucide-react';
import { GeneratedAssetResponse, listAssets, saveSkeletonJson } from './api';
import { useSpineStore } from './editor/useSpineStore';
import { BottomViewTab } from './editor/types';
import { Viewport } from './editor/components/Viewport';
import { Toolbar } from './editor/components/Toolbar';
import { TreePanel } from './editor/components/TreePanel';
import { PropertiesPanel } from './editor/components/PropertiesPanel';
import { DopesheetPanel } from './editor/components/DopesheetPanel';
import { GraphPanel } from './editor/components/GraphPanel';
import { AudioPanel } from './editor/components/AudioPanel';
import {
  GhostingView,
  MeshesView,
  MetricsView,
  PreviewView,
  SkinsView,
  WeightsView,
} from './editor/components/ProBottomViews';
import { ExportModal } from './editor/components/ExportModal';
import { AIGeneratorModal } from './editor/components/AIGeneratorModal';

const BOTTOM_TABS: Array<{ id: BottomViewTab; label: string; icon: React.ReactNode }> = [
  { id: 'dopesheet', label: 'Dopesheet', icon: <Film className="w-3 h-3" /> },
  { id: 'graph', label: 'Graph', icon: <Spline className="w-3 h-3" /> },
  { id: 'weights', label: 'Weights', icon: <Paintbrush className="w-3 h-3" /> },
  { id: 'meshes', label: 'Meshes', icon: <Pentagon className="w-3 h-3" /> },
  { id: 'audio', label: 'Audio', icon: <Music className="w-3 h-3" /> },
  { id: 'preview', label: 'Preview', icon: <Layers className="w-3 h-3" /> },
  { id: 'ghosting', label: 'Ghosting', icon: <Ghost className="w-3 h-3" /> },
  { id: 'skins', label: 'Skins', icon: <Shirt className="w-3 h-3" /> },
  { id: 'metrics', label: 'Metrics', icon: <Activity className="w-3 h-3" /> },
];

export default function App() {
  const store = useSpineStore();
  const [currentAsset, setCurrentAsset] = useState<GeneratedAssetResponse | null>(null);
  const [history, setHistory] = useState<GeneratedAssetResponse[]>([]);
  const [atlasVersion, setAtlasVersion] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [savingToast, setSavingToast] = useState<string | null>(null);
  const [bottomHeight, setBottomHeight] = useState(215);
  const [rightWidth, setRightWidth] = useState(290);
  const viewportCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Load skeleton.json into editor store whenever currentAsset changes
  const loadAssetIntoEditor = useCallback(
    async (asset: GeneratedAssetResponse) => {
      setCurrentAsset(asset);
      try {
        const res = await fetch(`${asset.urls.skeletonJson}?t=${Date.now()}`);
        if (res.ok) {
          const json = await res.json();
          store.loadSkeleton(json);
        }
      } catch (err) {
        console.error('Failed to load skeleton JSON:', err);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Initial load from server asset history
  useEffect(() => {
    listAssets().then((items) => {
      setHistory(items);
      if (items.length > 0) {
        loadAssetIntoEditor(items[0]);
      }
    });
  }, [loadAssetIntoEditor]);

  const handleQuickSave = useCallback(async () => {
    if (!currentAsset) return;
    try {
      await saveSkeletonJson(currentAsset.id, store.skeletonData);
      store.setDirty(false);
      setSavingToast('已儲存至伺服器');
      setTimeout(() => setSavingToast(null), 1800);
    } catch (err: any) {
      setSavingToast(`儲存失敗: ${err?.message}`);
      setTimeout(() => setSavingToast(null), 2500);
    }
  }, [currentAsset, store]);

  // Global Spine Pro Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleQuickSave();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setExportOpen(true);
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        store.setMode(store.mode === 'setup' ? 'animate' : 'setup');
        return;
      }

      if (e.code === 'Space' && store.mode === 'animate') {
        e.preventDefault();
        store.setPlaying(!store.playing);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'p':
          store.setTool('pose');
          break;
        case 'e':
          store.setTool('rotate');
          break;
        case 'w':
          store.setTool('translate');
          break;
        case 'r':
          store.setTool('scale');
          break;
        case 's':
          store.setTool('shear');
          break;
        case 'n':
          store.setTool('create');
          break;
        case 'm':
          store.setTool('mesh');
          store.setBottomTab('meshes');
          break;
        case 'g':
          store.setTool('weights');
          store.setBottomTab('weights');
          break;
        case 'k':
          if (store.mode === 'animate') {
            store.keySelectedBone(['rotate', 'translate', 'scale']);
          }
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store, handleQuickSave]);

  // Resizable bottom dock drag handler
  const startBottomResize = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const startH = bottomHeight;
    const onMove = (ev: PointerEvent) => {
      setBottomHeight(Math.max(120, Math.min(460, startH + (startY - ev.clientY))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Resizable right dock drag handler
  const startRightResize = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: PointerEvent) => {
      setRightWidth(Math.max(220, Math.min(440, startW + (startX - ev.clientX))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-spine-viewport text-spine-text overflow-hidden">
      {/* ==================== SPINE PRO TOP HEADER BAR ==================== */}
      <header className="h-8 px-2 bg-spine-header border-b border-spine-border flex items-center gap-2 shrink-0">
        {/* Spine Logo & Edition Badge */}
        <div className="flex items-center gap-1.5 pr-2 border-r border-spine-borderLight">
          <div className="w-5 h-5 rounded-sm bg-gradient-to-br from-spine-setup to-blue-700 flex items-center justify-center text-[10px] font-black text-white shadow-inner">
            SP
          </div>
          <span className="text-[11px] font-bold tracking-tight text-white">
            Spine 4.2 <span className="text-spine-key font-semibold">PRO</span>
          </span>
        </div>

        {/* Iconic Spine SETUP / ANIMATE Mode Switch */}
        <button
          onClick={() => store.setMode(store.mode === 'setup' ? 'animate' : 'setup')}
          title="切換 SETUP / ANIMATE 模式 (Tab)"
          className={`px-3 h-5 rounded-sm text-[10px] font-bold tracking-wider border transition shadow-sm ${
            store.mode === 'setup'
              ? 'bg-spine-setup border-blue-400 text-white'
              : 'bg-spine-animate border-red-400 text-white'
          }`}
        >
          {store.mode === 'setup' ? 'SETUP' : 'ANIMATE'}
        </button>

        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 ml-1">
          <button
            onClick={store.undo}
            disabled={!store.canUndo}
            title="Undo (Ctrl+Z)"
            className="spine-btn px-1.5 disabled:opacity-35"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            onClick={store.redo}
            disabled={!store.canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="spine-btn px-1.5 disabled:opacity-35"
          >
            <Redo2 className="w-3 h-3" />
          </button>
        </div>

        {/* Active Project Name */}
        <div className="flex items-center gap-1.5 ml-2 text-[11px] text-spine-muted truncate">
          <span className="text-spine-text font-medium truncate max-w-[180px]">
            {currentAsset ? currentAsset.name : 'Untitled Project'}
          </span>
          {store.dirty && (
            <span className="text-spine-key text-[10px]" title="有未儲存的變更">
              ●
            </span>
          )}
          {savingToast && (
            <span className="text-[10px] text-spine-green ml-2">{savingToast}</span>
          )}
        </div>

        {/* Right Actions: AI Generator, Save, Export */}
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={() => setAiModalOpen(true)}
            className="spine-btn bg-spine-setup/25 border-spine-setup text-white flex items-center gap-1 px-2.5"
          >
            <Sparkles className="w-3 h-3 text-cyan-300" />
            AI 生成 / 資產庫
          </button>

          <button
            onClick={handleQuickSave}
            disabled={!currentAsset}
            title="儲存至伺服器 (Ctrl+S)"
            className="spine-btn flex items-center gap-1 disabled:opacity-40"
          >
            <Save className="w-3 h-3 text-spine-green" />
            Save
          </button>

          <button
            onClick={() => setExportOpen(true)}
            title="匯出 Spine 4.2 (Ctrl+E)"
            className="spine-btn flex items-center gap-1"
          >
            <Download className="w-3 h-3 text-spine-key" />
            Export
          </button>
        </div>
      </header>

      {/* ==================== MAIN WORKSPACE (TOOLBAR + VIEWPORT + RIGHT DOCK) ==================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: Spine Pro Vertical Toolbar */}
        <Toolbar store={store} />

        {/* Center: Viewport + Bottom Dock */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <Viewport
            store={store}
            asset={currentAsset}
            atlasVersion={atlasVersion}
            onCanvasReady={(c) => {
              viewportCanvasRef.current = c;
            }}
          />

          {/* Horizontal Resizer */}
          <div
            onPointerDown={startBottomResize}
            className="h-1 bg-spine-border hover:bg-spine-setup cursor-row-resize shrink-0 transition-colors"
          />

          {/* Bottom Tabbed Spine Pro Views */}
          <section
            style={{ height: `${bottomHeight}px` }}
            className="flex flex-col bg-spine-panel shrink-0 overflow-hidden"
          >
            {/* Tab Bar */}
            <div className="h-6 bg-spine-header border-b border-spine-border flex items-center px-1 gap-0.5 shrink-0 overflow-x-auto">
              {BOTTOM_TABS.map((tab) => {
                const active = store.bottomTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => store.setBottomTab(tab.id)}
                    className={`h-5 px-2.5 flex items-center gap-1 text-[10px] rounded-t-sm border-t border-x transition shrink-0 ${
                      active
                        ? 'bg-spine-panel border-spine-borderLight text-white font-semibold'
                        : 'bg-transparent border-transparent text-spine-muted hover:text-spine-text'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Active Bottom View */}
            <div className="flex-1 min-h-0 overflow-hidden">
              {store.bottomTab === 'dopesheet' && <DopesheetPanel store={store} />}
              {store.bottomTab === 'graph' && <GraphPanel store={store} />}
              {store.bottomTab === 'weights' && <WeightsView store={store} asset={currentAsset} />}
              {store.bottomTab === 'meshes' && <MeshesView store={store} asset={currentAsset} />}
              {store.bottomTab === 'audio' && <AudioPanel store={store} asset={currentAsset} />}
              {store.bottomTab === 'preview' && <PreviewView store={store} />}
              {store.bottomTab === 'ghosting' && <GhostingView store={store} />}
              {store.bottomTab === 'skins' && <SkinsView store={store} asset={currentAsset} />}
              {store.bottomTab === 'metrics' && <MetricsView store={store} />}
            </div>
          </section>
        </div>

        {/* Vertical Resizer */}
        <div
          onPointerDown={startRightResize}
          className="w-1 bg-spine-border hover:bg-spine-setup cursor-col-resize shrink-0 transition-colors"
        />

        {/* Right Dock: Tree (Top) + Properties (Bottom) */}
        <aside
          style={{ width: `${rightWidth}px` }}
          className="flex flex-col bg-spine-panel shrink-0 overflow-hidden"
        >
          <div className="flex-[6] min-h-0 overflow-hidden">
            <TreePanel
              store={store}
              asset={currentAsset}
              onAtlasUpdated={() => {
                setAtlasVersion((v) => v + 1);
                listAssets().then(setHistory);
              }}
            />
          </div>
          <div className="flex-[4] min-h-0 overflow-hidden">
            <PropertiesPanel store={store} />
          </div>
        </aside>
      </div>

      {/* ==================== MODALS ==================== */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        store={store}
        asset={currentAsset}
        canvas={viewportCanvasRef.current}
      />

      <AIGeneratorModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        history={history}
        currentAssetId={currentAsset?.id}
        onSelectAsset={loadAssetIntoEditor}
        onGenerated={(asset) => {
          setHistory((prev) => [asset, ...prev.filter((x) => x.id !== asset.id)]);
          loadAssetIntoEditor(asset);
        }}
      />
    </div>
  );
}
