import React, { useRef, useState, useEffect, useLayoutEffect } from 'react';
import { SortDirection } from '../types';
import { toVtRowName } from '../utils/transitions';

export interface ColumnDef<T> {
  key: string;
  label: string;
  width: string;
  align?: 'left' | 'right';
  render: (row: T) => React.ReactNode;
}

interface VirtualTableProps<T> {
  rows: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T) => string | number;
  sortKey: string;
  sortDir: SortDirection;
  onSort: (key: string) => void;
  onRowClick?: (row: T) => void;
  onRowHover?: (row: T) => void;
  expandedRowKey?: string | number | null;
  renderExpandedRow?: (row: T) => React.ReactNode;
  footerLegend?: React.ReactNode;
  emptyMessage?: string;
  initialScrollTop?: number;
  onScrollTopChange?: (scrollTop: number) => void;
  morphRowKey?: string | number | null;
}

const ROW_HEIGHT = 36;
const OVERSCAN = 15;

export function VirtualTable<T>({
  rows,
  columns,
  rowKey,
  sortKey,
  sortDir,
  onSort,
  onRowClick,
  onRowHover,
  expandedRowKey,
  renderExpandedRow,
  footerLegend,
  emptyMessage = 'No items match the current filters.',
  initialScrollTop = 0,
  onScrollTopChange,
  morphRowKey = null,
}: VirtualTableProps<T>) {
  const headerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(initialScrollTop);
  const [viewportH, setViewportH] = useState(600);
  const [scrollbarW, setScrollbarW] = useState(0);
  const [renderedExpandedKey, setRenderedExpandedKey] = useState<string | number | null>(expandedRowKey ?? null);

  // Sync renderedExpandedKey immediately on open; keep mounted during 155ms fade-out on close (zero flash)
  if (expandedRowKey !== undefined && expandedRowKey !== null && renderedExpandedKey !== expandedRowKey) {
    setRenderedExpandedKey(expandedRowKey);
  }

  useEffect(() => {
    if ((expandedRowKey ?? null) === null && renderedExpandedKey !== null) {
      const animOff =
        document.documentElement.getAttribute('data-animations') === 'off' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (animOff) {
        setRenderedExpandedKey(null);
        return;
      }
      const timer = window.setTimeout(() => {
        setRenderedExpandedKey(null);
      }, 200);
      return () => window.clearTimeout(timer);
    }
  }, [expandedRowKey, renderedExpandedKey]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      setViewportH(el.clientHeight || 600);
      setScrollbarW(Math.max(0, el.offsetWidth - el.clientWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rows.length]);

  useLayoutEffect(() => {
    if (scrollRef.current && initialScrollTop > 0) {
      scrollRef.current.scrollTop = initialScrollTop;
    }
    // Restore saved scroll position synchronously on mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (scrollRef.current && scrollRef.current.scrollTop > rows.length * ROW_HEIGHT) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
      onScrollTopChange?.(0);
    }
  }, [rows.length, onScrollTopChange]);

  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(rows.length, startIdx + visibleCount);

  // Only rows fully inside the visible scroll viewport participate in View Transitions,
  // so overscanned rows never escape .table-scroll clipping into the top layer.
  const inViewStart = Math.ceil(scrollTop / ROW_HEIGHT);
  const inViewEnd = Math.floor((scrollTop + viewportH) / ROW_HEIGHT);

  const visibleRows = rows.slice(startIdx, endIdx);
  const padTop = startIdx * ROW_HEIGHT;
  const padBottom = Math.max(0, (rows.length - endIdx) * ROW_HEIGHT);

  return (
    <div className="table-container">
      {/* Full-width fixed header bar above the scroll area */}
      <div
        className="table-header-wrap"
        ref={headerRef}
        style={{ paddingRight: scrollbarW }}
      >
        <table className="data-table">
          <colgroup>
            {columns.map((col) => (
              <col key={col.key} style={{ width: col.width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    className={col.align === 'right' ? 'num' : undefined}
                    onClick={() => onSort(col.key)}
                  >
                    <span className="th-inner">
                      <span>{col.label}</span>
                      {isSorted && (
                        <span style={{ fontSize: 9, color: 'var(--md-sys-color-primary)' }}>
                          {sortDir === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
        </table>
      </div>

      {/* Scrollable body — scrollbar starts right below the header */}
      <div
        className="table-scroll"
        ref={scrollRef}
        onScroll={(e) => {
          const nextTop = e.currentTarget.scrollTop;
          setScrollTop(nextTop);
          onScrollTopChange?.(nextTop);
          if (headerRef.current) {
            headerRef.current.scrollLeft = e.currentTarget.scrollLeft;
          }
        }}
      >
        <table className="data-table">
          <colgroup>
            {columns.map((col) => (
              <col key={col.key} style={{ width: col.width }} />
            ))}
          </colgroup>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--md-sys-color-on-surface-variant)', height: 'auto' }}
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              <>
                {padTop > 0 && (
                  <tr style={{ height: padTop }}>
                    <td colSpan={columns.length} style={{ padding: 0, border: 'none' }} />
                  </tr>
                )}
                {(() => {
                  const usedVtNames = new Set<string>();
                  return visibleRows.map((row, localIdx) => {
                    const absIdx = startIdx + localIdx;
                    const isInView = absIdx >= inViewStart && absIdx < inViewEnd;
                    const k = rowKey(row);
                    const isExpanded = (expandedRowKey ?? null) !== null && expandedRowKey === k;
                    const isRendered = renderedExpandedKey !== null && renderedExpandedKey === k;
                    const isClosing = isRendered && !isExpanded;
                    const candidateVt = isInView ? toVtRowName('vt-r', k) : undefined;
                    const vtName = candidateVt && !usedVtNames.has(candidateVt) ? candidateVt : undefined;
                    if (vtName) usedVtNames.add(vtName);
                    const isMorphTarget = morphRowKey !== null && morphRowKey === k;
                    return (
                      <React.Fragment key={k}>
                        <tr
                          data-row-key={String(k)}
                          className={`data-row ${vtName ? 'vt-row' : ''} ${isExpanded ? 'expanded' : ''} ${isMorphTarget ? 'vt-show-target' : ''}`}
                          style={vtName ? ({ '--vt-name': vtName } as React.CSSProperties) : undefined}
                          onClick={() => onRowClick?.(row)}
                          onPointerEnter={onRowHover ? () => onRowHover(row) : undefined}
                        >
                          {columns.map((col) => (
                            <td key={col.key} className={col.align === 'right' ? 'num' : undefined}>
                              {col.render(row)}
                            </td>
                          ))}
                        </tr>
                        {isRendered && renderExpandedRow && (
                          <tr className={`inline-tracks-row ${isClosing ? 'closing' : ''}`}>
                            <td colSpan={columns.length}>
                              <div className="row-expand-collapse">
                                <div className="row-expand-inner">
                                  <div className="row-expand-pad">{renderExpandedRow(row)}</div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  });
                })()}
                {padBottom > 0 && (
                  <tr style={{ height: padBottom }}>
                    <td colSpan={columns.length} style={{ padding: 0, border: 'none' }} />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>
      <div className="table-footer" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span>Showing {rows.length.toLocaleString()} items</span>
        {footerLegend}
        <span>Click any row to inspect tracks &amp; details</span>
      </div>
    </div>
  );
}
