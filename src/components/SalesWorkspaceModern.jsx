"use client";
/* eslint-disable react-hooks/set-state-in-effect */
import Link from "next/link";
import LoadingShimmer, { LoadingPlaceholder } from "@/components/LoadingShimmer";
import PageShimmer from "@/components/PageShimmer";
import { useRouter } from "next/navigation";
import { saleEditCart } from "@/lib/sale-edit";
import ExternalPurchaseModal from "@/components/ExternalPurchaseModal";
import { isExternalPurchase } from "@/lib/external-purchase";
import {checkoutFetch} from "@/lib/checkout-request";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Barcode,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FlaskConical,
  Minus,
  Package,
  Pause,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import ExpiredStockWarning from "@/components/ExpiredStockWarning";
import CartCustomerFields from "@/components/CartCustomerFields";
import { setCartItemWholesale } from "@/lib/wholesale";
import { saleFreeQuantity } from "@/lib/sale-free-quantity";
import { calculateSalePricing } from "@/services/pricing.service";
import { SALES_FIRST_PAGE, SALES_INDEX_URL, SALES_STOCK_IDS, peekSalesResource, peekSalesDisplayDetail, loadSalesResource, loadSalesDetail, subscribeSalesCache, salesPerf } from '@/lib/sales-resources';
import { useSalesCacheScope } from '@/components/SalesCacheContext';
import { searchSalesIndex } from '@/lib/sales-search';
const currencyFormatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }), quantityFormatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const money = v => currencyFormatter.format(Number(v || 0)), num = v => quantityFormatter.format(Number(v || 0));
const api = async (u, o) => {
  const r = await checkoutFetch(u, o),
    j = await r.json();
  if (!r.ok) throw Object.assign(Error(j.error), { status: r.status });
  return j.data;
};
const sealed = (p) => Number(p.stock?.sealedPackages || 0),
  opened = (p) => Number(p.stock?.openQuantity || 0),
  stock = (p) =>
    Number(
      p.loosePricingMethod === "count_based"
        ? p.stock?.sealedPackages
        : p.stock?.totalBaseQuantity || 0,
    ),
  countBased = (p) => p.loosePricingMethod === "count_based",
  looseUnit = (p) => (countBased(p) ? p.looseUnit || "tablet" : p.baseUnit),
  plannedOpen = (p) =>
    (p.openPackageCounts || []).reduce(
      (sum, count) => sum + Number(count || 0),
      0,
    ),
  looseAvailable = (p) =>
    countBased(p)
      ? opened(p) +
        (p.looseConversionType === "fixed"
          ? sealed(p) * Number(p.unitsPerPackage || 0)
          : plannedOpen(p))
      : stock(p);
const total = (i) =>
  i.kind === "MIX"
    ? i.packageSellingPrice
    : i.saleMode === "WHOLESALE"
      ? i.wholesaleTotal
    : i.saleMode === "LOOSE"
      ? Number(i.looseQuantity) * i.loosePricePerUnit
      : i.quantity * i.packageSellingPrice;
