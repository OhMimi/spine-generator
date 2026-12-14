import React, { useState } from 'react';
import { KeyRound, Pentagon, Paintbrush, Sparkles } from 'lucide-react';
import { SpineStore } from '../useSpineStore';
import { isMeshWeighted } from '../spineMath';

interface PropertiesPanelProps {
  store: SpineStore;
}

const NumInput: React.FC<{
  label: string;
  value: number;
  step?: number;
  onChange: (val: number) => void;
}> = ({ label, value, step = 1, onChange }) => (
  <label className="flex items-center gap-1 text-[10px] text-spine-muted">
    <span className="w-9 shrink-0 text-right">{label}</span>
    <input
      type="number"
      step={step}
      value={Number.isFinite(value) ? Number(value.toFixed(2)) : 0}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className="spine-input w-full"
    />
  </label>
);

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({ store }) => {
  const [meshGrid, setMeshGrid] = useState(3);
  const sel = store.selection;

  const renderContent = () => {
    if (!sel) {
      return (
        <div className="p-3 text-[11px] text-spine-muted">
          請在 Tree 或 Viewport 選取骨骼、插槽、附件或約束以檢視屬性。
        </div>
      );
    }

    // --- BONE PROPERTIES ---
    if (sel.type === 'bone') {
      const bone = store.skeletonData.bones.find((b) => b.name === sel.name);
      if (!bone) return null;
      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-12">Name</span>
            <input
              type="text"
              defaultValue={bone.name}
              key={bone.name}
              onBlur={(e) => {
                if (e.target.value.trim() && e.target.value !== bone.name) {
                  store.updateBone(bone.name, { name: e.target.value.trim() });
                }
              }}
              className="spine-input flex-1"
            />
            <input
              type="color"
              value={bone.color ? `#${bone.color.slice(0, 6)}` : '#9ec5fe'}
              onChange={(e) =>
                store.updateBone(bone.name, { color: `${e.target.value.slice(1)}ff` })
              }
              title="骨骼顏色"
              className="w-6 h-5 bg-transparent border border-spine-border rounded-sm cursor-pointer"
            />
          </div>

          {bone.name !== 'root' && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-spine-muted w-12">Parent</span>
              <select
                value={bone.parent || 'root'}
                onChange={(e) => store.reparentBone(bone.name, e.target.value)}
                className="spine-input flex-1"
              >
                {store.skeletonData.bones
                  .filter((b) => b.name !== bone.name)
                  .map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <NumInput
              label="X"
              value={bone.x ?? 0}
              onChange={(x) => store.updateBone(bone.name, { x })}
            />
            <NumInput
              label="Y"
              value={bone.y ?? 0}
              onChange={(y) => store.updateBone(bone.name, { y })}
            />
            <NumInput
              label="Rot"
              value={bone.rotation ?? 0}
              onChange={(rotation) => store.updateBone(bone.name, { rotation })}
            />
            <NumInput
              label="Len"
              value={bone.length ?? 0}
              onChange={(length) => store.updateBone(bone.name, { length: Math.max(0, length) })}
            />
            <NumInput
              label="ScaleX"
              step={0.05}
              value={bone.scaleX ?? 1}
              onChange={(scaleX) => store.updateBone(bone.name, { scaleX })}
            />
            <NumInput
              label="ScaleY"
              step={0.05}
              value={bone.scaleY ?? 1}
              onChange={(scaleY) => store.updateBone(bone.name, { scaleY })}
            />
            <NumInput
              label="ShearX"
              value={bone.shearX ?? 0}
              onChange={(shearX) => store.updateBone(bone.name, { shearX })}
            />
            <NumInput
              label="ShearY"
              value={bone.shearY ?? 0}
              onChange={(shearY) => store.updateBone(bone.name, { shearY })}
            />
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            <span className="text-[10px] text-spine-muted w-12">Inherit</span>
            <select
              value={bone.inherit || bone.transform || 'normal'}
              onChange={(e) =>
                store.updateBone(bone.name, { inherit: e.target.value as any })
              }
              className="spine-input flex-1"
            >
              <option value="normal">Normal</option>
              <option value="onlyTranslation">Only Translation</option>
              <option value="noRotationOrReflection">No Rotation or Reflection</option>
              <option value="noScale">No Scale</option>
              <option value="noScaleOrReflection">No Scale or Reflection</option>
            </select>
          </div>

          <label className="flex items-center gap-1.5 text-[10px] text-spine-muted cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(bone.skin)}
              onChange={(e) => store.updateBone(bone.name, { skin: e.target.checked })}
            />
            Skin Bone (僅在指定皮膚啟用)
          </label>

          {store.mode === 'animate' && (
            <div className="pt-1.5 border-t border-spine-border flex flex-wrap gap-1">
              {(['rotate', 'translate', 'scale', 'shear'] as const).map((prop) => (
                <button
                  key={prop}
                  onClick={() => store.keySelectedBone([prop])}
                  className="spine-btn flex items-center gap-1 text-[10px] text-spine-key"
                >
                  <KeyRound className="w-2.5 h-2.5" />
                  Key {prop}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    // --- SLOT PROPERTIES ---
    if (sel.type === 'slot') {
      const slot = store.skeletonData.slots.find((s) => s.name === sel.name);
      if (!slot) return null;
      const skin =
        store.skeletonData.skins.find((s) => s.name === store.activeSkin) ||
        store.skeletonData.skins[0];
      const attNames = Object.keys(skin?.attachments?.[slot.name] || {});

      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-16">Bone</span>
            <select
              value={slot.bone}
              onChange={(e) => store.updateSlot(slot.name, { bone: e.target.value })}
              className="spine-input flex-1"
            >
              {store.skeletonData.bones.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-16">Attachment</span>
            <select
              value={slot.attachment || ''}
              onChange={(e) =>
                store.updateSlot(slot.name, { attachment: e.target.value || undefined })
              }
              className="spine-input flex-1"
            >
              <option value="">(None)</option>
              {attNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-16">Blend</span>
            <select
              value={slot.blend || 'normal'}
              onChange={(e) => store.updateSlot(slot.name, { blend: e.target.value as any })}
              className="spine-input flex-1"
            >
              <option value="normal">Normal</option>
              <option value="additive">Additive</option>
              <option value="multiply">Multiply</option>
              <option value="screen">Screen</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] text-spine-muted w-16">Tint Color</span>
            <input
              type="color"
              value={slot.color ? `#${slot.color.slice(0, 6)}` : '#ffffff'}
              onChange={(e) =>
                store.updateSlot(slot.name, {
                  color: `${e.target.value.slice(1)}${slot.color?.slice(6, 8) || 'ff'}`,
                })
              }
              className="w-7 h-5 bg-transparent border border-spine-border rounded-sm"
            />
            <span className="text-[10px] text-spine-muted">Alpha</span>
            <input
              type="range"
              min={0}
              max={255}
              value={slot.color ? parseInt(slot.color.slice(6, 8) || 'ff', 16) : 255}
              onChange={(e) => {
                const hexA = Number(e.target.value).toString(16).padStart(2, '0');
                const rgb = slot.color?.slice(0, 6) || 'ffffff';
                store.updateSlot(slot.name, { color: `${rgb}${hexA}` });
              }}
              className="flex-1 accent-spine-setup"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 text-[10px] text-spine-muted w-24">
              <input
                type="checkbox"
                checked={Boolean(slot.dark)}
                onChange={(e) =>
                  store.updateSlot(slot.name, {
                    dark: e.target.checked ? '000000' : undefined,
                  })
                }
              />
              Two-Color Tint
            </label>
            {slot.dark && (
              <input
                type="color"
                value={`#${slot.dark.slice(0, 6)}`}
                onChange={(e) =>
                  store.updateSlot(slot.name, { dark: e.target.value.slice(1) })
                }
                className="w-7 h-5 bg-transparent border border-spine-border rounded-sm"
              />
            )}
          </div>
        </div>
      );
    }

    // --- ATTACHMENT PROPERTIES ---
    if (sel.type === 'attachment') {
      const skin = store.skeletonData.skins.find((s) => s.name === sel.skin);
      const att = skin?.attachments?.[sel.slot]?.[sel.name];
      if (!att) return null;
      const type = att.type || 'region';

      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">{sel.name}</span>
            <span className="text-[9px] px-1.5 py-0.5 rounded-sm bg-spine-setup/20 text-blue-300 uppercase">
              {type}
            </span>
          </div>

          {type === 'region' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <NumInput
                  label="X"
                  value={att.x ?? 0}
                  onChange={(x) => store.updateAttachment(sel.skin, sel.slot, sel.name, { x })}
                />
                <NumInput
                  label="Y"
                  value={att.y ?? 0}
                  onChange={(y) => store.updateAttachment(sel.skin, sel.slot, sel.name, { y })}
                />
                <NumInput
                  label="Rot"
                  value={att.rotation ?? 0}
                  onChange={(rotation) =>
                    store.updateAttachment(sel.skin, sel.slot, sel.name, { rotation })
                  }
                />
                <NumInput
                  label="ScaleX"
                  step={0.05}
                  value={att.scaleX ?? 1}
                  onChange={(scaleX) =>
                    store.updateAttachment(sel.skin, sel.slot, sel.name, { scaleX })
                  }
                />
                <NumInput
                  label="Width"
                  value={att.width ?? 100}
                  onChange={(width) =>
                    store.updateAttachment(sel.skin, sel.slot, sel.name, { width })
                  }
                />
                <NumInput
                  label="Height"
                  value={att.height ?? 100}
                  onChange={(height) =>
                    store.updateAttachment(sel.skin, sel.slot, sel.name, { height })
                  }
                />
              </div>

              <div className="pt-2 border-t border-spine-border space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-spine-muted">
                  <span>細分網格 (Grid)</span>
                  <select
                    value={meshGrid}
                    onChange={(e) => setMeshGrid(Number(e.target.value))}
                    className="spine-input w-20"
                  >
                    <option value={2}>2 × 2</option>
                    <option value={3}>3 × 3</option>
                    <option value={4}>4 × 4</option>
                    <option value={6}>6 × 6</option>
                  </select>
                </div>
                <button
                  onClick={() => {
                    store.convertAttachmentToMesh(sel.skin, sel.slot, sel.name, meshGrid, meshGrid);
                    store.setTool('mesh');
                    store.setBottomTab('meshes');
                  }}
                  className="w-full spine-btn bg-spine-setup/25 border-spine-setup text-white flex items-center justify-center gap-1.5 py-1"
                >
                  <Pentagon className="w-3.5 h-3.5" />
                  轉換為 Mesh 網格 (Convert to Mesh)
                </button>

                {/* Spine 4.2 Image Sequence */}
                <div className="pt-2 border-t border-spine-border space-y-1.5">
                  <label className="flex items-center gap-1.5 text-[10px] text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(att.sequence)}
                      onChange={(e) =>
                        store.updateAttachment(sel.skin, sel.slot, sel.name, {
                          sequence: e.target.checked
                            ? { count: 4, start: 1, digits: 2, setup: 0 }
                            : undefined,
                        })
                      }
                    />
                    Image Sequence (4.2 序列幀動畫)
                  </label>
                  {att.sequence && (
                    <>
                      <div className="grid grid-cols-2 gap-1.5">
                        <NumInput
                          label="Count"
                          value={att.sequence.count}
                          onChange={(count) =>
                            store.updateAttachment(sel.skin, sel.slot, sel.name, {
                              sequence: { ...att.sequence!, count: Math.max(1, Math.round(count)) },
                            })
                          }
                        />
                        <NumInput
                          label="Start"
                          value={att.sequence.start ?? 1}
                          onChange={(start) =>
                            store.updateAttachment(sel.skin, sel.slot, sel.name, {
                              sequence: { ...att.sequence!, start: Math.max(0, Math.round(start)) },
                            })
                          }
                        />
                        <NumInput
                          label="Digits"
                          value={att.sequence.digits ?? 2}
                          onChange={(digits) =>
                            store.updateAttachment(sel.skin, sel.slot, sel.name, {
                              sequence: { ...att.sequence!, digits: Math.max(0, Math.round(digits)) },
                            })
                          }
                        />
                        <NumInput
                          label="Setup"
                          value={att.sequence.setup ?? 0}
                          onChange={(setup) =>
                            store.updateAttachment(sel.skin, sel.slot, sel.name, {
                              sequence: { ...att.sequence!, setup: Math.max(0, Math.round(setup)) },
                            })
                          }
                        />
                      </div>
                      {store.mode === 'animate' && (
                        <button
                          onClick={() =>
                            store.upsertSequenceKey(sel.skin, sel.slot, sel.name, 'loop', 0, 1 / 12)
                          }
                          className="w-full spine-btn text-spine-key text-[10px]"
                        >
                          Key Sequence (Loop 12fps)
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </>
          )}

          {type === 'mesh' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1 text-center text-[10px] bg-spine-input p-1.5 rounded-sm border border-spine-border">
                <div>
                  <div className="text-spine-muted">Vertices</div>
                  <div className="font-bold text-white">{Math.floor((att.uvs?.length || 0) / 2)}</div>
                </div>
                <div>
                  <div className="text-spine-muted">Triangles</div>
                  <div className="font-bold text-white">{Math.floor((att.triangles?.length || 0) / 3)}</div>
                </div>
                <div>
                  <div className="text-spine-muted">Weighted</div>
                  <div className="font-bold text-spine-green">{isMeshWeighted(att) ? 'Yes' : 'No'}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => {
                    store.setTool('mesh');
                    store.setBottomTab('meshes');
                  }}
                  className="spine-btn flex items-center justify-center gap-1 py-1"
                >
                  <Pentagon className="w-3 h-3 text-spine-key" />
                  Edit Mesh
                </button>
                <button
                  onClick={() => {
                    store.setTool('weights');
                    store.setBottomTab('weights');
                  }}
                  className="spine-btn flex items-center justify-center gap-1 py-1"
                >
                  <Paintbrush className="w-3 h-3 text-spine-purple" />
                  Edit Weights
                </button>
              </div>
              <button
                onClick={() => store.createLinkedMesh(sel.skin, sel.slot, sel.name)}
                className="w-full spine-btn text-[10px] text-cyan-300"
              >
                + 建立 Linked Mesh (連結網格)
              </button>
            </div>
          )}

          {type === 'path' && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={Boolean(att.closed)}
                  onChange={(e) =>
                    store.updateAttachment(sel.skin, sel.slot, sel.name, { closed: e.target.checked })
                  }
                />
                Closed Path (閉合路徑)
              </label>
              <label className="flex items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={att.constantSpeed !== false}
                  onChange={(e) =>
                    store.updateAttachment(sel.skin, sel.slot, sel.name, {
                      constantSpeed: e.target.checked,
                    })
                  }
                />
                Constant Speed (等速)
              </label>
            </div>
          )}

          {type === 'clipping' && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-spine-muted w-16">End Slot</span>
              <select
                value={att.end || ''}
                onChange={(e) =>
                  store.updateAttachment(sel.skin, sel.slot, sel.name, {
                    end: e.target.value || undefined,
                  })
                }
                className="spine-input flex-1"
              >
                <option value="">(All Above)</option>
                {store.skeletonData.slots.map((sl) => (
                  <option key={sl.name} value={sl.name}>
                    {sl.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      );
    }

    // --- IK CONSTRAINT ---
    if (sel.type === 'ik') {
      const c = store.skeletonData.ik?.find((x) => x.name === sel.name);
      if (!c) return null;
      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="font-semibold text-yellow-300">IK Constraint: {c.name}</div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-14">Target</span>
            <select
              value={c.target}
              onChange={(e) => store.updateIkConstraint(c.name, { target: e.target.value })}
              className="spine-input flex-1"
            >
              {store.skeletonData.bones.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-14">Bone 1</span>
            <select
              value={c.bones[0] || ''}
              onChange={(e) =>
                store.updateIkConstraint(c.name, {
                  bones: c.bones[1] ? [e.target.value, c.bones[1]] : [e.target.value],
                })
              }
              className="spine-input flex-1"
            >
              {store.skeletonData.bones.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-14">Bone 2</span>
            <select
              value={c.bones[1] || ''}
              onChange={(e) =>
                store.updateIkConstraint(c.name, {
                  bones: e.target.value ? [c.bones[0], e.target.value] : [c.bones[0]],
                })
              }
              className="spine-input flex-1"
            >
              <option value="">(1-Bone IK)</option>
              {store.skeletonData.bones.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-spine-muted w-14">Mix</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={c.mix ?? 1}
              onChange={(e) => store.updateIkConstraint(c.name, { mix: parseFloat(e.target.value) })}
              className="flex-1 accent-yellow-400"
            />
            <span className="w-8 text-right text-[10px]">{Math.round((c.mix ?? 1) * 100)}%</span>
          </div>
          <NumInput
            label="Soft"
            step={1}
            value={c.softness ?? 0}
            onChange={(softness) => store.updateIkConstraint(c.name, { softness })}
          />
          <div className="grid grid-cols-2 gap-1 text-[10px]">
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={c.bendPositive !== false}
                onChange={(e) =>
                  store.updateIkConstraint(c.name, { bendPositive: e.target.checked })
                }
              />
              Positive Bend
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={Boolean(c.compress)}
                onChange={(e) => store.updateIkConstraint(c.name, { compress: e.target.checked })}
              />
              Compress
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={Boolean(c.stretch)}
                onChange={(e) => store.updateIkConstraint(c.name, { stretch: e.target.checked })}
              />
              Stretch
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={Boolean(c.uniform)}
                onChange={(e) => store.updateIkConstraint(c.name, { uniform: e.target.checked })}
              />
              Uniform
            </label>
          </div>
          {store.mode === 'animate' && (
            <button
              onClick={() => store.keyConstraint('ik', c.name)}
              className="w-full spine-btn text-spine-key flex items-center justify-center gap-1"
            >
              <KeyRound className="w-3 h-3" />
              Key IK Constraint
            </button>
          )}
        </div>
      );
    }

    // --- TRANSFORM CONSTRAINT ---
    if (sel.type === 'transform') {
      const c = store.skeletonData.transform?.find((x) => x.name === sel.name);
      if (!c) return null;
      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="font-semibold text-cyan-300">Transform Constraint: {c.name}</div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-14">Target</span>
            <select
              value={c.target}
              onChange={(e) => store.updateTransformConstraint(c.name, { target: e.target.value })}
              className="spine-input flex-1"
            >
              {store.skeletonData.bones.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          {(
            [
              ['mixRotate', 'Rotate Mix'],
              ['mixX', 'Translate X'],
              ['mixY', 'Translate Y'],
              ['mixScaleX', 'Scale X'],
              ['mixScaleY', 'Scale Y'],
              ['mixShearY', 'Shear Y'],
            ] as const
          ).map(([field, label]) => (
            <div key={field} className="flex items-center gap-2">
              <span className="text-[10px] text-spine-muted w-16">{label}</span>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={(c as any)[field] ?? 0}
                onChange={(e) =>
                  store.updateTransformConstraint(c.name, {
                    [field]: parseFloat(e.target.value),
                  })
                }
                className="flex-1 accent-cyan-400"
              />
              <span className="w-8 text-right text-[10px]">
                {Math.round(((c as any)[field] ?? 0) * 100)}%
              </span>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-spine-border">
            <NumInput
              label="Off R"
              value={c.rotation ?? 0}
              onChange={(rotation) => store.updateTransformConstraint(c.name, { rotation })}
            />
            <NumInput
              label="Off X"
              value={c.x ?? 0}
              onChange={(x) => store.updateTransformConstraint(c.name, { x })}
            />
            <NumInput
              label="Off Y"
              value={c.y ?? 0}
              onChange={(y) => store.updateTransformConstraint(c.name, { y })}
            />
            <NumInput
              label="Off SX"
              step={0.05}
              value={c.scaleX ?? 0}
              onChange={(scaleX) => store.updateTransformConstraint(c.name, { scaleX })}
            />
          </div>
          <div className="flex gap-3 text-[10px]">
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={Boolean(c.local)}
                onChange={(e) =>
                  store.updateTransformConstraint(c.name, { local: e.target.checked })
                }
              />
              Local
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={Boolean(c.relative)}
                onChange={(e) =>
                  store.updateTransformConstraint(c.name, { relative: e.target.checked })
                }
              />
              Relative
            </label>
          </div>
          {store.mode === 'animate' && (
            <button
              onClick={() => store.keyConstraint('transform', c.name)}
              className="w-full spine-btn text-spine-key flex items-center justify-center gap-1"
            >
              <KeyRound className="w-3 h-3" />
              Key Transform Constraint
            </button>
          )}
        </div>
      );
    }

    // --- PATH CONSTRAINT ---
    if (sel.type === 'path') {
      const c = store.skeletonData.path?.find((x) => x.name === sel.name);
      if (!c) return null;
      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="font-semibold text-pink-300">Path Constraint: {c.name}</div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-16">Target Slot</span>
            <select
              value={c.target}
              onChange={(e) => store.updatePathConstraint(c.name, { target: e.target.value })}
              className="spine-input flex-1"
            >
              {store.skeletonData.slots.map((sl) => (
                <option key={sl.name} value={sl.name}>
                  {sl.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumInput
              label="Pos"
              step={0.05}
              value={c.position ?? 0}
              onChange={(position) => store.updatePathConstraint(c.name, { position })}
            />
            <NumInput
              label="Space"
              step={1}
              value={c.spacing ?? 0}
              onChange={(spacing) => store.updatePathConstraint(c.name, { spacing })}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-16">Rotate Mode</span>
            <select
              value={c.rotateMode || 'tangent'}
              onChange={(e) =>
                store.updatePathConstraint(c.name, { rotateMode: e.target.value as any })
              }
              className="spine-input flex-1"
            >
              <option value="tangent">Tangent</option>
              <option value="chain">Chain</option>
              <option value="chainScale">Chain Scale</option>
            </select>
          </div>
          {store.mode === 'animate' && (
            <button
              onClick={() => store.keyConstraint('path', c.name)}
              className="w-full spine-btn text-spine-key flex items-center justify-center gap-1"
            >
              <KeyRound className="w-3 h-3" />
              Key Path Position
            </button>
          )}
        </div>
      );
    }

    // --- PHYSICS CONSTRAINT (Spine 4.2 Pro!) ---
    if (sel.type === 'physics') {
      const c = store.skeletonData.physics?.find((x) => x.name === sel.name);
      if (!c) return null;
      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="font-semibold text-purple-300 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" />
            Physics Constraint (4.2): {c.name}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-14">Bone</span>
            <select
              value={c.bone}
              onChange={(e) => store.updatePhysicsConstraint(c.name, { bone: e.target.value })}
              className="spine-input flex-1"
            >
              {store.skeletonData.bones.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumInput
              label="Inertia"
              step={0.1}
              value={c.inertia ?? 0.5}
              onChange={(inertia) => store.updatePhysicsConstraint(c.name, { inertia })}
            />
            <NumInput
              label="Str"
              step={5}
              value={c.strength ?? 100}
              onChange={(strength) => store.updatePhysicsConstraint(c.name, { strength })}
            />
            <NumInput
              label="Damp"
              step={0.05}
              value={c.damping ?? 0.85}
              onChange={(damping) => store.updatePhysicsConstraint(c.name, { damping })}
            />
            <NumInput
              label="Mass"
              step={0.1}
              value={c.mass ?? 1}
              onChange={(mass) => store.updatePhysicsConstraint(c.name, { mass })}
            />
            <NumInput
              label="Wind"
              step={0.5}
              value={c.wind ?? 0}
              onChange={(wind) => store.updatePhysicsConstraint(c.name, { wind })}
            />
            <NumInput
              label="Grav"
              step={0.1}
              value={c.gravity ?? 1}
              onChange={(gravity) => store.updatePhysicsConstraint(c.name, { gravity })}
            />
            <NumInput
              label="Rotate"
              step={0.1}
              value={c.rotate ?? 1}
              onChange={(rotate) => store.updatePhysicsConstraint(c.name, { rotate })}
            />
            <NumInput
              label="Mix"
              step={0.05}
              value={c.mix ?? 1}
              onChange={(mix) => store.updatePhysicsConstraint(c.name, { mix })}
            />
          </div>
          {store.mode === 'animate' && (
            <button
              onClick={() => store.keyConstraint('physics', c.name)}
              className="w-full spine-btn text-spine-key flex items-center justify-center gap-1"
            >
              <KeyRound className="w-3 h-3" />
              Key Physics Mix
            </button>
          )}
        </div>
      );
    }

    // --- EVENT PROPERTIES ---
    if (sel.type === 'event') {
      const ev = store.skeletonData.events?.[sel.name];
      if (!ev) return null;
      return (
        <div className="p-2.5 space-y-2 text-[11px]">
          <div className="font-semibold text-rose-300">Event: {sel.name}</div>
          <div className="grid grid-cols-2 gap-1.5">
            <NumInput
              label="Int"
              value={ev.int ?? 0}
              onChange={(v) => store.updateEvent(sel.name, { int: Math.round(v) })}
            />
            <NumInput
              label="Float"
              step={0.1}
              value={ev.float ?? 0}
              onChange={(v) => store.updateEvent(sel.name, { float: v })}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-12">String</span>
            <input
              type="text"
              value={ev.string || ''}
              onChange={(e) => store.updateEvent(sel.name, { string: e.target.value })}
              className="spine-input flex-1"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-spine-muted w-12">Audio</span>
            <input
              type="text"
              value={ev.audio || ''}
              placeholder="sfx/hit.wav"
              onChange={(e) => store.updateEvent(sel.name, { audio: e.target.value })}
              className="spine-input flex-1"
            />
          </div>
          {store.mode === 'animate' && (
            <button
              onClick={() => store.keyEventAtCurrentTime(sel.name)}
              className="w-full spine-btn text-spine-key"
            >
              在目前幀插入 Event Key
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="p-3 text-[11px] text-spine-muted">
        已選取 {sel.type}: <span className="text-white">{(sel as any).name}</span>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-spine-panel border-t border-spine-border overflow-hidden">
      <div className="h-6 px-2 bg-spine-header border-b border-spine-border flex items-center justify-between shrink-0">
        <span className="text-[11px] font-semibold text-white">Properties</span>
        {sel && (
          <span className="text-[10px] text-spine-muted uppercase">{sel.type}</span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">{renderContent()}</div>
    </div>
  );
};
