import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bone,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Film,
  Flag,
  Folder,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Plus,
  Search,
  Shirt,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { GeneratedAssetResponse, uploadPartImage } from '../../api';
import { SpineStore } from '../useSpineStore';
import { AttachmentType } from '../types';

interface TreePanelProps {
  store: SpineStore;
  asset: GeneratedAssetResponse | null;
  onAtlasUpdated: () => void;
}

export const TreePanel: React.FC<TreePanelProps> = ({ store, asset, onAtlasUpdated }) => {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(
    () =>
      new Set([
        'root-bones',
        'draw-order',
        'constraints',
        'ik',
        'transform',
        'path',
        'physics',
        'events',
        'images',
        'skins',
        'animations',
        'bone:root',
      ])
  );
  const [showNewMenu, setShowNewMenu] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [renamingAnim, setRenamingAnim] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const expandAll = () => {
    const all = new Set<string>([
      'root-bones',
      'draw-order',
      'constraints',
      'events',
      'images',
      'skins',
      'animations',
    ]);
    store.skeletonData.bones.forEach((b) => all.add(`bone:${b.name}`));
    store.skeletonData.slots.forEach((s) => all.add(`slot:${s.name}`));
    setExpanded(all);
  };

  const collapseAll = () => {
    setExpanded(new Set(['root-bones']));
  };

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Build bone parent -> children map
  const boneChildren = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of store.skeletonData.bones) {
      const p = b.parent || '__top__';
      if (!map.has(p)) map.set(p, []);
      map.get(p)!.push(b.name);
    }
    return map;
  }, [store.skeletonData.bones]);

  // Slots grouped by bone
  const slotsByBone = useMemo(() => {
    const map = new Map<string, typeof store.skeletonData.slots>();
    for (const sl of store.skeletonData.slots) {
      if (!map.has(sl.bone)) map.set(sl.bone, []);
      map.get(sl.bone)!.push(sl);
    }
    return map;
  }, [store.skeletonData.slots]);

  const activeSkinObj = useMemo(
    () =>
      store.skeletonData.skins.find((s) => s.name === store.activeSkin) ||
      store.skeletonData.skins[0],
    [store.skeletonData.skins, store.activeSkin]
  );

  const matchesSearch = (label: string) =>
    !search.trim() || label.toLowerCase().includes(search.trim().toLowerCase());

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !asset) return;
    setUploadingImg(true);
    try {
      const res = await uploadPartImage(asset.id, file);
      // Create a slot + region attachment on selected bone automatically
      const targetBone =
        store.selection?.type === 'bone' ? store.selection.name : store.skeletonData.bones[0]?.name || 'root';
      store.commitSkeleton((draft) => {
        const slotName = res.name;
        if (!draft.slots.some((s) => s.name === slotName)) {
          draft.slots.push({ name: slotName, bone: targetBone, attachment: res.name });
        }
        const skin = draft.skins.find((s) => s.name === store.activeSkin) || draft.skins[0];
        if (skin) {
          if (!skin.attachments[slotName]) skin.attachments[slotName] = {};
          skin.attachments[slotName][res.name] = {
            type: 'region',
            path: res.name,
            x: 0,
            y: 0,
            width: res.width,
            height: res.height,
          };
        }
      });
      onAtlasUpdated();
    } catch (err) {
      console.error(err);
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const renderBoneNode = (boneName: string, depth: number) => {
    const bone = store.skeletonData.bones.find((b) => b.name === boneName);
    if (!bone) return null;
    const children = boneChildren.get(boneName) || [];
    const slots = slotsByBone.get(boneName) || [];
    const hasKids = children.length > 0 || slots.length > 0;
    const nodeId = `bone:${boneName}`;
    const isExp = expanded.has(nodeId);
    const isSel = store.selection?.type === 'bone' && store.selection.name === boneName;
    const isHidden = store.hiddenNodes.has(nodeId);
    const isLocked = store.lockedNodes.has(nodeId);

    return (
      <div key={boneName}>
        {matchesSearch(boneName) && (
          <div
            onClick={() => store.setSelection({ type: 'bone', name: boneName })}
            style={{ paddingLeft: `${depth * 12 + 6}px` }}
            className={`group flex items-center h-[21px] pr-1.5 cursor-pointer text-[11px] ${
              isSel
                ? 'bg-spine-setup/35 text-white'
                : 'hover:bg-white/5 text-spine-text'
            }`}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(nodeId);
              }}
              className="w-3.5 h-3.5 flex items-center justify-center text-spine-muted mr-0.5"
            >
              {hasKids ? (
                isExp ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )
              ) : null}
            </button>
            <Bone
              className="w-3 h-3 mr-1.5 shrink-0"
              style={{ color: bone.color ? `#${bone.color.slice(0, 6)}` : '#9ec5fe' }}
            />
            <span className="truncate flex-1">{boneName}</span>
            {/* Spine Visibility & Lock dots */}
            <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  store.toggleNodeHidden(nodeId);
                }}
                title="顯示/隱藏"
                className="hover:text-white"
              >
                {isHidden ? (
                  <EyeOff className="w-2.5 h-2.5 text-spine-muted" />
                ) : (
                  <Eye className="w-2.5 h-2.5 text-spine-setup" />
                )}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  store.toggleNodeLocked(nodeId);
                }}
                title="鎖定/解鎖"
                className="hover:text-white"
              >
                {isLocked ? (
                  <Lock className="w-2.5 h-2.5 text-spine-animate" />
                ) : (
                  <Unlock className="w-2.5 h-2.5 text-spine-muted/50" />
                )}
              </button>
            </div>
          </div>
        )}

        {(isExp || search.trim()) && (
          <>
            {/* Nested Slots */}
            {slots.map((slot) => {
              const slotId = `slot:${slot.name}`;
              const slotExp = expanded.has(slotId);
              const slotSel = store.selection?.type === 'slot' && store.selection.name === slot.name;
              const atts = activeSkinObj?.attachments?.[slot.name] || {};
              const attEntries = Object.entries(atts);
              const slotHidden = store.hiddenNodes.has(slotId);

              return (
                <div key={slot.name}>
                  {matchesSearch(slot.name) && (
                    <div
                      onClick={() => store.setSelection({ type: 'slot', name: slot.name })}
                      style={{ paddingLeft: `${(depth + 1) * 12 + 6}px` }}
                      className={`group flex items-center h-[20px] pr-1.5 cursor-pointer text-[11px] ${
                        slotSel
                          ? 'bg-spine-setup/35 text-white'
                          : 'hover:bg-white/5 text-spine-muted'
                      }`}
                    >
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(slotId);
                        }}
                        className="w-3.5 h-3.5 flex items-center justify-center mr-0.5"
                      >
                        {attEntries.length > 0 ? (
                          slotExp ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )
                        ) : null}
                      </button>
                      <Layers className="w-3 h-3 mr-1.5 text-amber-400/80 shrink-0" />
                      <span className="truncate flex-1">{slot.name}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          store.toggleNodeHidden(slotId);
                        }}
                        className="opacity-60 group-hover:opacity-100"
                      >
                        {slotHidden ? (
                          <EyeOff className="w-2.5 h-2.5 text-spine-muted" />
                        ) : (
                          <Eye className="w-2.5 h-2.5 text-spine-green" />
                        )}
                      </button>
                    </div>
                  )}

                  {(slotExp || search.trim()) &&
                    attEntries.map(([attName, att]) => {
                      const attSel =
                        store.selection?.type === 'attachment' &&
                        store.selection.slot === slot.name &&
                        store.selection.name === attName;
                      const isActiveAtt = slot.attachment === attName;
                      const typeTag = att.type || 'region';

                      return (
                        <div
                          key={attName}
                          onClick={() =>
                            store.setSelection({
                              type: 'attachment',
                              skin: activeSkinObj.name,
                              slot: slot.name,
                              name: attName,
                            })
                          }
                          style={{ paddingLeft: `${(depth + 2) * 12 + 12}px` }}
                          className={`flex items-center h-[20px] pr-1.5 cursor-pointer text-[11px] ${
                            attSel
                              ? 'bg-spine-setup/35 text-white'
                              : 'hover:bg-white/5 text-spine-text/80'
                          }`}
                        >
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              store.updateSlot(slot.name, {
                                attachment: isActiveAtt ? undefined : attName,
                              });
                            }}
                            title="啟用/停用此附件"
                            className={`w-2.5 h-2.5 rounded-full mr-1.5 border shrink-0 ${
                              isActiveAtt
                                ? 'bg-spine-green border-green-300'
                                : 'border-spine-muted/60'
                            }`}
                          />
                          <span className="truncate flex-1">{attName}</span>
                          <span className="text-[9px] px-1 rounded-sm bg-black/30 text-spine-muted uppercase">
                            {typeTag === 'region' ? 'IMG' : typeTag.slice(0, 4)}
                          </span>
                        </div>
                      );
                    })}
                </div>
              );
            })}

            {/* Child Bones */}
            {children.map((childName) => renderBoneNode(childName, depth + 1))}
          </>
        )}
      </div>
    );
  };

  const handleNewItem = (kind: string) => {
    setShowNewMenu(false);
    const selBone =
      store.selection?.type === 'bone'
        ? store.selection.name
        : store.skeletonData.bones[0]?.name || 'root';
    const selSlot =
      store.selection?.type === 'slot'
        ? store.selection.name
        : store.selection?.type === 'attachment'
          ? store.selection.slot
          : store.skeletonData.slots[0]?.name;

    if (kind === 'bone') {
      store.addBone(selBone);
    } else if (kind === 'slot') {
      store.addSlot(selBone);
    } else if (
      ['region', 'mesh', 'path', 'boundingbox', 'clipping', 'point'].includes(kind)
    ) {
      if (selSlot) {
        store.addAttachment(selSlot, kind as AttachmentType);
      } else {
        store.addSlot(selBone);
      }
    } else if (kind === 'ik') {
      const target = store.skeletonData.bones[0]?.name || 'root';
      store.addIkConstraint([selBone], target);
    } else if (kind === 'transform') {
      const target = store.skeletonData.bones[0]?.name || 'root';
      store.addTransformConstraint([selBone], target);
    } else if (kind === 'pathConstraint') {
      const targetSlot = selSlot || store.skeletonData.slots[0]?.name || '';
      store.addPathConstraint([selBone], targetSlot);
    } else if (kind === 'physics') {
      store.addPhysicsConstraint(selBone);
    } else if (kind === 'event') {
      store.addEvent();
    } else if (kind === 'skin') {
      store.addSkin();
    } else if (kind === 'animation') {
      store.addAnimation();
    }
  };

  const handleDeleteSelected = () => {
    const sel = store.selection;
    if (!sel) return;
    if (sel.type === 'bone') store.deleteBone(sel.name);
    else if (sel.type === 'ik' || sel.type === 'transform' || sel.type === 'path' || sel.type === 'physics') {
      store.deleteConstraint(sel.type, sel.name);
    } else if (sel.type === 'skin') store.deleteSkin(sel.name);
    else if (sel.type === 'animation') store.deleteAnimation(sel.name);
  };

  const SectionHeader: React.FC<{ id: string; title: string; count?: number; icon: React.ReactNode }> = ({
    id,
    title,
    count,
    icon,
  }) => {
    const isExp = expanded.has(id);
    return (
      <div
        onClick={() => toggleExpand(id)}
        className="flex items-center h-[22px] px-1.5 bg-spine-header/60 hover:bg-spine-header border-y border-spine-border/60 cursor-pointer text-[11px] font-medium text-spine-text"
      >
        {isExp ? (
          <ChevronDown className="w-3 h-3 text-spine-muted mr-1" />
        ) : (
          <ChevronRight className="w-3 h-3 text-spine-muted mr-1" />
        )}
        <span className="mr-1.5">{icon}</span>
        <span className="flex-1">{title}</span>
        {count !== undefined && (
          <span className="text-[10px] text-spine-muted">{count}</span>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-spine-panel select-none">
      {/* Tree Header */}
      <div className="h-7 px-2 bg-spine-header border-b border-spine-border flex items-center justify-between gap-1 shrink-0">
        <span className="text-[11px] font-semibold text-white tracking-wide">Tree</span>
        <div className="flex items-center gap-1">
          <button
            onClick={expandAll}
            title="全部展開"
            className="px-1 text-[9px] bg-spine-control hover:bg-spine-controlHover border border-spine-border rounded-sm text-spine-muted hover:text-white"
          >
            +
          </button>
          <button
            onClick={collapseAll}
            title="全部摺疊"
            className="px-1 text-[9px] bg-spine-control hover:bg-spine-controlHover border border-spine-border rounded-sm text-spine-muted hover:text-white"
          >
            −
          </button>
          <div className="relative flex items-center">
            <Search className="w-3 h-3 text-spine-muted absolute left-1.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="spine-input pl-5 w-24 h-5 text-[10px]"
            />
          </div>
        </div>
      </div>

      {/* Tree Content */}
      <div className="flex-1 overflow-y-auto">
        {/* 1. Bones & Slots Hierarchy */}
        <SectionHeader
          id="root-bones"
          title="Bones"
          count={store.skeletonData.bones.length}
          icon={<Bone className="w-3 h-3 text-spine-setup" />}
        />
        {expanded.has('root-bones') && (
          <div className="py-0.5">
            {(boneChildren.get('__top__') || []).map((b) => renderBoneNode(b, 0))}
          </div>
        )}

        {/* 2. Draw Order */}
        <SectionHeader
          id="draw-order"
          title="Draw Order"
          count={store.skeletonData.slots.length}
          icon={<Layers className="w-3 h-3 text-amber-400" />}
        />
        {expanded.has('draw-order') && (
          <div className="py-0.5">
            {[...store.skeletonData.slots].reverse().map((slot) => {
              const sel = store.selection?.type === 'slot' && store.selection.name === slot.name;
              return (
                <div
                  key={slot.name}
                  onClick={() => store.setSelection({ type: 'slot', name: slot.name })}
                  className={`flex items-center h-[20px] pl-5 pr-1.5 text-[11px] cursor-pointer ${
                    sel ? 'bg-spine-setup/35 text-white' : 'hover:bg-white/5 text-spine-muted'
                  }`}
                >
                  <span className="truncate flex-1">{slot.name}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      store.reorderSlot(slot.name, 1);
                    }}
                    title="上移繪製層級 (移到前景)"
                    className="p-0.5 hover:text-white"
                  >
                    <ArrowUp className="w-2.5 h-2.5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      store.reorderSlot(slot.name, -1);
                    }}
                    title="下移繪製層級 (移到背景)"
                    className="p-0.5 hover:text-white"
                  >
                    <ArrowDown className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* 3. Constraints (IK, Transform, Path, Physics) */}
        <SectionHeader
          id="constraints"
          title="Constraints"
          count={
            (store.skeletonData.ik?.length || 0) +
            (store.skeletonData.transform?.length || 0) +
            (store.skeletonData.path?.length || 0) +
            (store.skeletonData.physics?.length || 0)
          }
          icon={<Link2 className="w-3 h-3 text-spine-yellow" />}
        />
        {expanded.has('constraints') && (
          <div className="py-0.5 pl-3">
            {/* IK */}
            {(store.skeletonData.ik || []).map((c) => (
              <div
                key={`ik:${c.name}`}
                onClick={() => store.setSelection({ type: 'ik', name: c.name })}
                className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                  store.selection?.type === 'ik' && store.selection.name === c.name
                    ? 'bg-spine-setup/35 text-white'
                    : 'hover:bg-white/5 text-spine-text'
                }`}
              >
                <span className="text-[9px] px-1 mr-1.5 rounded-sm bg-yellow-500/20 text-yellow-300">
                  IK
                </span>
                <span className="truncate">{c.name}</span>
              </div>
            ))}
            {/* Transform */}
            {(store.skeletonData.transform || []).map((c) => (
              <div
                key={`tr:${c.name}`}
                onClick={() => store.setSelection({ type: 'transform', name: c.name })}
                className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                  store.selection?.type === 'transform' && store.selection.name === c.name
                    ? 'bg-spine-setup/35 text-white'
                    : 'hover:bg-white/5 text-spine-text'
                }`}
              >
                <span className="text-[9px] px-1 mr-1.5 rounded-sm bg-cyan-500/20 text-cyan-300">
                  TR
                </span>
                <span className="truncate">{c.name}</span>
              </div>
            ))}
            {/* Path */}
            {(store.skeletonData.path || []).map((c) => (
              <div
                key={`pa:${c.name}`}
                onClick={() => store.setSelection({ type: 'path', name: c.name })}
                className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                  store.selection?.type === 'path' && store.selection.name === c.name
                    ? 'bg-spine-setup/35 text-white'
                    : 'hover:bg-white/5 text-spine-text'
                }`}
              >
                <span className="text-[9px] px-1 mr-1.5 rounded-sm bg-pink-500/20 text-pink-300">
                  PA
                </span>
                <span className="truncate">{c.name}</span>
              </div>
            ))}
            {/* Physics (Spine 4.2 Pro) */}
            {(store.skeletonData.physics || []).map((c) => (
              <div
                key={`ph:${c.name}`}
                onClick={() => store.setSelection({ type: 'physics', name: c.name })}
                className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                  store.selection?.type === 'physics' && store.selection.name === c.name
                    ? 'bg-spine-setup/35 text-white'
                    : 'hover:bg-white/5 text-spine-text'
                }`}
              >
                <span className="text-[9px] px-1 mr-1.5 rounded-sm bg-purple-500/20 text-purple-300">
                  PH
                </span>
                <span className="truncate">{c.name}</span>
              </div>
            ))}
          </div>
        )}

        {/* 4. Events */}
        <SectionHeader
          id="events"
          title="Events"
          count={Object.keys(store.skeletonData.events || {}).length}
          icon={<Flag className="w-3 h-3 text-rose-400" />}
        />
        {expanded.has('events') && (
          <div className="py-0.5 pl-4">
            {Object.keys(store.skeletonData.events || {}).map((evName) => (
              <div
                key={evName}
                onClick={() => store.setSelection({ type: 'event', name: evName })}
                className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                  store.selection?.type === 'event' && store.selection.name === evName
                    ? 'bg-spine-setup/35 text-white'
                    : 'hover:bg-white/5 text-spine-text'
                }`}
              >
                <Flag className="w-2.5 h-2.5 mr-1.5 text-rose-400" />
                <span className="truncate flex-1">{evName}</span>
                {store.mode === 'animate' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      store.keyEventAtCurrentTime(evName);
                    }}
                    className="text-[9px] px-1 bg-spine-key/20 text-spine-key rounded-sm hover:bg-spine-key/40"
                    title="在目前時間點插入事件關鍵幀"
                  >
                    Key
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 5. Skins */}
        <SectionHeader
          id="skins"
          title="Skins"
          count={store.skeletonData.skins.length}
          icon={<Shirt className="w-3 h-3 text-emerald-400" />}
        />
        {expanded.has('skins') && (
          <div className="py-0.5 pl-4">
            {store.skeletonData.skins.map((sk) => {
              const isAct = store.activeSkin === sk.name;
              return (
                <div
                  key={sk.name}
                  onClick={() => {
                    store.setActiveSkin(sk.name);
                    store.setSelection({ type: 'skin', name: sk.name });
                  }}
                  className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                    store.selection?.type === 'skin' && store.selection.name === sk.name
                      ? 'bg-spine-setup/35 text-white'
                      : 'hover:bg-white/5 text-spine-text'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full mr-1.5 ${
                      isAct ? 'bg-spine-green' : 'bg-spine-borderLight'
                    }`}
                  />
                  <span className="truncate flex-1">{sk.name}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* 6. Animations */}
        <SectionHeader
          id="animations"
          title="Animations"
          count={Object.keys(store.skeletonData.animations).length}
          icon={<Film className="w-3 h-3 text-spine-animate" />}
        />
        {expanded.has('animations') && (
          <div className="py-0.5 pl-4">
            {Object.keys(store.skeletonData.animations).map((animName) => {
              const isAct = store.activeAnimation === animName;
              return (
                <div
                  key={animName}
                  onClick={() => {
                    store.setActiveAnimation(animName);
                    store.setSelection({ type: 'animation', name: animName });
                  }}
                  onDoubleClick={() => {
                    setRenamingAnim(animName);
                    setRenameDraft(animName);
                  }}
                  className={`flex items-center h-[20px] px-2 text-[11px] cursor-pointer ${
                    isAct
                      ? 'bg-spine-animate/25 text-white font-medium'
                      : 'hover:bg-white/5 text-spine-text'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full mr-1.5 ${
                      isAct ? 'bg-spine-animate' : 'bg-spine-borderLight'
                    }`}
                  />
                  {renamingAnim === animName ? (
                    <input
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={() => {
                        if (renameDraft.trim() && renameDraft.trim() !== animName) {
                          store.renameAnimation(animName, renameDraft.trim());
                        }
                        setRenamingAnim(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (renameDraft.trim() && renameDraft.trim() !== animName) {
                            store.renameAnimation(animName, renameDraft.trim());
                          }
                          setRenamingAnim(null);
                        } else if (e.key === 'Escape') {
                          setRenamingAnim(null);
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="spine-input h-4 py-0 text-[10px] flex-1"
                    />
                  ) : (
                    <span className="truncate flex-1" title="雙擊重新命名動畫">
                      {animName}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 7. Images Folder */}
        <SectionHeader
          id="images"
          title="Images"
          count={asset?.parts.length || 0}
          icon={<Folder className="w-3 h-3 text-sky-400" />}
        />
        {expanded.has('images') && (
          <div className="py-1 px-2 space-y-0.5">
            {asset && (
              <div className="mb-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadImage}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImg}
                  className="w-full spine-btn flex items-center justify-center gap-1 py-1 text-[10px]"
                >
                  <Upload className="w-3 h-3" />
                  {uploadingImg ? '重打包 Atlas 中...' : '匯入 PNG 部件並重打包 Atlas'}
                </button>
              </div>
            )}
            {(asset?.parts || []).map((p) => (
              <div
                key={p.id}
                className="flex items-center h-[22px] px-1.5 rounded-sm hover:bg-white/5 text-[11px] text-spine-muted"
              >
                <ImageIcon className="w-3 h-3 mr-1.5 text-sky-400/80 shrink-0" />
                <span className="truncate flex-1">{p.name}.png</span>
                <span className="text-[9px] mr-1 opacity-60">
                  {p.width}×{p.height}
                </span>
                <button
                  onClick={() => {
                    const slotName =
                      store.selection?.type === 'slot'
                        ? store.selection.name
                        : store.skeletonData.slots[0]?.name;
                    if (slotName) store.addAttachment(slotName, 'region', p.name);
                  }}
                  title="附加到目前選取的 Slot"
                  className="text-[9px] px-1 bg-spine-control hover:bg-spine-controlHover rounded-sm text-white"
                >
                  +
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Spine Tree Action Bar */}
      <div className="relative h-7 px-1.5 bg-spine-header border-t border-spine-border flex items-center gap-1 shrink-0">
        <button
          onClick={() => setShowNewMenu((v) => !v)}
          className="spine-btn flex items-center gap-1"
        >
          <Plus className="w-3 h-3 text-spine-green" />
          New...
        </button>

        {store.selection?.type === 'animation' && (
          <button
            onClick={() => store.addAnimation(store.selection!.name)}
            className="spine-btn flex items-center gap-1"
            title="複製動畫"
          >
            <Copy className="w-3 h-3" />
          </button>
        )}
        {store.selection?.type === 'skin' && (
          <button
            onClick={() => store.addSkin(store.selection!.name)}
            className="spine-btn flex items-center gap-1"
            title="複製皮膚"
          >
            <Copy className="w-3 h-3" />
          </button>
        )}

        <button
          onClick={handleDeleteSelected}
          className="spine-btn ml-auto text-red-400 hover:text-red-300"
          title="刪除選取項目"
        >
          <Trash2 className="w-3 h-3" />
        </button>

        {/* New... Popover Menu */}
        {showNewMenu && (
          <div className="absolute bottom-8 left-1.5 w-48 bg-spine-panel border border-spine-borderLight shadow-2xl rounded-sm py-1 z-50 text-[11px]">
            {[
              { id: 'bone', label: 'Bone (骨骼)' },
              { id: 'slot', label: 'Slot (插槽)' },
              { id: '---1', label: '---' },
              { id: 'region', label: 'Region Attachment' },
              { id: 'mesh', label: 'Mesh Attachment (網格)' },
              { id: 'path', label: 'Path Attachment (路徑)' },
              { id: 'boundingbox', label: 'Bounding Box (碰撞箱)' },
              { id: 'clipping', label: 'Clipping Mask (遮罩)' },
              { id: 'point', label: 'Point Attachment (掛點)' },
              { id: '---2', label: '---' },
              { id: 'ik', label: 'IK Constraint (反向動力學)' },
              { id: 'transform', label: 'Transform Constraint (變換約束)' },
              { id: 'pathConstraint', label: 'Path Constraint (路徑約束)' },
              { id: 'physics', label: 'Physics Constraint (4.2 物理)' },
              { id: '---3', label: '---' },
              { id: 'event', label: 'Event (事件)' },
              { id: 'skin', label: 'Skin (皮膚)' },
              { id: 'animation', label: 'Animation (動畫)' },
            ].map((item) =>
              item.label === '---' ? (
                <div key={item.id} className="my-1 border-t border-spine-border" />
              ) : (
                <button
                  key={item.id}
                  onClick={() => handleNewItem(item.id)}
                  className="w-full text-left px-3 py-1 hover:bg-spine-setup/40 text-spine-text hover:text-white flex items-center gap-1.5"
                >
                  {item.id === 'physics' && <Sparkles className="w-3 h-3 text-purple-400" />}
                  {item.label}
                </button>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};