function scrollSalesCategories(direction) {
  const strip = document.querySelector("#sales-category-filters");
  if (!strip) return;
  const categories = [...strip.children].filter(
    (category) => category instanceof HTMLElement,
  );
  if (!categories.length) return;
  const origin = categories[0].offsetLeft,
    current = strip.scrollLeft,
    firstVisible = Math.max(
      0,
      categories.findIndex(
        (category) =>
          category.offsetLeft - origin + category.offsetWidth > current + 2,
      ),
    ),
    targetIndex = Math.min(
      categories.length - 1,
      Math.max(0, firstVisible + direction * 4),
    );
  strip.scrollTo({
    left: categories[targetIndex].offsetLeft - origin,
    behavior: "smooth",
  });
}
function Badge({ children, t = "gray" }) {
  const c = {
    gray: "bg-[#eff2ee] text-[#627066]",
    green: "bg-emerald-50 text-emerald-700",
    blue: "bg-blue-50 text-blue-700",
    orange: "bg-orange-50 text-orange-700",
    red: "bg-red-50 text-red-700",
  };
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${c[t]}`}
    >
      {children}
    </span>
  );
}
function Step({ value, max, onChange }) {
  const [draft, setDraft] = useState(null);
  function commit() {
    if (draft === null) return;
    const quantity = Number(draft);
    setDraft(null);
    if (!Number.isInteger(quantity) || quantity < 1) return toast.error("Enter a whole quantity of at least 1.");
    if (quantity > max) return toast.error(`Only ${max} available for this sale.`);
    onChange(quantity);
  }
  return (
    <div className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--line)] bg-white">
      <button
        type="button"
        className="grid size-9 place-items-center text-[var(--green)] disabled:cursor-not-allowed disabled:text-gray-300"
        disabled={value <= 1}
        aria-label="Decrease quantity"
        onClick={() => onChange(Math.max(1, value - 1))}
      >
        <Minus size={14} />
      </button>
      <input type="number" inputMode="numeric" min="1" max={max} step="1"
        className="h-9 w-16 min-w-0 border-x border-[var(--line)] bg-white px-1 text-center text-sm font-bold tabular-nums"
        aria-label="Product quantity" value={draft ?? String(value)}
        onChange={event => setDraft(event.target.value)} onBlur={commit}
        onFocus={event => event.currentTarget.select()}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } if (event.key === "Escape") { setDraft(null); } }} />
      <button
        type="button"
        className="grid size-9 place-items-center text-[var(--green)] disabled:cursor-not-allowed disabled:text-gray-300"
        disabled={value >= max}
        aria-label="Increase quantity"
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
function LooseQuantity({ item, onChange }) {
  const [draft, setDraft] = useState(String(item.looseQuantity));
  useEffect(() => setDraft(String(item.looseQuantity)), [item.looseQuantity]);
  function commit() {
    const quantity = Number(draft),
      available = looseAvailable(item);
    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      (countBased(item) && !Number.isInteger(quantity))
    ) {
      setDraft(String(item.looseQuantity));
      return toast.error(
        countBased(item)
          ? `${looseUnit(item)} quantity must be a whole number`
          : "Loose quantity must be greater than zero",
      );
    }
    if (quantity > available) {
      setDraft(String(item.looseQuantity));
      return toast.error(
        `Only ${num(available)} ${looseUnit(item)} is planned for this sale. Remove and add the item again to open another package.`,
      );
    }
    onChange(quantity);
  }
  return (
    <div className="inline-flex h-10 items-stretch overflow-hidden rounded-xl border border-[var(--line)] bg-white">
      <input
        className="w-20 min-w-0 px-2 text-right text-sm font-extrabold outline-none"
        type="number"
        min={countBased(item) ? 1 : 0.01}
        max={looseAvailable(item)}
        step={countBased(item) ? 1 : "any"}
        inputMode={countBased(item) ? "numeric" : "decimal"}
        aria-label={`Edit loose quantity for ${item.name}`}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) =>
          event.key === "Enter" && event.currentTarget.blur()
        }
        onFocus={(event) => event.currentTarget.select()}
      />
      <span className="grid min-w-10 place-items-center border-l border-[var(--line)] bg-[#f4f7f3] px-2 text-xs font-extrabold text-[var(--muted)]">
        {looseUnit(item)}
      </span>
    </div>
  );
}
function QuickSell({ p, close, add }) {
  const isCount = countBased(p),
    unit = looseUnit(p),
    canP = p.allowPackageSale && sealed(p) > 0,
    canL =
      p.allowLooseSale &&
      (isCount ? opened(p) > 0 || sealed(p) > 0 : stock(p) > 0);
  const [m, setM] = useState(canP ? "PACKAGE" : "LOOSE"),
    [q, setQ] = useState(1),
    [l, setL] = useState(""),
    [openCounts, setOpenCounts] = useState([]),
    [opening, setOpening] = useState(false),
    [countEntry, setCountEntry] = useState("");
  const requested = Number(l),
    knownAvailable = isCount
      ? p.looseConversionType === "fixed"
        ? opened(p) + sealed(p) * Number(p.unitsPerPackage || 0)
        : opened(p) + openCounts.reduce((sum, count) => sum + count, 0)
      : stock(p);
  const chips =
      unit === "ml" ? [50, 100, 200] : unit === "g" ? [25, 50, 100] : [1, 3, 6],
    bad =
      m === "LOOSE"
        ? !(requested > 0) ||
          (isCount && !Number.isInteger(requested)) ||
          (p.looseConversionType !== "count_on_open" &&
            requested > knownAvailable)
        : q > sealed(p);
  function addLine(counts = openCounts) {
    add({
      ...p,
      kind: "PRODUCT",
      saleMode: m,
      quantity: q,
      looseQuantity: requested,
      openPackageCounts: counts,
      baseUnit: unit,
    });
  }
  function continueSale() {
    if (m === "PACKAGE")
      return add({
        ...p,
        kind: "PRODUCT",
        saleMode: m,
        quantity: q,
        looseQuantity: 0,
        openPackageCounts: [],
      });
    if (
      isCount &&
      p.looseConversionType === "count_on_open" &&
      requested > knownAvailable
    ) {
      if (openCounts.length >= sealed(p))
        return toast.error(
          `No sealed ${p.packageType}s are available to open.`,
        );
      setOpening(true);
      return;
    }
    addLine();
  }
  function confirmOpen() {
    const count = Number(countEntry);
    if (!countEntry.trim())
      return toast.error(
        `Enter the number of ${unit}s in this ${p.packageType}.`,
      );
    if (!Number.isInteger(count))
      return toast.error(
        `${unit.charAt(0).toUpperCase() + unit.slice(1)} quantity must be a whole number.`,
      );
    if (count <= 0)
      return toast.error(
        `Enter the number of ${unit}s in this ${p.packageType}.`,
      );
    const next = [...openCounts, count],
      available = opened(p) + next.reduce((sum, value) => sum + value, 0);
    setOpenCounts(next);
    setCountEntry("");
    if (available >= requested) {
      setOpening(false);
      addLine(next);
    } else if (next.length >= sealed(p))
      toast.error(`No sealed ${p.packageType}s are available to open.`);
  }
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4">
      <section
        className="card max-h-[94vh] w-full max-w-lg overflow-y-auto overscroll-contain p-6"
        role="dialog"
        aria-modal="true"
        aria-label={`Sell ${p.name}`}
      >
        <div className="flex justify-between">
          <div>
            <Badge t="green">{p.categoryId?.name}</Badge>
            <h2 className="mt-3 text-2xl font-extrabold">{p.name}</h2>
            <p className="mt-1 text-sm font-bold text-[var(--green)]">
              {p.stockLabel}
            </p>
            <ExpiredStockWarning product={p} />
          </div>
          <button onClick={close}>
            <X />
          </button>
        </div>
        {canP && canL && (
          <div className="mt-5 grid grid-cols-2 rounded-xl bg-[#f1f4f0] p-1">
            <button
              className={`rounded-lg p-3 font-extrabold ${m === "PACKAGE" ? "bg-white text-[var(--green)] shadow" : "text-[var(--muted)]"}`}
              onClick={() => setM("PACKAGE")}
            >
              <Package className="mr-2 inline" size={16} />
              Full {p.packageType}
            </button>
            <button
              className={`rounded-lg p-3 font-extrabold ${m === "LOOSE" ? "bg-white text-orange-700 shadow" : "text-[var(--muted)]"}`}
              onClick={() => setM("LOOSE")}
            >
              <Sparkles className="mr-2 inline" size={16} />
              Loose
            </button>
          </div>
        )}
        <div className="mt-5 rounded-xl border p-5">
          {m === "PACKAGE" ? (
            <div className="flex justify-between">
              <span>
                <b>Package quantity</b>
                <small className="block text-[var(--muted)]">
                  {sealed(p)} available
                </small>
              </span>
              <Step value={q} max={sealed(p)} onChange={setQ} />
            </div>
          ) : (
            <>
              <div className="flex justify-between gap-3">
                <span>
                  <b>Loose quantity</b>
                  <small className="block text-[var(--muted)]">
                    {isCount
                      ? `${num(opened(p))} ${unit}s open · ${sealed(p)} sealed ${p.packageType}${sealed(p) === 1 ? "" : "s"}`
                      : `${num(stock(p))} ${unit} available`}
                  </small>
                </span>
                <b className="shrink-0">
                  {money(p.loosePricePerUnit)} / {unit}
                </b>
              </div>
              <div className="mt-4 flex gap-2">
                {chips.map((v) => (
                  <button
                    type="button"
                    className={`rounded-lg border px-3 py-2 text-xs font-bold ${requested === v ? "border-orange-400 bg-orange-50" : ""}`}
                    key={v}
                    onClick={() => setL(String(v))}
                  >
                    {v} {unit}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex rounded-xl border">
                <input
                  autoFocus
                  className="min-w-0 flex-1 px-4 py-3 outline-none"
                  type="number"
                  min={isCount ? 1 : 0.01}
                  step={isCount ? 1 : "any"}
                  value={l}
                  onChange={(e) => setL(e.target.value)}
                  placeholder="Custom quantity"
                />
                <b className="border-l px-4 py-3">{unit}</b>
              </div>
            </>
          )}
        </div>
        <div className="mt-5 flex justify-between">
          <span>
            <small className="block text-[13px] font-medium text-[var(--muted)]">
              Line total
            </small>
            <b className="text-2xl">
              {money(
                m === "LOOSE"
                  ? Number(l || 0) * p.loosePricePerUnit
                  : q * p.packageSellingPrice,
              )}
            </b>
          </span>
          <button
            disabled={bad}
            className="btn btn-primary"
            onClick={continueSale}
          >
            <ShoppingCart size={17} />
            Add to sale
          </button>
        </div>
      </section>
      {opening && (
        <div className="fixed inset-0 z-[110] grid place-items-center bg-black/55 p-4">
          <section
            className="card w-full max-w-md p-6"
            role="dialog"
            aria-modal="true"
          >
            <p className="text-[13px] font-semibold text-[var(--green)]">
              {openCounts.length
                ? "Another Jar Required"
                : `Open ${p.packageType} for loose sale`}
            </p>
            <h3 className="mt-2 text-xl font-extrabold">{p.name}</h3>
            <p className="mt-3 text-sm">
              <b>Package:</b> 1 {p.packageType} = {p.packageSize}{" "}
              {p.packageUnit || p.baseUnit}
            </p>
            <p className="mt-3 text-sm text-[var(--muted)]">
              {openCounts.length
                ? `Only ${num(opened(p) + openCounts.reduce((sum, value) => sum + value, 0))} loose ${unit}s are currently available. ${num(requested - opened(p) - openCounts.reduce((sum, value) => sum + value, 0))} more are required.`
                : `The number of ${unit}s inside this ${p.packageType} is not predefined.`}
            </p>
            <label className="mt-5 block">
              <span className="label">
                {unit.charAt(0).toUpperCase() + unit.slice(1)} count
              </span>
              <div className="flex rounded-xl border">
                <input
                  autoFocus
                  className="min-w-0 flex-1 px-4 py-3 outline-none"
                  type="number"
                  min="1"
                  step="1"
                  value={countEntry}
                  onChange={(event) => setCountEntry(event.target.value)}
                />
                <b className="border-l px-4 py-3">{unit}s</b>
              </div>
            </label>
            <p className="mt-3 text-xs text-[var(--muted)]">
              Sealed stock: {sealed(p) - openCounts.length} {p.packageType}
              {sealed(p) - openCounts.length === 1 ? "" : "s"}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button className="btn" onClick={() => setOpening(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={confirmOpen}>
                Open {p.packageType}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
const heldTime = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
function heldAgo(iso, now) {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hr${hours === 1 ? "" : "s"} ago`;
}
function HeldSaleCard({ sale, now, onResume, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const amount = sale.cart.reduce((sum, item) => sum + total(item), 0);
  const customer = sale.customer || sale.cartCustomer?.selected || null;
  const customerName = customer?.name || sale.cartCustomer?.name || "";
  const customerPhone = customer?.phone || sale.cartCustomer?.phone || "";
  const names = sale.cart.map((item) => item.name).filter(Boolean);
  const preview = names.slice(0, 3);
  return (
    <li className="rounded-[var(--radius-card)] border border-[var(--line)] bg-white p-4 shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--line-strong)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-extrabold">{sale.label}</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--muted)]">
              <Clock3 size={12} aria-hidden="true" />
              <time dateTime={sale.heldAt} title={heldTime.format(new Date(sale.heldAt))}>{heldAgo(sale.heldAt, now)}</time>
            </span>
          </div>
          <p className="mt-1 truncate text-sm text-[var(--muted)]">
            {!customerName && !customerPhone ? "Walk-in customer"
              : sale.label.startsWith(customerName || customerPhone) ? (customerName && customerPhone ? customerPhone : "Customer")
              : <><b className="font-semibold text-[var(--ink)]">{customerName || customerPhone}</b>{customerName && customerPhone ? ` · ${customerPhone}` : ""}</>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-extrabold tabular-nums text-[var(--green)]">{money(amount)}</p>
          <p className="text-xs font-semibold text-[var(--muted)]">{sale.cart.length} {sale.cart.length === 1 ? "item" : "items"}</p>
        </div>
      </div>
      {preview.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`Items in ${sale.label}`}>
          {preview.map((name, index) => (
            <li key={`${name}-${index}`} className="max-w-full truncate rounded-md bg-[var(--panel-soft)] px-2 py-1 text-xs font-medium text-[var(--ink)]">{name}</li>
          ))}
          {names.length > preview.length && (
            <li className="rounded-md px-1 py-1 text-xs font-semibold text-[var(--muted)]">+{names.length - preview.length} more</li>
          )}
        </ul>
      )}
      {confirming ? (
        <div className="mt-4 flex flex-col gap-2 rounded-[var(--radius-control)] border border-[#ecc8c3] bg-[var(--red-soft)] p-3 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <p className="text-sm font-semibold text-[var(--red)]">Remove {sale.label}? Its cart will be lost.</p>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" className="btn !min-h-10" autoFocus onClick={() => setConfirming(false)}>Keep</button>
            <button type="button" className="btn btn-danger !min-h-10 !bg-white" onClick={() => onRemove(sale)}>
              <Trash2 size={16} /> Remove
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-[auto_1fr] gap-2 sm:flex sm:justify-end">
          <button type="button" className="btn btn-danger !min-h-11" aria-label={`Remove ${sale.label}`} onClick={() => setConfirming(true)}>
            <Trash2 size={16} /><span className="hidden min-[380px]:inline">Remove</span>
          </button>
          <button type="button" className="btn btn-primary !min-h-11 sm:min-w-40" onClick={() => onResume(sale)}>
            <ShoppingCart size={16} /> Resume sale
          </button>
        </div>
      )}
    </li>
  );
}
function HeldSalesModal({ sales, currentCartCount = 0, onClose, onResume, onRemove }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const combined = sales.reduce((sum, sale) => sum + sale.cart.reduce((lineSum, item) => lineSum + total(item), 0), 0);
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[95] bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-[96] flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[var(--radius-dialog)] bg-white shadow-[var(--shadow-lg)] outline-none [animation:sheet-rise_240ms_cubic-bezier(.2,.85,.25,1)_both] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[88dvh] sm:w-[calc(100%_-_2rem)] sm:max-w-2xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-dialog)] sm:[animation:none]">
          <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-[var(--line-strong)] sm:hidden" aria-hidden="true" />
          <header className="flex shrink-0 items-start gap-3 border-b border-[var(--line)] px-4 pb-3 pt-3 sm:px-6 sm:pt-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green)]" aria-hidden="true"><Pause size={20} /></span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-lg font-extrabold leading-tight sm:text-xl">
                Held sales{sales.length ? <span className="ml-2 align-middle text-sm font-bold text-[var(--muted)]">{sales.length}</span> : null}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-[var(--muted)]">
                {sales.length ? `${money(combined)} waiting across ${sales.length} ${sales.length === 1 ? "order" : "orders"}.` : "Orders you put on hold appear here."}
              </Dialog.Description>
            </div>
            <Dialog.Close className="btn !min-h-10 !w-10 shrink-0 !p-0" aria-label="Close held sales"><X size={18} /></Dialog.Close>
          </header>
          <div className="flex-1 overflow-y-auto overscroll-contain bg-[var(--panel-soft)] px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
            {sales.length > 0 && currentCartCount > 0 && (
              <p className="mb-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-[#cfe3d5] bg-[var(--green-soft)] px-3 py-2.5 text-sm text-[var(--green-dark)]">
                <Sparkles size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>Your current cart ({currentCartCount} {currentCartCount === 1 ? "item" : "items"}) will be held when you resume another sale. Nothing is lost.</span>
              </p>
            )}
            {sales.length ? (
              <ul className="grid gap-3">
                {sales.map((sale) => (
                  <HeldSaleCard key={sale.id} sale={sale} now={now} onResume={onResume} onRemove={onRemove} />
                ))}
              </ul>
            ) : (
              <div className="grid min-h-56 place-items-center rounded-[var(--radius-card)] border border-dashed border-[var(--line-strong)] bg-white px-6 py-8 text-center">
                <div>
                  <span className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--green-soft)] text-[var(--green)]"><Pause size={22} /></span>
                  <strong className="mt-3 block text-base">No held sales</strong>
                  <p className="mx-auto mt-1 max-w-xs text-sm text-[var(--muted)]">Tap <b>New sale</b> while a cart has items to hold it here and serve the next customer.</p>
                  <Dialog.Close className="btn mt-4">Back to sale</Dialog.Close>
                </div>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export default function SalesWorkspaceModern({ editSaleId = null }) {
  const cacheScope = useSalesCacheScope();
  const router = useRouter();
  const [editingSale, setEditingSale] = useState(null);
  const [editingMixIndex, setEditingMixIndex] = useState(undefined);
  const [editLoading, setEditLoading] = useState(Boolean(editSaleId));
  const [editError, setEditError] = useState("");
  const loadedEditRef = useRef(false);
  const [productReload, setProductReload] = useState(0);
  // The server and first browser render must use the same empty snapshot.
  // Restore private browser cache data in the effects below, after hydration.
  const [productPagination, setProductPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [productLoading, setProductLoading] = useState(true);
  const [salesIndex, setSalesIndex] = useState(undefined);
  const [stockMembership, setStockMembership] = useState({});
  const [detailLoading, setDetailLoading] = useState(false);
  const detailSelection = useRef(false);
  const mountStart = useRef(performance.now());
  const warmMount = useRef(false);
  const browsePages = useRef(new Map());
  const [productError, setProductError] = useState('');
  const [pageSelection, setPageSelection] = useState({ key: '', page: 1 });
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const confirmAction = useConfirm();
  const heldSaleCount = useRef(0), activeHeldLabel = useRef(null);
  const [mode, setMode] = useState("PRODUCT"),
    [pane, setPane] = useState("browse"),
    [products, setProducts] = useState([]),
    [categories, setCategories] = useState([]),
    [settings, setSettings] = useState(null),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All"),
    [cart, setCart] = useState([]),
    [wholesaleDiscountEnabled, setWholesaleDiscountEnabled] = useState(false),
    [saleCustomer, setSaleCustomer] = useState(null),
    [cartCustomer, setCartCustomer] = useState({}),
    [heldSales, setHeldSales] = useState([]),
    [heldOpen, setHeldOpen] = useState(false),
    [quick, setQuick] = useState(null),
    [externalPurchase, setExternalPurchase] = useState(null),
    [mix, setMix] = useState([]),
    [mixName, setMixName] = useState(""),
    [pack, setPack] = useState("Bottle"),
    [packPrice, setPackPrice] = useState(""),
    [checkout, setCheckout] = useState(false),
    [customers, setCustomers] = useState([]),
    [customerMode, setCustomerMode] = useState("NEW"),
    [customerId, setCustomerId] = useState(""),
    [payment, setPayment] = useState("CASH"),
    [saving, setSaving] = useState(false);
  const stockFilter = mode === 'PRODUCT' && SALES_STOCK_IDS[filter];
  const stockEntries = stockMembership[stockFilter];
  const stockIds = useMemo(() => stockEntries ? new Set(stockEntries.ids) : undefined, [stockEntries]);
  const localSearch = Boolean(!editSaleId && salesIndex?.complete && (!stockFilter || stockIds));
  const localQuery = localSearch ? search.trim() : '';
  const activeSearch = localSearch ? search.trim() : debouncedSearch;
  const productQueryKey = JSON.stringify([mode, filter, activeSearch]);
  const browseKey = JSON.stringify([mode, filter, '']);
  const productPage = pageSelection.key === productQueryKey ? pageSelection.page : !activeSearch ? browsePages.current.get(browseKey) || 1 : 1;
  const localResults = useMemo(() => {
    if (!localSearch) return null;
    const start = performance.now();
    const result = searchSalesIndex(salesIndex.rows, { search, mode, filter, page: productPage, stockIds });
    salesPerf('local-search', start, { matches: result.pagination.total });
    return result;
  }, [localSearch, salesIndex, search, mode, filter, productPage, stockIds]);
  const visiblePagination = localResults?.pagination || productPagination;
  const stockPageIds = stockFilter && localResults ? localResults.rows.map(row => row._id).join(',') : '';
  const browsingLoading = !localSearch && productLoading;
  // Index rows are compact. Load the selling details for the visible page in one
  // request, so tapping a card adds it at once instead of waiting on the server.
  const missingDetailIds = !editSaleId && localResults && !stockFilter
    ? localResults.rows.map(row => String(row._id)).filter(id => !peekSalesDisplayDetail(id, cacheScope)).join(',')
    : '';
  useEffect(() => {
    if (!missingDetailIds) return;
    const timer = setTimeout(() => {
      loadSalesResource('/api/products?sales=true&ids=' + missingDetailIds, { scope: cacheScope }).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [missingDetailIds, cacheScope]);
  useEffect(() => {
    if (editSaleId) return;
    warmMount.current = Boolean(peekSalesResource(SALES_FIRST_PAGE, cacheScope));
    let active = true;
    const refresh = () => {
      loadSalesResource(SALES_INDEX_URL, { scope: cacheScope }).then(index => { if (active) setSalesIndex(index); }).catch(error => {
        if (active && [401, 403].includes(error.status)) { setSalesIndex(undefined); setProducts([]); setProductError(error.message); }
      });
    };
    const changed = () => {
      setSalesIndex(peekSalesResource(SALES_INDEX_URL, cacheScope));
      setProductReload(value => value + 1);
      const rows = peekSalesResource('/api/categories?context=sale', cacheScope);
      if (rows) setCategories(rows);
      if (!peekSalesResource(SALES_INDEX_URL, cacheScope)) setProducts([]);
      setStockMembership(Object.fromEntries(Object.values(SALES_STOCK_IDS).map(url => [url, peekSalesResource(url, cacheScope)])));
    };
    refresh();
    const unsubscribe = subscribeSalesCache(changed);
    return () => { active = false; unsubscribe(); };
  }, [editSaleId, cacheScope]);
  useEffect(() => {
    if (editSaleId || !stockFilter || !salesIndex?.complete) return;
    let active = true;
    const cached = peekSalesResource(stockFilter, cacheScope);
    if (cached) setStockMembership(current => ({ ...current, [stockFilter]: cached }));
    loadSalesResource(stockFilter, { scope: cacheScope }).then(result => {
      if (active) setStockMembership(current => ({ ...current, [stockFilter]: result }));
    }).catch(error => { if (active && error.name !== 'AbortError') setProductError(error.message); });
    return () => { active = false; };
  }, [editSaleId, stockFilter, cacheScope, salesIndex?.complete]);
  useEffect(() => {
    if (editSaleId || (!products.length && !localResults?.rows.length)) return;
    if (mountStart.current === null) return;
    salesPerf(warmMount.current ? 'cached-grid-render' : 'cold-grid-render', mountStart.current, { count: localResults?.rows.length || products.length });
    mountStart.current = null;
  }, [editSaleId, products, localResults]);
  useEffect(() => {
    if (localSearch) { setDebouncedSearch(''); return; }
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search, localSearch]);
  useEffect(() => {
    if (editSaleId && (!editingSale || String(editingSale._id) !== editSaleId)) return;
    if (stockFilter && localSearch && salesIndex?.complete && !stockIds) { setProductLoading(true); return; }
    // Local typing never fetches a page. Index rows remain selectable via one detail read.
    if (localQuery) { setProductLoading(false); setProductError(''); return; }
    if (stockFilter && localSearch) {
      setProductLoading(false); setProductError('');
      if (!stockPageIds || stockPageIds.split(',').every(id => peekSalesDisplayDetail(id, cacheScope))) return;
      const controller = new AbortController();
      loadSalesResource('/api/products?sales=true&ids=' + stockPageIds, { scope: cacheScope })
        .catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') setProductError(error.message); });
      return () => controller.abort();
    }
    const controller = new AbortController();
    const params = new URLSearchParams({ sales: 'true', page: String(productPage), limit: '50' });
    if (!localSearch && debouncedSearch) params.set('search', debouncedSearch);
    if (mode === 'MIX') params.set('mode', 'mix');
    else if (filter === 'Low Stock') params.set('stock', 'low');
    else if (filter === 'Opened Stock') params.set('stock', 'opened');
    else if (filter === 'Loose Sale') params.set('loose', 'true');
    else if (filter !== 'All') {
      const category = categories.find(row => row.name === filter);
      if (!category) return;
      params.set('category', category._id);
    }
    const url = editSaleId ? `/api/sales/${encodeURIComponent(editSaleId)}?edit=true&view=products&${params}` : '/api/products?' + params;
    const cached = editSaleId ? undefined : peekSalesResource(url, cacheScope);
    if (cached) { setProducts(cached.rows); setProductPagination(cached.pagination); }
    setProductLoading(!cached);
    setProductError('');
    if (cached && localSearch) return;
    (editSaleId ? api(url) : loadSalesResource(url, { scope: cacheScope })).then(result => {
      if (!controller.signal.aborted) { setProducts(result.rows); setProductPagination(result.pagination); }
    }).catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') {
      setProductError(error.message);
      if ([401, 403].includes(error.status)) { setProducts([]); setSalesIndex(undefined); }
    } })
      .finally(() => { if (!controller.signal.aborted) setProductLoading(false); });
    return () => controller.abort();
  }, [editSaleId, editingSale, productPage, debouncedSearch, mode, filter, categories, productReload, localSearch, localQuery, cacheScope, stockFilter, stockIds, stockPageIds, salesIndex?.complete]);
  useEffect(() => {
    if (editSaleId) return;
    try {
      const saved = sessionStorage.getItem("oushadi-preselected-customer");
      if (saved) { const customer = JSON.parse(saved); setSaleCustomer(customer); setCartCustomer({ name: customer.name || "", phone: customer.phone || "", selected: customer }); setWholesaleDiscountEnabled(customer.customerType === "WHOLESALE"); }
    } catch {}
  }, [editSaleId]);
  useEffect(() => {
    if (!editSaleId) {
      if (loadedEditRef.current) {
        setEditingSale(null);
        setEditLoading(false);
        setEditError("");
        setCart([]);
        setCartCustomer({});
        setSaleCustomer(null);
        setWholesaleDiscountEnabled(false);
        setQuick(null);
        setMix([]);
        setEditingMixIndex(undefined);
      }
      loadedEditRef.current = false;
      return;
    }
    loadedEditRef.current = true;
    let active = true;
    setEditLoading(true);
    setEditError("");
    api(`/api/sales/${encodeURIComponent(editSaleId)}?edit=true`).then(({ sale, products: available, customer }) => {
      const billedCart = saleEditCart(sale, available);
      if (!active) return;
      setProducts([]);
      setCart(billedCart);
      setEditingSale(sale);
      setSaleCustomer(customer);
      setWholesaleDiscountEnabled(customer?.customerType === "WHOLESALE" || sale.saleType === "WHOLESALE" || sale.items.some(item => Number(item.wholesaleDiscountPercent) > 0));
      setCartCustomer({ name: sale.customerSnapshot?.name || "", phone: sale.customerSnapshot?.phone || "", selected: customer,
        doctorName: sale.customerSnapshot?.doctorName || "", ...sale.supplyContext,
        consultationFeeEnabled: Number(sale.consultationFee) > 0, consultationFee: sale.consultationFee || "",
        treatmentFeeEnabled: Number(sale.treatmentFee) > 0, treatmentFee: sale.treatmentFee || "" });
    }).catch(error => { if (active) { setEditError(error.message); toast.error(error.message); } })
      .finally(() => { if (active) setEditLoading(false); });
    return () => { active = false; };
  }, [editSaleId]);
  useEffect(() => {
    const customerButton = document.querySelector(".sales-cart-customer"),
      header = customerButton?.parentElement;
    if (!customerButton || !header || !saleCustomer) return;
    const clearCustomer = () => {
      setSaleCustomer(null);
      sessionStorage.removeItem("oushadi-preselected-customer");
      toast.success("Customer removed. Sale changed to walk-in.");
    };
    header.classList.add("sales-cart-has-customer");
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "sales-cart-customer-remove";
    removeButton.title = "Remove customer";
    removeButton.setAttribute(
      "aria-label",
      `Remove ${saleCustomer.name} from current sale`,
    );
    removeButton.textContent = "×";
    removeButton.addEventListener("click", clearCustomer);
    header.appendChild(removeButton);
    return () => {
      removeButton.removeEventListener("click", clearCustomer);
      removeButton.remove();
      header.classList.remove("sales-cart-has-customer");
    };
  }, [saleCustomer, mode]);
  useEffect(() => {
    if (mode !== "PRODUCT") return;
    const customerButton = document.querySelector(".sales-cart-customer");
    if (!customerButton) return;
    customerButton.disabled = true;
    customerButton.tabIndex = -1;
    customerButton.title = "Customer is selected during checkout";
    customerButton.setAttribute("aria-disabled", "true");
    return () => {
      customerButton.tabIndex = 0;
      customerButton.removeAttribute("aria-disabled");
    };
  }, [mode]);
  useEffect(() => {
    loadSalesResource("/api/categories?context=sale", { scope: cacheScope })
      .then(setCategories)
      .catch((e) => toast.error(e.message));
    api("/api/settings?view=sales")
      .then(setSettings)
      .catch(() => {});
  }, [editSaleId, cacheScope]);
  useEffect(() => {
    if (mode === "MIX") return;
    const strip = document.querySelector("#sales-category-filters");
    if (!strip) return;
    const leftControl = strip.nextElementSibling,
      rightControl = leftControl?.nextElementSibling;
    const update = () => {
      const atStart = strip.scrollLeft <= 2,
        atEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
      leftControl?.toggleAttribute("hidden", atStart);
      rightControl?.toggleAttribute("hidden", atEnd);
    };
    update();
    strip.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(strip);
    return () => {
      strip.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, [mode, products.length]);
  useEffect(() => {
    if (mode !== "MIX") return;
    const heading = [...document.querySelectorAll("h2")].find(
        (node) => node.textContent?.trim() === "Build Ayurvedic mixture",
      ),
      panel = heading?.closest("aside"),
      layout = panel?.parentElement,
      workspace = layout?.parentElement,
      empty = !mix.length;
    panel?.classList.add("sales-mix-panel");
    panel?.classList.toggle("sales-mix-builder-empty", empty);
    layout?.classList.add("sales-mix-grid");
    layout?.classList.toggle("sales-mix-grid-empty", empty);
    workspace?.classList.toggle("sales-mix-workspace", !empty);
    return () => {
      panel?.classList.remove("sales-mix-panel", "sales-mix-builder-empty");
      layout?.classList.remove("sales-mix-grid", "sales-mix-grid-empty");
      workspace?.classList.remove("sales-mix-workspace");
    };
  }, [mode, mix.length]);
  useEffect(() => {
    if (mode !== "PRODUCT") return;
    const button = document.querySelector("[data-cart-payment]");
    if (!button) return;
    const panel = button.closest("aside"),
      layout = panel?.parentElement,
      workspace = layout?.parentElement,
      empty = !cart.length;
    panel?.classList.add("sales-cart-panel");
    panel?.classList.toggle("sales-cart-empty", empty);
    layout?.classList.add("sales-cart-grid");
    workspace?.classList.toggle("sales-cart-workspace", !empty);
    const openCheckout = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const fields = document.querySelectorAll("#cart-customer-fields input, #cart-customer-fields select, #cart-customer-fields textarea, [data-consultation-fee], [data-treatment-fee]");
      for (const field of fields) if (!field.reportValidity()) return;
      window.dispatchEvent(
        new CustomEvent("oushadi-open-checkout", {
          detail: { cart, source: "PROCEED_PAYMENT", wholesaleDiscountEnabled, cartCustomer, settings, editingSale, saleType: editingSale?.saleType },
        }),
      );
    };
    button.addEventListener("click", openCheckout, { capture: true });
    const handlePaymentShortcut = (event) => {
      if (
        event.key !== "Enter" || event.defaultPrevented || event.repeat ||
        event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
        event.shiftKey || button.disabled ||
        document.querySelector('[role="dialog"], [aria-modal="true"]') ||
        event.target?.closest?.(
          'input, textarea, select, button, a, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="combobox"], [role="listbox"], [role="menu"]',
        )
      ) return;
      event.preventDefault();
      button.click();
    };
    window.addEventListener("keydown", handlePaymentShortcut);
    return () => {
      button.removeEventListener("click", openCheckout, { capture: true });
      window.removeEventListener("keydown", handlePaymentShortcut);
      panel?.classList.remove("sales-cart-panel", "sales-cart-empty");
      layout?.classList.remove("sales-cart-grid");
      workspace?.classList.remove("sales-cart-workspace");
    };
  }, [cart, mode, wholesaleDiscountEnabled, cartCustomer, settings, editingSale]);
  useEffect(() => {
    const completed = (event) => {
      setCartCustomer({});
      setCart([]);
      setWholesaleDiscountEnabled(false);
      setEditingSale(null);
      if (event.detail?.edited) router.replace("/sales");
      setProductReload(value => value + 1);
    };
    window.addEventListener("oushadi-sale-complete", completed);
    return () => window.removeEventListener("oushadi-sale-complete", completed);
  }, [router]);
  useEffect(() => {
    const scanned = (event) => {
      const product = event.detail;
      if (!product) return;
      setMode("PRODUCT");
      setSearch("");
      if (product.allowLooseSale && (countBased(product) ? opened(product) > 0 || sealed(product) > 0 : stock(product) > 0)) {
        setQuick(product);
        return toast.info(
          `${product.name}: choose full package or loose sale.`,
        );
      }
      const available = sealed(product),
        existing = cart.find(
          (item) =>
            item.kind === "PRODUCT" &&
            !isExternalPurchase(item) &&
            ["PACKAGE", "WHOLESALE"].includes(item.saleMode) &&
            String(item.productId || item._id) === String(product._id),
        );
      if (!product.allowPackageSale || available <= 0)
        return toast.error(`${product.name} has no full ${product.packageType}s available`);
      if (existing && Number(existing.quantity) >= available)
        return toast.error(`Only ${available} ${product.packageType}s available`);
      add({
        ...product,
        kind: "PRODUCT",
        saleMode: "PACKAGE",
        quantity: 1,
        looseQuantity: 0,
        openPackageCounts: [],
        baseUnit: product.baseUnit,
      });
    };
    window.addEventListener("oushadi-barcode-product", scanned);
    return () => window.removeEventListener("oushadi-barcode-product", scanned);
  }, [cart]);
  useEffect(() => {
    if (editSaleId) return;
    const links = [...document.querySelectorAll('a[href="/sales"]')].filter(
      (link) => link.textContent?.trim().toLowerCase() === "new sale",
    );
    const start = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      startNewSaleRef.current();
    };
    links.forEach((link) =>
      link.addEventListener("click", start, { capture: true }),
    );
    return () =>
      links.forEach((link) =>
        link.removeEventListener("click", start, { capture: true }),
      );
  }, [editSaleId]);
  const cats = useMemo(
      () => [
        ...new Set([
          ...categories.filter(category => category.active !== false).map(category => category.name),
          ...products.map((p) => p.categoryId?.name),
        ].filter(Boolean)),
      ].sort((a, b) => a.localeCompare(b)),
      [products, categories],
    ),
    filters = [
      "All",
      ...cats,
      "Low Stock",
      "Loose Sale",
      "Opened Stock",
    ],
    shown = (localResults ? localResults.rows.map(row => peekSalesDisplayDetail(row._id, cacheScope) || {
      ...row, allowPackageSale: row.allowPackageSale !== false, categoryId: { _id: row.categoryId, name: row.categoryName }, _salesIndex: true,
    }) : products);
  const subtotal = cart.reduce((s, i) => s + total(i), 0),
    cartPricing = useMemo(() => calculateSalePricing({
      consultationFeeEnabled: cartCustomer.consultationFeeEnabled === true,
      consultationFee: cartCustomer.consultationFee,
      treatmentFeeEnabled: cartCustomer.treatmentFeeEnabled === true,
      treatmentFee: cartCustomer.treatmentFee,
      wholesaleDiscount: wholesaleDiscountEnabled ? cart.map(item => item.saleWholesaleDiscountPercent || 0) : undefined,
      items: cart.map((i) => ({ ...i, discount: undefined, amount: total(i),
        gstRate: i.kind === "MIX" ? settings?.gst?.defaultRate : i.gstRate,
        useDefaultGstRate: i.kind === "MIX" ? true : i.useDefaultGstRate,
      })),
      settings,
      discount: editingSale ? { type: editingSale.discountSummary?.discountType || "FIXED", value: editingSale.discountSummary?.discountValue || 0 } : undefined,
      currentUser: { role: settings?._capabilities?.role || "STAFF" },
      placeOfSupply: cartCustomer.fulfilment === "DELIVERY"
        ? cartCustomer.deliveryStateCode || settings?.store?.stateCode
        : cartCustomer.selected && !cartCustomer.selected.gstin && (cartCustomer.selected.customerType === "WHOLESALE") === wholesaleDiscountEnabled
          ? cartCustomer.selected.stateCode || settings?.store?.stateCode
          : settings?.store?.stateCode,
    }), [cart, cartCustomer, wholesaleDiscountEnabled, settings, editingSale]),
    cartGst = cartPricing.gst,
    step = settings?.roundOff?.enabled,
    grand = cartPricing.total,
    ingredientsTotal = mix.reduce(
      (s, i) => s + Number(i.mixQuantity || 0) * i.loosePricePerUnit,
      0,
    ),
    mixTotal = ingredientsTotal + Number(packPrice || 0);
  useEffect(() => {
    const summary = document.querySelector(".sales-cart-summary");
    if (!summary) return;
    summary.querySelector("[data-gst-cart-summary]")?.remove();
    const roundRow = [...summary.children].find(
      (row) => row.firstElementChild?.textContent === "Round off",
    );
    if (roundRow) {
      const value = roundRow.lastElementChild;
      if (value) value.textContent = money(cartPricing.roundOff);
    }
    if (
      !settings?.gst?.enabled ||
      settings.gst.showInCart === false ||
      !cart.length
    )
      return;
    const block = document.createElement("div");
    block.dataset.gstCartSummary = "true";
    block.className =
      "mt-2 space-y-2 border-t border-dashed border-[var(--line)] pt-2 text-sm";
    const detailed =
        settings.gst.showDetailedBreakdown !== false &&
        settings.gst.displayStyle !== "COMPACT",
      rows = detailed
        ? [
            ["Taxable amount", cartGst.taxableSubtotal],
            ...(cartGst.interstate
              ? [["IGST", cartGst.igst]]
              : [
                  ["CGST", cartGst.cgst],
                  ["SGST", cartGst.sgst],
                ]),
          ]
        : [["GST", cartGst.tax]];
    for (const [label, value] of rows) {
      const row = document.createElement("div"),
        name = document.createElement("span"),
        price = document.createElement("b");
      row.className = "flex justify-between";
      name.textContent = label;
      price.className = "tabular-nums";
      price.textContent = money(value);
      row.append(name, price);
      block.append(row);
    }
    // Keep tax lines with the money rows, below the fee and wholesale toggles.
    const subtotalRow = [...summary.children].find(
      (row) => row.firstElementChild?.textContent === "Subtotal",
    );
    (roundRow || subtotalRow || summary.firstElementChild)?.after(block);
    return () => block.remove();
  }, [
    mode,
    cart.length,
    cartGst.cgst,
    cartGst.igst,
    cartGst.interstate,
    cartGst.sgst,
    cartGst.tax,
    cartGst.taxableSubtotal,
    cartGst.total,
    grand,
    cartPricing.roundOff,
    settings,
  ]);
  useEffect(() => {
    // A cart that was emptied (paid, cleared) is no longer the resumed sale.
    if (!cart.length) activeHeldLabel.current = null;
  }, [cart.length]);
  // A held sale is named after its customer (name, else phone). Without one it
  // keeps the name it had when resumed, else takes the next "Sale N".
  function heldLabel() {
    const name = String(cartCustomer?.name || saleCustomer?.name || "").trim();
    const phone = String(cartCustomer?.phone || saleCustomer?.phone || "").trim();
    const reused = activeHeldLabel.current;
    activeHeldLabel.current = null;
    if (name || phone) return name || phone;
    if (reused) return reused;
    heldSaleCount.current += 1;
    return `Sale ${heldSaleCount.current}`;
  }
  function holdCurrentCart(list, label) {
    const taken = new Set(list.map((sale) => sale.label.toLowerCase()));
    let unique = label;
    for (let n = 2; taken.has(unique.toLowerCase()); n += 1) unique = `${label} (${n})`;
    return [...list, {
      id: crypto.randomUUID(),
      label: unique,
      cart,
      wholesaleDiscountEnabled,
      customer: saleCustomer,
      cartCustomer,
      heldAt: new Date().toISOString(),
    }];
  }
  function startNewSale() {
    if (editingSale) return;
    if (cart.length) {
      const label = heldLabel();
      setHeldSales((current) => holdCurrentCart(current, label));
    }
    setCart([]);
    setWholesaleDiscountEnabled(false);
    setSaleCustomer(null);
    setCartCustomer({});
    sessionStorage.removeItem("oushadi-preselected-customer");
    setQuick(null);
    setMode("PRODUCT");
    toast.success(
      cart.length ? "Current sale held. New sale started." : "New sale ready.",
    );
  }
  const startNewSaleRef = useRef(startNewSale);
  useEffect(() => { startNewSaleRef.current = startNewSale; });
  function resumeHeldSale(sale) {
    const label = cart.length ? heldLabel() : null;
    setHeldSales((current) => {
      const remaining = current.filter((item) => item.id !== sale.id);
      return label ? holdCurrentCart(remaining, label) : remaining;
    });
    setCart(sale.cart.map((item) => ({ ...item, discount: undefined })));
    // Only a numbered name is kept for re-holding; customer names follow the customer.
    activeHeldLabel.current = /^Sale \d+$/.test(sale.label) ? sale.label : null;
    setWholesaleDiscountEnabled(Boolean(sale.wholesaleDiscountEnabled));
    setSaleCustomer(sale.customer || null);
    setCartCustomer(sale.cartCustomer || { name: sale.customer?.name || "", phone: sale.customer?.phone || "", selected: sale.customer || null });
    if (sale.customer)
      sessionStorage.setItem(
        "oushadi-preselected-customer",
        JSON.stringify(sale.customer),
      );
    else sessionStorage.removeItem("oushadi-preselected-customer");
    setMode("PRODUCT");
    setHeldOpen(false);
    toast.success(`${sale.label} resumed`);
  }
  function removeHeldSale(sale) {
    setHeldSales((current) => current.filter((item) => item.id !== sale.id));
    toast.success(`${sale.label} removed`);
  }
  function selectProduct(product) {
    const canSellLoose = product.allowLooseSale &&
      (countBased(product) ? opened(product) > 0 || sealed(product) > 0 : stock(product) > 0);
    if (canSellLoose) return setQuick(product);
    const available = sealed(product);
    const existing = cart.find((item) => item.kind === "PRODUCT" &&
      !isExternalPurchase(item) &&
      ["PACKAGE", "WHOLESALE"].includes(item.saleMode) &&
      String(item.productId || item._id) === String(product._id));
    if (!product.allowPackageSale || available <= 0)
      return toast.error(`${product.name} has no full ${product.packageType}s available`);
    if (existing && Number(existing.quantity) >= available)
      return toast.error(`Only ${available} ${product.packageType}s available`);
    add({ ...product, kind: "PRODUCT", saleMode: "PACKAGE", quantity: 1,
      looseQuantity: 0, openPackageCounts: [], baseUnit: product.baseUnit });
  }
  async function chooseSalesProduct(product) {
    if (detailSelection.current) return;
    detailSelection.current = true;
    const cached = editSaleId ? product : peekSalesDisplayDetail(product._id, cacheScope);
    if (!cached) setDetailLoading(true);
    try {
      const detailed = editSaleId ? product : await loadSalesDetail(product._id, { scope: cacheScope, stale: true });
      if (mode === 'PRODUCT') selectProduct(detailed);
      else ingredient(detailed);
    } catch (error) { toast.error(error.message); }
    finally { detailSelection.current = false; setDetailLoading(false); }
  }
  function updateCartItem(item, enabled, quantity = item.quantity) {
    try {
      if (isExternalPurchase(item)) {
        if (!(Number(quantity) > 0)) throw new Error("Quantity must be greater than zero.");
        setCart(current => current.map(line => line._id === item._id ? { ...line, quantity: Number(quantity), total: Number(quantity) * line.unitPrice, totalPurchaseCost: Number(quantity) * line.purchaseCost } : line));
        return;
      }
      if (!enabled && quantity + Number(item.freeQuantity || 0) > sealed(item))
        throw new Error(`Insufficient sealed stock for ${item.name} including free quantity`);
      const updated = item.saleMode === "WHOLESALE" && item.sellBy === "LOOSE"
        ? { ...item, quantity, wholesaleTotal: Number(item.wholesalePriceApplied) * quantity }
        : setCartItemWholesale(item, enabled, quantity);
      setCart((current) => current.map((x) => x._id === item._id ? updated : x));
    } catch (error) { toast.error(error.message); }
  }
  function updateFreeQuantity(item, value) {
    try {
      const free = saleFreeQuantity(value, { wholesale: wholesaleDiscountEnabled, saleMode: item.saleMode, countBased: countBased(item), role: settings?._capabilities?.role });
      if (item.saleMode === "PACKAGE" && Number(item.quantity) + free > sealed(item))
        throw new Error(`Insufficient sealed stock for ${item.name} including free quantity`);
      setCart(current => current.map(row => row._id === item._id ? { ...row, freeQuantity: value === "" ? "" : free } : row));
    } catch (error) { toast.error(error.message); }
  }
  function add(i) {
    if (editingSale?.saleType === "WHOLESALE" && i.kind === "PRODUCT" && i.saleMode === "PACKAGE") {
      try { i = setCartItemWholesale(i, true, i.quantity); }
      catch (error) { return toast.error(error.message); }
    }
    if (editingSale?.saleType === "WHOLESALE" && i.saleMode === "LOOSE") return toast.error("Add wholesale packages when editing this sale.");
    const wholesaleItem = cart.find((x) => x._id === i._id && x.saleMode === "WHOLESALE");
    if (wholesaleItem) {
      updateCartItem(wholesaleItem, true, wholesaleItem.quantity + i.quantity);
      setQuick(null);
      return;
    }
    setCart((c) =>
      i.saleMode === "PACKAGE" && c.some((x) => x._id === i._id)
        ? c.map((x) =>
            x._id === i._id
              ? { ...x, quantity: Math.min(sealed(x) - Number(x.freeQuantity || 0), x.quantity + i.quantity) }
              : x,
          )
        : [
            ...c,
            {
              ...i,
              productId: i.productId || i._id,
              _id:
                i.saleMode === "PACKAGE"
                  ? i._id
                  : `${i._id}-${crypto.randomUUID()}`,
            },
          ],
    );
    setQuick(null);
    toast.success(`${i.name} added`);
  }
  function editMix(item) {
    setMix(item.ingredients.map(ingredient => ({ ...ingredient, mixQuantity: ingredient.baseQuantity })));
    setMixName(item.name);
    setPack(item.packageType);
    setPackPrice(item.packagingPrice || "");
    setEditingMixIndex(item.billedLineIndex);
    setCart(current => current.filter(line => line._id !== item._id));
    setMode("MIX");
    setPane("cart");
  }
  function ingredient(p) {
    if (mix.some((i) => i._id === p._id)) return;
    if (mix.length && mix[0].baseUnit !== p.baseUnit)
      return toast.error(
        `Only ${mix[0].baseUnit} ingredients can be mixed together`,
      );
    setMix((c) => [...c, { ...p, mixQuantity: "" }]);
  }
  function saveMix(event) {
    event?.preventDefault();
    event?.stopPropagation();
    if (!mix.length) return toast.error("Please add at least one ingredient");
    if (
      mix.some(
        (i) => !(Number(i.mixQuantity) > 0) || Number(i.mixQuantity) > stock(i),
      )
    )
      return toast.error("Enter ingredient quantities within available stock");
    const savedMix = {
      _id: `mix-${crypto.randomUUID()}`,
      kind: "MIX",
      billedLineIndex: editingMixIndex,
      saleMode: "MIX",
      quantity: 1,
      name: mixName || "Custom Mix",
      packageType: pack,
      packagingPrice: Number(packPrice || 0),
      packageSellingPrice: mixTotal,
      ingredients: mix.map((i) => ({
        ...i,
        baseQuantity: Number(i.mixQuantity),
      })),
    };
    setCart((current) => [...current, savedMix]);
    setMix([]);
    setEditingMixIndex(undefined);
    setMixName("");
    setPackPrice("");
    setMode("PRODUCT");
    setPane("cart");
    toast.success("Custom mix added to the cart");
  }
  async function pay() {
    setCheckout(true);
    try {
      setCustomers(await api("/api/customers"));
    } catch (e) {
      toast.error(e.message);
    }
  }
  async function complete(e) {
    e.preventDefault();
    if (customerMode === "EXISTING" && !customerId)
      return toast.error("Select a customer");
    const f = Object.fromEntries(new FormData(e.currentTarget)),
      items = cart.map((i) =>
        isExternalPurchase(i) ? { ...i, unitPrice: i.packageSellingPrice, productId: i.productId || null } : i.kind === "MIX"
          ? {
              kind: "MIX",
              name: i.name,
              packageType: i.packageType,
              packagingPrice: i.packagingPrice,
              ingredients: i.ingredients.map((x) => ({
                productId: x._id,
                baseQuantity: x.baseQuantity,
              })),
            }
          : {
              kind: "PRODUCT",
              productId: i.productId || String(i._id).split("-")[0],
              saleMode: i.saleMode,
              quantity: i.quantity,
              baseQuantity: i.looseQuantity,
              freeQuantity: wholesaleDiscountEnabled ? i.freeQuantity || 0 : 0,
              saleWholesaleDiscountPercent: wholesaleDiscountEnabled ? i.saleWholesaleDiscountPercent || 0 : 0,
            },
      );
    setSaving(true);
    try {
      const sale = await api("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          wholesaleDiscountEnabled,
          customerId: customerMode === "EXISTING" ? customerId : undefined,
          customer:
            customerMode === "NEW"
              ? {
                  name: f.customerName,
                  phone: f.phone,
                  email: f.email,
                  address: f.address,
                }
              : undefined,
          paymentMethod: payment,
        }),
      });
      toast.success(`Sale ${sale.invoiceNumber} completed`);
      setCart([]);
      setWholesaleDiscountEnabled(false);
      setCheckout(false);
      setProductReload(value => value + 1);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  if (editLoading) return <PageShimmer label="Loading billed products for editing…" />;
  if (editError) return <div className="card p-8"><h1 className="text-xl font-extrabold">Unable to edit sale</h1><p className="mt-2">{editError}</p><Link href={`/sales/${editSaleId}`} className="btn mt-4">Back to sale</Link></div>;
  const hideOnCart = pane === "cart" ? "max-xl:!hidden" : "",
    hideOnBrowse = pane === "browse" ? "max-xl:!hidden" : "",
    inCart = new Set(
      cart
        .filter((item) => item.kind === "PRODUCT" && !isExternalPurchase(item))
        .map((item) => String(item.productId || String(item._id).split("-")[0])),
    ),
    mixUnit = mix[0]?.baseUnit || "units",
    mixQuantityTotal = mix.reduce((s, i) => s + Number(i.mixQuantity || 0), 0),
    packOptions = [...new Set(["Bottle", "Packet", "Jar", pack].filter(Boolean))];
  return (
    <div data-sales-cache={localSearch ? 'local' : 'server'}>
      <header className="mb-4 flex flex-col gap-3 sm:mb-5 2xl:flex-row 2xl:items-end 2xl:justify-between">
        <div>
          <p className="hidden text-[13px] font-semibold text-[var(--green)] sm:block">
            Cashier workspace
          </p>
          <h1 className="text-3xl font-extrabold sm:mt-2">Sales</h1>
          <p className="mt-1 hidden text-sm text-[var(--muted)] sm:block">
            Package sales, loose quantities, and custom Ayurvedic mixtures.
          </p>
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          <button className="btn btn-primary order-first sm:order-none" disabled={Boolean(editingSale)} onClick={startNewSale}>
            <Plus size={17} />
            New sale
          </button>
          <button className="btn" disabled={Boolean(editingSale)} onClick={() => setHeldOpen(true)}>
            <Pause size={16} />
            Held sales{heldSales.length ? ` (${heldSales.length})` : ""}
          </button>
          <Link href="/sales/recent" className="btn">
            <Clock3 size={16} />
            Recent sales
          </Link>
          <button
            className="btn"
            onClick={() => { setPane("browse"); setTimeout(() => document.querySelector("#pos-search")?.focus(), 0); }}
          >
            <Barcode size={17} />
            Scan barcode
          </button>
        </div>
      </header>
      {editingSale && <section className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-[var(--green)] p-4">
        <div><h2 className="font-extrabold">Editing {editingSale.invoiceNumber}</h2><p className="mt-1 text-sm text-[var(--muted)]">Billed items are loaded below. Change quantities, remove items, or add more products. Changes apply when you save.</p></div>
        <Link href={`/sales/${editingSale._id}`} className="btn">Cancel edit</Link>
      </section>}
      {heldOpen && (
        <HeldSalesModal
          sales={heldSales}
          currentCartCount={cart.length}
          onClose={() => setHeldOpen(false)}
          onResume={resumeHeldSale}
          onRemove={removeHeldSale}
        />
      )}
      <div className="sales-pane-tabs xl:hidden" role="tablist" aria-label="Sales view">
        <button
          type="button"
          role="tab"
          aria-selected={pane === "browse"}
          onClick={() => setPane("browse")}
        >
          {mode === "MIX" ? <FlaskConical size={17} /> : <Package size={17} />}
          {mode === "MIX" ? "Ingredients" : "Products"}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pane === "cart"}
          onClick={() => setPane("cart")}
        >
          <ShoppingCart size={17} />
          {mode === "MIX" ? "Mix" : "Cart"}
          <span key={mode === "MIX" ? mix.length : cart.length} className="sales-pane-count">
            {mode === "MIX" ? mix.length : cart.length}
          </span>
          <span className="sales-pane-total">{money(mode === "MIX" ? mixTotal : grand)}</span>
        </button>
      </div>
      <section className={`sales-toolbar mb-3 flex flex-col gap-3 rounded-2xl border bg-white p-3 shadow-[var(--shadow-xs)] sm:p-4 lg:flex-row lg:items-center ${hideOnCart}`}>
        <div className="sales-mode-switch" aria-label="Sale type">
          <button
            type="button"
            aria-pressed={mode === "PRODUCT"}
            onClick={() => setMode("PRODUCT")}
          >
            <ShoppingBag size={16} />
            Sale
          </button>
          <button
            type="button"
            aria-pressed={mode === "MIX"}
            onClick={() => setMode("MIX")}
          >
            <FlaskConical size={16} />
            Custom mix
          </button>
        </div>
        <div className="flex min-w-0 flex-1 gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" size={18} />
            <input
              id="pos-search"
              className="field !min-h-11 !pl-11"
              type="search"
              enterKeyHint="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={mode === "MIX" ? "Search mix ingredients or scan barcode" : "Search name, SKU, category or scan barcode"}
            />
          </div>
          {mode === "PRODUCT" && (
            <button className="btn !min-h-11 !px-3 sm:!px-4" type="button" aria-label="Add external purchase" title="Add external purchase" onClick={() => setExternalPurchase({})}>
              <Plus size={16} />
              <span className="2xl:hidden">External</span>
              <span className="hidden 2xl:inline">External purchase</span>
            </button>
          )}
        </div>
        {(browsingLoading || detailLoading) && <span className="inline-flex items-center gap-2 text-xs text-[var(--muted)]" role="status"><LoadingShimmer size={14} />{detailLoading ? 'Loading product details…' : 'Updating products…'}</span>}
        {productError && <span className="text-xs text-red-700" role="alert">{productError}</span>}
      </section>
      {mode !== "MIX" && (
        <div className={`relative mb-3 sm:mb-4 ${hideOnCart}`}>
          <div
            id="sales-category-filters"
            className="sales-chip-row -mx-4 flex gap-2 overflow-auto px-4 sm:mx-0 sm:px-12"
          >
            {filters.map((f) => (
              <button
                type="button"
                className="sales-filter-chip"
                aria-pressed={filter === f}
                key={f}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center bg-gradient-to-r from-[var(--paper)] via-[var(--paper)] to-transparent pr-5 max-sm:!hidden">
            <button
              type="button"
              className="pointer-events-auto grid size-9 place-items-center rounded-full border bg-white text-[var(--green)] shadow-[var(--shadow-sm)] transition hover:bg-[var(--green-soft)]"
              aria-label="Show previous category filters"
              onClick={() => scrollSalesCategories(-1)}
            >
              <ChevronLeft size={18} />
            </button>
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-gradient-to-l from-[var(--paper)] via-[var(--paper)] to-transparent pl-5 max-sm:!hidden">
            <button
              type="button"
              className="pointer-events-auto grid size-9 place-items-center rounded-full border bg-white text-[var(--green)] shadow-[var(--shadow-sm)] transition hover:bg-[var(--green-soft)]"
              aria-label="Show next category filters"
              onClick={() => scrollSalesCategories(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      )}
      {mode === "MIX" && (
        <p className={`mb-3 flex items-start gap-2 rounded-xl bg-[var(--green-soft)] px-3.5 py-2.5 text-sm text-[var(--green-dark)] ${hideOnCart}`}>
          <Sparkles size={16} className="mt-0.5 shrink-0" />
          <span>Tap products to add them as ingredients. Only mix-enabled products with the same base unit can be combined.</span>
        </p>
      )}
      {mode !== "WHOLESALE" && (
        <div className={`mb-4 hidden grid-cols-2 gap-2 sm:grid sm:grid-cols-4 ${hideOnCart}`}>
          {(mode === "PRODUCT"
            ? [
                ["Products on page", shown.length],
                ["Loose sale", shown.filter((p) => p.allowLooseSale).length],
                ["Opened stock", shown.filter((p) => opened(p) > 0).length],
                [
                  "Low stock",
                  shown.filter(
                    (p) => p.reorderLevel > 0 && stock(p) <= p.reorderLevel,
                  ).length,
                ],
              ]
            : [
                ["Compatible products", shown.length],
                ["Ingredients", mix.length],
                ["Total quantity", `${num(mixQuantityTotal)} ${mixUnit}`],
                ["Estimated total", money(mixTotal)],
              ]
          ).map(([l, v]) => (
            <div className="rounded-xl border bg-white px-3 py-2.5 shadow-[var(--shadow-xs)]" key={l}>
              <small className="text-[13px] font-medium text-[var(--muted)]">{l}</small>
              <b className="mt-0.5 block text-lg tabular-nums">{v}</b>
            </div>
          ))}
        </div>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_410px]">
        <main className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 ${hideOnCart}`}>
          {browsingLoading && !shown.length && Array.from({ length: 6 }, (_, index) => (
            <LoadingPlaceholder key={index} label={index === 0 ? 'Loading products…' : ''} className="card min-h-44 p-5" />
          ))}
          {!browsingLoading && !shown.length && (
            <div className="col-span-full rounded-2xl border border-dashed bg-white px-6 py-12 text-center">
              <Search size={22} className="mx-auto text-[var(--muted)]" />
              <b className="mt-3 block">No products match</b>
              <small className="mt-1 block text-[var(--muted)]">Try another name, SKU or category.</small>
            </div>
          )}
          {shown.map((p) => {
            const picked = mode === "MIX" ? mix.some((i) => i._id === p._id) : inCart.has(String(p._id));
            return (
            <article
              className={`sales-product-card card ${picked ? "is-picked" : ""} ${p.expired ? "sales-product-expired" : ""}`}
              key={p._id}
              role="button"
              tabIndex={0}
              aria-label={`${mode === "MIX" ? "Add ingredient" : "Add"} ${p.name}`}
              onClick={(event) => {
                // After a mouse/touch click (detail > 0), drop focus from the card
                // so the next Enter opens payment instead of adding it again.
                if (event.detail > 0) event.currentTarget.blur();
                void chooseSalesProduct(p);
              }}
              onKeyDown={(event) => {
                if (event.defaultPrevented || event.repeat) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  void chooseSalesProduct(p);
                }
              }}
            >
              <div className="sales-product-top">
                <Badge t="green">{p.categoryId?.name}</Badge>
                <span className="sales-product-add" aria-hidden="true">
                  {picked ? <Check size={16} /> : <Plus size={16} />}
                </span>
              </div>
              <h2>{p.name}</h2>
              {!p._salesIndex && <ExpiredStockWarning product={p} />}
              <small className="sales-product-sku">SKU {p.sku}</small>
              <div className="sales-product-badges">
                {opened(p) > 0 && (
                  <Badge t="orange">
                    {num(opened(p))} {looseUnit(p)} open
                  </Badge>
                )}
                {p.lowStock && <Badge t="red">Low stock</Badge>}
                {p.allowLooseSale && <Badge t="blue">Loose sale</Badge>}
                {countBased(p) && <Badge t="orange">Count based</Badge>}
              </div>
              <div className="sales-product-foot">
                <b className="sales-product-stock">{p.stockLabel || <span className="inline-flex items-center gap-2" role="status"><LoadingShimmer size={14} /><span className="sr-only">Loading stock…</span></span>}</b>
                {mode === "PRODUCT" && p.allowPackageSale && (
                  <p className="sales-product-price">
                    {money(p.packageSellingPrice)}{" "}
                    <small>/ {p.packageType}</small>
                  </p>
                )}
                {!p._salesIndex && (mode === "MIX" || p.allowLooseSale) && <p className="sales-product-loose">
                  {mode === "MIX" ? "Ingredient" : "Loose"}{" "}
                  {money(p.loosePricePerUnit)} / {looseUnit(p)}
                </p>}
              </div>
            </article>
            );
          })}
        </main>
        {mode === "PRODUCT" ? (
          <aside key="cart-panel" className={`sales-cart-shell card overflow-hidden xl:sticky xl:top-24 ${hideOnBrowse}`}>
            <div className="sales-cart-header border-b">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <small className="block text-[13px] font-semibold text-[var(--green)]">
                    {editingSale ? `Editing ${editingSale.invoiceNumber}` : "Current sale"}
                  </small>
                  <h2 className="mt-0.5 flex items-center gap-2 text-lg font-extrabold">
                    <ShoppingCart size={18} />
                    {cart.length} {cart.length === 1 ? "item" : "items"}
                  </h2>
                </div>
                {cart.length > 0 && (
                  <button
                    type="button"
                    className="sales-cart-clear"
                    onClick={async () =>
                      (await confirmAction({
                        title: "Clear current sale?",
                        description: `This will remove all ${cart.length} items from the current sale.`,
                        confirmText: "Clear all",
                        cancelText: "Cancel",
                        variant: "warning",
                      })) && (setCart([]), setCartCustomer({}), setWholesaleDiscountEnabled(false))
                    }
                  >
                    Clear all
                  </button>
                )}
              </div>
            </div>
            <div className="sales-cart-list">
              <CartCustomerFields value={cartCustomer} onChange={setCartCustomer} wholesale={wholesaleDiscountEnabled} canSearch={settings?._capabilities?.customerLookup === true} />
              {cart.length ? (
                [...cart].reverse().map((i) => {
                  const saleLabel =
                      isExternalPurchase(i) ? "External purchase" : i.kind === "MIX"
                        ? "Custom mix"
                        : i.saleMode === "LOOSE"
                          ? "Loose"
                          : i.saleMode === "WHOLESALE" ? "Wholesale" : "Package",
                    quantityLabel =
                      i.kind === "MIX"
                        ? `1 ${i.packageType}`
                        : i.saleMode === "LOOSE"
                          ? `${num(i.looseQuantity)} ${i.baseUnit}`
                          : `${i.quantity} ${i.packageType}`,
                    calculation =
                      i.kind === "MIX"
                        ? `${i.ingredients.length} ingredients`
                        : i.saleMode === "LOOSE"
                          ? `${money(i.loosePricePerUnit)} per ${i.baseUnit}`
                          : `${money(i.saleMode === "WHOLESALE" ? i.wholesalePriceApplied : i.packageSellingPrice)} × ${i.quantity}`;
                  return (
                    <article className="sales-cart-item" key={i._id}>
                      <div className={`sales-cart-thumb ${i.kind === "MIX" ? "is-mix" : ""}`} aria-hidden="true">
                        {i.kind === "MIX" ? <FlaskConical size={18} /> : i.name?.trim()?.charAt(0)?.toUpperCase() || (
                          <Package size={18} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <b className="sales-cart-name">{i.name}</b>
                          <button
                            type="button"
                            className="sales-cart-delete"
                            title={`Remove ${i.name}`}
                            aria-label={`Remove ${i.name} from cart`}
                            onClick={() =>
                              setCart((c) => c.filter((x) => x._id !== i._id))
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                        <div className="sales-cart-meta">
                          <Badge
                            t={
                              i.kind === "MIX"
                                ? "orange"
                                : i.saleMode === "LOOSE"
                                  ? "blue"
                                  : "green"
                            }
                          >
                            {saleLabel}
                          </Badge>
                          <span>{quantityLabel}</span>
                        </div>
                        {i.kind === "MIX" && i.ingredients?.length > 0 && (
                          <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">
                            {i.ingredients.map((x) => `${x.name} ${num(x.baseQuantity)} ${x.baseUnit || ""}`.trim()).join(", ")}
                          </p>
                        )}
                        {editingSale && i.kind === "MIX" && <button type="button" className="btn mt-2 !min-h-8 !px-2.5 text-xs" onClick={() => editMix(i)}>Edit mixture</button>}
                        {isExternalPurchase(i) ? <button className="btn mt-2 !min-h-8 !px-2.5 text-xs" type="button" onClick={() => setExternalPurchase(i)}>Edit details</button> : <ExpiredStockWarning product={i} />}
                        {wholesaleDiscountEnabled && i.kind === "PRODUCT" && i.saleMode !== "WHOLESALE" && (
                          <label className="my-2 flex items-center justify-between gap-2 text-xs">
                            <span>Wholesale discount %</span>
                            <input type="number" className="field !min-h-8 !w-20" min="0" max="100" step="0.01"
                              aria-label={`Wholesale discount percentage for ${i.name}`} placeholder="0" value={i.saleWholesaleDiscountPercent ?? ""}
                              onChange={event => { const value = event.target.value; setCart(current => current.map(item => item._id === i._id ? { ...item, saleWholesaleDiscountPercent: value } : item)); }} />
                          </label>
                        )}
                        {wholesaleDiscountEnabled && !isExternalPurchase(i) && i.kind === "PRODUCT" && ["PACKAGE", "LOOSE"].includes(i.saleMode) && (
                          <label className="my-2 flex items-center justify-between gap-2 text-xs">
                            <span>Free quantity ({i.saleMode === "LOOSE" ? i.looseUnit || i.baseUnit : i.packageType})</span>
                            <input type="number" className="field !min-h-8 !w-20" min="0" step={i.saleMode === "PACKAGE" || countBased(i) ? "1" : "0.001"}
                              aria-label={`Free quantity for ${i.name}`} placeholder="0" value={i.freeQuantity ?? ""}
                              disabled={settings?._capabilities?.role !== "ADMIN"} title={settings?._capabilities?.role !== "ADMIN" ? "Only an administrator can change wholesale free quantity" : undefined}
                              onChange={event => updateFreeQuantity(i, event.target.value)} />
                          </label>
                        )}
                        <div className="mt-2.5 flex items-end justify-between gap-2">
                          {isExternalPurchase(i) ? <input type="number" className="field !min-h-8 !w-24" aria-label={`Quantity for ${i.name}`} min="0.001" max="99999999" step="0.001" value={i.quantity} onChange={event => updateCartItem(i, false, event.target.value)} /> : i.kind !== "MIX" && ["PACKAGE", "WHOLESALE"].includes(i.saleMode) ? (
                            <Step
                              value={i.quantity}
                              max={i.saleMode === "WHOLESALE" && i.sellBy === "LOOSE" ? looseAvailable(i) : sealed(i) - (i.saleMode === "PACKAGE" ? Number(i.freeQuantity || 0) : 0)}
                              onChange={(quantity) => updateCartItem(i, i.saleMode === "WHOLESALE", quantity)}
                            />
                          ) : i.kind !== "MIX" && i.saleMode === "LOOSE" ? (
                            <LooseQuantity
                              item={i}
                              onChange={(looseQuantity) =>
                                setCart((c) =>
                                  c.map((x) =>
                                    x._id === i._id
                                      ? { ...x, looseQuantity }
                                      : x,
                                  ),
                                )
                              }
                            />
                          ) : (
                            <span className="text-xs font-semibold text-[var(--muted)]">
                              Ready
                            </span>
                          )}
                          <span className="min-w-0 text-right">
                            <b className="block tabular-nums">
                              {money(wholesaleDiscountEnabled ? cartPricing.gst.lines[cart.indexOf(i)]?.total ?? total(i) : total(i))}
                            </b>
                            <small className="block truncate text-[11px] text-[var(--muted)]">
                              {calculation}
                            </small>
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className="sales-cart-empty-state">
                  <span className="grid size-11 place-items-center rounded-full bg-[var(--green-soft)] text-[var(--green)]">
                    <ShoppingCart size={20} />
                  </span>
                  <b>Your cart is empty.</b>
                  <small>Select a product to start a sale.</small>
                </div>
              )}
            </div>
            <div className="sales-cart-summary border-t">
              <div className="sales-cart-options" aria-label="Sale options">
                <label className="sales-option-chip"><input type="checkbox" checked={Boolean(cartCustomer.consultationFeeEnabled)} onChange={(event) => setCartCustomer((current) => ({ ...current, consultationFeeEnabled: event.target.checked, consultationFee: "" }))} /><span>Consultation</span></label>
                <label className="sales-option-chip"><input type="checkbox" checked={Boolean(cartCustomer.treatmentFeeEnabled)} onChange={(event) => setCartCustomer((current) => ({ ...current, treatmentFeeEnabled: event.target.checked, treatmentFee: "" }))} /><span>Treatment</span></label>
                <label className="sales-option-chip">
                  <input type="checkbox"
                    checked={wholesaleDiscountEnabled}
                    onChange={(e) => { setWholesaleDiscountEnabled(e.target.checked); if (!e.target.checked) { setCart(current => current.map(item => item.saleMode === "WHOLESALE" ? item : { ...item, freeQuantity: 0, saleWholesaleDiscountPercent: "" })); } }} />
                  <span>Wholesale</span>
                </label>
              </div>
              {cartCustomer.consultationFeeEnabled && <label className="sales-fee-input"><span>Consultation fee</span><input data-consultation-fee type="number" inputMode="decimal" className="field !min-h-9 !w-32" aria-label="Consultation fee amount" placeholder="Amount" min="0.01" max="99999999" step="0.01" required value={cartCustomer.consultationFee || ""} onChange={(event) => setCartCustomer((current) => ({ ...current, consultationFee: event.target.value }))} /></label>}
              {cartCustomer.treatmentFeeEnabled && <label className="sales-fee-input"><span>Treatment fee</span><input data-treatment-fee type="number" inputMode="decimal" className="field !min-h-9 !w-32" aria-label="Treatment fee amount" placeholder="Amount" min="0.01" max="99999999" step="0.01" required value={cartCustomer.treatmentFee || ""} onChange={(event) => setCartCustomer((current) => ({ ...current, treatmentFee: event.target.value }))} /></label>}
              {cartPricing.consultationFee > 0 && <div className="mb-1.5 flex justify-between text-sm"><span>Consultation fee</span><b className="tabular-nums">{money(cartPricing.consultationFee)}</b></div>}
              {cartPricing.treatmentFee > 0 && <div className="mb-1.5 flex justify-between text-sm"><span>Treatment fee</span><b className="tabular-nums">{money(cartPricing.treatmentFee)}</b></div>}
              {cartPricing.totalDiscount > 0 && <div className="mb-1.5 flex justify-between text-sm"><span>Discount</span><b className="tabular-nums">-{money(cartPricing.totalDiscount)}</b></div>}
              <div className="flex justify-between text-sm">
                <span>Subtotal</span>
                <b className="tabular-nums">{money(subtotal)}</b>
              </div>
              {settings?.roundOff?.enabled && (
                <div className="mt-1.5 flex justify-between text-sm">
                  <span>Round off</span>
                  <b className="tabular-nums">{money(cartPricing.roundOff)}</b>
                </div>
              )}
            </div>
            <div className="sales-paybar">
              <div className="sales-cart-grand">
                <b>Grand total</b>
                <b className="tabular-nums">{money(grand)}</b>
              </div>
              <button
                data-cart-payment
                aria-keyshortcuts="Enter"
                title="Press Enter outside input fields to proceed to payment"
                disabled={!cart.length}
                className="btn btn-primary mt-3 w-full"
                onClick={() =>
                  document.querySelector('[href="/sales/new"]')?.click()
                }
              >
                <WalletCards size={17} />
                {editingSale ? "Review & Save changes" : "Proceed to Payment"} <span aria-hidden="true">•</span>{" "}
                {money(grand)}
              </button>
            </div>
          </aside>
        ) : (
          <aside key="mix-panel" className={`sales-mix-shell card overflow-hidden xl:sticky xl:top-24 ${hideOnBrowse}`}>
            <div className="border-b px-4 py-3.5 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <small className="block text-[13px] font-semibold text-[var(--green)]">
                    {editingMixIndex !== undefined ? "Editing mixture" : "Custom mix"}
                  </small>
                  <h2 className="mt-0.5 text-lg font-extrabold">
                    Build Ayurvedic mixture
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {mix.length} {mix.length === 1 ? "ingredient" : "ingredients"}, {num(mixQuantityTotal)} {mixUnit} in total
                  </p>
                </div>
                {mix.length > 0 && (
                  <button
                    type="button"
                    className="sales-cart-clear"
                    onClick={async () =>
                      (await confirmAction({
                        title: "Clear this mixture?",
                        description: `This will remove all ${mix.length} ingredients from the mix builder.`,
                        confirmText: "Clear mix",
                        cancelText: "Cancel",
                        variant: "warning",
                      })) && (setMix([]), setMixName(""))
                    }
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-4 px-4 py-4 sm:px-5 [&>*]:shrink-0">
              <label className="block">
                <span className="label">Mix name (optional)</span>
                <input
                  className="field"
                  value={mixName}
                  onChange={(e) => setMixName(e.target.value)}
                  placeholder="e.g. Cough mixture"
                />
              </label>
              <div>
                <span className="label">Ingredients</span>
                <ul className="sales-mix-list">
                  {[...mix].reverse().map((i) => {
                    const quantity = Number(i.mixQuantity || 0),
                      over = quantity > stock(i);
                    return (
                      <li className={`sales-mix-item ${over ? "is-over" : ""}`} key={i._id}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <b className="block truncate">{i.name}</b>
                            <small className="block text-xs text-[var(--muted)]">
                              {money(i.loosePricePerUnit)} / {i.baseUnit}, {num(stock(i))} {i.baseUnit} available
                            </small>
                          </div>
                          <button
                            type="button"
                            className="sales-cart-delete"
                            aria-label={`Remove ${i.name} from mix`}
                            title={`Remove ${i.name}`}
                            onClick={() =>
                              setMix((c) => c.filter((x) => x._id !== i._id))
                            }
                          >
                            <X size={16} />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center gap-3">
                          <div className="sales-mix-qty">
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              aria-label={`Quantity of ${i.name} in ${i.baseUnit}`}
                              value={i.mixQuantity}
                              onChange={(e) =>
                                setMix((c) =>
                                  c.map((x) =>
                                    x._id === i._id
                                      ? { ...x, mixQuantity: e.target.value }
                                      : x,
                                  ),
                                )
                              }
                              placeholder="Qty"
                            />
                            <span>{i.baseUnit}</span>
                          </div>
                          <b className="ml-auto tabular-nums">{money(quantity * i.loosePricePerUnit)}</b>
                        </div>
                        {over && <small className="mt-1.5 block text-xs font-semibold text-[var(--red)]">More than the available stock</small>}
                      </li>
                    );
                  })}
                </ul>
              </div>
              <fieldset>
                <legend className="label">Package</legend>
                <div className="grid grid-cols-3 gap-2">
                  {packOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className="sales-pack-chip"
                      aria-pressed={pack === option}
                      onClick={() => setPack(option)}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="label">Packaging charge</span>
                <input
                  className="field"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={packPrice}
                  onChange={(e) => setPackPrice(e.target.value)}
                />
              </label>
            </div>
            <div className="sales-mix-summary border-t px-4 py-3.5 sm:px-5">
              <div className="flex justify-between text-sm">
                <span>Ingredients</span>
                <b className="tabular-nums">{money(ingredientsTotal)}</b>
              </div>
              <div className="mt-1.5 flex justify-between text-sm">
                <span>Packaging</span>
                <b className="tabular-nums">{money(packPrice)}</b>
              </div>
            </div>
            <div className="sales-paybar">
              <div className="sales-cart-grand">
                <b>Mix total</b>
                <b className="tabular-nums">{money(mixTotal)}</b>
              </div>
              <button className="btn btn-primary mt-3 w-full" onClick={saveMix}>
                <FlaskConical size={17} />
                Add mix to cart <span aria-hidden="true">•</span> {money(mixTotal)}
              </button>
            </div>
          </aside>
        )}
        {pane === "cart" && (mode === "MIX" ? !mix.length : !cart.length) && (
          <div className="sales-pane-empty xl:hidden">
            <span className="grid size-12 place-items-center rounded-full bg-[var(--green-soft)] text-[var(--green)]">
              {mode === "MIX" ? <FlaskConical size={22} /> : <ShoppingCart size={22} />}
            </span>
            <b>{mode === "MIX" ? "No ingredients yet" : "Your cart is empty"}</b>
            <small>{mode === "MIX" ? "Add mix-enabled products from the Ingredients tab." : "Add products from the Products tab to start a sale."}</small>
            <button type="button" className="btn btn-primary mt-2" onClick={() => setPane("browse")}>
              {mode === "MIX" ? "Browse ingredients" : "Browse products"}
            </button>
          </div>
        )}
      </div>
      <nav aria-label="Product pagination" className={`mt-4 flex flex-wrap items-center justify-between gap-3 ${hideOnCart}`}>
            <span className="text-sm text-[var(--muted)]" role="status">{`${visiblePagination.total} products · Page ${visiblePagination.page} of ${visiblePagination.pages}`}</span>
            <div className="flex gap-2">
              {productError && <button type="button" className="btn" onClick={() => setProductReload(value => value + 1)}>Retry</button>}
              <button type="button" className="btn" disabled={browsingLoading || visiblePagination.page <= 1} onClick={() => { const page = visiblePagination.page - 1; if (!activeSearch) browsePages.current.set(browseKey, page); setPageSelection({ key: productQueryKey, page }); }}>Previous</button>
              <button type="button" className="btn" disabled={browsingLoading || visiblePagination.page >= visiblePagination.pages} onClick={() => { const page = visiblePagination.page + 1; if (!activeSearch) browsePages.current.set(browseKey, page); setPageSelection({ key: productQueryKey, page }); }}>Next</button>
            </div>
      </nav>
      {quick && <QuickSell p={quick} close={() => setQuick(null)} add={add} />}
      {externalPurchase && <ExternalPurchaseModal key={externalPurchase._id || "new-external"} products={products} initial={externalPurchase} onClose={() => setExternalPurchase(null)} onSave={line => setCart(current => {
        const existing = current.find(item => item._id === line._id && isExternalPurchase(item));
        return existing ? current.map(item => item._id === line._id ? line : item) : [...current, line];
      })} />}
    </div>
  );
}
