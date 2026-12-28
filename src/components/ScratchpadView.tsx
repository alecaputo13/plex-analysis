import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Copy,
  Hand,
  HelpCircle,
  ImagePlus,
  Loader2,
  Maximize2,
  MousePointer2,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ScratchpadColor, ScratchpadItem } from '../types';
import {
  AuthUser,
  deleteScratchpadImage,
  loadScratchpadImages,
  loadUserScratchpad,
  saveScratchpadImage,
  saveUserScratchpad,
  ScratchpadImageRecord,
} from '../utils/firebase';

interface ScratchpadViewProps {
  user: AuthUser;
  notificationBell?: React.ReactNode;
}

const COLORS: { id: ScratchpadColor; label: string; dot: string }[] = [
  { id: 'default', label: 'Default', dot: 'var(--md-sys-color-outline)' },
  { id: 'amber', label: 'Amber', dot: '#f59e0b' },
  { id: 'blue', label: 'Blue', dot: '#3b82f6' },
  { id: 'emerald', label: 'Green', dot: '#10b981' },
  { id: 'rose', label: 'Rose', dot: '#f43f5e' },
  { id: 'violet', label: 'Violet', dot: '#8b5cf6' },
];

const FONT_SIZES = [13, 16, 20, 26];
const MAX_HISTORY = 40;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function compressImageFile(
  file: Blob
): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });

    const attempts: [number, number][] = [
      [1400, 0.82],
      [1100, 0.72],
      [850, 0.62],
      [640, 0.55],
    ];

    for (const [maxDim, quality] of attempts) {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');
      ctx.drawImage(img, 0, 0, w, h);

      let dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      if (dataUrl.length <= 780_000) {
        return { dataUrl, width: w, height: h };
      }
    }

    throw new Error('Image is too large even after compression.');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export const ScratchpadView: React.FC<ScratchpadViewProps> = ({ user, notificationBell }) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [items, setItems] = useState<ScratchpadItem[]>([]);
  const [images, setImages] = useState<Record<string, ScratchpadImageRecord>>({});
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'uploading' | 'error'>('saved');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tool, setTool] = useState<'select' | 'pan'>('select');
  const [spacePressed, setSpacePressed] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // Camera transform: world -> screen: sx = wx * zoom + pan.x
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  // History for undo / redo
  const [past, setPast] = useState<ScratchpadItem[][]>([]);
  const [future, setFuture] = useState<ScratchpadItem[][]>([]);

  // Marquee box in screen coords relative to canvas
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  // Refs for live event handlers without stale closures
  const itemsRef = useRef<ScratchpadItem[]>(items);
  itemsRef.current = items;
  const selectedIdsRef = useRef<Set<string>>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const editingIdRef = useRef<string | null>(editingId);
  editingIdRef.current = editingId;
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const lastPointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const hydratedRef = useRef(false);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Interaction state ref (drag / pan / marquee / resize)
  const interactionRef = useRef<
    | null
    | {
        kind: 'pan';
        startClientX: number;
        startClientY: number;
        origPanX: number;
        origPanY: number;
      }
    | {
        kind: 'canvas-down';
        startClientX: number;
        startClientY: number;
        startLocalX: number;
        startLocalY: number;
        additive: boolean;
        baseSelection: Set<string>;
        draggingMarquee: boolean;
      }
    | {
        kind: 'drag-items';
        startClientX: number;
        startClientY: number;
        origPositions: Map<string, { x: number; y: number }>;
        snapshotBefore: ScratchpadItem[];
        moved: boolean;
      }
    | {
        kind: 'resize-item';
        id: string;
        startClientX: number;
        origWidth: number;
        origHeight?: number;
        aspect?: number;
        snapshotBefore: ScratchpadItem[];
        moved: boolean;
      }
  >(null);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Load user's private scratchpad + images on mount / user change
  useEffect(() => {
    let active = true;
    hydratedRef.current = false;
    dirtyRef.current = false;
    setLoading(true);
    setSelectedIds(new Set());
    setEditingId(null);
    setPast([]);
    setFuture([]);

    Promise.all([loadUserScratchpad(user.uid), loadScratchpadImages(user.uid)])
      .then(([loadedItems, loadedImages]) => {
        if (!active) return;
        setItems(loadedItems);
        setImages(loadedImages);
        hydratedRef.current = true;
        setSaveState('saved');
      })
      .catch(() => {
        if (!active) return;
        hydratedRef.current = true;
        setSaveState('error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (dirtyRef.current && hydratedRef.current) {
        saveUserScratchpad(user.uid, itemsRef.current).catch(() => {});
      }
    };
  }, [user.uid]);

  // Debounced autosave whenever items change after hydration
  useEffect(() => {
    if (!hydratedRef.current) return;
    dirtyRef.current = true;
    setSaveState('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      dirtyRef.current = false;
      saveUserScratchpad(user.uid, itemsRef.current)
        .then(() => setSaveState('saved'))
        .catch(() => setSaveState('error'));
    }, 850);
  }, [items, user.uid]);

  // Auto-focus & auto-grow textarea when editing a text item
  useEffect(() => {
    if (!editingId) return;
    const ta = editTextareaRef.current;
    if (ta) {
      ta.focus();
      const len = ta.value.length;
      ta.setSelectionRange(len, len);
      ta.style.height = 'auto';
      ta.style.height = `${ta.scrollHeight}px`;
    }
  }, [editingId]);

  const commitItems = useCallback((next: ScratchpadItem[], recordHistory = true) => {
    if (recordHistory) {
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), itemsRef.current]);
      setFuture([]);
    }
    setItems(next);
  }, []);

  const getMaxZ = useCallback((list: ScratchpadItem[]) => {
    return list.reduce((m, it) => Math.max(m, it.zIndex || 0), 0);
  }, []);

  const clientToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 100, y: 100 };
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    return {
      x: (lx - panRef.current.x) / zoomRef.current,
      y: (ly - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const getViewportCenterWorld = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 240, y: 180 };
    return {
      x: (rect.width / 2 - panRef.current.x) / zoomRef.current,
      y: (rect.height / 2 - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const finishEditing = useCallback((idToFinish: string | null) => {
    if (!idToFinish) return;
    const target = itemsRef.current.find((it) => it.id === idToFinish);
    if (target && target.type === 'text' && !(target.text || '').trim()) {
      setItems((prev) => prev.filter((it) => it.id !== idToFinish));
      setSelectedIds((prev) => {
        if (!prev.has(idToFinish)) return prev;
        const next = new Set(prev);
        next.delete(idToFinish);
        return next;
      });
    }
    setEditingId(null);
  }, []);

  const createTextAt = useCallback(
    (wx: number, wy: number, initialText = '', startEditing = true) => {
      const id = makeId('txt');
      const nextZ = getMaxZ(itemsRef.current) + 1;
      const newItem: ScratchpadItem = {
        id,
        type: 'text',
        x: Math.round(wx - 12),
        y: Math.round(wy - 14),
        width: initialText.length > 60 ? 340 : 240,
        text: initialText,
        color: 'default',
        fontSize: 15,
        zIndex: nextZ,
      };
      commitItems([...itemsRef.current, newItem], true);
      setSelectedIds(new Set([id]));
      if (startEditing) {
        setEditingId(id);
      }
    },
    [commitItems, getMaxZ]
  );

  const insertImageBlob = useCallback(
    async (blob: Blob, atWorld?: { x: number; y: number }) => {
      setSaveState('uploading');
      try {
        const { dataUrl, width, height } = await compressImageFile(blob);
        const imageId = makeId('img');
        const id = makeId('node');
        const displayW = Math.min(440, Math.max(160, width));
        const displayH = Math.round((displayW / width) * height);
        const pos = atWorld || lastPointerWorldRef.current || getViewportCenterWorld();
        const nextZ = getMaxZ(itemsRef.current) + 1;

        setImages((prev) => ({ ...prev, [imageId]: { dataUrl, width, height } }));
        await saveScratchpadImage(user.uid, imageId, dataUrl, width, height);

        const newItem: ScratchpadItem = {
          id,
          type: 'image',
          x: Math.round(pos.x - displayW / 2),
          y: Math.round(pos.y - displayH / 2),
          width: displayW,
          height: displayH,
          imageId,
          naturalWidth: width,
          naturalHeight: height,
          zIndex: nextZ,
        };
        commitItems([...itemsRef.current, newItem], true);
        setSelectedIds(new Set([id]));
        setEditingId(null);
      } catch (err) {
        setSaveState('error');
        flashNotice(err instanceof Error ? err.message : 'Failed to paste image');
      }
    },
    [commitItems, flashNotice, getMaxZ, getViewportCenterWorld, user.uid]
  );

  const deleteSelected = useCallback(() => {
    const sel = selectedIdsRef.current;
    if (sel.size === 0) return;
    const removed = itemsRef.current.filter((it) => sel.has(it.id));
    const remaining = itemsRef.current.filter((it) => !sel.has(it.id));
    commitItems(remaining, true);
    setSelectedIds(new Set());
    setEditingId(null);

    // Clean up orphaned Firestore image docs not referenced by remaining items
    const stillUsedImages = new Set(remaining.map((it) => it.imageId).filter(Boolean));
    for (const r of removed) {
      if (r.imageId && !stillUsedImages.has(r.imageId)) {
        deleteScratchpadImage(user.uid, r.imageId);
      }
    }
  }, [commitItems, user.uid]);

  const duplicateSelected = useCallback(() => {
    const sel = selectedIdsRef.current;
    if (sel.size === 0) return;
    let nextZ = getMaxZ(itemsRef.current);
    const clones: ScratchpadItem[] = [];
    const newSel = new Set<string>();
    for (const it of itemsRef.current) {
      if (!sel.has(it.id)) continue;
      nextZ += 1;
      const newId = makeId(it.type === 'image' ? 'node' : 'txt');
      clones.push({
        ...it,
        id: newId,
        x: it.x + 26,
        y: it.y + 26,
        zIndex: nextZ,
      });
      newSel.add(newId);
    }
    commitItems([...itemsRef.current, ...clones], true);
    setSelectedIds(newSel);
    setEditingId(null);
  }, [commitItems, getMaxZ]);

  const undo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [itemsRef.current, ...f.slice(0, MAX_HISTORY - 1)]);
      setItems(last);
      setSelectedIds(new Set());
      setEditingId(null);
      return prev.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), itemsRef.current]);
      setItems(next);
      setSelectedIds(new Set());
      setEditingId(null);
      return prev.slice(1);
    });
  }, []);

  const bringToFront = useCallback(() => {
    const sel = selectedIdsRef.current;
    if (sel.size === 0) return;
    let nextZ = getMaxZ(itemsRef.current);
    const next = itemsRef.current.map((it) => (sel.has(it.id) ? { ...it, zIndex: ++nextZ } : it));
    commitItems(next, true);
  }, [commitItems, getMaxZ]);

  const sendToBack = useCallback(() => {
    const sel = selectedIdsRef.current;
    if (sel.size === 0) return;
    const minZ = itemsRef.current.reduce((m, it) => Math.min(m, it.zIndex || 0), 0);
    let z = minZ - sel.size;
    const next = itemsRef.current.map((it) => (sel.has(it.id) ? { ...it, zIndex: z++ } : it));
    commitItems(next, true);
  }, [commitItems]);

  const updateSelectedTextStyle = useCallback(
    (patch: Partial<Pick<ScratchpadItem, 'color' | 'fontSize'>>) => {
      const sel = selectedIdsRef.current;
      if (sel.size === 0) return;
      const next = itemsRef.current.map((it) =>
        sel.has(it.id) && it.type === 'text' ? { ...it, ...patch } : it
      );
      commitItems(next, true);
    },
    [commitItems]
  );

  const clearBoard = useCallback(() => {
    const oldImages = new Set(itemsRef.current.map((it) => it.imageId).filter(Boolean) as string[]);
    commitItems([], true);
    setSelectedIds(new Set());
    setEditingId(null);
    setConfirmClear(false);
    for (const imgId of oldImages) {
      deleteScratchpadImage(user.uid, imgId);
    }
  }, [commitItems, user.uid]);

  const zoomBy = useCallback((factor: number, anchorClientX?: number, anchorClientY?: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const prevZ = zoomRef.current;
    const nextZ = Math.min(2, Math.max(0.35, Number((prevZ * factor).toFixed(3))));
    if (nextZ === prevZ) return;
    if (rect) {
      const cx = anchorClientX !== undefined ? anchorClientX - rect.left : rect.width / 2;
      const cy = anchorClientY !== undefined ? anchorClientY - rect.top : rect.height / 2;
      const wx = (cx - panRef.current.x) / prevZ;
      const wy = (cy - panRef.current.y) / prevZ;
      setPan({ x: cx - wx * nextZ, y: cy - wy * nextZ });
    }
    setZoom(nextZ);
  }, []);

  const resetView = useCallback(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, []);

  // Global keyboard shortcuts & paste handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable);

      if (e.code === 'Space' && !isTyping) {
        setSpacePressed(true);
        e.preventDefault();
        return;
      }

      if (e.key === 'Escape') {
        if (editingIdRef.current) {
          finishEditing(editingIdRef.current);
        } else {
          setSelectedIds(new Set());
          setConfirmClear(false);
          setShowHelp(false);
        }
        return;
      }

      if (isTyping) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(new Set(itemsRef.current.map((it) => it.id)));
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIdsRef.current.size > 0) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        if (selectedIdsRef.current.size > 0) {
          e.preventDefault();
          const step = e.shiftKey ? 12 : 2;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          const sel = selectedIdsRef.current;
          commitItems(
            itemsRef.current.map((it) => (sel.has(it.id) ? { ...it, x: it.x + dx, y: it.y + dy } : it)),
            true
          );
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable);

      const dt = e.clipboardData;
      if (!dt) return;

      // Check for image first (even if a textarea is focused, pasting an image drops it on the board)
      for (const item of Array.from(dt.items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            if (editingIdRef.current) finishEditing(editingIdRef.current);
            insertImageBlob(blob);
            return;
          }
        }
      }

      if (isTyping) return;
      const text = dt.getData('text/plain');
      if (text && text.trim()) {
        e.preventDefault();
        const pos = lastPointerWorldRef.current || getViewportCenterWorld();
        createTextAt(pos.x, pos.y, text.trim(), false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', onPaste);
    };
  }, [
    commitItems,
    createTextAt,
    deleteSelected,
    duplicateSelected,
    finishEditing,
    getViewportCenterWorld,
    insertImageBlob,
    redo,
    undo,
  ]);

  // Pointer move / up handlers for pan, marquee, item drag, resize
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        lastPointerWorldRef.current = {
          x: (e.clientX - rect.left - panRef.current.x) / zoomRef.current,
          y: (e.clientY - rect.top - panRef.current.y) / zoomRef.current,
        };
      }

      const act = interactionRef.current;
      if (!act) return;

      if (act.kind === 'pan') {
        setPan({
          x: act.origPanX + (e.clientX - act.startClientX),
          y: act.origPanY + (e.clientY - act.startClientY),
        });
        return;
      }

      if (act.kind === 'canvas-down') {
        const dist = Math.hypot(e.clientX - act.startClientX, e.clientY - act.startClientY);
        if (dist >= 5) {
          act.draggingMarquee = true;
        }
        if (act.draggingMarquee && rect) {
          const curLocalX = e.clientX - rect.left;
          const curLocalY = e.clientY - rect.top;
          setMarquee({ x1: act.startLocalX, y1: act.startLocalY, x2: curLocalX, y2: curLocalY });

          const minX = (Math.min(act.startLocalX, curLocalX) - panRef.current.x) / zoomRef.current;
          const maxX = (Math.max(act.startLocalX, curLocalX) - panRef.current.x) / zoomRef.current;
          const minY = (Math.min(act.startLocalY, curLocalY) - panRef.current.y) / zoomRef.current;
          const maxY = (Math.max(act.startLocalY, curLocalY) - panRef.current.y) / zoomRef.current;

          const nextSel = act.additive ? new Set(act.baseSelection) : new Set<string>();
          for (const it of itemsRef.current) {
            const ih = it.height || 48;
            const overlaps = it.x <= maxX && it.x + it.width >= minX && it.y <= maxY && it.y + ih >= minY;
            if (overlaps) nextSel.add(it.id);
          }
          setSelectedIds(nextSel);
        }
        return;
      }

      if (act.kind === 'drag-items') {
        const dx = (e.clientX - act.startClientX) / zoomRef.current;
        const dy = (e.clientY - act.startClientY) / zoomRef.current;
        if (!act.moved && Math.hypot(e.clientX - act.startClientX, e.clientY - act.startClientY) < 3) return;
        act.moved = true;
        setItems((prev) =>
          prev.map((it) => {
            const orig = act.origPositions.get(it.id);
            if (!orig) return it;
            return { ...it, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) };
          })
        );
        return;
      }

      if (act.kind === 'resize-item') {
        const dx = (e.clientX - act.startClientX) / zoomRef.current;
        const nextW = Math.max(110, Math.min(1200, Math.round(act.origWidth + dx)));
        act.moved = true;
        setItems((prev) =>
          prev.map((it) => {
            if (it.id !== act.id) return it;
            if (it.type === 'image' && act.aspect) {
              return { ...it, width: nextW, height: Math.max(60, Math.round(nextW / act.aspect)) };
            }
            return { ...it, width: nextW };
          })
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const act = interactionRef.current;
      interactionRef.current = null;
      if (!act) return;

      if (act.kind === 'canvas-down') {
        setMarquee(null);
        if (!act.draggingMarquee) {
          // Click on empty canvas: if we were editing or had items selected, clear first; otherwise click-to-type!
          if (editingIdRef.current) {
            finishEditing(editingIdRef.current);
          } else if (selectedIdsRef.current.size > 0 && !act.additive) {
            setSelectedIds(new Set());
          } else {
            const w = clientToWorld(e.clientX, e.clientY);
            createTextAt(w.x, w.y, '', true);
          }
        }
        return;
      }

      if ((act.kind === 'drag-items' || act.kind === 'resize-item') && act.moved) {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), act.snapshotBefore]);
        setFuture([]);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [clientToWorld, createTextAt, finishEditing]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 1 || tool === 'pan' || spacePressed) {
      e.preventDefault();
      interactionRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
      };
      return;
    }
    if (e.button !== 0) return;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    interactionRef.current = {
      kind: 'canvas-down',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLocalX: e.clientX - rect.left,
      startLocalY: e.clientY - rect.top,
      additive,
      baseSelection: new Set(selectedIdsRef.current),
      draggingMarquee: false,
    };
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      zoomBy(factor, e.clientX, e.clientY);
    } else {
      // Smooth trackpad / wheel panning
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  const handleItemPointerDown = (e: React.PointerEvent, item: ScratchpadItem) => {
    if (e.button === 1 || tool === 'pan' || spacePressed) return;
    e.stopPropagation();

    if (editingId === item.id) return;
    if (editingId && editingId !== item.id) {
      finishEditing(editingId);
    }

    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    let nextSel = new Set(selectedIdsRef.current);
    if (additive) {
      if (nextSel.has(item.id)) {
        nextSel.delete(item.id);
        setSelectedIds(nextSel);
        return;
      } else {
        nextSel.add(item.id);
      }
    } else if (!nextSel.has(item.id)) {
      nextSel = new Set([item.id]);
    }
    setSelectedIds(nextSel);

    const origPositions = new Map<string, { x: number; y: number }>();
    for (const it of itemsRef.current) {
      if (nextSel.has(it.id)) {
        origPositions.set(it.id, { x: it.x, y: it.y });
      }
    }
    interactionRef.current = {
      kind: 'drag-items',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPositions,
      snapshotBefore: itemsRef.current,
      moved: false,
    };
  };

  const handleResizePointerDown = (e: React.PointerEvent, item: ScratchpadItem) => {
    e.stopPropagation();
    e.preventDefault();
    const aspect =
      item.type === 'image' && item.naturalWidth && item.naturalHeight
        ? item.naturalWidth / item.naturalHeight
        : item.type === 'image' && item.height
          ? item.width / item.height
          : undefined;
    interactionRef.current = {
      kind: 'resize-item',
      id: item.id,
      startClientX: e.clientX,
      origWidth: item.width,
      origHeight: item.height,
      aspect,
      snapshotBefore: itemsRef.current,
      moved: false,
    };
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    const base = clientToWorld(e.clientX, e.clientY);
    files.forEach((f, idx) => {
      insertImageBlob(f, { x: base.x + idx * 28, y: base.y + idx * 28 });
    });
  };

  const selectedItems = useMemo(
    () => items.filter((it) => selectedIds.has(it.id)),
    [items, selectedIds]
  );
  const selectedTextItems = useMemo(
    () => selectedItems.filter((it) => it.type === 'text'),
    [selectedItems]
  );
  const activeColor = selectedTextItems.length > 0 ? selectedTextItems[0].color || 'default' : 'default';
  const activeFontSize = selectedTextItems.length > 0 ? selectedTextItems[0].fontSize || 15 : 15;

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0)),
    [items]
  );

  const gridSize = 24 * zoom;

  return (
    <div className="scratchpad-view">
      {/* Top Header Bar */}
      <header className="m3-page-header" style={{ marginBottom: 0 }}>
        <div className="m3-page-title-group">
          <h1 className="m3-page-title">Scratchpad</h1>
          <span className="m3-page-subtitle">
            Private whiteboard · Only visible to you · Click anywhere to type or Ctrl+V to paste text &amp; images
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {statusNotice && <span className="wb-status-pill error">{statusNotice}</span>}
          <span className={`wb-status-pill ${saveState}`}>
            {saveState === 'saving' || saveState === 'uploading' ? (
              <>
                <Loader2 size={12} className="spin" />
                {saveState === 'uploading' ? 'Uploading image…' : 'Saving…'}
              </>
            ) : saveState === 'error' ? (
              'Sync error'
            ) : (
              <>
                <Check size={12} />
                Saved
              </>
            )}
          </span>
          {notificationBell}
        </div>
      </header>

      {/* Whiteboard Canvas Card */}
      <div className="wb-shell">
        {/* Floating Top Toolbar */}
        <div className="wb-toolbar">
          <div className="wb-tool-group">
            <button
              type="button"
              className={`wb-tool-btn ${tool === 'select' && !spacePressed ? 'active' : ''}`}
              title="Select & Click to Type (V)"
              onClick={() => setTool('select')}
            >
              <MousePointer2 size={15} />
            </button>
            <button
              type="button"
              className={`wb-tool-btn ${tool === 'pan' || spacePressed ? 'active' : ''}`}
              title="Pan Canvas (hold Space + drag)"
              onClick={() => setTool('pan')}
            >
              <Hand size={15} />
            </button>
            <button
              type="button"
              className="wb-tool-btn"
              title="Add Image (or Ctrl+V / drag-and-drop)"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={15} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                const center = getViewportCenterWorld();
                files.forEach((f, idx) =>
                  insertImageBlob(f, { x: center.x + idx * 28, y: center.y + idx * 28 })
                );
                e.target.value = '';
              }}
            />
          </div>

          <span className="wb-tool-sep" />

          <div className="wb-tool-group">
            <button
              type="button"
              className="wb-tool-btn"
              title="Undo (Ctrl+Z)"
              disabled={past.length === 0}
              onClick={undo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="wb-tool-btn"
              title="Redo (Ctrl+Y)"
              disabled={future.length === 0}
              onClick={redo}
            >
              <Redo2 size={15} />
            </button>
          </div>

          {selectedIds.size > 0 && (
            <>
              <span className="wb-tool-sep" />
              <div className="wb-tool-group">
                <button
                  type="button"
                  className="wb-tool-btn"
                  title="Duplicate (Ctrl+D)"
                  onClick={duplicateSelected}
                >
                  <Copy size={15} />
                </button>
                <button
                  type="button"
                  className="wb-tool-btn"
                  title="Bring to Front"
                  onClick={bringToFront}
                >
                  <ArrowUpToLine size={15} />
                </button>
                <button
                  type="button"
                  className="wb-tool-btn"
                  title="Send to Back"
                  onClick={sendToBack}
                >
                  <ArrowDownToLine size={15} />
                </button>
                <button
                  type="button"
                  className="wb-tool-btn danger"
                  title="Delete Selected (Del)"
                  onClick={deleteSelected}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </>
          )}

          {selectedTextItems.length > 0 && (
            <>
              <span className="wb-tool-sep" />
              <div className="wb-tool-group" title="Note color">
                {COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`wb-color-btn ${activeColor === c.id ? 'active' : ''}`}
                    title={c.label}
                    onClick={() => updateSelectedTextStyle({ color: c.id })}
                  >
                    <span className="wb-color-dot" style={{ background: c.dot }} />
                  </button>
                ))}
              </div>
              <span className="wb-tool-sep" />
              <div className="wb-tool-group" title="Font size">
                {FONT_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={`wb-size-btn ${activeFontSize === sz ? 'active' : ''}`}
                    onClick={() => updateSelectedTextStyle({ fontSize: sz })}
                  >
                    {sz === 13 ? 'S' : sz === 16 ? 'M' : sz === 20 ? 'L' : 'XL'}
                  </button>
                ))}
              </div>
            </>
          )}

          <span className="wb-tool-sep" />

          <div className="wb-tool-group">
            <button type="button" className="wb-tool-btn" title="Zoom out" onClick={() => zoomBy(1 / 1.15)}>
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="wb-zoom-label"
              title="Reset zoom & position"
              onClick={resetView}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" className="wb-tool-btn" title="Zoom in" onClick={() => zoomBy(1.15)}>
              <ZoomIn size={15} />
            </button>
            <button type="button" className="wb-tool-btn" title="Reset view" onClick={resetView}>
              <Maximize2 size={14} />
            </button>
          </div>

          <span className="wb-tool-sep" />

          <div className="wb-tool-group">
            {items.length > 0 &&
              (confirmClear ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" className="wb-confirm-btn danger" onClick={clearBoard}>
                    Clear all?
                  </button>
                  <button type="button" className="wb-confirm-btn" onClick={() => setConfirmClear(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="wb-tool-btn danger"
                  title="Clear whiteboard"
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={15} />
                </button>
              ))}
            <button
              type="button"
              className={`wb-tool-btn ${showHelp ? 'active' : ''}`}
              title="Keyboard shortcuts"
              onClick={() => setShowHelp((v) => !v)}
            >
              <HelpCircle size={15} />
            </button>
          </div>
        </div>

        {/* Shortcuts Help Popover */}
        {showHelp && (
          <div className="wb-help-card">
            <div className="wb-help-title">Whiteboard Shortcuts</div>
            <div className="wb-help-row"><span>Click anywhere</span><kbd>Start typing</kbd></div>
            <div className="wb-help-row"><span>Double-click note</span><kbd>Edit text</kbd></div>
            <div className="wb-help-row"><span>Paste text or image</span><kbd>Ctrl + V</kbd></div>
            <div className="wb-help-row"><span>Multi-select items</span><kbd>Ctrl + Click</kbd></div>
            <div className="wb-help-row"><span>Box select</span><kbd>Drag empty area</kbd></div>
            <div className="wb-help-row"><span>Select all</span><kbd>Ctrl + A</kbd></div>
            <div className="wb-help-row"><span>Duplicate</span><kbd>Ctrl + D</kbd></div>
            <div className="wb-help-row"><span>Delete selected</span><kbd>Del / Backspace</kbd></div>
            <div className="wb-help-row"><span>Undo / Redo</span><kbd>Ctrl + Z / Y</kbd></div>
            <div className="wb-help-row"><span>Pan / Zoom</span><kbd>Space+Drag / Ctrl+Wheel</kbd></div>
          </div>
        )}

        {/* Interactive Infinite Canvas */}
        <div
          ref={canvasRef}
          className={`wb-canvas ${tool === 'pan' || spacePressed ? 'panning' : ''}`}
          style={{
            backgroundSize: `${gridSize}px ${gridSize}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
          onPointerDown={handleCanvasPointerDown}
          onWheel={handleCanvasWheel}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
          {loading ? (
            <div className="wb-empty-hint">
              <Loader2 size={18} className="spin" />
              <span>Loading your private whiteboard…</span>
            </div>
          ) : items.length === 0 ? (
            <div className="wb-empty-hint">
              <span>Click anywhere to start typing, or press Ctrl+V to paste text or an image.</span>
            </div>
          ) : null}

          <div
            className="wb-world"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {sortedItems.map((item) => {
              const isSelected = selectedIds.has(item.id);
              const isEditing = editingId === item.id;

              if (item.type === 'image') {
                const imgRec = item.imageId ? images[item.imageId] : undefined;
                return (
                  <div
                    key={item.id}
                    className={`wb-item wb-item-image ${isSelected ? 'selected' : ''}`}
                    style={{
                      left: item.x,
                      top: item.y,
                      width: item.width,
                      height: item.height,
                      zIndex: item.zIndex,
                    }}
                    onPointerDown={(e) => handleItemPointerDown(e, item)}
                  >
                    {imgRec ? (
                      <img src={imgRec.dataUrl} alt="Pasted whiteboard image" draggable={false} />
                    ) : (
                      <div className="wb-img-placeholder">Image unavailable</div>
                    )}
                    {isSelected && (
                      <div
                        className="wb-resize-handle"
                        onPointerDown={(e) => handleResizePointerDown(e, item)}
                      />
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className={`wb-item wb-item-text color-${item.color || 'default'} ${isSelected ? 'selected' : ''} ${isEditing ? 'editing' : ''}`}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    fontSize: item.fontSize || 15,
                    zIndex: item.zIndex,
                  }}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedIds(new Set([item.id]));
                    setEditingId(item.id);
                  }}
                >
                  {isEditing ? (
                    <textarea
                      ref={editTextareaRef}
                      className="wb-textarea"
                      value={item.text || ''}
                      placeholder="Type something…"
                      rows={1}
                      style={{ fontSize: item.fontSize || 15 }}
                      onChange={(e) => {
                        const val = e.target.value;
                        e.target.style.height = 'auto';
                        e.target.style.height = `${e.target.scrollHeight}px`;
                        setItems((prev) =>
                          prev.map((it) => (it.id === item.id ? { ...it, text: val } : it))
                        );
                      }}
                      onBlur={() => finishEditing(item.id)}
                      onPointerDown={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <div className="wb-text-display">{item.text || ''}</div>
                  )}
                  {isSelected && !isEditing && (
                    <div
                      className="wb-resize-handle"
                      onPointerDown={(e) => handleResizePointerDown(e, item)}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {marquee && (
            <div
              className="wb-marquee"
              style={{
                left: Math.min(marquee.x1, marquee.x2),
                top: Math.min(marquee.y1, marquee.y2),
                width: Math.abs(marquee.x2 - marquee.x1),
                height: Math.abs(marquee.y2 - marquee.y1),
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
