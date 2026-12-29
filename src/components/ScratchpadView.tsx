import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Film,
  Hand,
  HelpCircle,
  Loader2,
  LocateFixed,
  MousePointer2,
  Redo2,
  Trash2,
  Tv,
  Undo2,
} from 'lucide-react';
import { MovieRow, ScratchpadColor, ScratchpadItem, TvShowRow } from '../types';
import {
  AuthUser,
  deleteScratchpadImage,
  loadScratchpadImages,
  loadUserScratchpad,
  saveScratchpadImage,
  saveUserScratchpad,
  ScratchpadImageRecord,
} from '../utils/firebase';
import { useIsMobile } from '../utils/useIsMobile';

interface ScratchpadViewProps {
  user: AuthUser;
  movies: MovieRow[];
  tvShows: TvShowRow[];
  onOpenMovie: (movie: MovieRow) => void;
  onOpenShow: (show: TvShowRow) => void;
  notificationBell?: React.ReactNode;
}

interface MediaTagSuggestion {
  kind: 'movie' | 'tv';
  id: number;
  title: string;
  year: number | null;
}

const MEDIA_TAG_RE = /#\[([^\]]+)\]\((tv|movie):(\d+)\)/g;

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

async function dataUrlToPngBlob(dataUrl: string): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = dataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1;
  canvas.height = img.naturalHeight || 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG'));
    }, 'image/png');
  });
}

