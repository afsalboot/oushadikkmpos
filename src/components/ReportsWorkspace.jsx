"use client";
import { resourceFetch } from "@/lib/resource-fetch";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Boxes,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileBarChart,
  PackageOpen,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
  Users,
  WalletCards,
} from "lucide-react";
import { toast } from "sonner";
import { serializedFilterEntries } from "@/lib/filter-utils";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import { BarList, Pager, RecordCards, RecordsTable } from "@/components/ReportRecords";
import { formatKpi, humanize, LIVE_REPORTS, periodLabel, visibleKpis } from "@/lib/report-display";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const iso = (value) => {
  const year = value.getFullYear(),
    month = String(value.getMonth() + 1).padStart(2, "0"),
    day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const reportGroups = [
  {
    label: "Overview",
    items: [
      {
        id: "overview",
        label: "Overview",
        description: "Business performance at a glance",
        icon: BarChart3,
      },
    ],
  },
  {
    label: "Sales",
    items: [
      {id:"gst-register",label:"Fiscal Sales Register",description:"Issued invoices, recipient details and tax components",icon:FileBarChart},
      {id:"hsn-summary",label:"HSN and Tax Summary",description:"Snapshot totals by HSN, rate and place of supply",icon:FileBarChart},
      {
        id: "sales",
        label: "Sales Report",
        description: "Revenue, invoices and sale activity",
        icon: ShoppingCart,
      },
      {
        id: "wholesale-sales",
        label: "Wholesale Sales",
        description: "Wholesale revenue, paid/free quantities and stock out",
        icon: Boxes,
      },
      {
        id: "product-sales",
        label: "Product Sales",
        description: "Retail, loose, mix and wholesale performance",
        icon: FileBarChart,
      },
      {
        id: "payment-methods",
        label: "Payment Methods",
        description: "Correct split-payment attribution",
        icon: WalletCards,
      },
      {
        id: "loose-sales",
        label: "Loose Sales",
        description: "ml, g, tablet and piece sales",
        icon: PackageOpen,
      },
      {
        id: "custom-mix",
        label: "Custom Mix",
        description: "Mixtures sold and composition",
        icon: FileBarChart,
      },
      {
        id: "mix-ingredients",
        label: "Mix Ingredients",
        description: "Ingredient consumption in mixtures",
        icon: Boxes,
      },
    ],
  },
  {
    label: "Fees",
    items: [
      { id: "service-fees", label: "Consultation & Treatment Fees", description: "Separate fee totals and invoice breakdown", icon: WalletCards },
    ],
  },
  {
    label: "Inventory",
    items: [
      {
        id: "inventory",
        label: "Current Inventory",
        description: "Physical package and base stock",
        icon: Boxes,
      },
      {
        id: "inventory-valuation",
        label: "Inventory Valuation",
        description: "Known batch cost and selling value",
        icon: FileBarChart,
      },
      {
        id: "low-stock",
        label: "Low Stock",
        description: "Products requiring reorder",
        icon: PackageOpen,
      },
      {
        id: "batches",
        label: "Batch Inventory",
        description: "Batch-level physical stock",
        icon: Boxes,
      },
      {
        id: "expiry",
        label: "Expiry",
        description: "Expired and expiring batches",
        icon: PackageOpen,
      },
      {
        id: "opened-stock",
        label: "Opened Stock",
        description: "Current loose/open quantities",
        icon: PackageOpen,
      },
      {
        id: "stock-movement",
        label: "Stock Movement",
        description: "Complete inventory audit trail",
        icon: FileBarChart,
      },
      {
        id: "stock-adjustments",
        label: "Stock Adjustments",
        description: "Inventory discrepancy audit",
        icon: FileBarChart,
      },
    ],
  },
  {
    label: "Purchases",
    items: [
      {
        id: "purchases",
        label: "Purchase Report",
        description: "Received supplier purchases",
        icon: ShoppingCart,
      },
      {
        id: "suppliers",
        label: "Supplier Purchases",
        description: "Spend and outstanding by supplier",
        icon: Users,
      },
    ],
  },
  {
    label: "Finance",
    items: [
      {
        id: "expenses",
        label: "Expenses",
        description: "Manual and purchase-linked register",
        icon: WalletCards,
      },
      {
        id: "cash-flow",
        label: "Cash Flow",
        description: "Money in, money out and channels",
        icon: WalletCards,
      },
      {
        id: "gross-profit",
        label: "Gross Profit",
        description: "Revenue, COGS and gross margin",
        icon: FileBarChart,
      },
    ],
  },
  {
    label: "Customers & Staff",
    items: [
      {
        id: "customers",
        label: "Customers",
        description: "Spend, loyalty and customer type",
        icon: Users,
      },
      {
        id: "staff",
        label: "Staff Activity",
        description: "Employee operational activity",
        icon: Users,
      },
    ],
  },
];
const allReports = reportGroups.flatMap((group) => group.items);

async function api(url, options) {
  const response = await resourceFetch(url, options);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "Unable to load report");
  return json.data;
}
function presetRange(preset) {
  const now = new Date(),
    from = new Date(now),
    to = new Date(now);
  if (preset === "yesterday") {
    from.setDate(now.getDate() - 1);
    to.setDate(now.getDate() - 1);
  }
  if (preset === "7days") from.setDate(now.getDate() - 6);
  if (preset === "30days") from.setDate(now.getDate() - 29);
  if (preset === "month") from.setDate(1);
  if (preset === "lastMonth") {
    from.setMonth(now.getMonth() - 1, 1);
    to.setDate(0);
  }
  if (preset === "year") {
    from.setMonth(0, 1);
  }
  return { dateFrom: iso(from), dateTo: iso(to) };
}
function Kpis({ items = [] }) {
  if (!items.length) return null;
  return (
    <section className="rr-kpis">
      {items.map((item) => (
        <article className="card rr-kpi" key={item.label}>
          <p>{item.label}</p>
          {item.type === "unavailable" ? (
            <>
              <strong className="is-muted">Not available</strong>
              <small>{item.note}</small>
            </>
          ) : (
            <strong className={item.type === "money" && Number(item.value) < 0 ? "rr-tone-red" : undefined}>{formatKpi(item)}</strong>
          )}
        </article>
      ))}
    </section>
  );
}
function ChartCard({ title, children }) {
  return (
    <section className="card p-5">
      <h2 className="font-extrabold">{title}</h2>
      <div className="mt-4 h-64 sm:h-72">{children}</div>
    </section>
  );
}
function Overview({ data, openReport, allowed }) {
  const trend = data.charts?.trend || [],
    movement = data.charts?.movement || [];
  return (
    <>
      <Kpis items={visibleKpis(data.kpis)} />
      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[1.4fr_.6fr]">
        <ChartCard title="Sales trend">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend}>
              <defs>
                <linearGradient id="reportGreen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1f6b45" stopOpacity={0.24} />
                  <stop offset="95%" stopColor="#1f6b45" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value, name) => [
                  name === "revenue" ? money(value) : value,
                  name,
                ]}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke="#1f6b45"
                fill="url(#reportGreen)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
        <BarList title="Money movement" items={movement} label="label" value="value" />
      </div>
      <section className="mt-8">
        <h2 className="text-xl font-extrabold">Detailed reports</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Pick a report to see every record behind these numbers.
        </p>
        <div className="report-library mt-4">
          {reportGroups
            .map((group) => ({
              ...group,
              items: group.items.filter(
                (item) => item.id !== "overview" && allowed.includes(item.id),
              ),
            }))
            .filter((group) => group.items.length)
            .map((group) => (
              <section className="report-group" key={group.label}>
                <h3 className="report-group-title">
                  {group.label}
                  <span>{group.items.length}</span>
                </h3>
                <div className="card overflow-hidden">
                  {group.items.map((item) => (
                    <button
                      type="button"
                      className="report-row"
                      onClick={() => openReport(item.id)}
                      key={item.id}
                    >
                      <span className="consult-kpi-icon !size-9">
                        <item.icon size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">
                          {item.label}
                        </span>
                        <span className="block truncate text-xs text-[var(--muted)]">
                          {item.description}
                        </span>
                      </span>
                      <ChevronRight
                        size={17}
                        className="shrink-0 text-[var(--muted)]"
                      />
                    </button>
                  ))}
                </div>
              </section>
            ))}
        </div>
      </section>
    </>
  );
}

