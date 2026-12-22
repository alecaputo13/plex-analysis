import React, { useRef, useState, useEffect } from 'react';
import { SortDirection } from '../types';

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
  expandedRowKey?: string | number | null;
  renderExpandedRow?: (row: T) => React.ReactNode;
  footerLegend?: React.ReactNode;
  emptyMessage?: string;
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
  expandedRowKey,
  renderExpandedRow,
  footerLegend,
  emptyMessage = 'No items match the current filters.',
}: VirtualTableProps<T>) {
  const headerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(600);
  const [scrollbarW, setScrollbarW] = useState(0);
  const [closingKey, setClosingKey] = useState<string | number | null>(null);
  const prevExpandedKeyRef = useRef<string | number | null>(expandedRowKey ?? null);

  useEffect(() => {
    const prev = prevExpandedKeyRef.current;
    const curr = expandedRowKey ?? null;
    prevExpandedKeyRef.current = curr;

    if (prev !== null && curr === null) {
      const animOff =
        document.documentElement.getAttribute('data-animations') === 'off' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (animOff) {
        setClosingKey(null);
        return;
      }
      setClosingKey(prev);
      const timer = window.setTimeout(() => {
        setClosingKey((cur) => (cur === prev ? null : cur));
      }, 150);
      return () => window.clearTimeout(timer);
    }
    if (curr !== null) {
      setClosingKey(null);
    }
  }, [expandedRowKey]);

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

  useEffect(() => {
    if (scrollRef.current && scrollRef.current.scrollTop > rows.length * ROW_HEIGHT) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [rows.length]);

  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(rows.length, startIdx + visibleCount);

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
          setScrollTop(e.currentTarget.scrollTop);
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
                {visibleRows.map((row) => {
                  const k = rowKey(row);
                  const isExpanded = expandedRowKey !== null && expandedRowKey === k;
                  const isClosing = !isExpanded && closingKey !== null && closingKey === k;
                  return (
                    <React.Fragment key={k}>
                      <tr
                        className={`data-row ${isExpanded ? 'expanded' : ''}`}
                        onClick={() => onRowClick?.(row)}
                      >
                        {columns.map((col) => (
                          <td key={col.key} className={col.align === 'right' ? 'num' : undefined}>
                            {col.render(row)}
                          </td>
                        ))}
                      </tr>
                      {(isExpanded || isClosing) && renderExpandedRow && (
                        <tr className={`inline-tracks-row ${isClosing ? 'closing' : ''}`}>
                          <td colSpan={columns.length}>{renderExpandedRow(row)}</td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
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