export const ScratchpadView: React.FC<ScratchpadViewProps> = ({
  user,
  movies,
  tvShows,
  onOpenMovie,
  onOpenShow,
  notificationBell,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const isMobile = useIsMobile();
  const readOnly = isMobile;

  const [items, setItems] = useState<ScratchpadItem[]>([]);
  const [images, setImages] = useState<Record<string, ScratchpadImageRecord>>({});
  const [loading, setLoading] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tagQuery, setTagQuery] = useState<{ start: number; end: number; query: string } | null>(null);
  const [tagIdx, setTagIdx] = useState(0);
  const [tool, setTool] = useState<'select' | 'pan'>('select');
  const [spacePressed, setSpacePressed] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const helpWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showHelp) return;
    const onDocDown = (e: MouseEvent) => {
      if (helpWrapRef.current && !helpWrapRef.current.contains(e.target as Node)) {
        setShowHelp(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [showHelp]);

  // Camera pan & zoom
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
  const imagesRef = useRef<Record<string, ScratchpadImageRecord>>(images);
  imagesRef.current = images;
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
        startClientY: number;
        origWidth: number;
        origHeight: number;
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
      })
      .catch(() => {
        if (!active) return;
        hydratedRef.current = true;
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
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      dirtyRef.current = false;
      saveUserScratchpad(user.uid, itemsRef.current).catch(() => {});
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
    setTagQuery(null);
  }, []);

  const movieById = useMemo(() => {
    const map = new Map<number, MovieRow>();
    for (const m of movies) map.set(m.metadata_id, m);
    return map;
  }, [movies]);

  const showById = useMemo(() => {
    const map = new Map<number, TvShowRow>();
    for (const s of tvShows) map.set(s.metadata_id, s);
    return map;
  }, [tvShows]);

  const tagSuggestions = useMemo<MediaTagSuggestion[]>(() => {
    if (!tagQuery) return [];
    const q = tagQuery.query.trim().toLowerCase();
    const starts: MediaTagSuggestion[] = [];
    const contains: MediaTagSuggestion[] = [];

    for (const s of tvShows) {
      const t = (s.title || '').toLowerCase();
      const o = (s.original_title || '').toLowerCase();
      if (!q || t.startsWith(q) || o.startsWith(q)) {
        starts.push({ kind: 'tv', id: s.metadata_id, title: s.title, year: s.year });
      } else if (t.includes(q) || o.includes(q)) {
        contains.push({ kind: 'tv', id: s.metadata_id, title: s.title, year: s.year });
      }
      if (starts.length >= 12) break;
    }

    for (const m of movies) {
      const t = (m.title || '').toLowerCase();
      const o = (m.original_title || '').toLowerCase();
      if (!q || t.startsWith(q) || o.startsWith(q)) {
        starts.push({ kind: 'movie', id: m.metadata_id, title: m.title, year: m.year });
      } else if (t.includes(q) || o.includes(q)) {
        contains.push({ kind: 'movie', id: m.metadata_id, title: m.title, year: m.year });
      }
      if (starts.length >= 24) break;
    }

    return [...starts, ...contains].slice(0, 8);
  }, [tagQuery, tvShows, movies]);

  const detectTagQuery = useCallback((value: string, cursorPos: number | null) => {
    const pos = cursorPos ?? value.length;
    const before = value.slice(0, pos);
    const match = before.match(/(?:^|\s)#([^\s#[\]()]*)$/);
    if (!match) {
      setTagQuery(null);
      return;
    }
    const query = match[1];
    const hashStart = pos - query.length - 1;
    setTagQuery({ start: hashStart, end: pos, query });
    setTagIdx(0);
  }, []);

  const insertTagSuggestion = useCallback(
    (itemId: string, sug: MediaTagSuggestion) => {
      if (!tagQuery) return;
      const safeTitle = sug.title.replace(/[\[\]]/g, '');
      const token = `#[${safeTitle}](${sug.kind}:${sug.id}) `;
      let nextCursor = tagQuery.start + token.length;

      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it;
          const cur = it.text || '';
          const nextText = cur.slice(0, tagQuery.start) + token + cur.slice(tagQuery.end);
          return { ...it, text: nextText };
        })
      );
      setTagQuery(null);

      window.requestAnimationFrame(() => {
        const ta = editTextareaRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(nextCursor, nextCursor);
          ta.style.height = 'auto';
          ta.style.height = `${ta.scrollHeight}px`;
        }
      });
    },
    [tagQuery]
  );

  const handleEditKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>, itemId: string) => {
      if (tagQuery && tagSuggestions.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setTagIdx((i) => (i + 1) % tagSuggestions.length);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setTagIdx((i) => (i - 1 + tagSuggestions.length) % tagSuggestions.length);
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          const chosen = tagSuggestions[Math.min(tagIdx, tagSuggestions.length - 1)];
          if (chosen) insertTagSuggestion(itemId, chosen);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setTagQuery(null);
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        finishEditing(itemId);
      }
    },
    [finishEditing, insertTagSuggestion, tagIdx, tagQuery, tagSuggestions]
  );

  const renderTaggedText = useCallback(
    (raw: string) => {
      const nodes: React.ReactNode[] = [];
      let lastIdx = 0;
      MEDIA_TAG_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = MEDIA_TAG_RE.exec(raw)) !== null) {
        if (m.index > lastIdx) {
          nodes.push(raw.slice(lastIdx, m.index));
        }
        const label = m[1];
        const kind = m[2] as 'tv' | 'movie';
        const id = Number(m[3]);
        nodes.push(
          <button
            key={`${m.index}-${kind}-${id}`}
            type="button"
            className={`wb-media-tag ${kind}`}
            title={`Open ${label} in Plex Analytics`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (kind === 'tv') {
                const sh = showById.get(id);
                if (sh) onOpenShow(sh);
                else flashNotice(`TV show "${label}" not found in library`);
              } else {
                const mv = movieById.get(id);
                if (mv) onOpenMovie(mv);
                else flashNotice(`Movie "${label}" not found in library`);
              }
            }}
          >
            {kind === 'tv' ? <Tv size={11} /> : <Film size={11} />}
            <span>{label}</span>
          </button>
        );
        lastIdx = m.index + m[0].length;
      }
      if (lastIdx < raw.length) {
        nodes.push(raw.slice(lastIdx));
      }
      return nodes.length > 0 ? nodes : raw;
    },
    [flashNotice, movieById, onOpenMovie, onOpenShow, showById]
  );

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
        fontSize: 16,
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
      try {
        const { dataUrl, width, height } = await compressImageFile(blob);
        const imageId = makeId('img');
        setImages((prev) => ({ ...prev, [imageId]: { dataUrl, width, height } }));
        await saveScratchpadImage(user.uid, imageId, dataUrl, width, height);

        // If a single text-only note is selected (and this wasn't a canvas drop), attach the image to it!
        const sel = selectedIdsRef.current;
        const singleSelected =
          !atWorld && sel.size === 1
            ? itemsRef.current.find((it) => sel.has(it.id) && !it.imageId)
            : undefined;

        if (singleSelected) {
          const nextW = Math.max(singleSelected.width, Math.min(420, Math.max(200, width)));
          const imgH = Math.round((nextW / width) * height);
          const next = itemsRef.current.map((it) =>
            it.id === singleSelected.id
              ? {
                  ...it,
                  type: 'image' as const,
                  width: nextW,
                  height: imgH,
                  imageId,
                  naturalWidth: width,
                  naturalHeight: height,
                }
              : it
          );
          commitItems(next, true);
          setEditingId(null);
          return;
        }

        const id = makeId('node');
        const displayW = Math.min(440, Math.max(160, width));
        const displayH = Math.round((displayW / width) * height);
        const pos = atWorld || lastPointerWorldRef.current || getViewportCenterWorld();
        const nextZ = getMaxZ(itemsRef.current) + 1;

        const newItem: ScratchpadItem = {
          id,
          type: 'image',
          x: Math.round(pos.x - displayW / 2),
          y: Math.round(pos.y - displayH / 2),
          width: displayW,
          height: displayH,
          color: 'default',
          fontSize: 16,
          imageId,
          naturalWidth: width,
          naturalHeight: height,
          zIndex: nextZ,
        };
        commitItems([...itemsRef.current, newItem], true);
        setSelectedIds(new Set([id]));
        setEditingId(null);
      } catch (err) {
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

  const copySelected = useCallback(async () => {
    const sel = selectedIdsRef.current;
    if (sel.size === 0) return;
    const chosen = itemsRef.current.filter((it) => sel.has(it.id));
    if (chosen.length === 0) return;

    // If the selected note has an image, copy the image (not the text)
    const imgItem = chosen.find((it) => it.imageId && imagesRef.current[it.imageId]);
    if (imgItem && imgItem.imageId) {
      const rec = imagesRef.current[imgItem.imageId];
      try {
        const pngBlob = await dataUrlToPngBlob(rec.dataUrl);
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
          return;
        }
      } catch {
        flashNotice('Could not copy image to clipboard');
      }
      return;
    }

    // Otherwise copy the selected text note(s)
    const text = chosen
      .map((it) => it.text || '')
      .filter((t) => t.trim().length > 0)
      .join('\n\n');
    if (text && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        flashNotice('Could not copy text to clipboard');
      }
    }
  }, [flashNotice]);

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
      const next = itemsRef.current.map((it) => (sel.has(it.id) ? { ...it, ...patch } : it));
      commitItems(next, true);
    },
    [commitItems]
  );

  const zoomAt = useCallback((factor: number, anchorClientX: number, anchorClientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const prevZ = zoomRef.current;
    const nextZ = Math.min(2, Math.max(0.25, Number((prevZ * factor).toFixed(4))));
    if (nextZ === prevZ) return;
    const cx = anchorClientX - rect.left;
    const cy = anchorClientY - rect.top;
    const wx = (cx - panRef.current.x) / prevZ;
    const wy = (cy - panRef.current.y) / prevZ;
    setPan({ x: cx - wx * nextZ, y: cy - wy * nextZ });
    setZoom(nextZ);
  }, []);

  const fitAllItems = useCallback(() => {
    const el = canvasRef.current;
    const list = itemsRef.current;
    if (!el || list.length === 0) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }

    const rect = el.getBoundingClientRect();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const it of list) {
      const domNode = el.querySelector<HTMLElement>(`[data-wb-id="${CSS.escape(it.id)}"]`);
      const h = domNode ? domNode.offsetHeight : it.height || 64;
      minX = Math.min(minX, it.x);
      minY = Math.min(minY, it.y);
      maxX = Math.max(maxX, it.x + it.width);
      maxY = Math.max(maxY, it.y + h);
    }

    const padX = 48;
    const padTop = 72; // clear floating toolbar
    const padBottom = 48;
    const availW = Math.max(120, rect.width - padX * 2);
    const availH = Math.max(120, rect.height - padTop - padBottom);
    const boxW = Math.max(1, maxX - minX);
    const boxH = Math.max(1, maxY - minY);

    const nextZ = Math.min(1, Math.max(0.25, Math.min(availW / boxW, availH / boxH)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const targetScreenX = rect.width / 2;
    const targetScreenY = padTop + availH / 2;

    setZoom(nextZ);
    setPan({
      x: targetScreenX - centerX * nextZ,
      y: targetScreenY - centerY * nextZ,
    });
  }, []);

  // Non-passive wheel listener so scroll wheel zooms smoothly without scrolling the page
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
      zoomAt(factor, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // Auto-fit all notes into view once after loading on mobile read-only
  useEffect(() => {
    if (!readOnly || loading) return;
    const raf = window.requestAnimationFrame(() => fitAllItems());
    return () => window.cancelAnimationFrame(raf);
  }, [readOnly, loading, fitAllItems]);

  // Global keyboard shortcuts & paste handler
  useEffect(() => {
    if (readOnly) return;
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
      if (mod && e.key.toLowerCase() === 'c') {
        if (selectedIdsRef.current.size > 0) {
          e.preventDefault();
          copySelected();
        }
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
        return;
      }

      // If a single note/image is selected and user starts typing, append text directly to that item
      if (!mod && !e.altKey && e.key.length === 1 && selectedIdsRef.current.size === 1) {
        const targetId = Array.from(selectedIdsRef.current)[0];
        const targetItem = itemsRef.current.find((it) => it.id === targetId);
        if (targetItem) {
          e.preventDefault();
          const cur = targetItem.text || '';
          const nextText = cur + e.key;
          commitItems(
            itemsRef.current.map((it) => (it.id === targetId ? { ...it, text: nextText } : it)),
            true
          );
          setEditingId(targetId);
          detectTagQuery(nextText, nextText.length);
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
    copySelected,
    createTextAt,
    deleteSelected,
    detectTagQuery,
    duplicateSelected,
    finishEditing,
    getViewportCenterWorld,
    insertImageBlob,
    readOnly,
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
        const dy = (e.clientY - act.startClientY) / zoomRef.current;
        const nextW = Math.max(110, Math.min(1200, Math.round(act.origWidth + dx)));
        const nextH = Math.max(38, Math.min(1200, Math.round(act.origHeight + dy)));
        act.moved = true;
        setItems((prev) =>
          prev.map((it) => {
            if (it.id !== act.id) return it;
            if (it.type === 'image' && act.aspect) {
              return { ...it, width: nextW, height: Math.max(60, Math.round(nextW / act.aspect)) };
            }
            return { ...it, width: nextW, height: nextH };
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
    if (readOnly || e.button === 2 || e.button === 1 || tool === 'pan' || spacePressed) {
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

  const handleItemPointerDown = (e: React.PointerEvent, item: ScratchpadItem) => {
    if (readOnly || e.button === 2 || e.button === 1 || tool === 'pan' || spacePressed) return;
    if (e.button !== 0) return;
    e.stopPropagation();

    if (editingId === item.id) return;
    e.preventDefault();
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
    const domNode = canvasRef.current?.querySelector<HTMLElement>(`[data-wb-id="${CSS.escape(item.id)}"]`);
    const measuredH = domNode ? domNode.offsetHeight : item.height || 44;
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
      startClientY: e.clientY,
      origWidth: item.width,
      origHeight: item.type === 'image' ? item.height || measuredH : measuredH,
      aspect,
      snapshotBefore: itemsRef.current,
      moved: false,
    };
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (readOnly) return;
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
  const activeColor = selectedItems.length > 0 ? selectedItems[0].color || 'default' : 'default';
  const activeFontSize = selectedItems.length > 0 ? selectedItems[0].fontSize || 16 : 15;

  const sortedItems = useMemo(
    () => items.toSorted((a, b) => (a.zIndex || 0) - (b.zIndex || 0)),
    [items]
  );

  const gridSize = 24 * zoom;

  return (
    <div className="scratchpad-view">
      {/* Top Header Bar */}
      <header className="m3-top-bar">
        <h1 className="m3-page-title">Scratchpad</h1>
        <div />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {statusNotice && <span className="wb-status-pill error">{statusNotice}</span>}
          <div className="wb-help-wrap" ref={helpWrapRef}>
            <button
              type="button"
              className={`notif-bell-btn ${showHelp ? 'open' : ''}`}
              title="How Scratchpad works"
              aria-label="How Scratchpad works"
              onClick={() => setShowHelp((v) => !v)}
            >
              <HelpCircle size={18} />
            </button>
            <div className="wb-help-popover" hidden={!showHelp}>
              <div className="wb-help-title">How Scratchpad works</div>
              <p className="wb-help-note">
                Everything here is <strong>private to you</strong> and <strong>saves automatically</strong> across
                your devices — no other user can see your board.
              </p>
              <div className="wb-help-list">
                <div className="wb-help-row"><span>Click anywhere</span><kbd>Start typing</kbd></div>
                <div className="wb-help-row"><span>Save / New line</span><kbd>Enter / Shift+Enter</kbd></div>
                <div className="wb-help-row"><span>Tag Movie / TV Show</span><kbd>#title</kbd></div>
                <div className="wb-help-row"><span>Paste text or images</span><kbd>Ctrl + V</kbd></div>
                <div className="wb-help-row"><span>Add text to an image</span><kbd>Double-click image</kbd></div>
                <div className="wb-help-row"><span>Multi-select</span><kbd>Ctrl + Click / Drag</kbd></div>
                <div className="wb-help-row"><span>Delete selected</span><kbd>Del / Backspace</kbd></div>
                <div className="wb-help-row"><span>Pan / Zoom</span><kbd>Right-drag / Wheel</kbd></div>
                <div className="wb-help-row"><span>Undo / Redo</span><kbd>Ctrl + Z / Y</kbd></div>
              </div>
            </div>
          </div>
          {notificationBell}
        </div>
      </header>

      {/* Whiteboard Canvas Card */}
      <div className="wb-shell">
        {/* Floating Top Toolbar */}
        <div className="wb-toolbar">
          {readOnly ? (
            <div className="wb-tool-group" style={{ gap: 6, padding: '0 4px' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--md-sys-color-on-surface-variant)' }}>
                Read-only
              </span>
              <span className="wb-tool-sep" />
              <button
                type="button"
                className="wb-tool-btn"
                title="Center & fit all notes"
                onClick={fitAllItems}
              >
                <LocateFixed size={15} />
              </button>
            </div>
          ) : (
            <>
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
                  title="Pan Canvas (Right-click + drag or Space + drag)"
                  onClick={() => setTool('pan')}
                >
                  <Hand size={15} />
                </button>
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

              <span className="wb-tool-sep" />

              <div className="wb-tool-group">
                <button
                  type="button"
                  className="wb-tool-btn"
                  title="Center & fit all notes"
                  onClick={fitAllItems}
                >
                  <LocateFixed size={15} />
                </button>
              </div>

              {selectedIds.size > 0 && (
                <>
                  <span className="wb-tool-sep" />
                  <div className="wb-tool-group">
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

              {selectedItems.length > 0 && (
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
            </>
          )}
        </div>

        {/* Interactive Infinite Canvas */}
        <div
          ref={canvasRef}
          className={`wb-canvas ${readOnly || tool === 'pan' || spacePressed ? 'panning' : ''}`}
          style={{
            backgroundSize: `${gridSize}px ${gridSize}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
          onPointerDown={handleCanvasPointerDown}
          onContextMenu={(e) => e.preventDefault()}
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
              <span>
                {readOnly
                  ? 'No notes on your whiteboard yet. Add notes from desktop.'
                  : 'Click anywhere to start typing, or press Ctrl+V to paste text or an image.'}
              </span>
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
                const hasText = Boolean(item.text && item.text.trim());
                return (
                  <div
                    key={item.id}
                    data-wb-id={item.id}
                    className={`wb-item wb-item-image color-${item.color || 'default'} ${isSelected ? 'selected' : ''} ${isEditing ? 'editing' : ''}`}
                    style={{
                      left: item.x,
                      top: item.y,
                      width: item.width,
                      fontSize: item.fontSize || 16,
                      zIndex: item.zIndex,
                    }}
                    onPointerDown={(e) => handleItemPointerDown(e, item)}
                    onDoubleClick={(e) => {
                      if (readOnly) return;
                      e.stopPropagation();
                      setSelectedIds(new Set([item.id]));
                      setEditingId(item.id);
                    }}
                  >
                    <div className="wb-img-wrap" style={{ height: item.height }}>
                      {imgRec ? (
                        <img src={imgRec.dataUrl} alt={item.text || 'Pasted whiteboard image'} draggable={false} />
                      ) : (
                        <div className="wb-img-placeholder">Image unavailable</div>
                      )}
                    </div>
                    {(isEditing || hasText) && (
                      <div
                        className="wb-img-body"
                        onDoubleClick={(e) => {
                          if (readOnly) return;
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
                            style={{ fontSize: item.fontSize || 16 }}
                            onChange={(e) => {
                              const val = e.target.value;
                              e.target.style.height = 'auto';
                              e.target.style.height = `${e.target.scrollHeight}px`;
                              detectTagQuery(val, e.target.selectionStart);
                              setItems((prev) =>
                                prev.map((it) => (it.id === item.id ? { ...it, text: val } : it))
                              );
                            }}
                            onKeyDown={(e) => handleEditKeyDown(e, item.id)}
                            onBlur={() => finishEditing(item.id)}
                            onPointerDown={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <div className="wb-text-display">{renderTaggedText(item.text || '')}</div>
                        )}
                      </div>
                    )}
                    {isEditing && tagQuery && tagSuggestions.length > 0 && (
                      <div className="wb-tag-menu" onPointerDown={(e) => e.stopPropagation()}>
                        {tagSuggestions.map((sug, idx) => (
                          <button
                            key={`${sug.kind}-${sug.id}`}
                            type="button"
                            className={`wb-tag-option ${idx === tagIdx ? 'active' : ''}`}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              insertTagSuggestion(item.id, sug);
                            }}
                          >
                            <span className={`wb-tag-kind ${sug.kind}`}>
                              {sug.kind === 'tv' ? <Tv size={12} /> : <Film size={12} />}
                            </span>
                            <span className="wb-tag-title">{sug.title}</span>
                            {sug.year && <span className="wb-tag-year">{sug.year}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    {isSelected && !isEditing && (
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
                  data-wb-id={item.id}
                  className={`wb-item wb-item-text color-${item.color || 'default'} ${isSelected ? 'selected' : ''} ${isEditing ? 'editing' : ''}`}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    minHeight: item.height,
                    fontSize: item.fontSize || 16,
                    zIndex: item.zIndex,
                  }}
                  onPointerDown={(e) => handleItemPointerDown(e, item)}
                  onDoubleClick={(e) => {
                    if (readOnly) return;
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
                      style={{ fontSize: item.fontSize || 16 }}
                      onChange={(e) => {
                        const val = e.target.value;
                        e.target.style.height = 'auto';
                        e.target.style.height = `${e.target.scrollHeight}px`;
                        detectTagQuery(val, e.target.selectionStart);
                        setItems((prev) =>
                          prev.map((it) => (it.id === item.id ? { ...it, text: val } : it))
                        );
                      }}
                      onKeyDown={(e) => handleEditKeyDown(e, item.id)}
                      onBlur={() => finishEditing(item.id)}
                      onPointerDown={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <div className="wb-text-display">{renderTaggedText(item.text || '')}</div>
                  )}
                  {isEditing && tagQuery && tagSuggestions.length > 0 && (
                    <div className="wb-tag-menu" onPointerDown={(e) => e.stopPropagation()}>
                      {tagSuggestions.map((sug, idx) => (
                        <button
                          key={`${sug.kind}-${sug.id}`}
                          type="button"
                          className={`wb-tag-option ${idx === tagIdx ? 'active' : ''}`}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertTagSuggestion(item.id, sug);
                          }}
                        >
                          <span className={`wb-tag-kind ${sug.kind}`}>
                            {sug.kind === 'tv' ? <Tv size={12} /> : <Film size={12} />}
                          </span>
                          <span className="wb-tag-title">{sug.title}</span>
                          {sug.year && <span className="wb-tag-year">{sug.year}</span>}
                        </button>
                      ))}
                    </div>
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