const CHIPS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["7days", "Last 7 days"],
  ["30days", "Last 30 days"],
  ["month", "This month"],
  ["lastMonth", "Last month"],
  ["year", "This year"],
  ["custom", "Custom"],
];
const validReport = (value) => (allReports.some((item) => item.id === value) ? value : "overview");
// Registers list one row per invoice line, so an invoice number alone repeats.
const rowKey = (page) => (row, index) => `${row.id || row.invoice || row.purchase || page}-${row.line ?? index}`;

function ReportCharts({ report, charts }) {
  if (!charts) return null;
  if (charts.ranking?.length)
    return <BarList title="Top products by revenue" items={charts.ranking.slice(0, 8)} label="product" value="revenue" />;
  if (charts.customerTypes?.length)
    return <BarList title="Revenue by customer type" items={charts.customerTypes} label="label" value="value" />;
  if (report === "cash-flow" && charts.breakdown?.length)
    return <BarList title="Money in by payment method" items={charts.breakdown.map((item) => ({ ...item, method: humanize(item.method) }))} label="method" value="moneyIn" />;
  if (charts.breakdown?.length) {
    const first = charts.breakdown[0];
    return (
      <BarList
        title={report === "expenses" ? "Expenses by source" : "Breakdown"}
        items={charts.breakdown.map((item) => ({ ...item, label: humanize(item.label ?? item.method) }))}
        label="label"
        value={first.value !== undefined ? "value" : "amount"}
      />
    );
  }
  return null;
}

