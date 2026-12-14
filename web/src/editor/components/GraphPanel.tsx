import React, { useMemo, useRef, useState } from 'react';
import { SpineStore } from '../useSpineStore';
import { CurveValue } from '../types';
import { getAnimationDuration, round2, sampleCurveSegment } from '../spineMath';

interface GraphPanelProps {
  store: SpineStore;
}

type Channel = 'rotate' | 'translateX' | 'translateY' | 'scaleX' | 'scaleY' | 'shearX' | 'shearY';

export const GraphPanel: React.FC<GraphPanelProps> = ({ store }) => {
  const [channel, setChannel] = useState<Channel>('rotate');
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [copiedCurveNorm, setCopiedCurveNorm] = useState<number[] | 'stepped' | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragHandleRef = useRef<{ keyIdx: number; handle: 1 | 2 } | null>(null);
  const dragKeyValueRef = useRef<{ keyIdx: number; time: number } | null>(null);

  const anim = store.skeletonData.animations[store.activeAnimation];
  const boneName =
    store.selection?.type === 'bone'
      ? store.selection.name
      : Object.keys(anim?.bones || {})[0] || '';

  const propName: 'rotate' | 'translate' | 'scale' | 'shear' =
    channel === 'rotate'
      ? 'rotate'
      : channel.startsWith('translate')
        ? 'translate'
        : channel.startsWith('scale')
          ? 'scale'
          : 'shear';
  const isTwoAxis = propName !== 'rotate';
  const axisOffset = channel.endsWith('Y') ? 4 : 0;

  const keys = useMemo(() => {
    const tl = anim?.bones?.[boneName];
    const raw = (tl?.[propName] || []) as Array<Record<string, any>>;
    return raw.map((k) => {
      let val = 0;
      let otherVal = 0;
      if (channel === 'rotate') val = k.value ?? 0;
      else if (channel === 'translateX') {
        val = k.x ?? 0;
        otherVal = k.y ?? 0;
      } else if (channel === 'translateY') {
        val = k.y ?? 0;
        otherVal = k.x ?? 0;
      } else if (channel === 'scaleX') {
        val = k.x ?? 1;
        otherVal = k.y ?? 1;
      } else if (channel === 'scaleY') {
        val = k.y ?? 1;
        otherVal = k.x ?? 1;
      } else if (channel === 'shearX') {
        val = k.x ?? 0;
        otherVal = k.y ?? 0;
      } else if (channel === 'shearY') {
        val = k.y ?? 0;
        otherVal = k.x ?? 0;
      }
      const rawCurve = k.curve as CurveValue | undefined;
      const segCurve: CurveValue | undefined =
        rawCurve === 'stepped'
          ? 'stepped'
          : Array.isArray(rawCurve)
            ? isTwoAxis && rawCurve.length >= 8
              ? rawCurve.slice(axisOffset, axisOffset + 4)
              : rawCurve.slice(0, 4)
            : undefined;
      return {
        time: k.time ?? 0,
        value: val,
        otherVal,
        curve: segCurve,
        rawCurve,
      };
    });
  }, [anim, boneName, propName, channel, isTwoAxis, axisOffset]);

  const duration = Math.max(getAnimationDuration(anim), 1.0);
  const { minV, maxV } = useMemo(() => {
    if (keys.length === 0) return { minV: -45, maxV: 45 };
    let mn = Math.min(...keys.map((k) => k.value));
    let mx = Math.max(...keys.map((k) => k.value));
    const pad = Math.max((mx - mn) * 0.25, 10);
    return { minV: mn - pad, maxV: mx + pad };
  }, [keys]);

  const W = 760;
  const H = 170;
  const PAD_L = 42;
  const PAD_R = 20;
  const PAD_T = 14;
  const PAD_B = 22;

  const toSvgX = (t: number) => PAD_L + (t / duration) * (W - PAD_L - PAD_R);
  const toSvgY = (v: number) => PAD_T + ((maxV - v) / (maxV - minV || 1)) * (H - PAD_T - PAD_B);
  const fromSvgX = (x: number) => ((x - PAD_L) / (W - PAD_L - PAD_R)) * duration;
  const fromSvgY = (y: number) => maxV - ((y - PAD_T) / (H - PAD_T - PAD_B)) * (maxV - minV);

  const packCurve = (k0: (typeof keys)[number], k1: (typeof keys)[number], seg4: number[]): number[] => {
    if (!isTwoAxis) return seg4;
    const base8 =
      Array.isArray(k0.rawCurve) && k0.rawCurve.length >= 8
        ? [...k0.rawCurve]
        : [
            round2(k0.time + (k1.time - k0.time) * 0.33),
            round2(axisOffset === 0 ? k0.value : k0.otherVal),
            round2(k0.time + (k1.time - k0.time) * 0.66),
            round2(axisOffset === 0 ? k1.value : k1.otherVal),
            round2(k0.time + (k1.time - k0.time) * 0.33),
            round2(axisOffset === 4 ? k0.value : k0.otherVal),
            round2(k0.time + (k1.time - k0.time) * 0.66),
            round2(axisOffset === 4 ? k1.value : k1.otherVal),
          ];
    for (let i = 0; i < 4; i++) base8[axisOffset + i] = seg4[i];
    return base8;
  };

  const applyPreset = (preset: 'linear' | 'stepped' | 'easeIn' | 'easeOut' | 'easeInOut') => {
    if (!boneName || selectedIdx < 0 || selectedIdx >= keys.length - 1) return;
    const k0 = keys[selectedIdx];
    const k1 = keys[selectedIdx + 1];
    const dt = k1.time - k0.time;

    let curve: CurveValue | undefined;
    if (preset === 'linear') curve = undefined;
    else if (preset === 'stepped') curve = 'stepped';
    else if (preset === 'easeIn') {
      curve = packCurve(k0, k1, [round2(k0.time + dt * 0.55), round2(k0.value), round2(k1.time), round2(k1.value)]);
    } else if (preset === 'easeOut') {
      curve = packCurve(k0, k1, [round2(k0.time), round2(k0.value), round2(k0.time + dt * 0.45), round2(k1.value)]);
    } else if (preset === 'easeInOut') {
      curve = packCurve(k0, k1, [
        round2(k0.time + dt * 0.42),
        round2(k0.value),
        round2(k0.time + dt * 0.58),
        round2(k1.value),
      ]);
    }

    store.setKeyframeCurve(
      { category: 'bone', targetName: boneName, property: propName, time: k0.time },
      curve
    );
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const sy = ((e.clientY - rect.top) / rect.height) * H;

    // Dragging a keyframe point vertically edits its exact value!
    if (dragKeyValueRef.current && boneName) {
      const v = fromSvgY(sy);
      const field: 'value' | 'x' | 'y' =
        channel === 'rotate' ? 'value' : channel.endsWith('X') ? 'x' : 'y';
      store.updateBoneKeyValue(boneName, propName, field, dragKeyValueRef.current.time, v, true);
      return;
    }

    const drag = dragHandleRef.current;
    if (!drag) return;
    const k0 = keys[drag.keyIdx];
    const k1 = keys[drag.keyIdx + 1];
    if (!k0 || !k1) return;

    const t = Math.max(k0.time, Math.min(k1.time, fromSvgX(sx)));
    const v = fromSvgY(sy);

    const existing = Array.isArray(k0.curve) && k0.curve.length >= 4
      ? [...k0.curve]
      : [
          k0.time + (k1.time - k0.time) * 0.33,
          k0.value + (k1.value - k0.value) * 0.33,
          k0.time + (k1.time - k0.time) * 0.66,
          k0.value + (k1.value - k0.value) * 0.66,
        ];

    if (drag.handle === 1) {
      existing[0] = round2(t);
      existing[1] = round2(v);
    } else {
      existing[2] = round2(t);
      existing[3] = round2(v);
    }

    store.setKeyframeCurve(
      { category: 'bone', targetName: boneName, property: propName, time: k0.time },
      packCurve(k0, k1, existing)
    );
  };

  // Build polyline path for all segments
  const pathD = useMemo(() => {
    if (keys.length === 0) return '';
    const cmds: string[] = [];
    for (let i = 0; i < keys.length - 1; i++) {
      const k0 = keys[i];
      const k1 = keys[i + 1];
      const pts = sampleCurveSegment(k0.time, k0.value, k1.time, k1.value, k0.curve, 24);
      pts.forEach((p, idx) => {
        const cmd = i === 0 && idx === 0 ? 'M' : 'L';
        cmds.push(`${cmd} ${toSvgX(p.t).toFixed(1)} ${toSvgY(p.v).toFixed(1)}`);
      });
    }
    return cmds.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, duration, minV, maxV]);

  return (
    <div className="flex flex-col h-full bg-spine-panel select-none">
      {/* Graph Toolbar */}
      <div className="h-7 px-2 bg-spine-header border-b border-spine-border flex items-center gap-1.5 text-[11px] shrink-0">
        <span className="text-spine-muted text-[10px]">Bone:</span>
        <span className="text-white font-medium text-[11px] mr-2">{boneName || '(None)'}</span>

        {/* Channel selector */}
        {(
          [
            ['rotate', 'Rotate'],
            ['translateX', 'Trans X'],
            ['translateY', 'Trans Y'],
            ['scaleX', 'Scale X'],
            ['scaleY', 'Scale Y'],
            ['shearX', 'Shear X'],
            ['shearY', 'Shear Y'],
          ] as const
        ).map(([ch, label]) => (
          <button
            key={ch}
            onClick={() => setChannel(ch)}
            className={`spine-btn text-[10px] ${channel === ch ? 'spine-btn-active' : ''}`}
          >
            {label}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-1">
          <span className="text-[10px] text-spine-muted mr-1">Curve Preset:</span>
          <button onClick={() => applyPreset('linear')} className="spine-btn text-[10px]">
            Linear
          </button>
          <button onClick={() => applyPreset('stepped')} className="spine-btn text-[10px]">
            Stepped
          </button>
          <button onClick={() => applyPreset('easeIn')} className="spine-btn text-[10px]">
            Ease In
          </button>
          <button onClick={() => applyPreset('easeOut')} className="spine-btn text-[10px]">
            Ease Out
          </button>
          <button onClick={() => applyPreset('easeInOut')} className="spine-btn text-[10px]">
            S-Curve
          </button>
          <div className="h-3.5 w-px bg-spine-borderLight mx-0.5" />
          <button
            onClick={() => {
              const k0 = keys[selectedIdx];
              const k1 = keys[selectedIdx + 1];
              if (!k0 || !k1) return;
              if (k0.curve === 'stepped') {
                setCopiedCurveNorm('stepped');
              } else if (Array.isArray(k0.curve) && k0.curve.length >= 4) {
                const dt = k1.time - k0.time || 1;
                const dv = k1.value - k0.value || 1;
                setCopiedCurveNorm([
                  (k0.curve[0] - k0.time) / dt,
                  (k0.curve[1] - k0.value) / dv,
                  (k0.curve[2] - k0.time) / dt,
                  (k0.curve[3] - k0.value) / dv,
                ]);
              }
            }}
            className="spine-btn text-[10px] text-cyan-300"
            title="複製目前區段貝茲曲線 (Copy Curve)"
          >
            Copy
          </button>
          <button
            disabled={!copiedCurveNorm}
            onClick={() => {
              const k0 = keys[selectedIdx];
              const k1 = keys[selectedIdx + 1];
              if (!k0 || !k1 || !boneName || !copiedCurveNorm) return;
              if (copiedCurveNorm === 'stepped') {
                store.setKeyframeCurve(
                  { category: 'bone', targetName: boneName, property: propName, time: k0.time },
                  'stepped'
                );
              } else {
                const dt = k1.time - k0.time;
                const dv = k1.value - k0.value;
                const seg4 = [
                  round2(k0.time + copiedCurveNorm[0] * dt),
                  round2(k0.value + copiedCurveNorm[1] * dv),
                  round2(k0.time + copiedCurveNorm[2] * dt),
                  round2(k0.value + copiedCurveNorm[3] * dv),
                ];
                store.setKeyframeCurve(
                  { category: 'bone', targetName: boneName, property: propName, time: k0.time },
                  packCurve(k0, k1, seg4)
                );
              }
            }}
            className="spine-btn text-[10px] text-amber-300 disabled:opacity-40"
            title="貼上貝茲曲線到目前區段 (Paste Curve)"
          >
            Paste
          </button>
        </div>
      </div>

      {/* Interactive SVG Curve Canvas */}
      <div className="flex-1 bg-spine-input relative overflow-hidden p-1">
        {keys.length < 2 ? (
          <div className="h-full flex items-center justify-center text-[11px] text-spine-muted">
            選取至少擁有 2 個關鍵幀的骨骼通道以編輯 Bezier 動畫曲線。
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={() => {
              dragHandleRef.current = null;
              dragKeyValueRef.current = null;
            }}
            onPointerLeave={() => {
              dragHandleRef.current = null;
              dragKeyValueRef.current = null;
            }}
            className="w-full h-full"
          >
            {/* Horizontal Value Grid */}
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const v = minV + (maxV - minV) * f;
              const y = toSvgY(v);
              return (
                <g key={f}>
                  <line
                    x1={PAD_L}
                    y1={y}
                    x2={W - PAD_R}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text x={PAD_L - 5} y={y + 3} textAnchor="end" fill="#888" fontSize="9">
                    {v.toFixed(0)}
                  </text>
                </g>
              );
            })}

            {/* Curve Path */}
            <path d={pathD} fill="none" stroke="#5bc269" strokeWidth="2" />

            {/* Bezier Handles for selected segment */}
            {keys[selectedIdx] && keys[selectedIdx + 1] && keys[selectedIdx].curve !== 'stepped' && (() => {
              const k0 = keys[selectedIdx];
              const k1 = keys[selectedIdx + 1];
              const c =
                Array.isArray(k0.curve) && k0.curve.length >= 4
                  ? k0.curve
                  : [
                      k0.time + (k1.time - k0.time) * 0.33,
                      k0.value + (k1.value - k0.value) * 0.33,
                      k0.time + (k1.time - k0.time) * 0.66,
                      k0.value + (k1.value - k0.value) * 0.66,
                    ];
              return (
                <g>
                  <line
                    x1={toSvgX(k0.time)}
                    y1={toSvgY(k0.value)}
                    x2={toSvgX(c[0])}
                    y2={toSvgY(c[1])}
                    stroke="#f08b36"
                    strokeDasharray="3 2"
                    strokeWidth="1"
                  />
                  <line
                    x1={toSvgX(k1.time)}
                    y1={toSvgY(k1.value)}
                    x2={toSvgX(c[2])}
                    y2={toSvgY(c[3])}
                    stroke="#f08b36"
                    strokeDasharray="3 2"
                    strokeWidth="1"
                  />
                  <circle
                    cx={toSvgX(c[0])}
                    cy={toSvgY(c[1])}
                    r={4.5}
                    fill="#f08b36"
                    stroke="#111"
                    className="cursor-grab"
                    onPointerDown={() => (dragHandleRef.current = { keyIdx: selectedIdx, handle: 1 })}
                  />
                  <circle
                    cx={toSvgX(c[2])}
                    cy={toSvgY(c[3])}
                    r={4.5}
                    fill="#f08b36"
                    stroke="#111"
                    className="cursor-grab"
                    onPointerDown={() => (dragHandleRef.current = { keyIdx: selectedIdx, handle: 2 })}
                  />
                </g>
              );
            })()}

            {/* Keyframe Points (drag vertically to adjust value) */}
            {keys.map((k, idx) => (
              <circle
                key={idx}
                cx={toSvgX(k.time)}
                cy={toSvgY(k.value)}
                r={idx === selectedIdx ? 5 : 3.5}
                fill={idx === selectedIdx ? '#ffffff' : '#5bc269'}
                stroke="#111"
                strokeWidth="1"
                className="cursor-ns-resize"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  store.snapshotBeforeDrag();
                  setSelectedIdx(idx);
                  store.setCurrentTime(k.time);
                  dragKeyValueRef.current = { keyIdx: idx, time: k.time };
                }}
              />
            ))}

            {/* Playhead */}
            <line
              x1={toSvgX(store.currentTime)}
              y1={PAD_T}
              x2={toSvgX(store.currentTime)}
              y2={H - PAD_B}
              stroke="#d94d4d"
              strokeWidth="1.2"
            />
          </svg>
        )}
      </div>
    </div>
  );
};
