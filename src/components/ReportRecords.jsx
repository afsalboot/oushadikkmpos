"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cardLayout, flowValue, formatCell, isBadgeColumn, isNumericColumn, money, number } from "@/lib/report-display";

function CellText({ cell, badge = false }) {
  if (badge && cell.text !== "—") return <span className={`recent-badge ${cell.tone ? `is-${cell.tone}` : ""}`}>{cell.text}</span>;
  return <span className={[cell.muted ? "rr-muted" : "", cell.tone ? `rr-tone-${cell.tone}` : ""].join(" ").trim() || undefined}>{cell.text}</span>;
}

// Desktop table: sortable headers, numbers right-aligned. On wide reports (e.g.
// the fiscal register) the first column and the headline amount stay pinned
// while the rest scrolls sideways.
export function RecordsTable({ report, columns, rows, sort, order, onSort, rowKey }) {
  const layout = cardLayout(report, columns);
  const wide = columns.length > 8;
  return (
    <div className={`rr-table-scroll ${wide ? "is-wide" : ""}`} tabIndex={0} role="region" aria-label="Report records">
      <table className="rr-table">
        <thead>
          <tr>
            {columns.map((column) => {
              const numeric = isNumericColumn(column, rows);
              const active = sort === column.key;
              const Icon = active ? (order === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
              return (
                <th key={column.key} className={[numeric ? "is-num" : "", wide && column.key === layout.value ? "is-pinned-end" : ""].join(" ").trim() || undefined} aria-sort={active ? (order === "asc" ? "ascending" : "descending") : "none"}>
                  <button type="button" className={`rr-sort ${active ? "is-active" : ""}`} onClick={() => onSort(column.key)}>
                    {column.label}
                    <Icon size={13} aria-hidden="true" />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey(row, index)}>
              {columns.map((column, columnIndex) => {
                const cell = formatCell(row, column, { signed: layout.signed.has(column.key) });
                const numeric = isNumericColumn(column, rows);
                return (
                  <td key={column.key} className={[numeric ? "is-num" : "", column.type?.startsWith("money") ? "is-money" : "", wide && column.key === layout.value ? "is-pinned-end" : ""].join(" ").trim() || undefined}>
                    {row.sourcePath && columnIndex === 0 ? (
                      <Link className="rr-link" href={row.sourcePath}>{cell.text}</Link>
                    ) : (
                      <CellText cell={cell} badge={isBadgeColumn(column)} />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Phone cards: title, meta line and headline value up front; everything else
// in a compact list that expands so no column is lost.
export function RecordCards({ report, columns, rows, rowKey }) {
  const layout = cardLayout(report, columns);
  const byKey = Object.fromEntries(columns.map((column) => [column.key, column]));
  const cell = (row, key) => byKey[key] ? formatCell(row, byKey[key], { signed: layout.signed.has(key) }) : { text: "" };
  return (
    <ul className="rr-cards">
      {rows.map((row, index) => {
        const title = cell(row, layout.title).text;
        const value = layout.value === "flow" ? flowValue(row) : layout.value ? cell(row, layout.value) : null;
        const meta = layout.meta.map((key) => cell(row, key)).filter((item) => item.text && item.text !== "—").map((item) => item.text);
        const details = layout.details.filter((column) => {
          const value = row[column.key];
          return value !== null && value !== undefined && value !== "";
        });
        const first = details.slice(0, 4), rest = details.slice(4);
        const badge = layout.badge ? cell(row, layout.badge) : null;
        const detailItem = (column) => (
          <div key={column.key}>
            <dt>{column.label}</dt>
            <dd><CellText cell={cell(row, column.key)} badge={isBadgeColumn(column)} /></dd>
          </div>
        );
        return (
          <li className="rr-card" key={rowKey(row, index)}>
            <div className="rr-card-head">
              <div className="min-w-0">
                {row.sourcePath ? (
                  <Link className="rr-card-title rr-link" href={row.sourcePath}>{layout.titlePrefix}{title}</Link>
                ) : (
                  <p className="rr-card-title">{layout.titlePrefix}{title}</p>
                )}
                {meta.length > 0 && <p className="rr-card-meta">{meta.join(" · ")}</p>}
              </div>
              {value && <p className={`rr-card-value ${value.tone ? `rr-tone-${value.tone}` : ""} ${value.muted ? "rr-muted" : ""}`}>{value.text}</p>}
            </div>
            {badge && badge.text !== "—" && <span className={`recent-badge rr-card-badge ${badge.tone ? `is-${badge.tone}` : ""}`}>{badge.text}</span>}
            {first.length > 0 && <dl className="rr-card-details">{first.map(detailItem)}</dl>}
            {rest.length > 0 && (
              <details className="rr-card-more">
                <summary>
                  <span className="rr-more-closed">{rest.length} more {rest.length === 1 ? "detail" : "details"}</span>
                  <span className="rr-more-open">Fewer details</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </summary>
                <dl className="rr-card-details">{rest.map(detailItem)}</dl>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Ranked bars as an HTML list: full labels stay readable on phones and in print.
export function BarList({ title, items, label, value, format = "money", note }) {
  const rows = (items || []).filter((item) => Number(item[value]) > 0);
  if (!rows.length) return null;
  const max = Math.max(...rows.map((item) => Number(item[value])));
  const show = (amount) => (format === "money" ? money(amount) : number(amount));
  return (
    <section className="card rr-bars">
      <div className="rr-bars-head">
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      <ol>
        {rows.map((item, index) => {
          const amount = Number(item[value]);
          return (
            <li key={`${item[label]}-${index}`} title={`${item[label]}: ${show(amount)}`}>
              <div className="rr-bar-label">
                <span>{item[label]}</span>
                <b>{show(amount)}</b>
              </div>
              <span className="rr-bar-track" aria-hidden="true">
                <span style={{ width: `${Math.max(2, (amount / max) * 100)}%` }} />
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Pager({ pagination, page, setPage, disabled }) {
  const { limit = 25, total = 0, pages = 1 } = pagination;
  const start = total ? (page - 1) * limit + 1 : 0, end = Math.min(page * limit, total);
  return (
    <div className="rr-pager">
      <p>
        <b>{number(start)}–{number(end)}</b> of {number(total)} {total === 1 ? "record" : "records"}
      </p>
      {pages > 1 && (
        <div className="rr-pager-buttons">
          <button type="button" className="btn" disabled={page <= 1 || disabled} onClick={() => setPage(page - 1)} aria-label="Previous page">
            <ChevronLeft size={17} />
            <span className="max-sm:sr-only">Previous</span>
          </button>
          <span className="rr-page-count">Page {page} of {pages}</span>
          <button type="button" className="btn" disabled={page >= pages || disabled} onClick={() => setPage(page + 1)} aria-label="Next page">
            <span className="max-sm:sr-only">Next</span>
            <ChevronRight size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
