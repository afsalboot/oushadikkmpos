"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  ReceiptText,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  WalletCards,
  X,
} from "lucide-react";
import ReceiptPrintButton from "@/components/ThermalReceiptPrinter";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
const iso = (value) => {
  const year = value.getFullYear(),
    month = String(value.getMonth() + 1).padStart(2, "0"),
    day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const emptyFilters = {
  dateFrom: "",
  dateTo: "",
  paymentMethod: "",
  saleMode: "",
};

const MODE_LABELS = {
  PACKAGE: "Package",
  LOOSE: "Loose",
  MIX: "Custom mix",
  WHOLESALE: "Wholesale",
  MIXED: "Mixed",
  SALE: "Sale",
};
const METHOD_LABELS = { CASH: "Cash", UPI: "UPI", CARD: "Card", BANK: "Bank", CREDIT: "Credit" };
const time = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(new Date(value))
    : "—";

function saleType(sale) {
  const modes = [
    ...new Set(
      (sale.items || [])
        .map((item) => (item.saleMode === "MIX" ? "MIX" : item.saleMode))
        .filter(Boolean),
    ),
  ];
  return MODE_LABELS[modes.length > 1 ? "MIXED" : modes[0] || "SALE"] || modes[0];
}

function paymentLabel(sale) {
  if (sale.paymentStatus === "UNPAID") return "Credit";
  const methods = [...new Set((sale.payments || []).map((payment) => payment.method).filter(Boolean))];
  return methods.map((method) => METHOD_LABELS[method] || method).join(" + ") || "—";
}

function dayKey(value) {
  return value ? iso(new Date(value)) : "unknown";
}

function dayLabel(key) {
  if (key === "unknown") return "No date";
  const today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (key === iso(today)) return "Today";
  if (key === iso(yesterday)) return "Yesterday";
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${key}T12:00:00`));
}

function groupByDay(sales = []) {
  const groups = [];
  for (const sale of sales) {
    const key = dayKey(sale.createdAt);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: dayLabel(key), sales: [], total: 0 };
      groups.push(group);
    }
    group.sales.push(sale);
    group.total += Number(sale.total || 0);
  }
  return groups;
}

function StatusBadge({ sale }) {
  if (sale.paymentStatus === "UNPAID")
    return <span className="recent-badge is-red">Unpaid {money(sale.balanceDue ?? sale.total)}</span>;
  if (sale.paymentStatus === "PARTIAL")
    return <span className="recent-badge is-amber">Due {money(sale.balanceDue)}</span>;
  return null;
}

function Kpi({ label, value, note, icon: Icon }) {
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[var(--muted)]">
            {label}
          </p>
          <p className="mt-2 text-2xl font-extrabold tabular-nums">{value}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">{note}</p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green)]">
          <Icon size={19} />
        </span>
      </div>
    </div>
  );
}

export default function RecentSalesWorkspace() {
  const [data, setData] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [debounced, setDebounced] = useState(""),
    [filters, setFilters] = useState(emptyFilters),
    [page, setPage] = useState(1),
    [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useMemo(() => {
    const parameters = new URLSearchParams({
      view: "recent",
      page: String(page),
      limit: "20",
    });
    if (debounced) parameters.set("q", debounced);
    Object.entries(filters).forEach(
      ([key, value]) => value && parameters.set(key, value),
    );
    return parameters.toString();
  }, [debounced, filters, page]);
  useEffect(() => {
    let active = true;
    // Abort the previous request so a slow, older response never replaces newer results.
    const controller = new AbortController();
    queueMicrotask(() => active && setLoading(true));
    fetch(`/api/sales?${query}`, { signal: controller.signal })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok) throw new Error(json.error);
        return json.data;
      })
      .then((result) => {
        if (active) {
          setData(result);
          setError("");
        }
      })
      .catch((failure) => active && setError(failure.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      controller.abort();
    };
  }, [query]);
  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }
  function setRange(range) {
    const end = new Date(),
      start = new Date();
    if (range === "yesterday") {
      start.setDate(end.getDate() - 1);
      end.setDate(end.getDate() - 1);
    }
    if (range === "7d") start.setDate(end.getDate() - 6);
    setFilters((current) => ({
      ...current,
      dateFrom: range === "all" ? "" : iso(start),
      dateTo: range === "all" ? "" : iso(end),
    }));
    setPage(1);
  }
  function clear() {
    setSearch("");
    setDebounced("");
    setFilters(emptyFilters);
    setPage(1);
  }
  const hasFilters = Boolean(debounced || Object.values(filters).some(Boolean)),
    summary = data?.summary || {},
    todayIso = iso(new Date()),
    yesterdayIso = (() => { const value = new Date(); value.setDate(value.getDate() - 1); return iso(value); })(),
    weekIso = (() => { const value = new Date(); value.setDate(value.getDate() - 6); return iso(value); })(),
    activeRange = !filters.dateFrom && !filters.dateTo
      ? "all"
      : filters.dateFrom === todayIso && filters.dateTo === todayIso
        ? "today"
        : filters.dateFrom === yesterdayIso && filters.dateTo === yesterdayIso
          ? "yesterday"
          : filters.dateFrom === weekIso && filters.dateTo === todayIso
            ? "7d"
            : "custom",
    extraFilterCount = [filters.paymentMethod, filters.saleMode, activeRange === "custom"].filter(Boolean).length,
    groups = groupByDay(data?.sales),
    // Day totals cover only the loaded page; say so when there are more pages.
    pageNote = (data?.pagination?.pages || 1) > 1 ? " on this page" : "",
    cashier = (sale) => sale.actorId?.name || sale.cashierSnapshot?.name || "Cashier";
  return (
    <div>
      <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <Link
            href="/sales"
            className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--green)] hover:underline"
          >
            <ArrowLeft size={16} />
            Back to Sales
          </Link>
          <h1 className="text-3xl font-extrabold">Recent sales</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted)]">
            {data?.retentionUnavailable ? data.retentionMessage : data?.retentionNotice || 'Search completed invoices and open their full sale details.'}
          </p>
        </div>
        <Link href="/sales" className="btn btn-primary">
          <Plus size={17} />
          New sale
        </Link>
      </header>
      <section className="stat-grid grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Invoices"
          value={loading && !data ? "—" : summary.invoices || 0}
          note={hasFilters ? "Matching your filters" : "All retained bills"}
          icon={ReceiptText}
        />
        <Kpi
          label="Revenue"
          value={loading && !data ? "—" : money(summary.revenue)}
          note="Bill totals"
          icon={WalletCards}
        />
        <Kpi
          label="Average bill"
          value={loading && !data ? "—" : money(summary.averageBill)}
          note="Revenue per invoice"
          icon={ShoppingCart}
        />
        <Kpi
          label="Items sold"
          value={loading && !data ? "—" : summary.items || 0}
          note="Invoice line items"
          icon={CalendarDays}
        />
      </section>
      <section className="card mt-4 p-3 sm:mt-5 sm:p-4">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              size={18}
            />
            <input
              className="field !pl-10 !pr-10"
              type="search"
              enterKeyHint="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search invoice, customer, phone or cashier"
              aria-label="Search sales"
            />
            {search && (
              <button
                type="button"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                aria-label="Clear search"
                onClick={() => setSearch("")}
              >
                <X size={16} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn relative !px-3 sm:!hidden"
            aria-expanded={showFilters}
            aria-controls="recent-sale-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {extraFilterCount > 0 && <span className="recent-filter-count">{extraFilterCount}</span>}
          </button>
        </div>
        <div className="chip-row mt-3 flex flex-wrap gap-2" role="group" aria-label="Date range">
          {[
            ["all", "All dates"],
            ["today", "Today"],
            ["yesterday", "Yesterday"],
            ["7d", "Last 7 days"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="sales-filter-chip"
              aria-pressed={activeRange === value}
              onClick={() => setRange(value)}
            >
              {label}
            </button>
          ))}
          {activeRange === "custom" && (
            <button type="button" className="sales-filter-chip" aria-pressed="true" onClick={() => setShowFilters(true)}>
              Custom dates
            </button>
          )}
        </div>
        <div
          id="recent-sale-filters"
          className={`filter-grid mt-3 gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] ${showFilters ? "grid" : "hidden"}`}
        >
          <label>
            <span className="label">From</span>
            <input
              className="field"
              type="date"
              value={filters.dateFrom}
              max={filters.dateTo || undefined}
              onChange={(event) => updateFilter("dateFrom", event.target.value)}
            />
          </label>
          <label>
            <span className="label">To</span>
            <input
              className="field"
              type="date"
              value={filters.dateTo}
              min={filters.dateFrom || undefined}
              onChange={(event) => updateFilter("dateTo", event.target.value)}
            />
          </label>
          <label>
            <span className="label">Payment</span>
            <select
              className="field"
              value={filters.paymentMethod}
              onChange={(event) =>
                updateFilter("paymentMethod", event.target.value)
              }
            >
              <option value="">All payments</option>
              {["CASH", "UPI", "CARD", "BANK"].map((method) => (
                <option key={method} value={method}>{METHOD_LABELS[method]}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Sale type</span>
            <select
              className="field"
              value={filters.saleMode}
              onChange={(event) => updateFilter("saleMode", event.target.value)}
            >
              <option value="">All sale types</option>
              <option value="PACKAGE">Package</option>
              <option value="LOOSE">Loose</option>
              <option value="MIX">Custom mix</option>
              <option value="WHOLESALE">Wholesale</option>
            </select>
          </label>
          <div className="col-span-full flex items-end xl:col-span-1">
            <button
              type="button"
              className="btn w-full"
              disabled={!hasFilters}
              onClick={clear}
            >
              <X size={16} />
              Clear filters
            </button>
          </div>
        </div>
      </section>
      {error ? (
        <section className="card mt-5 grid min-h-72 place-items-center p-8 text-center">
          <div>
            <ReceiptText className="mx-auto text-[var(--red)]" />
            <h2 className="mt-4 text-lg font-extrabold">
              Unable to load recent sales
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            <button type="button" className="btn mt-4" onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        </section>
      ) : loading && !data ? (
        <section className="card mt-5 p-5">
          <div className="space-y-4">
            {Array.from({ length: 7 }, (_, index) => (
              <div
                className="h-14 loading-shimmer rounded-xl bg-slate-100"
                key={index}
              />
            ))}
          </div>
        </section>
      ) : data?.sales?.length ? (
        <div className={`transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <section className="card table-wrap mt-5 hidden lg:block">
            <table className="recent-table" data-keep-table>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Type</th>
                  <th className="!text-right">Items</th>
                  <th>Payment</th>
                  <th>Cashier</th>
                  <th className="!text-right">Total</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.key}>
                  <tr className="recent-day-row">
                    <th colSpan={6} scope="colgroup">
                      {group.label}
                      <span>{group.sales.length} {group.sales.length === 1 ? "sale" : "sales"}{pageNote}</span>
                    </th>
                    <th className="!text-right tabular-nums">{money(group.total)}</th>
                    <th />
                  </tr>
                  {group.sales.map((sale) => (
                    <tr key={sale._id}>
                      <td>
                        <Link href={`/sales/${sale._id}`} className="font-bold text-[var(--ink)] hover:text-[var(--green)] hover:underline">
                          {sale.invoiceNumber}
                        </Link>
                        <small className="block text-xs text-[var(--muted)]">{time(sale.createdAt)}</small>
                      </td>
                      <td>
                        <span className="block font-semibold">{sale.customerSnapshot?.name || "Walk-in customer"}</span>
                        {sale.customerSnapshot?.phone && <small className="block text-xs text-[var(--muted)]">{sale.customerSnapshot.phone}</small>}
                      </td>
                      <td>
                        <span className="recent-badge">{saleType(sale)}</span>
                      </td>
                      <td className="!text-right tabular-nums">{sale.items?.length || 0}</td>
                      <td>
                        <span className="block">{paymentLabel(sale)}</span>
                        <StatusBadge sale={sale} />
                      </td>
                      <td className="text-[var(--muted)]">{cashier(sale)}</td>
                      <td className="!text-right font-extrabold tabular-nums">{money(sale.total)}</td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          <ReceiptPrintButton
                            sale={sale}
                            label="Reprint invoice"
                            className="recent-icon-btn"
                            iconOnly
                          />
                          <Link
                            href={`/sales/${sale._id}`}
                            className="recent-icon-btn"
                            aria-label={`Open ${sale.invoiceNumber}`}
                            title="Open sale"
                          >
                            <ArrowRight size={16} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </section>
          <div className="mt-4 space-y-5 lg:hidden">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <h2 className="recent-day-heading">
                  <span>{group.label}</span>
                  <span>{group.sales.length} {group.sales.length === 1 ? "sale" : "sales"}{pageNote}, {money(group.total)}</span>
                </h2>
                <div className="space-y-2">
                  {group.sales.map((sale) => (
                    <article className="recent-card" key={sale._id}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <Link
                            href={`/sales/${sale._id}`}
                            className="recent-card-link min-w-0"
                            aria-label={`Open ${sale.invoiceNumber}, ${sale.customerSnapshot?.name || "Walk-in customer"}, ${money(sale.total)}`}
                          >
                            <b className="block truncate">{sale.customerSnapshot?.name || "Walk-in customer"}</b>
                            <small className="block truncate text-xs text-[var(--muted)]">{sale.invoiceNumber}</small>
                          </Link>
                          <b className="shrink-0 tabular-nums">{money(sale.total)}</b>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
                          <span className="font-semibold text-[var(--ink)]">{time(sale.createdAt)}</span>
                          <span className="recent-badge">{paymentLabel(sale)}</span>
                          <span className="recent-badge">{saleType(sale)}</span>
                          <span>{sale.items?.length || 0} {sale.items?.length === 1 ? "item" : "items"}</span>
                          <StatusBadge sale={sale} />
                        </div>
                      </div>
                      <div className="relative z-10 flex flex-col items-end justify-between gap-2">
                        <ReceiptPrintButton
                          sale={sale}
                          label="Reprint invoice"
                          className="recent-icon-btn"
                          iconOnly
                        />
                        <ChevronRight size={18} className="text-[var(--muted)]" aria-hidden="true" />
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <nav aria-label="Sales pages" className="mt-5 flex flex-col items-center justify-between gap-3 text-sm sm:flex-row">
            <p className="text-[var(--muted)]">
              Showing {(data.pagination.page - 1) * data.pagination.limit + 1}–
              {Math.min(
                data.pagination.page * data.pagination.limit,
                data.pagination.total,
              )}{" "}
              of {data.pagination.total} sales
            </p>
            {data.pagination.pages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn !min-h-10"
                  disabled={page <= 1 || loading}
                  onClick={() => { setPage((value) => value - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>
                <span className="px-2 font-semibold tabular-nums">
                  {page} / {data.pagination.pages}
                </span>
                <button
                  type="button"
                  className="btn !min-h-10"
                  disabled={page >= data.pagination.pages || loading}
                  onClick={() => { setPage((value) => value + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                >
                  Next
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </nav>
        </div>
      ) : (
        <section className="card mt-5 grid min-h-72 place-items-center p-8 text-center">
          <div>
            <ReceiptText className="mx-auto text-[var(--green)]" size={36} />
            <h2 className="mt-4 text-lg font-extrabold">
              {hasFilters ? "No matching sales" : "No completed sales yet"}
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {hasFilters
                ? "Try another search or a wider date range."
                : "Completed sales will appear here automatically."}
            </p>
            {hasFilters ? (
              <button type="button" className="btn mt-4" onClick={clear}>
                Clear filters
              </button>
            ) : (
              <Link href="/sales" className="btn btn-primary mt-4">
                <Plus size={17} />
                Start a sale
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
