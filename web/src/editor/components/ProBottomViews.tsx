import React, { useMemo, useState } from 'react';
import {
  Activity,
  Ghost,
  Layers,
  Paintbrush,
  Pentagon,
  Plus,
  Shirt,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GeneratedAssetResponse } from '../../api';
import { SpineStore } from '../useSpineStore';
import { SPINE_BONE_PALETTE } from '../types';
import {
  computeSkeletonMetrics,
  getMeshBoundBoneIndices,
  isMeshWeighted,
  traceImageToMesh,
  weldMeshVertices,
} from '../spineMath';

interface ViewProps {
  store: SpineStore;
  asset?: GeneratedAssetResponse | null;
}

/* =========================== 1. WEIGHTS VIEW =========================== */
export const WeightsView: React.FC<ViewProps> = ({ store }) => {
  const [selectedBindBones, setSelectedBindBones] = useState<number[]>([]);

  const selAtt = useMemo(() => {
    const sel = store.selection;
    if (!sel || sel.type !== 'attachment') return null;
    const skin = store.skeletonData.skins.find((s) => s.name === sel.skin);
    const att = skin?.attachments?.[sel.slot]?.[sel.name];
    if (!att || att.type !== 'mesh') return null;
    return { ...sel, att };
  }, [store.selection, store.skeletonData.skins]);

  const boundIndices = useMemo(
    () => (selAtt ? getMeshBoundBoneIndices(selAtt.att) : []),
    [selAtt]
  );

  const toggleBoneBind = (idx: number) => {
    setSelectedBindBones((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
    );
  };

  if (!selAtt) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-[11px] text-spine-muted p-4 text-center">
        <Paintbrush className="w-5 h-5 mb-1.5 text-spine-purple opacity-70" />
        <div>請先在 Tree 選取一個 Mesh 附件（或先將 Region 附件「轉換為 Mesh 網格」），即可使用 Spine Pro 權重綁定與自動權重功能。</div>
      </div>
    );
  }

  const effectiveBones = selectedBindBones.length > 0 ? selectedBindBones : boundIndices;

  return (
    <div className="flex h-full bg-spine-panel text-[11px] overflow-hidden">
      {/* Left: Bone Bind List */}
      <div className="w-56 border-r border-spine-border flex flex-col">
        <div className="h-6 px-2 bg-spine-header border-b border-spine-border flex items-center justify-between text-[10px]">
          <span className="font-semibold text-white">Bind Bones ({effectiveBones.length})</span>
          <span className="text-spine-muted">{selAtt.name}</span>
        </div>
        <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
          {store.skeletonData.bones.map((bone, idx) => {
            const isBound = effectiveBones.includes(idx);
            const isPaintTarget = store.weightsConfig.selectedBoneIndex === idx;
            const color = SPINE_BONE_PALETTE[idx % SPINE_BONE_PALETTE.length];
            return (
              <div
                key={bone.name}
                onClick={() => store.setWeightsConfig((w) => ({ ...w, selectedBoneIndex: idx }))}
                className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded-sm cursor-pointer border ${
                  isPaintTarget
                    ? 'bg-spine-purple/30 border-spine-purple text-white'
                    : isBound
                      ? 'bg-spine-setup/15 border-transparent text-white'
                      : 'border-transparent hover:bg-white/5 text-spine-muted'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isBound}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleBoneBind(idx)}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="truncate flex-1">{bone.name}</span>
                {isPaintTarget && <span className="text-[9px] text-purple-300">Brush</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Auto Weights & Brush Controls */}
      <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              const indices =
                effectiveBones.length > 0
                  ? effectiveBones
                  : store.skeletonData.bones.slice(0, Math.min(3, store.skeletonData.bones.length)).map((_, i) => i);
              store.applyAutoWeights(selAtt.skin, selAtt.slot, selAtt.name, indices);
            }}
            className="spine-btn bg-spine-purple/30 border-spine-purple text-white flex items-center gap-1 px-2.5 py-1"
          >
            <Sparkles className="w-3 h-3" />
            Auto Weights (自動計算平滑權重)
          </button>
          <button
            onClick={() => store.smoothOrPruneWeights(selAtt.skin, selAtt.slot, selAtt.name, 'smooth')}
            disabled={!isMeshWeighted(selAtt.att)}
            className="spine-btn disabled:opacity-40"
          >
            Smooth (平滑)
          </button>
          <button
            onClick={() => store.smoothOrPruneWeights(selAtt.skin, selAtt.slot, selAtt.name, 'prune')}
            disabled={!isMeshWeighted(selAtt.att)}
            className="spine-btn disabled:opacity-40"
          >
            Prune (&lt;5%)
          </button>
          <button
            onClick={() => store.smoothOrPruneWeights(selAtt.skin, selAtt.slot, selAtt.name, 'normalize')}
            disabled={!isMeshWeighted(selAtt.att)}
            className="spine-btn disabled:opacity-40"
          >
            Normalize
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[10px]">
          <div className="flex items-center gap-1">
            <span className="text-spine-muted">Mode:</span>
            {(['direct', 'add', 'remove', 'smooth', 'replace'] as const).map((m) => (
              <button
                key={m}
                onClick={() => store.setWeightsConfig((w) => ({ ...w, mode: m }))}
                className={`spine-btn capitalize ${
                  store.weightsConfig.mode === m ? 'spine-btn-active' : ''
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5">
            <span className="text-spine-muted">Strength</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={store.weightsConfig.strength}
              onChange={(e) =>
                store.setWeightsConfig((w) => ({ ...w, strength: parseFloat(e.target.value) }))
              }
              className="w-20 accent-spine-purple"
            />
            <span>{Math.round(store.weightsConfig.strength * 100)}%</span>
          </label>

          <label className="flex items-center gap-1.5">
            <span className="text-spine-muted">Brush Radius</span>
            <input
              type="range"
              min={10}
              max={120}
              step={2}
              value={store.weightsConfig.radius}
              onChange={(e) =>
                store.setWeightsConfig((w) => ({ ...w, radius: Number(e.target.value) }))
              }
              className="w-20 accent-spine-purple"
            />
            <span>{store.weightsConfig.radius}px</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={store.weightsConfig.overlayPie}
              onChange={(e) =>
                store.setWeightsConfig((w) => ({ ...w, overlayPie: e.target.checked }))
              }
            />
            <span>Viewport 顯示權重圓餅圖 (Pie Overlay)</span>
          </label>
        </div>
      </div>
    </div>
  );
};

/* =========================== 2. MESHES VIEW =========================== */
export const MeshesView: React.FC<ViewProps> = ({ store, asset }) => {
  const [tracing, setTracing] = useState(false);
  const selAtt = useMemo(() => {
    const sel = store.selection;
    if (!sel || sel.type !== 'attachment') return null;
    const skin = store.skeletonData.skins.find((s) => s.name === sel.skin);
    const att = skin?.attachments?.[sel.slot]?.[sel.name];
    if (!att || att.type !== 'mesh') return null;
    return { ...sel, att };
  }, [store.selection, store.skeletonData.skins]);

  if (!selAtt) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-[11px] text-spine-muted p-4">
        <Pentagon className="w-5 h-5 mb-1.5 text-spine-key opacity-70" />
        <div>請選取 Mesh 附件（或在 Region 屬性面板點擊「轉換為 Mesh 網格」）以編輯頂點與 Delaunay 三角化。</div>
      </div>
    );
  }

  return (
    <div className="p-3 bg-spine-panel h-full text-[11px] flex flex-col gap-2.5 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-white mr-1">Mesh: {selAtt.name}</span>
        {(['modify', 'create', 'delete'] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              store.setTool('mesh');
              store.setMeshEdit((prev) => ({ ...prev, mode: m }));
            }}
            className={`spine-btn capitalize ${
              store.meshEdit.mode === m ? 'spine-btn-active' : ''
            }`}
          >
            {m === 'modify' ? 'Modify (拖曳頂點)' : m === 'create' ? 'Create (新增頂點)' : 'Delete'}
          </button>
        ))}

        <div className="h-4 w-px bg-spine-borderLight mx-1" />

        <button
          onClick={() => store.triangulateSelectedMesh(selAtt.skin, selAtt.slot, selAtt.name)}
          className="spine-btn text-spine-key"
        >
          Delaunay Triangulate (重新三角化)
        </button>

        <button
          onClick={() => {
            const welded = weldMeshVertices(selAtt.att, 14);
            if (welded) {
              store.updateAttachment(selAtt.skin, selAtt.slot, selAtt.name, {
                uvs: welded.uvs,
                vertices: welded.vertices,
                triangles: welded.triangles,
                hull: welded.hull,
              });
            }
          }}
          className="spine-btn text-amber-300"
          title="Weld (合併相鄰過近的網格頂點)"
        >
          Weld (合併頂點)
        </button>

        <button
          disabled={tracing || !asset}
          onClick={async () => {
            if (!asset) return;
            const partName = selAtt.att.path || selAtt.name;
            const part = asset.parts.find((p) => p.name === partName);
            const imgUrl = part?.url || `/api/assets/${asset.id}/images/${partName}.png`;
            setTracing(true);
            try {
              const traced = await traceImageToMesh(
                imgUrl,
                selAtt.att.width || part?.width || 100,
                selAtt.att.height || part?.height || 100,
                16
              );
              store.updateAttachment(selAtt.skin, selAtt.slot, selAtt.name, {
                uvs: traced.uvs,
                vertices: traced.vertices,
                triangles: traced.triangles,
                hull: traced.hull,
                edges: traced.edges,
              });
            } catch (err) {
              console.error(err);
            } finally {
              setTracing(false);
            }
          }}
          className="spine-btn text-emerald-300 disabled:opacity-40"
          title="沿圖片透明邊緣自動描邊產生緊密網格"
        >
          {tracing ? 'Tracing...' : 'Auto Trace (輪廓描邊)'}
        </button>

        <button
          onClick={() => store.createLinkedMesh(selAtt.skin, selAtt.slot, selAtt.name)}
          className="spine-btn text-cyan-300"
        >
          + Linked Mesh
        </button>

        {[2, 3, 4, 6].map((n) => (
          <button
            key={n}
            onClick={() => store.convertAttachmentToMesh(selAtt.skin, selAtt.slot, selAtt.name, n, n)}
            className="spine-btn text-[10px]"
          >
            Reset {n}×{n}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[10px] text-spine-muted">
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={store.meshEdit.showHull}
            onChange={(e) => store.setMeshEdit((p) => ({ ...p, showHull: e.target.checked }))}
          />
          Show Hull (綠框輪廓)
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={store.meshEdit.showEdges}
            onChange={(e) => store.setMeshEdit((p) => ({ ...p, showEdges: e.target.checked }))}
          />
          Show Wireframe Edges
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="checkbox"
            checked={store.meshEdit.showVertices}
            onChange={(e) => store.setMeshEdit((p) => ({ ...p, showVertices: e.target.checked }))}
          />
          Show Vertices
        </label>
        <span className="ml-auto">
          提示：切至 Modify 可在 Viewport 直接拖曳橘色頂點；切至 Create 點擊即可新增頂點並自動三角化。
        </span>
      </div>
    </div>
  );
};

/* =========================== 3. PREVIEW (MULTI-TRACK) VIEW =========================== */
export const PreviewView: React.FC<ViewProps> = ({ store }) => {
  const animNames = Object.keys(store.skeletonData.animations);

  const updateTrack = (idx: number, patch: Partial<(typeof store.previewTracks)[number]>) => {
    store.setPreviewTracks((prev) =>
      prev.map((tr) => (tr.trackIndex === idx ? { ...tr, ...patch } : tr))
    );
  };

  return (
    <div className="p-3 bg-spine-panel h-full text-[11px] flex flex-col gap-2 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Layers className="w-3.5 h-3.5 text-spine-setup" />
          Multi-Track Animation Preview (多軌動畫疊加混合)
        </div>
        <button
          onClick={() => {
            if (store.mode !== 'animate') store.setMode('animate');
            store.setPlaying(!store.playing);
          }}
          className="spine-btn bg-spine-animate/30 border-spine-animate text-white px-3"
        >
          {store.playing ? '暫停預覽' : '播放多軌混合'}
        </button>
      </div>

      <div className="space-y-1.5">
        {store.previewTracks.map((tr) => (
          <div
            key={tr.trackIndex}
            className="flex items-center gap-2 bg-spine-input border border-spine-border px-2 py-1 rounded-sm"
          >
            <span className="text-[10px] font-mono text-spine-setup w-14">
              Track {tr.trackIndex}
            </span>
            <select
              value={tr.animation}
              onChange={(e) => updateTrack(tr.trackIndex, { animation: e.target.value })}
              className="spine-input w-40"
            >
              <option value="">(Empty)</option>
              {animNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-[10px] text-spine-muted">
              <input
                type="checkbox"
                checked={tr.loop}
                onChange={(e) => updateTrack(tr.trackIndex, { loop: e.target.checked })}
              />
              Loop
            </label>
            <label className="flex items-center gap-1 text-[10px] text-spine-muted">
              Alpha
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={tr.alpha}
                onChange={(e) => updateTrack(tr.trackIndex, { alpha: parseFloat(e.target.value) })}
                className="w-20 accent-spine-setup"
              />
              <span className="w-7 text-right">{Math.round(tr.alpha * 100)}%</span>
            </label>
            <label className="flex items-center gap-1 text-[10px] text-spine-muted">
              Speed
              <input
                type="range"
                min={0.2}
                max={2}
                step={0.1}
                value={tr.speed}
                onChange={(e) => updateTrack(tr.trackIndex, { speed: parseFloat(e.target.value) })}
                className="w-16 accent-spine-key"
              />
              <span className="w-7 text-right">{tr.speed.toFixed(1)}x</span>
            </label>
          </div>
        ))}
      </div>
    </div>
  );
};

/* =========================== 4. GHOSTING (ONION SKINNING) VIEW =========================== */
export const GhostingView: React.FC<ViewProps> = ({ store }) => {
  const g = store.ghosting;
  return (
    <div className="p-3 bg-spine-panel h-full text-[11px] flex flex-col gap-2.5 overflow-y-auto">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 font-semibold text-white cursor-pointer">
          <input
            type="checkbox"
            checked={g.enabled}
            onChange={(e) => {
              if (e.target.checked && store.mode !== 'animate') store.setMode('animate');
              store.setGhosting((p) => ({ ...p, enabled: e.target.checked }));
            }}
          />
          <Ghost className="w-3.5 h-3.5 text-cyan-400" />
          啟用 Ghosting 洋蔥皮殘影 (Animate 模式生效)
        </label>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[10px]">
        <label className="flex flex-col gap-1">
          <span className="text-spine-muted">Before Frames: {g.beforeFrames}</span>
          <input
            type="range"
            min={0}
            max={8}
            value={g.beforeFrames}
            onChange={(e) =>
              store.setGhosting((p) => ({ ...p, beforeFrames: Number(e.target.value) }))
            }
            className="accent-cyan-400"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-spine-muted">After Frames: {g.afterFrames}</span>
          <input
            type="range"
            min={0}
            max={8}
            value={g.afterFrames}
            onChange={(e) =>
              store.setGhosting((p) => ({ ...p, afterFrames: Number(e.target.value) }))
            }
            className="accent-pink-400"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-spine-muted">Step (幀間隔): {g.stepFrames}</span>
          <input
            type="range"
            min={1}
            max={6}
            value={g.stepFrames}
            onChange={(e) =>
              store.setGhosting((p) => ({ ...p, stepFrames: Number(e.target.value) }))
            }
            className="accent-spine-setup"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-spine-muted">Opacity: {Math.round(g.opacity * 100)}%</span>
          <input
            type="range"
            min={0.1}
            max={0.85}
            step={0.05}
            value={g.opacity}
            onChange={(e) =>
              store.setGhosting((p) => ({ ...p, opacity: parseFloat(e.target.value) }))
            }
            className="accent-spine-setup"
          />
        </label>
      </div>

      <div className="flex items-center gap-4 text-[10px]">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={g.showBones}
            onChange={(e) => store.setGhosting((p) => ({ ...p, showBones: e.target.checked }))}
          />
          <span>顯示骨骼殘影 (Bones)</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={g.showImages}
            onChange={(e) => store.setGhosting((p) => ({ ...p, showImages: e.target.checked }))}
          />
          <span>顯示圖片殘影 (Images)</span>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-spine-muted">Before Color</span>
          <input
            type="color"
            value={g.beforeColor}
            onChange={(e) => store.setGhosting((p) => ({ ...p, beforeColor: e.target.value }))}
            className="w-6 h-5 bg-transparent border border-spine-border"
          />
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-spine-muted">After Color</span>
          <input
            type="color"
            value={g.afterColor}
            onChange={(e) => store.setGhosting((p) => ({ ...p, afterColor: e.target.value }))}
            className="w-6 h-5 bg-transparent border border-spine-border"
          />
        </label>
      </div>
    </div>
  );
};

/* =========================== 5. SKINS VIEW (COMBINER + SKIN BONES & PLACEHOLDERS) =========================== */
export const SkinsView: React.FC<ViewProps> = ({ store, asset }) => {
  const [phSlot, setPhSlot] = useState(store.skeletonData.slots[0]?.name || '');
  const [phName, setPhName] = useState('weapon_slot');
  const [phImage, setPhImage] = useState(asset?.parts[0]?.name || '');

  const togglePin = (skinName: string) => {
    store.setPinnedSkins((prev) =>
      prev.includes(skinName)
        ? prev.length > 1
          ? prev.filter((s) => s !== skinName)
          : prev
        : [...prev, skinName]
    );
  };

  const activeSkinObj = store.skeletonData.skins.find((s) => s.name === store.activeSkin);

  return (
    <div className="p-3 bg-spine-panel h-full text-[11px] flex flex-col gap-2.5 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Shirt className="w-3.5 h-3.5 text-emerald-400" />
          Skins Combiner & Skin Placeholders (多皮膚混合 / 皮膚骨骼 / 佔位符)
        </div>
        <button onClick={() => store.addSkin()} className="spine-btn flex items-center gap-1">
          <Plus className="w-3 h-3 text-spine-green" />
          New Skin
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {store.skeletonData.skins.map((sk) => {
          const pinned = store.pinnedSkins.includes(sk.name);
          const isEdit = store.activeSkin === sk.name;
          return (
            <div
              key={sk.name}
              onClick={() => store.setActiveSkin(sk.name)}
              className={`flex items-center gap-2 px-2.5 py-1 rounded-sm border cursor-pointer ${
                pinned
                  ? 'bg-emerald-500/20 border-emerald-500 text-white'
                  : 'bg-spine-input border-spine-border text-spine-muted'
              } ${isEdit ? 'ring-1 ring-spine-setup' : ''}`}
            >
              <input
                type="checkbox"
                checked={pinned}
                onClick={(e) => e.stopPropagation()}
                onChange={() => togglePin(sk.name)}
              />
              <span>{sk.name}</span>
              {sk.name !== 'default' && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    store.deleteSkin(sk.name);
                  }}
                  className="text-red-400 hover:text-red-300"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Skin Placeholder & Skin Bones Assignment */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 border-t border-spine-border text-[10px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-spine-muted font-semibold">Skin Placeholder:</span>
          <select
            value={phSlot}
            onChange={(e) => setPhSlot(e.target.value)}
            className="spine-input w-24"
          >
            {store.skeletonData.slots.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={phName}
            onChange={(e) => setPhName(e.target.value)}
            placeholder="placeholder 名稱"
            className="spine-input w-24"
          />
          <select
            value={phImage}
            onChange={(e) => setPhImage(e.target.value)}
            className="spine-input w-24"
          >
            {(asset?.parts || []).map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              if (phSlot && phName && phImage) {
                store.createSkinPlaceholder(phSlot, phName, store.activeSkin, phImage);
              }
            }}
            className="spine-btn text-emerald-300"
          >
            + 綁定至 {store.activeSkin}
          </button>
        </div>

        {activeSkinObj && activeSkinObj.name !== 'default' && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-spine-muted font-semibold">Skin Bones ({activeSkinObj.name}):</span>
              {store.skeletonData.bones.slice(1, 8).map((b) => {
                const inc = (activeSkinObj.bones || []).includes(b.name);
                return (
                  <button
                    key={b.name}
                    onClick={() => store.toggleSkinBone(activeSkinObj.name, b.name)}
                    className={`px-1.5 py-0.5 rounded-sm border ${
                      inc
                        ? 'bg-spine-setup/30 border-spine-setup text-white'
                        : 'bg-spine-input border-spine-border text-spine-muted'
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-spine-muted font-semibold">Skin Constraints:</span>
              {[
                ...(store.skeletonData.ik || []).map((c) => ({ type: 'ik' as const, name: c.name })),
                ...(store.skeletonData.transform || []).map((c) => ({ type: 'transform' as const, name: c.name })),
                ...(store.skeletonData.path || []).map((c) => ({ type: 'path' as const, name: c.name })),
                ...(store.skeletonData.physics || []).map((c) => ({ type: 'physics' as const, name: c.name })),
              ].map((c) => {
                const inc = (activeSkinObj[c.type] || []).includes(c.name);
                return (
                  <button
                    key={`${c.type}:${c.name}`}
                    onClick={() => store.toggleSkinConstraint(activeSkinObj.name, c.type, c.name)}
                    className={`px-1.5 py-0.5 rounded-sm border ${
                      inc
                        ? 'bg-amber-500/30 border-amber-400 text-white'
                        : 'bg-spine-input border-spine-border text-spine-muted'
                    }`}
                  >
                    [{c.type.toUpperCase()}] {c.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================== 6. METRICS VIEW =========================== */
export const MetricsView: React.FC<ViewProps> = ({ store }) => {
  const m = useMemo(
    () => computeSkeletonMetrics(store.skeletonData, store.pinnedSkins),
    [store.skeletonData, store.pinnedSkins]
  );

  const cards = [
    { label: 'Bones', value: m.bones, accent: 'text-spine-setup' },
    { label: 'Slots', value: m.slots, accent: 'text-amber-400' },
    { label: 'Regions', value: m.regionCount, accent: 'text-sky-400' },
    { label: 'Meshes', value: `${m.meshCount} (${m.weightedMeshCount} weighted)`, accent: 'text-spine-key' },
    { label: 'Vertices', value: m.totalVertices, accent: 'text-emerald-400' },
    { label: 'Triangles', value: m.totalTriangles, accent: 'text-emerald-300' },
    { label: 'IK / Transform / Path', value: `${m.ik} / ${m.transform} / ${m.path}`, accent: 'text-yellow-300' },
    { label: 'Physics (4.2)', value: m.physics, accent: 'text-purple-400' },
    { label: 'Clipping Masks', value: m.clippingCount, accent: 'text-red-400' },
    { label: 'Skins / Animations', value: `${m.skins} / ${m.animations}`, accent: 'text-pink-300' },
    { label: 'Total Keyframes', value: m.totalKeyframes, accent: 'text-white' },
  ];

  return (
    <div className="p-3 bg-spine-panel h-full text-[11px] flex flex-col gap-2 overflow-y-auto">
      <div className="flex items-center gap-1.5 font-semibold text-white">
        <Activity className="w-3.5 h-3.5 text-spine-green" />
        Skeleton & Runtime Performance Metrics
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
        {cards.map((c) => (
          <div
            key={c.label}
            className="bg-spine-input border border-spine-border rounded-sm px-2.5 py-1.5"
          >
            <div className="text-[9px] text-spine-muted uppercase">{c.label}</div>
            <div className={`text-sm font-bold font-mono ${c.accent}`}>{c.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