export default function ReportsWorkspace({ initialReport = "overview" }) {
  const [report, setReport] = useState(() => validReport(initialReport)),
    [data, setData] = useState(null),
    [loadedReport, setLoadedReport] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [reloadKey, setReloadKey] = useState(0),
    [preset, setPreset] = useState("30days"),
    [dates, setDates] = useState(() => presetRange("30days")),
    [search, setSearch] = useState(""),
    [debounced, setDebounced] = useState(""),
    [page, setPage] = useState(1),
    [sort, setSort] = useState(""),
    [order, setOrder] = useState("desc"),
    [extra, setExtra] = useState({});
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  // Keep the open report in the address bar so Back returns to the list and a
  // refresh or shared link reopens the same report.
  useEffect(() => {
    const onPop = () => {
      const next = validReport(new URLSearchParams(window.location.search).get("report"));
      setReport(next);
      setSearch("");
      setSort("");
      setExtra({});
      setPage(1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const query = useMemo(
    () =>
      new URLSearchParams({
        ...dates,
        search: debounced,
        page: String(page),
        limit: "25",
        sort,
        order,
        ...Object.fromEntries(serializedFilterEntries(extra)),
      }).toString(),
    [dates, debounced, page, sort, order, extra],
  );
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    api(`/api/reports/${report}?${query}`, { signal: controller.signal })
      .then((result) => {
        if (active) {
          setData(result);
          setLoadedReport(report);
          setError("");
        }
      })
      .catch((failure) => active && failure.name !== "AbortError" && setError(failure.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      controller.abort();
    };
  }, [report, query, reloadKey]);
  function choosePreset(value) {
    setPreset(value);
    if (value !== "custom") setDates(presetRange(value));
    setPage(1);
  }
  function openReport(value) {
    const next = validReport(value);
    if (next === report) return;
    setReport(next);
    setSearch("");
    setSort("");
    setExtra({});
    setPage(1);
    const url = next === "overview" ? window.location.pathname : `${window.location.pathname}?report=${next}`;
    window.history.pushState(null, "", url);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function sortBy(key) {
    if (sort === key) setOrder(order === "desc" ? "asc" : "desc");
    else {
      setSort(key);
      setOrder("desc");
    }
    setPage(1);
  }
  async function exportCsv() {
    try {
      const response = await fetch(
        `/api/reports/${report}?${query}&format=csv`,
      );
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error);
      }
      const blob = await response.blob(),
        url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = `oushadi-${report}-report.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Report exported.");
    } catch (failure) {
      toast.error(failure.message || "Unable to export the report.");
    }
  }
  const allowed = data?.access?.allowed || ["overview"],
    selected = allReports.find((item) => item.id === report),
    pagination = data?.pagination || { page: 1, pages: 1, total: 0, limit: 25 },
    live = LIVE_REPORTS.has(report),
    ready = data && loadedReport === report,
    refreshing = loading && ready,
    columns = ready ? data.columns || [] : [],
    rows = ready ? data.rows || [] : [],
    filtersActive = Boolean(debounced) || Object.values(extra).some((value) => (Array.isArray(value) ? value.length : value)),
    period = live ? "Live stock, as of now" : periodLabel(dates.dateFrom, dates.dateTo);
  const multiFilter = (key, label, all, options) => (
    <MultiSelectFilter
      label={label}
      placeholder={all}
      clearLabel={all}
      values={extra[key] || []}
      options={options}
      onChange={(values) => {
        setExtra({ ...extra, [key]: values });
        setPage(1);
      }}
    />
  );
  return (
    <div className="report-print">
      <header className="rr-header">
        <div className="min-w-0">
          {report !== "overview" && (
            <button type="button" className="report-controls rr-back" onClick={() => openReport("overview")}>
              <ChevronLeft size={16} />
              All reports
            </button>
          )}
          <h1 className="text-3xl font-extrabold tracking-tight">
            {report === "overview" ? "Reports" : (ready && data.title) || selected?.label || "Reports"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            {report === "overview"
              ? "How the shop is doing, with every detailed report one tap away."
              : (ready && data.description) || selected?.description}
          </p>
          <p className="rr-period">
            <CalendarDays size={14} aria-hidden="true" />
            {period}
          </p>
        </div>
        <div className="report-actions rr-actions">
          {data?.access?.canExport && report !== "overview" && (
            <button className="btn" onClick={exportCsv} disabled={!ready || !rows.length}>
              <Download size={17} />
              Export CSV
            </button>
          )}
          <button className="btn" onClick={() => window.print()} disabled={!ready}>
            <Printer size={17} />
            Print
          </button>
        </div>
      </header>
      <section className="report-controls card rr-controls">
        <label className="report-picker">
          <span className="sr-only">Report</span>
          <FileBarChart size={17} aria-hidden="true" />
          <select className="field" value={report} onChange={(event) => openReport(event.target.value)}>
            {reportGroups.map((group) => {
              const items = group.items.filter((item) => allowed.includes(item.id) || item.id === report);
              return items.length ? (
                <optgroup label={group.label} key={group.label}>
                  {items.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </label>
        {live ? (
          <p className="rr-live-note">Stock reports show current quantities, so the date range does not apply.</p>
        ) : (
          <div className="chip-row flex min-w-0 gap-2 lg:flex-wrap" role="group" aria-label="Period">
            {CHIPS.map(([value, label]) => (
              <button type="button" className="sales-filter-chip" aria-pressed={preset === value} onClick={() => choosePreset(value)} key={value}>
                {label}
              </button>
            ))}
          </div>
        )}
        {!live && preset === "custom" && (
          <div className="rr-custom-dates">
            <label className="date-prefix">
              <span>From</span>
              <input className="field" type="date" value={dates.dateFrom} max={dates.dateTo || undefined} onChange={(event) => { setDates({ ...dates, dateFrom: event.target.value }); setPage(1); }} />
            </label>
            <label className="date-prefix">
              <span>To</span>
              <input className="field" type="date" value={dates.dateTo} min={dates.dateFrom || undefined} onChange={(event) => { setDates({ ...dates, dateTo: event.target.value }); setPage(1); }} />
            </label>
          </div>
        )}
      </section>
      {error && !refreshing ? (
        <section className="card grid min-h-72 place-items-center p-8 text-center">
          <div>
            <FileBarChart className="mx-auto text-[var(--red)]" />
            <h2 className="mt-4 font-extrabold">Could not load {selected?.label || "the report"}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            <button className="btn mt-4" onClick={() => setReloadKey((value) => value + 1)}>
              <RefreshCw size={16} />
              Try again
            </button>
          </div>
        </section>
      ) : !ready ? (
        <div aria-busy="true" aria-label="Loading report">
          <section className="rr-kpis">
            {Array.from({ length: 4 }, (_, index) => (
              <div className="card h-24 loading-shimmer" key={index} />
            ))}
          </section>
          <section className="card mt-4 h-80 loading-shimmer" />
        </div>
      ) : report === "overview" ? (
        <Overview data={data} openReport={openReport} allowed={allowed} />
      ) : (
        <div className={refreshing ? "rr-refreshing" : undefined} aria-busy={refreshing || undefined}>
          {refreshing && <span className="rr-progress" aria-hidden="true" />}
          <Kpis items={visibleKpis(data.kpis)} />
          {!columns.length ? (
            <section className="card rr-empty">
              <FileBarChart size={30} aria-hidden="true" />
              <h2>{report === "gross-profit" ? "Gross profit is not calculated yet" : "This report has no records to list"}</h2>
              <p>{data.description}</p>
            </section>
          ) : (
            <>
              <ReportCharts report={report} charts={data.charts} />
              <section className="card rr-records">
                <div className="report-controls rr-toolbar">
                  <label className="rr-search">
                    <Search size={17} aria-hidden="true" />
                    <input className="field" type="search" aria-label="Search this report" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this report" />
                  </label>
                  {report === "sales" && (
                    <>
                      {multiFilter("paymentMethod", "Payment methods", "All payment methods", ["CASH", "UPI", "CARD", "BANK"].map((value) => ({ value, label: humanize(value) })))}
                      {multiFilter("saleType", "Sale types", "All sale types", [
                        { value: "PACKAGE", label: "Package" },
                        { value: "LOOSE", label: "Loose" },
                        { value: "MIXTURE", label: "Mixture" },
                        { value: "MIXED", label: "Mixed invoice" },
                      ])}
                    </>
                  )}
                  {report === "expenses" &&
                    multiFilter("source", "Expense sources", "All expense sources", [
                      { value: "MANUAL", label: "Manual" },
                      { value: "PURCHASE", label: "Purchase-linked" },
                    ])}
                  {report === "expiry" &&
                    multiFilter("expiryRange", "Expiry ranges", "Expired and next 90 days", [
                      { value: "expired", label: "Expired" },
                      { value: "30", label: "Within 30 days" },
                      { value: "60", label: "Within 60 days" },
                      { value: "90", label: "Within 90 days" },
                    ])}
                  <div className="rr-sort-mobile">
                    <select
                      className="field"
                      aria-label="Sort by"
                      value={sort}
                      onChange={(event) => {
                        setSort(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Default order</option>
                      {columns.map((column) => (
                        <option value={column.key} key={column.key}>
                          {column.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn rr-order"
                      disabled={!sort}
                      onClick={() => setOrder(order === "desc" ? "asc" : "desc")}
                      aria-label={order === "desc" ? "Sorted high to low. Switch to low to high" : "Sorted low to high. Switch to high to low"}
                    >
                      {order === "desc" ? <ArrowDown size={17} /> : <ArrowUp size={17} />}
                    </button>
                  </div>
                </div>
                {rows.length ? (
                  <>
                    <div className="rr-desktop">
                      <RecordsTable report={report} columns={columns} rows={rows} sort={sort} order={order} onSort={sortBy} rowKey={rowKey(page)} />
                    </div>
                    <div className="rr-mobile">
                      <RecordCards report={report} columns={columns} rows={rows} rowKey={rowKey(page)} />
                    </div>
                    <div className="report-controls">
                      <Pager pagination={pagination} page={page} setPage={(value) => { setPage(value); document.querySelector(".rr-records")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} disabled={loading} />
                    </div>
                  </>
                ) : (
                  <div className="rr-empty is-inline">
                    <Search size={26} aria-hidden="true" />
                    <h2>{filtersActive ? "No records match these filters" : live ? "Nothing to show right now" : "No records in this period"}</h2>
                    <p>{filtersActive ? "Clear the search or filters to see every record." : live ? "This list fills in as stock changes." : "Pick a longer period to see more records."}</p>
                    {filtersActive && (
                      <button type="button" className="btn" onClick={() => { setSearch(""); setExtra({}); setPage(1); }}>
                        Clear search and filters
                      </button>
                    )}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
