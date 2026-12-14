import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronFirst,
  ChevronLast,
  ClipboardPaste,
  Copy,
  Eraser,
  KeyRound,
  Pause,
  Play,
  Repeat,
  Rewind,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { SpineStore } from '../useSpineStore';
import { SelectedKeyframe } from '../types';
import { getAnimationDuration } from '../spineMath';

interface DopesheetPanelProps {
  store: SpineStore;
}

interface TimelineRow {
  id: string;
  label: string;
  sublabel: string;
  category: SelectedKeyframe['category'];
  targetName: string;
  property: string;
  color: string;
  times: number[];
}

const PROP_COLORS: Record<string, string> = {
  rotate: '#5bc269',
  translate: '#4cc9f0',
  scale: '#f08b36',
  shear: '#e6c54c',
  attachment: '#f472b6',
  rgba: '#b678e8',
  deform: '#c084fc',
  ik: '#facc15',
  transform: '#22d3ee',
  path: '#f472b6',
  physics: '#a855f7',
  event: '#ffffff',
};

export const DopesheetPanel: React.FC<DopesheetPanelProps> = ({ store }) => {
  const [pxPerFrame, setPxPerFrame] = useState(14);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const draggingKeyRef = useRef<{ key: SelectedKeyframe; startX: number; origTime: number } | null>(
    null
  );
  const [boxSel, setBoxSel] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null
  );

  const anim = store.skeletonData.animations[store.activeAnimation];
  const duration = useMemo(() => Math.max(getAnimationDuration(anim), 1.0), [anim]);
  const totalFrames = Math.max(Math.ceil(duration * store.fps), 30);
  const currentFrame = Math.round(store.currentTime * store.fps);

  const rows = useMemo<TimelineRow[]>(() => {
    if (!anim) return [];
    const list: TimelineRow[] = [];

    // Bone timelines
    for (const [boneName, tl] of Object.entries(anim.bones || {})) {
      for (const prop of ['rotate', 'translate', 'scale', 'shear'] as const) {
        const arr = tl[prop];
        if (!arr || arr.length === 0) continue;
        list.push({
          id: `bone:${boneName}:${prop}`,
          label: boneName,
          sublabel: prop,
          category: 'bone',
          targetName: boneName,
          property: prop,
          color: PROP_COLORS[prop] || '#dcdcdc',
          times: arr.map((k) => k.time ?? 0),
        });
      }
    }

    // Slot timelines
    for (const [slotName, tl] of Object.entries(anim.slots || {})) {
      for (const prop of ['attachment', 'rgba', 'rgba2'] as const) {
        const arr = (tl as any)[prop];
        if (!arr || arr.length === 0) continue;
        list.push({
          id: `slot:${slotName}:${prop}`,
          label: slotName,
          sublabel: prop,
          category: 'slot',
          targetName: slotName,
          property: prop,
          color: PROP_COLORS[prop] || '#f472b6',
          times: arr.map((k: any) => k.time ?? 0),
        });
      }
    }

    // Constraint Timelines (IK, Transform, Path, Physics)
    for (const [ikName, arr] of Object.entries(anim.ik || {})) {
      if (!arr || arr.length === 0) continue;
      list.push({
        id: `ik:${ikName}`,
        label: ikName,
        sublabel: 'ik',
        category: 'ik',
        targetName: ikName,
        property: 'ik',
        color: PROP_COLORS.ik,
        times: arr.map((k) => k.time ?? 0),
      });
    }
    for (const [trName, arr] of Object.entries(anim.transform || {})) {
      if (!arr || arr.length === 0) continue;
      list.push({
        id: `transform:${trName}`,
        label: trName,
        sublabel: 'transform',
        category: 'transform',
        targetName: trName,
        property: 'transform',
        color: PROP_COLORS.transform,
        times: arr.map((k) => k.time ?? 0),
      });
    }
    for (const [pName, tl] of Object.entries(anim.path || {})) {
      const arr = tl.position || [];
      if (arr.length === 0) continue;
      list.push({
        id: `path:${pName}`,
        label: pName,
        sublabel: 'path',
        category: 'path',
        targetName: pName,
        property: 'position',
        color: PROP_COLORS.path,
        times: arr.map((k: any) => k.time ?? 0),
      });
    }
    for (const [phName, tl] of Object.entries(anim.physics || {})) {
      const arr = tl.mix || [];
      if (arr.length === 0) continue;
      list.push({
        id: `physics:${phName}`,
        label: phName,
        sublabel: 'physics',
        category: 'physics',
        targetName: phName,
        property: 'mix',
        color: PROP_COLORS.physics,
        times: arr.map((k: any) => k.time ?? 0),
      });
    }

    // Deform (FFD) & Sequence Timelines
    for (const [skinName, skinMap] of Object.entries(anim.attachments || {})) {
      for (const [slotName, slotMap] of Object.entries(skinMap || {})) {
        for (const [attName, attTl] of Object.entries(slotMap || {})) {
          if (attTl.deform && attTl.deform.length > 0) {
            list.push({
              id: `deform:${skinName}:${slotName}:${attName}`,
              label: attName,
              sublabel: 'deform',
              category: 'deform',
              targetName: `${skinName}:${slotName}:${attName}`,
              property: 'deform',
              color: PROP_COLORS.deform,
              times: attTl.deform.map((k) => k.time ?? 0),
            });
          }
          if (attTl.sequence && attTl.sequence.length > 0) {
            list.push({
              id: `seq:${skinName}:${slotName}:${attName}`,
              label: attName,
              sublabel: 'sequence',
              category: 'deform',
              targetName: `${skinName}:${slotName}:${attName}`,
              property: 'sequence',
              color: '#38bdf8',
              times: attTl.sequence.map((k) => k.time ?? 0),
            });
          }
        }
      }
    }

    // Draw Order timeline
    if (anim.drawOrder && anim.drawOrder.length > 0) {
      list.push({
        id: 'drawOrder:all',
        label: 'Draw Order',
        sublabel: 'order',
        category: 'drawOrder',
        targetName: 'drawOrder',
        property: 'drawOrder',
        color: '#fb923c',
        times: anim.drawOrder.map((d) => d.time ?? 0),
      });
    }

    // Events timeline
    if (anim.events && anim.events.length > 0) {
      list.push({
        id: 'events:all',
        label: 'Events',
        sublabel: 'trigger',
        category: 'event',
        targetName: anim.events[0].name,
        property: 'event',
        color: PROP_COLORS.event,
        times: anim.events.map((e) => e.time ?? 0),
      });
    }

    return list;
  }, [anim]);

  // All unique keyframe timestamps for Summary row
  const summaryTimes = useMemo(() => {
    const set = new Set<number>();
    for (const r of rows) {
      for (const t of r.times) set.add(Math.round(t * 1000) / 1000);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [rows]);

  const timeFromClientX = (clientX: number) => {
    if (!timelineRef.current) return 0;
    const rect = timelineRef.current.getBoundingClientRect();
    const x = clientX - rect.left + timelineRef.current.scrollLeft;
    const frame = Math.max(0, Math.round(x / pxPerFrame));
    return frame / store.fps;
  };

  const handleRulerPointerDown = (e: React.PointerEvent) => {
    scrubbingRef.current = true;
    store.setPlaying(false);
    if (store.mode !== 'animate') store.setMode('animate');
    store.setCurrentTime(timeFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (boxSel && timelineRef.current) {
      const rect = timelineRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left + timelineRef.current.scrollLeft;
      const y = e.clientY - rect.top + timelineRef.current.scrollTop;
      setBoxSel((prev) => (prev ? { ...prev, x1: x, y1: y } : null));
      return;
    }
    if (scrubbingRef.current) {
      store.setCurrentTime(timeFromClientX(e.clientX));
    } else if (draggingKeyRef.current) {
      const dx = e.clientX - draggingKeyRef.current.startX;
      const dFrames = Math.round(dx / pxPerFrame);
      const newTime = Math.max(0, draggingKeyRef.current.origTime + dFrames / store.fps);
      if (Math.abs(newTime - draggingKeyRef.current.key.time) >= 1 / store.fps / 2) {
        store.moveKeyframe(draggingKeyRef.current.key, newTime);
        draggingKeyRef.current.key = { ...draggingKeyRef.current.key, time: newTime };
        store.setSelectedKeys([draggingKeyRef.current.key]);
      }
    }
  };

  const handlePointerUp = () => {
    if (boxSel) {
      const minX = Math.min(boxSel.x0, boxSel.x1);
      const maxX = Math.max(boxSel.x0, boxSel.x1);
      const minY = Math.min(boxSel.y0, boxSel.y1);
      const maxY = Math.max(boxSel.y0, boxSel.y1);
      if (maxX - minX > 4 || maxY - minY > 4) {
        const picked: SelectedKeyframe[] = [];
        rows.forEach((r, rowIdx) => {
          // Ruler (24px) + Summary (22px) + rowIdx * 22px
          const rowCenterY = 24 + 22 + rowIdx * 22 + 11;
          if (rowCenterY < minY || rowCenterY > maxY) return;
          for (const t of r.times) {
            const kx = t * store.fps * pxPerFrame;
            if (kx >= minX && kx <= maxX) {
              picked.push({
                category: r.category,
                targetName: r.targetName,
                property: r.property,
                time: t,
              });
            }
          }
        });
        store.setSelectedKeys(picked);
      }
      setBoxSel(null);
    }
    scrubbingRef.current = false;
    draggingKeyRef.current = null;
  };

  const isKeySelected = (row: TimelineRow, t: number) =>
    store.selectedKeys.some(
      (k) =>
        k.category === row.category &&
        k.targetName === row.targetName &&
        k.property === row.property &&
        Math.abs(k.time - t) < 0.005
    );

  const trackWidth = (totalFrames + 15) * pxPerFrame;

  return (
    <div
      className="flex flex-col h-full bg-spine-panel select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      {/* Playback & Key Controls Bar */}
      <div className="h-7 px-2 bg-spine-header border-b border-spine-border flex items-center gap-1.5 text-[11px] shrink-0">
        <button
          onClick={() => {
            store.setPlaying(false);
            store.setCurrentTime(0);
          }}
          title="跳至第 0 幀"
          className="spine-btn px-1.5"
        >
          <ChevronFirst className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => {
            store.setPlaying(false);
            const prev = [...summaryTimes].reverse().find((t) => t < store.currentTime - 0.005);
            if (prev !== undefined) store.setCurrentTime(prev);
          }}
          title="跳至上一個關鍵幀 (Prev Key)"
          className="spine-btn px-1.5"
        >
          <SkipBack className="w-3 h-3" />
        </button>
        <button
          onClick={() => {
            if (store.mode !== 'animate') store.setMode('animate');
            store.setPlayDirection(-1);
            store.setPlaying(!store.playing);
          }}
          title="倒轉播放"
          className="spine-btn px-1.5"
        >
          <Rewind className="w-3 h-3" />
        </button>
        <button
          onClick={() => {
            if (store.mode !== 'animate') store.setMode('animate');
            store.setPlayDirection(1);
            store.setPlaying(!store.playing);
          }}
          title="播放 / 暫停 (Space)"
          className={`spine-btn px-2 flex items-center gap-1 ${
            store.playing ? 'bg-spine-animate/40 border-spine-animate text-white' : ''
          }`}
        >
          {store.playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        </button>
        <button
          onClick={() => {
            store.setPlaying(false);
            const next = summaryTimes.find((t) => t > store.currentTime + 0.005);
            if (next !== undefined) store.setCurrentTime(next);
          }}
          title="跳至下一個關鍵幀 (Next Key)"
          className="spine-btn px-1.5"
        >
          <SkipForward className="w-3 h-3" />
        </button>
        <button
          onClick={() => {
            store.setPlaying(false);
            store.setCurrentTime(duration);
          }}
          title="跳至最後一幀"
          className="spine-btn px-1.5"
        >
          <ChevronLast className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => store.setLoop(!store.loop)}
          title="循環播放 (Loop)"
          className={`spine-btn px-1.5 ${store.loop ? 'spine-btn-active' : ''}`}
        >
          <Repeat className="w-3 h-3" />
        </button>

        <div className="h-4 w-px bg-spine-borderLight mx-1" />

        {/* Frame readout */}
        <span className="font-mono text-[10px] px-1.5 py-0.5 bg-spine-input border border-spine-border rounded-sm text-spine-key">
          F {currentFrame} / {totalFrames}
        </span>

        <span className="text-[10px] text-spine-muted ml-1">FPS</span>
        <select
          value={store.fps}
          onChange={(e) => store.setFps(Number(e.target.value))}
          className="spine-input w-12 h-5 text-[10px]"
        >
          <option value={24}>24</option>
          <option value={30}>30</option>
          <option value={60}>60</option>
        </select>

        <span className="text-[10px] text-spine-muted ml-1">Speed {store.speed.toFixed(1)}x</span>
        <input
          type="range"
          min={0.1}
          max={2.5}
          step={0.1}
          value={store.speed}
          onChange={(e) => store.setSpeed(parseFloat(e.target.value))}
          className="w-16 accent-spine-animate"
        />

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => {
              if (store.mode !== 'animate') store.setMode('animate');
              store.keySelectedBone(['rotate', 'translate', 'scale']);
            }}
            className="spine-btn flex items-center gap-1 text-spine-key"
            title="為目前選取骨骼插入關鍵幀 (K)"
          >
            <KeyRound className="w-3 h-3" />
            Key
          </button>
          <button
            onClick={() => store.copySelectedKeys()}
            disabled={store.selectedKeys.length === 0}
            className="spine-btn flex items-center gap-1 disabled:opacity-40"
            title="複製選取的關鍵幀 (Copy Keys)"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            onClick={() => store.pasteKeysAtCurrentTime()}
            disabled={store.copiedKeys.length === 0}
            className="spine-btn flex items-center gap-1 disabled:opacity-40"
            title="在目前播放頭貼上關鍵幀 (Paste Keys)"
          >
            <ClipboardPaste className="w-3 h-3" />
          </button>
          <button
            onClick={() => store.offsetAnimationKeys(3)}
            className="spine-btn flex items-center gap-1"
            title="Offset +3 Frames (循環位移 +3 幀)"
          >
            <ArrowLeftRight className="w-3 h-3 text-cyan-300" />
            Offset
          </button>
          <button
            onClick={() => store.deleteKeyframes(store.selectedKeys)}
            disabled={store.selectedKeys.length === 0}
            className="spine-btn flex items-center gap-1 disabled:opacity-40 text-red-400"
            title="刪除選取的關鍵幀"
          >
            <Trash2 className="w-3 h-3" />
          </button>
          <button
            onClick={() => store.cleanupRedundantKeys()}
            className="spine-btn flex items-center gap-1"
            title="Clean Up (清理重複多餘關鍵幀)"
          >
            <Eraser className="w-3 h-3" />
            Clean
          </button>
          <input
            type="range"
            min={8}
            max={28}
            value={pxPerFrame}
            onChange={(e) => setPxPerFrame(Number(e.target.value))}
            title="時間軸縮放"
            className="w-14 accent-spine-setup ml-1"
          />
        </div>
      </div>

      {/* Main Split: Left Labels + Right Keyframe Grid */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Row Headers */}
        <div className="w-44 bg-spine-panel border-r border-spine-border flex flex-col shrink-0 overflow-y-auto">
          <div className="h-6 px-2 border-b border-spine-border bg-spine-header/70 flex items-center justify-between text-[10px] text-spine-muted shrink-0">
            <span>Anim: {store.activeAnimation || '-'}</span>
          </div>
          <div className="h-[22px] px-2 border-b border-spine-border bg-spine-header/40 flex items-center text-[10px] font-semibold text-spine-text shrink-0">
            Summary ({summaryTimes.length} keys)
          </div>
          {rows.map((r) => (
            <div
              key={r.id}
              onClick={() => {
                if (r.category === 'bone') store.setSelection({ type: 'bone', name: r.targetName });
                else if (r.category === 'slot') store.setSelection({ type: 'slot', name: r.targetName });
              }}
              className="h-[22px] px-2 border-b border-spine-border/50 flex items-center justify-between text-[10px] hover:bg-white/5 cursor-pointer shrink-0"
            >
              <span className="truncate text-spine-text">{r.label}</span>
              <span
                className="text-[9px] px-1 rounded-sm"
                style={{ color: r.color, backgroundColor: `${r.color}18` }}
              >
                {r.sublabel}
              </span>
            </div>
          ))}
          {rows.length === 0 && (
            <div className="p-2 text-[10px] text-spine-muted">尚無關鍵幀</div>
          )}
        </div>

        {/* Right Scrollable Timeline (supports Marquee Box Select) */}
        <div
          ref={timelineRef}
          onPointerDown={(e) => {
            if (e.button !== 0 || !timelineRef.current) return;
            const rect = timelineRef.current.getBoundingClientRect();
            const x = e.clientX - rect.left + timelineRef.current.scrollLeft;
            const y = e.clientY - rect.top + timelineRef.current.scrollTop;
            if (y > 46) {
              setBoxSel({ x0: x, y0: y, x1: x, y1: y });
            }
          }}
          className="flex-1 overflow-auto relative bg-spine-input"
        >
          <div style={{ width: `${trackWidth}px` }} className="relative min-h-full">
            {/* Frame Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-6 border-b border-spine-border bg-spine-header sticky top-0 z-20 cursor-ew-resize relative"
            >
              {Array.from({ length: totalFrames + 15 }).map((_, f) => (
                <div
                  key={f}
                  style={{ left: `${f * pxPerFrame}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/10"
                >
                  {f % 5 === 0 && (
                    <span className="text-[9px] text-spine-muted pl-1 leading-6">{f}</span>
                  )}
                </div>
              ))}
            </div>

            {/* Summary Row */}
            <div className="h-[22px] border-b border-spine-border bg-white/[0.03] relative">
              {summaryTimes.map((t, idx) => (
                <div
                  key={idx}
                  style={{ left: `${t * store.fps * pxPerFrame - 4}px` }}
                  onClick={() => store.setCurrentTime(t)}
                  className="absolute top-1.5 w-2 h-2 bg-spine-text rotate-45 cursor-pointer hover:scale-125 transition-transform"
                  title={`Frame ${Math.round(t * store.fps)}`}
                />
              ))}
            </div>

            {/* Individual Timeline Rows */}
            {rows.map((r) => (
              <div
                key={r.id}
                className="h-[22px] border-b border-spine-border/50 relative hover:bg-white/[0.02]"
              >
                {r.times.map((t, idx) => {
                  const selected = isKeySelected(r, t);
                  const keyObj: SelectedKeyframe = {
                    category: r.category,
                    targetName: r.targetName,
                    property: r.property,
                    time: t,
                  };
                  return (
                    <div
                      key={idx}
                      style={{
                        left: `${t * store.fps * pxPerFrame - 4.5}px`,
                        backgroundColor: selected ? '#ffffff' : r.color,
                        borderColor: selected ? '#4c8fe3' : '#111111',
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        store.setCurrentTime(t);
                        if (e.shiftKey) {
                          store.setSelectedKeys([...store.selectedKeys, keyObj]);
                        } else {
                          store.setSelectedKeys([keyObj]);
                        }
                        draggingKeyRef.current = {
                          key: keyObj,
                          startX: e.clientX,
                          origTime: t,
                        };
                      }}
                      title={`${r.label}.${r.sublabel} @ F${Math.round(t * store.fps)} (${t.toFixed(2)}s)`}
                      className="absolute top-1.5 w-2.5 h-2.5 rotate-45 border cursor-ew-resize hover:scale-125 transition-transform"
                    />
                  );
                })}
              </div>
            ))}

            {/* Marquee Box Selection Rectangle */}
            {boxSel && (
              <div
                style={{
                  left: `${Math.min(boxSel.x0, boxSel.x1)}px`,
                  top: `${Math.min(boxSel.y0, boxSel.y1)}px`,
                  width: `${Math.abs(boxSel.x1 - boxSel.x0)}px`,
                  height: `${Math.abs(boxSel.y1 - boxSel.y0)}px`,
                }}
                className="absolute bg-spine-setup/20 border border-spine-setup pointer-events-none z-30"
              />
            )}

            {/* Vertical Red Playhead */}
            <div
              style={{ left: `${store.currentTime * store.fps * pxPerFrame}px` }}
              className="absolute top-0 bottom-0 w-px bg-spine-animate pointer-events-none z-30"
            >
              <div className="w-2.5 h-2.5 -ml-[5px] bg-spine-animate rotate-45 -mt-1" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
