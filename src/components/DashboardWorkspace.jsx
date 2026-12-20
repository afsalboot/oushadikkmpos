"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { resourceFetch } from "@/lib/resource-fetch";
import { dashboardToday } from "@/lib/dashboard-dates";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Boxes,
  CalendarClock,
  CircleCheck,
  ReceiptText,
  RefreshCw,
  Truck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const money = (v) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(v || 0));
const num = (v) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Number(v || 0));
const fmt = (v, o = { dateStyle: "medium" }) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...o }).format(new Date(v));
const axisMoney = (v) => (v >= 100000 ? `₹${num(v / 100000)}L` : v >= 1000 ? `₹${num(v / 1000)}K` : `₹${v}`);

const RANGES = [["today", "Today"], ["yesterday", "Yesterday"], ["7d", "7 days"], ["week", "This week"], ["month", "This month"], ["custom", "Custom"]];
const PREVIOUS = { today: "yesterday", yesterday: "the day before", "7d": "the previous 7 days", week: "last week", month: "last month", custom: "the previous period" };
const HERO_TITLES = { today: "Today's sales", yesterday: "Yesterday's sales", "7d": "Sales in the last 7 days", week: "Sales this week", month: "Sales this month", custom: "Sales for these dates" };
const PERIOD = { today: "Today", yesterday: "Yesterday", "7d": "Last 7 days", week: "This week", month: "This month", custom: "Selected dates" };
const METHODS = { CASH: "Cash", UPI: "UPI", CARD: "Card", BANK: "Bank", CREDIT: "Credit" };
const UNIT_GROUPS = { ml: "Liquids", g: "Powders" };
// Payment colours follow the method, never its rank; checked for colour-blind separation, and every slice is also labelled in text.
const PAY_COLORS = { CASH: "#0f6b3f", UPI: "#2f7fd6", BANK: "#e0a43a", CARD: "#c2477e", CREDIT: "#6a4ce2" };
const payColor = (method) => PAY_COLORS[method] || "#7d8a80";

