import React from 'react';
import {
  Axis3d,
  Bone,
  Crosshair,
  Eye,
  Grid3x3,
  Image as ImageIcon,
  KeyRound,
  Maximize2,
  MousePointer2,
  Move,
  Paintbrush,
  Pentagon,
  Plus,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react';
import { SpineStore } from '../useSpineStore';
import { CoordinateSpace, TransformTool } from '../types';

interface ToolbarProps {
  store: SpineStore;
}

const TOOLS: Array<{ id: TransformTool; label: string; shortcut: string; icon: React.ReactNode }> = [
  { id: 'pose', label: 'Pose', shortcut: 'P', icon: <Crosshair className="w-3.5 h-3.5" /> },
  { id: 'rotate', label: 'Rotate', shortcut: 'E', icon: <RotateCw className="w-3.5 h-3.5" /> },
  { id: 'translate', label: 'Translate', shortcut: 'W', icon: <Move className="w-3.5 h-3.5" /> },
  { id: 'scale', label: 'Scale', shortcut: 'R', icon: <Maximize2 className="w-3.5 h-3.5" /> },
  { id: 'shear', label: 'Shear', shortcut: 'S', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
  { id: 'create', label: 'Create Bone', shortcut: 'N', icon: <Plus className="w-3.5 h-3.5" /> },
  { id: 'mesh', label: 'Edit Mesh', shortcut: 'M', icon: <Pentagon className="w-3.5 h-3.5" /> },
  { id: 'weights', label: 'Weights', shortcut: 'G', icon: <Paintbrush className="w-3.5 h-3.5" /> },
];

export const Toolbar: React.FC<ToolbarProps> = ({ store }) => {
  return (
    <aside className="w-[52px] bg-spine-panel border-r border-spine-border flex flex-col items-center py-2 gap-1.5 overflow-y-auto shrink-0">
      {/* Transform & Rigging Tools */}
      <div className="flex flex-col gap-1 w-full px-1.5">
        {TOOLS.map((t) => {
          const active = store.tool === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                store.setTool(t.id);
                if (t.id === 'mesh') store.setBottomTab('meshes');
                if (t.id === 'weights') store.setBottomTab('weights');
              }}
              title={`${t.label} (${t.shortcut})`}
              className={`h-8 rounded-sm flex flex-col items-center justify-center border text-[9px] transition ${
                active
                  ? store.mode === 'setup'
                    ? 'bg-spine-setup/30 border-spine-setup text-white'
                    : 'bg-spine-animate/30 border-spine-animate text-white'
                  : 'bg-spine-control border-spine-border text-spine-muted hover:text-white hover:bg-spine-controlHover'
              }`}
            >
              {t.icon}
              <span className="leading-none mt-0.5 scale-90">{t.shortcut}</span>
            </button>
          );
        })}
      </div>

      <div className="w-7 h-px bg-spine-borderLight my-0.5" />

      {/* Coordinate Axes: Local / Parent / World */}
      <div className="flex flex-col gap-0.5 w-full px-1.5" title="座標空間 (Local / Parent / World)">
        <div className="text-[8px] text-center text-spine-muted uppercase">Axes</div>
        {(['local', 'parent', 'world'] as CoordinateSpace[]).map((sp) => (
          <button
            key={sp}
            onClick={() => store.setCoordSpace(sp)}
            className={`py-0.5 text-[9px] rounded-sm border uppercase ${
              store.coordSpace === sp
                ? 'bg-spine-setup/25 border-spine-setup text-white'
                : 'bg-spine-input border-spine-border text-spine-muted hover:text-white'
            }`}
          >
            {sp.slice(0, 3)}
          </button>
        ))}
      </div>

      <div className="w-7 h-px bg-spine-borderLight my-0.5" />

      {/* Compensate Images / Bones */}
      <div className="flex flex-col gap-0.5 w-full px-1.5" title="變換補償 (Compensate)">
        <div className="text-[8px] text-center text-spine-muted uppercase">Comp</div>
        <button
          onClick={() =>
            store.setCompensation((c) => ({ ...c, images: !c.images }))
          }
          title="補償圖片 (Compensate Images)"
          className={`h-6 rounded-sm border flex items-center justify-center ${
            store.compensation.images
              ? 'bg-spine-key/30 border-spine-key text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          <ImageIcon className="w-3 h-3" />
        </button>
        <button
          onClick={() =>
            store.setCompensation((c) => ({ ...c, bones: !c.bones }))
          }
          title="補償子骨骼 (Compensate Bones)"
          className={`h-6 rounded-sm border flex items-center justify-center ${
            store.compensation.bones
              ? 'bg-spine-key/30 border-spine-key text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          <Bone className="w-3 h-3" />
        </button>
      </div>

      <div className="w-7 h-px bg-spine-borderLight my-0.5" />

      {/* Viewport Options (Visibility) */}
      <div className="flex flex-col gap-0.5 w-full px-1.5" title="顯示選項 (Options)">
        <div className="text-[8px] text-center text-spine-muted uppercase">Show</div>
        <button
          onClick={() => store.setVisibility((v) => ({ ...v, bones: !v.bones }))}
          title="顯示/隱藏骨骼"
          className={`h-6 rounded-sm border flex items-center justify-center ${
            store.visibility.bones
              ? 'bg-spine-controlHover border-spine-borderLight text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          <Bone className="w-3 h-3" />
        </button>
        <button
          onClick={() => store.setVisibility((v) => ({ ...v, images: !v.images }))}
          title="顯示/隱藏圖片"
          className={`h-6 rounded-sm border flex items-center justify-center ${
            store.visibility.images
              ? 'bg-spine-controlHover border-spine-borderLight text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          <Eye className="w-3 h-3" />
        </button>
        <button
          onClick={() => store.setVisibility((v) => ({ ...v, boneNames: !v.boneNames }))}
          title="顯示/隱藏骨骼名稱"
          className={`h-6 rounded-sm border flex items-center justify-center text-[9px] font-bold ${
            store.visibility.boneNames
              ? 'bg-spine-controlHover border-spine-borderLight text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          ABC
        </button>
        <button
          onClick={() => store.setVisibility((v) => ({ ...v, grid: !v.grid }))}
          title="顯示/隱藏網格"
          className={`h-6 rounded-sm border flex items-center justify-center ${
            store.visibility.grid
              ? 'bg-spine-controlHover border-spine-borderLight text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          <Grid3x3 className="w-3 h-3" />
        </button>
        <button
          onClick={() => store.setSelectability((s) => ({ ...s, bones: !s.bones }))}
          title="允許/鎖定選取骨骼"
          className={`h-6 rounded-sm border flex items-center justify-center ${
            store.selectability.bones
              ? 'bg-spine-controlHover border-spine-borderLight text-white'
              : 'bg-spine-input border-spine-border text-spine-muted'
          }`}
        >
          <MousePointer2 className="w-3 h-3" />
        </button>
      </div>

      {/* Animate Mode Keying Controls */}
      {store.mode === 'animate' && (
        <>
          <div className="w-7 h-px bg-spine-borderLight my-0.5" />
          <div className="flex flex-col gap-1 w-full px-1.5">
            <button
              onClick={() => store.setAutoKey((v) => !v)}
              title="Auto Key (自動插入關鍵幀)"
              className={`h-7 rounded-sm border flex items-center justify-center ${
                store.autoKey
                  ? 'bg-spine-animate border-red-400 text-white shadow'
                  : 'bg-spine-input border-spine-border text-spine-muted'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => store.keySelectedBone(['rotate', 'translate', 'scale'])}
              title="Key Active (K)"
              className="h-6 rounded-sm border bg-spine-control hover:bg-spine-controlHover border-spine-border text-[9px] text-spine-key font-bold"
            >
              KEY
            </button>
          </div>
        </>
      )}

      <div className="mt-auto text-[8px] text-spine-muted flex items-center gap-0.5 opacity-60">
        <Axis3d className="w-2.5 h-2.5" />
      </div>
    </aside>
  );
};