async function api(url, signal) {
  const r = await resourceFetch(url, { cache: "no-store", signal });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j.data;
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

function Card({ title, sub, action, children, className = "" }) {
  return (
    <section className={`card db-card ${className}`}>
      <div className="db-card-head">
        <div className="min-w-0">
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function MoreLink({ href, children }) {
  return <Link href={href} className="db-more">{children}<ArrowRight size={14} aria-hidden="true" /></Link>;
}

function Empty({ children }) {
  return <p className="db-empty">{children}</p>;
}

function Delta({ value, against, className = "" }) {
  if (value == null) return <p className={`db-delta is-flat ${className}`}>Nothing to compare with {against}</p>;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={`db-delta ${up ? "is-up" : "is-down"} ${className}`}>
      <Icon size={14} aria-hidden="true" />
      <span>{up ? "Up" : "Down"} {num(Math.abs(value))}%</span> vs {against}
    </p>
  );
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="db-tip">
      <p>{label}</p>
      {payload.map((row) => (
        <p key={row.dataKey}>
          <i style={{ background: row.color }} aria-hidden="true" />
          {row.dataKey === "sales" ? "This period" : "Previous"} <b>{money(row.value)}</b>
        </p>
      ))}
    </div>
  );
}

function SalesTrend({ data }) {
  const { chart, current, previous } = data.salesOverview;
  const against = PREVIOUS[data.range] || "the previous period";
  if (!chart.some((x) => x.sales || x.previous)) {
    return (
      <div className="db-hero-empty">
        <p>No sales in this period yet.</p>
        <Link href="/sales" className="btn btn-primary">Start a sale</Link>
      </div>
    );
  }
  if (chart.length <= 1) {
    const top = Math.max(current, previous, 1);
    return (
      <div className="db-compare" aria-label="Sales compared with the previous period">
        {[[PERIOD[data.range] || "This period", current, ""], [against.charAt(0).toUpperCase() + against.slice(1), previous, "is-prev"]].map(([label, value, tone]) => (
          <div key={label} className={tone}>
            <p><span>{label}</span><b>{money(value)}</b></p>
            <span className="db-compare-track"><span style={{ width: `${Math.max(value ? 2 : 0, (value / top) * 100)}%` }} /></span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="db-trend">
      <div className="db-legend" aria-hidden="true">
        <span><i className="is-now" />This period</span>
        <span><i className="is-prev" />{against.charAt(0).toUpperCase() + against.slice(1)}</span>
      </div>
      <div className="db-trend-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart} barGap={2} barCategoryGap={chart.length > 14 ? "18%" : "28%"} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="rgba(255,255,255,.09)" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "rgba(255,255,255,.72)", fontSize: 11 }} minTickGap={14} />
            <YAxis axisLine={false} tickLine={false} width={46} tick={{ fill: "rgba(255,255,255,.72)", fontSize: 11 }} tickFormatter={axisMoney} />
            <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,.07)" }} />
            <Bar dataKey="previous" fill="rgba(255,255,255,.32)" radius={[4, 4, 0, 0]} maxBarSize={18} />
            <Bar dataKey="sales" fill="#8ad7a6" radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function SalesHero({ data }) {
  const { kpis } = data;
  const against = PREVIOUS[data.range] || "the previous period";
  return (
    <section className="db-hero" aria-labelledby="db-sales-title">
      <div className="db-hero-numbers">
        <p id="db-sales-title" className="db-hero-label">{HERO_TITLES[data.range] || "Sales"}</p>
        <p className="db-hero-value">{money(kpis.sales)}</p>
        <Delta value={kpis.comparisons.sales} against={against} />
        <dl className="db-hero-stats">
          <div><dt>Orders</dt><dd>{num(kpis.orders)}</dd></div>
          <div><dt>Average order</dt><dd>{money(kpis.averageOrderValue)}</dd></div>
          <div><dt>Gross profit <span>(est.)</span></dt><dd>{money(kpis.profit)}</dd></div>
        </dl>
      </div>
      <SalesTrend data={data} />
    </section>
  );
}

function Attention({ data }) {
  const rows = [
    { key: "low", n: data.kpis.lowStock, icon: AlertTriangle, tone: "warn", href: "/reports?report=low-stock", title: (n) => `${n} ${n === 1 ? "product is" : "products are"} low on stock`, none: "No products below reorder level" },
    { key: "expiring", n: data.notifications?.expiring || 0, icon: CalendarClock, tone: "warn", href: "/reports?report=expiry", title: (n) => `${n} ${n === 1 ? "batch expires" : "batches expire"} within ${data.expiryWarningDays} days`, none: `Nothing expires in the next ${data.expiryWarningDays} days` },
    { key: "expired", n: data.expiredCount || 0, icon: Ban, tone: "critical", href: "/reports?report=expiry", title: (n) => `${n} expired ${n === 1 ? "batch" : "batches"} still in stock`, note: data.blockExpiredSales ? "Sales of these batches are blocked" : "These can still be sold, with a warning", none: "No expired stock on the shelf" },
  ];
  const count = rows.reduce((sum, row) => sum + (row.n ? 1 : 0), 0);
  return (
    <Card title="Needs attention" sub={count ? `${count} of 3 checks need action` : "All stock checks are clear"} className="db-attn">
      <ul className="db-attn-list">
        {rows.map((row) => {
          const Icon = row.n ? row.icon : CircleCheck;
          const body = (
            <>
              <span className={`db-attn-icon ${row.n ? `is-${row.tone}` : "is-ok"}`}><Icon size={17} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <b>{row.n ? row.title(row.n) : row.none}</b>
                {row.n > 0 && row.note && <small>{row.note}</small>}
              </span>
              {row.n > 0 && <ArrowRight size={16} className="db-attn-go" aria-hidden="true" />}
            </>
          );
          return <li key={row.key}>{row.n ? <Link href={row.href} className="db-attn-row">{body}</Link> : <div className="db-attn-row is-clear">{body}</div>}</li>;
        })}
      </ul>
    </Card>
  );
}

function RecentSales({ rows, open }) {
  return (
    <Card title="Recent sales" action={<MoreLink href="/sales/recent">All sales</MoreLink>} className="db-recent">
      {rows.length ? (
        <ul className="db-list">
          {rows.map((sale) => (
            <li key={sale._id}>
              <button type="button" className="db-row db-row-button" onClick={() => open(sale)}>
                <span className="db-row-icon"><ReceiptText size={16} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <b className="truncate">{sale.customerSnapshot?.name || "Walk-in customer"}</b>
                  <small className="truncate">{dashboardToday(new Date(sale.createdAt)) === dashboardToday() ? fmt(sale.createdAt, { timeStyle: "short" }) : fmt(sale.createdAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · {sale.payments?.map((p) => METHODS[p.method] || p.method).join(" + ") || "—"}</small>
                </span>
                <strong>{money(sale.total)}</strong>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty>Completed sales show up here.</Empty>}
    </Card>
  );
}

function TopProducts({ rows }) {
  const top = Math.max(...rows.map((x) => x.revenue), 1);
  return (
    <Card title="Top products" sub="By revenue" action={<MoreLink href="/reports?report=product-sales">Product sales</MoreLink>} className="db-top">
      {rows.length ? (
        <ol className="db-list db-ranked">
          {rows.map((x, i) => (
            <li key={x.id} className="db-row">
              <span className="db-rank">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="db-row-line"><b className="truncate">{x.name}</b><strong>{money(x.revenue)}</strong></span>
                <small className="truncate">{x.category} · {num(x.quantity)} sold</small>
                <span className="db-meter" aria-hidden="true"><span style={{ width: `${(x.revenue / top) * 100}%` }} /></span>
              </span>
            </li>
          ))}
        </ol>
      ) : <Empty>Best sellers show up after the first sale.</Empty>}
    </Card>
  );
}

function Payments({ rows: raw }) {
  const rows = [...raw].sort((a, b) => b.amount - a.amount);
  const total = rows.reduce((sum, x) => sum + Number(x.amount || 0), 0);
  return (
    <Card title="Payments received" sub={rows.length ? `${money(total)} in total` : undefined} action={<MoreLink href="/reports?report=payment-methods">Details</MoreLink>} className="db-pay">
      {rows.length ? (
        <>
          <div className="db-stack" role="img" aria-label={rows.map((x) => `${METHODS[x.method] || x.method} ${x.percent}%`).join(", ")}>
            {rows.map((x) => <span key={x.method} style={{ flexGrow: Math.max(Number(x.amount) || 0, 0.0001), background: payColor(x.method) }} />)}
          </div>
          <ul className="db-list db-pay-list">
            {rows.map((x) => (
              <li key={x.method} className="db-row">
                <i className="db-dot" style={{ background: payColor(x.method) }} aria-hidden="true" />
                <b className="flex-1">{METHODS[x.method] || x.method}</b>
                <small>{num(x.percent)}%</small>
                <strong>{money(x.amount)}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : <Empty>The split between cash, UPI and other methods shows up after sales.</Empty>}
    </Card>
  );
}

function Stock({ data }) {
  const expiring = [...(data.expired || []).map((x) => ({ ...x, isExpired: true })), ...(data.expiring || [])];
  const groups = Object.entries(data.inventory?.groups || {}).filter(([, v]) => v);
  return (
    <Card title="Stock" sub="Current stock, whatever period is picked" action={<MoreLink href="/products">Products</MoreLink>} className="db-stock">
      <div className="db-stock-grid">
        <div>
          <h3>Low stock</h3>
          {data.lowStock.length ? (
            <ul className="db-list">
              {data.lowStock.map((x) => (
                <li key={x.id} className="db-low">
                  <span className="db-row-line"><b className="truncate">{x.name}</b><small>{num(x.current)} of {num(x.reorder)} {x.unit}</small></span>
                  <span className="db-meter is-low" aria-hidden="true"><span style={{ width: `${Math.min(100, x.reorder ? (x.current / x.reorder) * 100 : 0)}%` }} /></span>
                </li>
              ))}
            </ul>
          ) : <Empty>Every product is above its reorder level.</Empty>}
        </div>
        <div>
          <h3>Expiry</h3>
          {expiring.length ? (
            <ul className="db-list">
              {expiring.map((x) => (
                <li key={`${x.isExpired ? "x" : "e"}-${x.id}`} className="db-row">
                  <span className="min-w-0 flex-1">
                    <b className="truncate">{x.product}</b>
                    <small className="truncate">Batch {x.batch} · {fmt(x.expiryDate)}</small>
                  </span>
                  <span className={`db-tag ${x.isExpired || x.days <= 7 ? "is-critical" : x.days <= 30 ? "is-warn" : ""}`}>{x.isExpired ? "Expired" : x.days === 1 ? "1 day" : `${x.days} days`}</span>
                </li>
              ))}
            </ul>
          ) : <Empty>No batches expire in the next {data.expiryWarningDays} days.</Empty>}
        </div>
        <div>
          <h3>Inventory</h3>
          <p className="db-inv-value"><small>Value at selling price</small><b>{money(data.inventory?.sellingValue)}</b></p>
          {groups.length > 0 && (
            <dl className="db-inv-groups">
              {groups.map(([unit, value]) => <div key={unit}><dt>{UNIT_GROUPS[unit] || unit.charAt(0).toUpperCase() + unit.slice(1)}</dt><dd>{num(value)} {unit}</dd></div>)}
            </dl>
          )}
          {data.features?.loose && data.opened?.length > 0 && (
            <p className="db-inv-note">{data.opened.length} opened {data.opened.length === 1 ? "package" : "packages"} on the shelf: {data.opened.slice(0, 2).map((x) => `${x.product} (${num(x.open)} ${x.unit})`).join(", ")}{data.opened.length > 2 ? "…" : ""}</p>
          )}
        </div>
      </div>
    </Card>
  );
}

function MoneyCard({ data }) {
  const latest = data.purchases?.latest;
  return (
    <Card title="Money" sub={PERIOD[data.range]} action={<MoreLink href="/accounts">Accounts</MoreLink>} className="db-money">
      <dl className="db-ledger">
        <div><dt>Gross sales</dt><dd>{money(data.financial.sales)}</dd></div>
        <div><dt>Expenses</dt><dd className={data.financial.expenses ? "is-out" : ""}>{data.financial.expenses ? "−" : ""}{money(data.financial.expenses)}</dd></div>
        <div><dt>Gross profit <span>(est.)</span></dt><dd>{money(data.financial.profit)}</dd></div>
        <div className="is-total"><dt>Net cash movement<small>Payments received minus expenses paid</small></dt><dd className={data.financial.netMovement < 0 ? "is-out" : ""}>{money(data.financial.netMovement)}</dd></div>
      </dl>
      <Link href="/purchases" className="db-purchase">
        <span className="db-row-icon"><Truck size={16} aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <b>Purchases: {money(data.purchases?.total)}</b>
          <small className="truncate">{data.purchases?.count ? `${data.purchases.count} ${data.purchases.count === 1 ? "order" : "orders"}${latest ? ` · latest ${latest.purchaseNumber}${latest.supplierId?.name ? ` from ${latest.supplierId.name}` : ""}` : ""}` : "No purchases in this period"}</small>
        </span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </Card>
  );
}

function Categories({ rows }) {
  return (
    <Card title="Sales by category" action={<MoreLink href="/reports?report=sales">Sales report</MoreLink>} className="db-cats">
      {rows.length ? (
        <ul className="db-list">
          {rows.map((x) => (
            <li key={x.name} className="db-low">
              <span className="db-row-line"><b className="truncate">{x.name}</b><strong>{money(x.value)} <small>{num(x.percent)}%</small></strong></span>
              <span className="db-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, x.percent)}%` }} /></span>
            </li>
          ))}
        </ul>
      ) : <Empty>Category totals show up after sales.</Empty>}
    </Card>
  );
}

function Activity({ data }) {
  const rows = [];
  if (data.consultation) rows.push({ key: "consult", label: "Consultations", detail: `${num(data.consultation.count)} ${data.consultation.count === 1 ? "visit" : "visits"}`, value: money(data.consultation.collection), href: "/consultations" });
  if (data.fees) {
    rows.push({ key: "cfee", label: "Consultation fees in sales", detail: "Charged at the sales counter", value: money(data.fees.consultationFee), href: "/reports?report=service-fees" });
    rows.push({ key: "tfee", label: "Treatment fees", detail: "Charged at the sales counter", value: money(data.fees.treatmentFee), href: "/reports?report=service-fees" });
  }
  rows.push({ key: "wholesale", label: "Wholesale", detail: `${num(data.wholesale?.invoices)} ${data.wholesale?.invoices === 1 ? "invoice" : "invoices"} · ${num(data.wholesale?.customers)} ${data.wholesale?.customers === 1 ? "customer" : "customers"}${data.wholesale?.discount ? ` · ${money(data.wholesale.discount)} discount` : ""}`, value: money(data.wholesale?.revenue), href: "/reports?report=wholesale-sales" });
  if (data.features?.loose) rows.push({ key: "loose", label: "Loose sales", detail: `${num(data.loose?.count)} ${data.loose?.count === 1 ? "line" : "lines"}${Object.entries(data.loose?.quantities || {}).filter(([, v]) => v).map(([u, v]) => ` · ${num(v)} ${u}`).join("")}`, value: money(data.loose?.revenue), href: "/reports?report=loose-sales" });
  if (data.features?.mix) rows.push({ key: "mix", label: "Custom mixes", detail: `${num(data.mixtures?.count)} ${data.mixtures?.count === 1 ? "mix" : "mixes"} sold`, value: money(data.mixtures?.revenue), href: "/reports?report=custom-mix" });
  return (
    <Card title="Other sales" sub={`${PERIOD[data.range] || "This period"}, counted apart from product sales`} className="db-activity">
      <ul className="db-list db-activity-list">
        {rows.map((row) => (
          <li key={row.key}>
            <Link href={row.href} className="db-row db-row-button">
              <span className="min-w-0 flex-1"><b className="truncate">{row.label}</b><small className="truncate">{row.detail}</small></span>
              <strong>{row.value}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Totals({ totals }) {
  const items = [
    ["Products", totals.products, Boxes, "/products"],
    ["Customers", totals.customers, Users, "/customers"],
    ["Suppliers", totals.suppliers, Truck, "/suppliers"],
    ["Staff", totals.staff, UserRound, "/staff"],
  ];
  return (
    <nav className="db-totals" aria-label="Store records">
      {items.map(([label, value, Icon, href]) => (
        <Link key={label} href={href} className="card">
          <Icon size={17} aria-hidden="true" />
          <span>{label}</span>
          <b>{num(value)}</b>
        </Link>
      ))}
    </nav>
  );
}

function InvoiceDialog({ sale, close }) {
  const ref = useRef(null);
  const pressRef = useRef(false); // backdrop close needs the press to start on the backdrop too
  useEffect(() => { const element = ref.current; element.showModal(); return () => element.close(); }, []);
  return (
    <dialog ref={ref} aria-label={`Invoice ${sale.invoiceNumber}`} className="consult-dialog" onCancel={(event) => { event.preventDefault(); close(); }} onPointerDown={(event) => { pressRef.current = event.target === ref.current; }} onClick={(event) => { if (event.target === ref.current && pressRef.current) close(); }}>
      <div className="consult-dialog-head">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-extrabold">{sale.invoiceNumber}</h2>
          <p className="text-sm text-[var(--muted)]">{sale.customerSnapshot?.name || "Walk-in customer"} · {fmt(sale.createdAt, { dateStyle: "medium", timeStyle: "short" })}</p>
        </div>
        <button type="button" className="checkout-close" onClick={close} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="consult-dialog-body">
        <ul className="db-invoice-items">
          {sale.items.map((x, i) => (
            <li key={i}><span className="min-w-0 flex-1"><b>{x.name}</b><small>{num(x.quantity)} × {money(x.unitPrice ?? (x.quantity ? x.total / x.quantity : x.total))}</small></span><strong>{money(x.total)}</strong></li>
          ))}
        </ul>
        <dl className="db-ledger mt-4">
          {sale.payments?.map((p, i) => <div key={i}><dt>{METHODS[p.method] || p.method}</dt><dd>{money(p.amount)}</dd></div>)}
          <div className="is-total"><dt>Total</dt><dd>{money(sale.total)}</dd></div>
        </dl>
        <Link href={`/sales/${sale._id}`} className="btn mt-4 w-full">Open full invoice <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </dialog>
  );
}

function Skeleton() {
  return (
    <div className="db-grid" aria-hidden="true">
      <div className="db-hero db-skel loading-shimmer" />
      {["db-attn", "db-recent", "db-top", "db-pay"].map((area) => <div key={area} className={`card db-card db-skel loading-shimmer ${area}`} />)}
    </div>
  );
}

export default function DashboardWorkspace() {
  const [range, setRange] = useState("today"),
    [data, setData] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [invoice, setInvoice] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [fromDate, setFromDate] = useState(() => dashboardToday());
  const [toDate, setToDate] = useState(() => dashboardToday());
  const [customDates, setCustomDates] = useState(() => ({ from: dashboardToday(), to: dashboardToday() }));
  const customValid = Boolean(fromDate && toDate && fromDate <= toDate);
  useEffect(() => {
    let active = true;
    let controller;
    let pending = false;
    let needsRefresh = false;
    const refresh = () => {
      if (document.hidden || pending) return;
      pending = true;
      const request = new AbortController();
      controller = request;
      const params = new URLSearchParams({ range });
      if (range === "custom") { params.set("from", customDates.from); params.set("to", customDates.to); }
      api(`/api/dashboard?${params}`, request.signal)
        .then((v) => { if (active && !request.signal.aborted) { setData(v); setError(""); } })
        .catch((e) => { if (active && !request.signal.aborted) setError(e.message); })
        .finally(() => {
          pending = false;
          if (active && !request.signal.aborted) setLoading(false);
          if (active && needsRefresh) { needsRefresh = false; refresh(); }
        });
    };
    const changed = () => { if (pending) needsRefresh = true; else refresh(); };
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("oushadi-data-changed", changed);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("oushadi-data-changed", changed);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [range, refreshKey, customDates]);

  const pickRange = (value) => {
    if (range === value) return;
    setRange(value); setLoading(true); setData(null); setError("");
  };
  const firstName = data?.currentUser?.name ? String(data.currentUser.name).trim().split(/\s+/)[0] : "";

  return (
    <div className="db">
      <header className="db-head">
        <div className="min-w-0">
          <h1>{greeting()}{firstName ? `, ${firstName}` : ""}</h1>
          <p>
            {fmt(new Date(), { weekday: "long", day: "numeric", month: "long" })}
            {data?.storeName ? ` · ${data.storeName}` : ""}
            {data?.generatedAt ? <span className="db-updated"> · Updated {fmt(data.generatedAt, { timeStyle: "short" })}</span> : null}
          </p>
        </div>
        <button type="button" className="btn db-refresh" disabled={loading} onClick={() => { setLoading(true); setRefreshKey((value) => value + 1); }} aria-label="Refresh dashboard" title="Refresh dashboard">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} aria-hidden="true" /><span>Refresh</span>
        </button>
      </header>

      <div className="db-ranges" role="group" aria-label="Period">
        {RANGES.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={range === value} onClick={() => pickRange(value)}>{label}</button>
        ))}
      </div>

      {range === "custom" && (
        <form className="card db-custom" onSubmit={(event) => {
          event.preventDefault();
          if (!customValid) return;
          setLoading(true); setData(null); setError("");
          setCustomDates({ from: fromDate, to: toDate });
        }}>
          <label><span className="label">From</span><input type="date" className="field" value={fromDate} max={toDate || undefined} required onChange={(event) => setFromDate(event.target.value)} /></label>
          <label><span className="label">To</span><input type="date" className="field" value={toDate} min={fromDate || undefined} required onChange={(event) => setToDate(event.target.value)} /></label>
          <button type="submit" className="btn btn-primary" disabled={!customValid || loading}>Show these dates</button>
          <p className={customValid ? "" : "is-error"} role="status">
            {customValid ? `Showing ${fmt(customDates.from)} to ${fmt(customDates.to)}, both days included.` : "Pick both dates, with From on or before To."}
          </p>
        </form>
      )}

      {error && !data && (
        <div className="card db-error" role="alert">
          <p><b>The dashboard could not load.</b> {error}</p>
          <button type="button" className="btn" onClick={() => { setError(""); setLoading(true); setRefreshKey((value) => value + 1); }}><RefreshCw size={16} aria-hidden="true" /> Try again</button>
        </div>
      )}
      {error && data && <p role="status" className="db-stale">Could not refresh ({error}). Showing figures from {fmt(data.generatedAt, { timeStyle: "short" })}.</p>}

      {!data ? (!error && <Skeleton />) : (
        <div className="db-grid">
          <SalesHero data={data} />
          <Attention data={data} />
          <RecentSales rows={data.recentTransactions} open={setInvoice} />
          <TopProducts rows={data.topProducts} />
          <Payments rows={data.payments} />
          <Stock data={data} />
          <MoneyCard data={data} />
          <Categories rows={data.categories} />
          <Activity data={data} />
          <Totals totals={data.totals} />
        </div>
      )}
      {invoice && <InvoiceDialog sale={invoice} close={() => setInvoice(null)} />}
    </div>
  );
}
