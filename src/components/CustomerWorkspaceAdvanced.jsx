"use client";
import LoadingShimmer, { LoadingPlaceholder } from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";
/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @next/next/no-location-assign-relative-destination */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  MoreVertical,
  Phone,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { serializedFilterEntries } from "@/lib/filter-utils";
import { useConfirm } from "@/components/ConfirmDialog";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import ReceiptPrintButton from "@/components/ThermalReceiptPrinter";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const ACTION_MENU_WIDTH = 240;
const ACTION_MENU_HEIGHT = 248;
const VIEWPORT_GAP = 12;

function actionMenuPosition(trigger) {
  const box = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportWidth = viewport?.width || window.innerWidth;
  const viewportHeight = viewport?.height || window.innerHeight;
  const offsetLeft = viewport?.offsetLeft || 0;
  const offsetTop = viewport?.offsetTop || 0;
  if (viewportWidth < 640) return { mobile: true };

  const left = Math.min(
    offsetLeft + viewportWidth - ACTION_MENU_WIDTH - VIEWPORT_GAP,
    Math.max(offsetLeft + VIEWPORT_GAP, box.right - ACTION_MENU_WIDTH),
  );
  const roomBelow = offsetTop + viewportHeight - box.bottom;
  const top =
    roomBelow >= ACTION_MENU_HEIGHT + VIEWPORT_GAP
      ? box.bottom + 6
      : Math.max(
          offsetTop + VIEWPORT_GAP,
          box.top - ACTION_MENU_HEIGHT - 6,
        );
  return { mobile: false, left, top };
}

function paginationItems(currentPage, totalPages) {
  if (totalPages <= 7)
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  const pages = new Set([
    1,
    totalPages,
    currentPage - 1,
    currentPage,
    currentPage + 1,
  ]);
  const sorted = [...pages]
    .filter((pageNumber) => pageNumber >= 1 && pageNumber <= totalPages)
    .sort((left, right) => left - right);
  return sorted.flatMap((pageNumber, index) =>
    index && pageNumber - sorted[index - 1] > 1
      ? ["ellipsis-" + pageNumber, pageNumber]
      : [pageNumber],
  );
}
const date = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";
const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
const initials = (name) =>
  String(name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
const payment = (bill) =>
  bill.paymentStatus === "UNPAID"
    ? "CREDIT"
    :
  [...new Set((bill.payments || []).map((item) => item.method))].join(" + ") ||
  "—";
async function api(url, options) {
  if (url === "/api/customers/") return null;
  const response = await resourceFetch(url, options),
    json = await response.json();
  if (!response.ok) throw new Error(json.error || "Request failed");
  if (
    (!options?.method || options.method === "GET") &&
    /^\/api\/customers\/[^/?]+$/.test(url) &&
    !json.data?.customer
  )
    throw new Error("Customer details are unavailable");
  return json.data;
}

const SORTS = [
  ["lastPurchase:desc", "Recent purchase first"],
  ["lastPurchase:asc", "Longest since purchase"],
  ["name:asc", "Name A–Z"],
  ["name:desc", "Name Z–A"],
  ["totalSpent:desc", "Highest spend"],
  ["totalSpent:asc", "Lowest spend"],
  ["purchases:desc", "Most bills"],
  ["averageBill:desc", "Highest average bill"],
  ["createdAt:desc", "Newest customers"],
  ["createdAt:asc", "Oldest customers"],
];

const isInactive = (customer) =>
  customer?.active === false || customer?.status === "INACTIVE";

function Sheet({ title, eyebrow, onClose, busy = false, className = "", children }) {
  const ref = useRef(null);
  const pressRef = useRef(false); // backdrop close needs the press to start on the backdrop too
  useEffect(() => {
    const element = ref.current;
    if (!element.open) element.showModal();
    return () => element.open && element.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`consult-dialog ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onPointerDown={(event) => {
        pressRef.current = event.target === ref.current;
      }}
      onClick={(event) => {
        if (event.target === ref.current && pressRef.current && !busy) onClose();
      }}
    >
      <div className="consult-dialog-head">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[13px] font-semibold text-[var(--green)]">{eyebrow}</p>
          )}
          <h2 className="truncate text-lg font-extrabold sm:text-xl">{title}</h2>
        </div>
        <button
          type="button"
          className="checkout-close"
          disabled={busy}
          onClick={onClose}
          aria-label="Close"
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function CustomerForm({ customer, initialType = "RETAIL", onClose, onSaved }) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [customerType, setCustomerType] = useState(
      customer?.customerType || initialType,
    ),
    [active, setActive] = useState(!isInactive(customer));
  const typeLabel = customerType === "WHOLESALE" ? "Wholesale" : "Retail";
  const wholesale = customerType === "WHOLESALE";
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      customerType,
    };
    try {
      await api(
        customer ? `/api/customers/${customer._id}` : "/api/customers",
        {
          method: customer ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      toast.success(
        customer
          ? "Customer updated successfully."
          : `${typeLabel} customer created successfully.`,
      );
      onSaved();
    } catch (issue) {
      setError(issue.message);
      toast.error(
        customer
          ? "Unable to update customer."
          : `Unable to create ${typeLabel.toLowerCase()} customer.`,
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet
      title={customer ? "Edit customer" : "Add customer"}
      eyebrow={customer ? customer.businessName || customer.name : undefined}
      onClose={onClose}
      busy={saving}
      className="is-wide"
    >
      <form className="consult-dialog-body" onSubmit={submit}>
        <fieldset disabled={saving} className="space-y-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-[var(--red)]" role="alert">
              {error}
            </div>
          )}
          <div>
            <span className="label">Customer type</span>
            <div className="sales-mode-switch" role="group" aria-label="Customer type">
              {[
                ["RETAIL", "Retail", UserRound],
                ["WHOLESALE", "Wholesale", Building2],
              ].map(([value, label, Icon]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={customerType === value}
                  onClick={() => setCustomerType(value)}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </div>
            <small className="mt-1.5 block text-xs text-[var(--muted)]">
              {wholesale
                ? "For businesses: GST, billing address and credit terms."
                : "For walk-in and regular shoppers."}
            </small>
          </div>

          <section className="space-y-4">
            <h3 className="consult-step">{wholesale ? "Business" : "Contact"}</h3>
            {wholesale && (
              <label className="block">
                <span className="label">Business name *</span>
                <input
                  className="field"
                  name="businessName"
                  defaultValue={customer?.businessName}
                  required={!customer}
                  autoComplete="organization"
                  placeholder="e.g. Sree Ayur Pharmacy"
                />
              </label>
            )}
            <label className="block">
              <span className="label">
                {wholesale ? "Contact person *" : "Customer name *"}
              </span>
              <input
                className="field"
                name="name"
                defaultValue={customer?.name}
                required
                autoFocus
                autoComplete="name"
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Mobile</span>
                <input
                  className="field"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="10-digit mobile"
                  defaultValue={customer?.phone}
                  pattern="[0-9+ ()-]{7,18}"
                />
              </label>
              <label className="block">
                <span className="label">Email</span>
                <input
                  className="field"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="Optional"
                  defaultValue={customer?.email}
                />
              </label>
            </div>
            {!wholesale && (
              <label className="block">
                <span className="label">Address</span>
                <textarea
                  className="field min-h-20"
                  name="address"
                  placeholder="Optional"
                  defaultValue={customer?.address}
                />
              </label>
            )}
          </section>

          {wholesale && (
            <>
              <section className="space-y-4">
                <h3 className="consult-step">GST & addresses</h3>
                <label className="block">
                  <span className="label">GSTIN</span>
                  <input
                    className="field uppercase placeholder:normal-case"
                    name="gstin"
                    defaultValue={customer?.gstin}
                    maxLength={15}
                    placeholder="15-character GSTIN (optional)"
                  />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="label">Billing address</span>
                    <textarea
                      className="field min-h-20"
                      name="billingAddress"
                      defaultValue={customer?.billingAddress || customer?.address}
                    />
                  </label>
                  <label className="block">
                    <span className="label">Shipping address</span>
                    <textarea
                      className="field min-h-20"
                      name="shippingAddress"
                      placeholder="Leave blank if same as billing"
                      defaultValue={customer?.shippingAddress}
                    />
                  </label>
                </div>
              </section>
              <section className="space-y-4">
                <h3 className="consult-step">Credit & pricing</h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <label className="block">
                    <span className="label">Credit limit</span>
                    <span className="doctor-money">
                      <span aria-hidden="true">₹</span>
                      <input
                        className="field"
                        name="creditLimit"
                        placeholder="0"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        defaultValue={customer?.creditLimit || 0}
                      />
                    </span>
                  </label>
                  <label className="block">
                    <span className="label">Outstanding</span>
                    <span className="doctor-money">
                      <span aria-hidden="true">₹</span>
                      <input
                        className="field"
                        name="outstandingAmount"
                        placeholder="0"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        defaultValue={customer?.outstandingAmount || 0}
                      />
                    </span>
                  </label>
                  <label className="col-span-2 block sm:col-span-1">
                    <span className="label">Default discount</span>
                    <span className="cust-suffix">
                      <input
                        className="field"
                        name="defaultDiscount"
                        placeholder="0"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="0.01"
                        defaultValue={customer?.defaultDiscount || 0}
                      />
                      <span aria-hidden="true">%</span>
                    </span>
                  </label>
                </div>
                <label className="block">
                  <span className="label">Notes</span>
                  <textarea
                    className="field min-h-20"
                    name="notes"
                    placeholder="Payment terms, delivery days…"
                    defaultValue={customer?.notes}
                  />
                </label>
              </section>
            </>
          )}

          <label className="doctor-status-row">
            <span className="min-w-0">
              <b className="block text-sm">Active customer</b>
              <small className="block text-xs text-[var(--muted)]">
                {active
                  ? "Can be picked at checkout."
                  : "Hidden from checkout. Past bills are kept."}
              </small>
            </span>
            <input type="hidden" name="status" value={active ? "ACTIVE" : "INACTIVE"} />
            <button
              type="button"
              role="switch"
              aria-checked={active}
              aria-label="Active customer"
              className="doctor-switch"
              onClick={() => setActive((value) => !value)}
            >
              <span />
            </button>
          </label>

          <div className="consult-submit">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button className="btn btn-primary flex-1" disabled={saving}>
              {saving ? (
                <LoadingShimmer className="loading-shimmer-icon" size={17} />
              ) : customer ? null : (
                <Plus size={17} />
              )}
              {saving
                ? "Saving…"
                : customer
                  ? "Save changes"
                  : `Add ${typeLabel.toLowerCase()} customer`}
            </button>
          </div>
        </fieldset>
      </form>
    </Sheet>
  );
}

function InvoiceModal({ bill, onClose }) {
  if (!bill) return null;
  return (
    <Sheet title={bill.invoiceNumber} eyebrow="Invoice" onClose={onClose}>
      <div className="consult-dialog-body space-y-4">
        <p className="text-sm text-[var(--muted)]">
          {dateTime(bill.createdAt)} · {payment(bill)}
        </p>
        <ul className="divide-y rounded-xl border">
          {(bill.items || []).map((item, index) => (
            <li className="p-3.5" key={`${bill._id}-${index}`}>
              <div className="flex justify-between gap-4">
                <div className="min-w-0">
                  <b className="block">{item.name}</b>
                  <p className="mt-0.5 text-sm text-[var(--muted)]">
                    {item.saleMode === "LOOSE"
                      ? `${item.baseQuantity} ${item.baseUnit} loose`
                      : item.saleMode === "MIX"
                        ? `${item.ingredients?.reduce((sum, row) => sum + Number(row.baseQuantity || 0), 0)} ${item.ingredients?.[0]?.baseUnit || "ml"} mixture`
                        : `${item.quantity} ${item.packageType || "package"}`}
                  </p>
                </div>
                <b className="tabular-nums">{money(item.total)}</b>
              </div>
              {item.kind === "MIX" && (
                <div className="mt-2 border-t border-dashed pt-2 text-sm">
                  {item.ingredients?.map((ingredient, i) => (
                    <div
                      className="flex justify-between py-0.5 text-[var(--muted)]"
                      key={i}
                    >
                      <span>
                        {ingredient.name} · {ingredient.baseQuantity}{" "}
                        {ingredient.baseUnit}
                      </span>
                      <span className="tabular-nums">{money(ingredient.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="space-y-1.5 rounded-xl bg-[var(--panel-soft)] p-4">
          <div className="flex justify-between text-lg">
            <b>Total</b>
            <b className="tabular-nums">{money(bill.total)}</b>
          </div>
          {Number(bill.balanceDue || 0) > 0 && (
            <>
              <div className="flex justify-between text-sm">
                <span>Paid</span>
                <b className="tabular-nums">{money(bill.amountPaid)}</b>
              </div>
              <div className="flex justify-between text-amber-700">
                <b>Balance due</b>
                <b className="tabular-nums">{money(bill.balanceDue)}</b>
              </div>
            </>
          )}
        </div>
        <div className="consult-dialog-actions">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          <ReceiptPrintButton sale={bill} label="Reprint invoice" />
        </div>
      </div>
    </Sheet>
  );
}

function DetailDrawer({ id, onClose, onEdit }) {
  const ref = useRef(null);
  const pressRef = useRef(false); // backdrop close needs the press to start on the backdrop too
  const [data, setData] = useState(null),
    [loading, setLoading] = useState(true),
    [tab, setTab] = useState("overview"),
    [invoice, setInvoice] = useState(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true);
    setTab("overview");
    api(`/api/customers/${id}`, { signal: controller.signal })
      .then((value) => !controller.signal.aborted && setData(value))
      .catch((error) => {
        if (error.name === "AbortError") return;
        toast.error(error.message);
        onClose();
      })
      .finally(
        () => !controller.signal.aborted && setLoading(false),
      );
    return () => controller.abort();
  }, [id, onClose]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (id && !element.open) element.showModal();
    if (!id && element.open) element.close();
  }, [id]);
  function startSale() {
    sessionStorage.setItem(
      "oushadi-preselected-customer",
      JSON.stringify(data.customer),
    );
    window.location.assign("/sales");
  }
  const customer = data?.customer;
  const wholesale = customer?.customerType === "WHOLESALE";
  const title = customer ? (wholesale && customer.businessName) || customer.name : "";
  return (
    <dialog
      ref={ref}
      className="cust-drawer"
      aria-label="Customer details"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        pressRef.current = event.target === ref.current;
      }}
      onClick={(event) => event.target === ref.current && pressRef.current && onClose()}
    >
      {!id ? null : loading || !customer ? (
        <div className="grid flex-1 place-items-center">
          <LoadingPlaceholder label="Loading customer details…" className="w-full p-6" />
        </div>
      ) : (
        <>
          <header className="cust-drawer-head">
            <div className="flex items-start gap-3">
              <span className="cust-avatar is-lg" aria-hidden="true">
                {initials(title)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-extrabold sm:text-2xl">{title}</h2>
                <p className="truncate text-sm text-[var(--muted)]">
                  {wholesale && customer.businessName ? `${customer.name} · ` : ""}
                  Customer since {date(customer.createdAt)}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="recent-badge">{wholesale ? "Wholesale" : "Retail"}</span>
                  <span className={`recent-badge ${isInactive(customer) ? "" : "is-green"}`}>
                    {isInactive(customer) ? "Inactive" : "Active"}
                  </span>
                  {Number(customer.outstandingAmount || 0) > 0 && (
                    <span className="recent-badge is-amber">
                      Due {money(customer.outstandingAmount)}
                    </span>
                  )}
                </div>
              </div>
              <button type="button" className="checkout-close" onClick={onClose} aria-label="Close customer details">
                <X size={18} />
              </button>
            </div>
            <div className="cust-drawer-actions">
              <button type="button" className="btn btn-primary" onClick={startSale}>
                <ShoppingCart size={16} />
                New sale
              </button>
              {customer.phone && (
                <a className="btn" href={`tel:${customer.phone}`}>
                  <Phone size={16} />
                  Call
                </a>
              )}
              <button type="button" className="btn" onClick={() => onEdit(customer)}>
                <Edit3 size={16} />
                Edit
              </button>
            </div>
            <div className="sales-mode-switch cust-drawer-tabs" role="group" aria-label="Customer sections">
              {[
                ["overview", "Overview"],
                ["purchases", `Bills (${data.bills.length})`],
                ["activity", "Activity"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  aria-pressed={tab === value}
                  key={value}
                  onClick={() => setTab(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </header>
          <div className="cust-drawer-body">
            {tab === "overview" && (
              <div className="space-y-6">
                <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {[
                    ["Bills", data.stats.purchaseCount],
                    ["Total spent", money(data.stats.totalSpent)],
                    ["Average bill", money(data.stats.averageBill)],
                    ["Highest bill", money(data.stats.highestBill)],
                    ["First purchase", date(data.stats.firstPurchaseAt)],
                    ["Last purchase", date(data.stats.lastPurchaseAt)],
                  ].map(([label, value]) => (
                    <div className="cust-stat" key={label}>
                      <span>{label}</span>
                      <b>{value}</b>
                    </div>
                  ))}
                </section>
                <section>
                  <h3 className="consult-step mb-2">Contact</h3>
                  <dl className="consult-details">
                    <div>
                      <dt>Mobile</dt>
                      <dd>
                        {customer.phone ? (
                          <a className="font-semibold text-[var(--green)]" href={`tel:${customer.phone}`}>
                            {customer.phone}
                          </a>
                        ) : (
                          "Not added"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Email</dt>
                      <dd className="break-all">
                        {customer.email ? (
                          <a className="font-semibold text-[var(--green)]" href={`mailto:${customer.email}`}>
                            {customer.email}
                          </a>
                        ) : (
                          "Not added"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{wholesale ? "Billing address" : "Address"}</dt>
                      <dd>{(wholesale ? customer.billingAddress || customer.address : customer.address) || "Not added"}</dd>
                    </div>
                    {wholesale && (
                      <>
                        <div>
                          <dt>GSTIN</dt>
                          <dd>{customer.gstin || "Not registered"}</dd>
                        </div>
                        <div>
                          <dt>Credit limit</dt>
                          <dd className="tabular-nums">{money(customer.creditLimit)}</dd>
                        </div>
                        <div>
                          <dt>Default discount</dt>
                          <dd>{Number(customer.defaultDiscount || 0)}%</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {customer.notes && (
                    <p className="mt-3 rounded-xl bg-[var(--panel-soft)] p-3 text-sm">{customer.notes}</p>
                  )}
                </section>
                <section>
                  <h3 className="consult-step mb-2">Often buys</h3>
                  {data.frequentProducts.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {data.frequentProducts.map((row) => (
                        <span className="cust-product-chip" key={row.name}>
                          {row.name}
                          <span>×{row.purchases}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-[var(--muted)]">No purchase patterns yet.</p>
                  )}
                </section>
                <RecentBills
                  bills={data.bills.slice(0, 3)}
                  onView={setInvoice}
                  onMore={data.bills.length > 3 ? () => setTab("purchases") : undefined}
                />
              </div>
            )}
            {tab === "purchases" && (
              <RecentBills bills={data.bills} onView={setInvoice} full />
            )}
            {tab === "activity" && (
              <ol className="cust-timeline">
                {data.bills.map((bill) => (
                  <li key={bill._id}>
                    <b>{dateTime(bill.createdAt)}</b>
                    <p className="text-sm">
                      Bought {money(bill.total)} ·{" "}
                      <button
                        type="button"
                        className="font-bold text-[var(--green)]"
                        onClick={() => setInvoice(bill)}
                      >
                        {bill.invoiceNumber}
                      </button>
                    </p>
                  </li>
                ))}
                <li className="is-start">
                  <b>{dateTime(customer.createdAt)}</b>
                  <p className="text-sm text-[var(--muted)]">Customer created</p>
                </li>
              </ol>
            )}
          </div>
        </>
      )}
      {invoice && <InvoiceModal bill={invoice} onClose={() => setInvoice(null)} />}
    </dialog>
  );
}
function RecentBills({ bills, onView, onMore, full = false }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="consult-step">{full ? "All bills" : "Recent bills"}</h3>
        {onMore && (
          <button type="button" className="text-sm font-bold text-[var(--green)]" onClick={onMore}>
            See all
          </button>
        )}
      </div>
      {bills.length ? (
        <ul className="divide-y overflow-hidden rounded-xl border">
          {bills.map((bill) => (
            <li key={bill._id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 p-3.5 text-left hover:bg-[#f8faf7]"
                onClick={() => onView(bill)}
              >
                <span className="min-w-0">
                  <b className="block truncate">{bill.invoiceNumber}</b>
                  <span className="text-xs text-[var(--muted)]">
                    {dateTime(bill.createdAt)} · {(bill.items || []).length}{" "}
                    {(bill.items || []).length === 1 ? "item" : "items"} · {payment(bill)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <b className="tabular-nums">{money(bill.total)}</b>
                  <ChevronRight size={16} className="text-[var(--muted)]" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-[var(--muted)]">
          <ReceiptText className="mx-auto mb-2" />
          No bills for this customer yet.
        </div>
      )}
    </section>
  );
}

export default function CustomerWorkspaceAdvanced() {
  const confirmAction = useConfirm();
  const loadController = useRef(null);
  const menuRef = useRef(null);
  const [rows, setRows] = useState([]),
    [meta, setMeta] = useState({ page: 1, pages: 1, total: 0, limit: 20 }),
    [kpis, setKpis] = useState({}),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [query, setQuery] = useState(""),
    [debounced, setDebounced] = useState(""),
    [customerType, setCustomerType] = useState("RETAIL"),
    [quick, setQuick] = useState("ALL"),
    [filters, setFilters] = useState({
      lastPurchase: [],
      spending: [],
      purchaseCount: [],
      sort: "lastPurchase",
      order: "desc",
    }),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(20),
    [form, setForm] = useState(null),
    [drawer, setDrawer] = useState(""),
    [menu, setMenu] = useState(null),
    [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebounced(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  const load = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams({
      q: debounced,
      customerType,
      quick,
      page: String(page),
      limit: String(pageSize),
      status: quick === "INACTIVE" ? "INACTIVE" : "ACTIVE",
      ...Object.fromEntries(serializedFilterEntries(filters)),
    });
    try {
      const data = await api(`/api/customers?${params}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setRows(data.rows);
      setMeta(data.meta);
      setKpis(data.kpis);
      if (page > data.meta.pages) setPage(data.meta.pages);
    } catch (error) {
      if (error.name === "AbortError") return;
      setFailed(true);
      toast.error(error.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [debounced, customerType, quick, page, pageSize, filters]);
  useEffect(() => {
    load();
    return () => loadController.current?.abort();
  }, [load]);
  useEffect(() => {
    let animationFrame = 0;
    const reposition = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() =>
        setMenu((current) => {
          if (!current?.trigger) return current;
          const next = actionMenuPosition(current.trigger);
          if (
            current.mobile === next.mobile &&
            current.top === next.top &&
            current.left === next.left
          )
            return current;
          return { ...current, ...next };
        }),
      );
    };
    // A press outside the open menu only closes it: the click that follows is
    // swallowed so the row or card underneath does not open as well.
    const swallowNextClick = () => {
      const block = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      document.addEventListener("click", block, { capture: true, once: true });
      window.setTimeout(
        () => document.removeEventListener("click", block, { capture: true }),
        700,
      );
    };
    const dismiss = (event) => {
      const current = menuRef.current;
      if (
        !current ||
        current.trigger?.contains(event.target) ||
        event.target.closest?.("[data-customer-action-menu]")
      )
        return;
      if (!event.target.closest?.('[aria-haspopup="menu"]')) swallowNextClick();
      setMenu(null);
    };
    const escape = (event) => event.key === "Escape" && setMenu(null);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("scroll", reposition);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition);
      window.visualViewport?.removeEventListener("scroll", reposition);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    menuRef.current = menu;
  }, [menu]);
  const closeDrawer = useCallback(() => setDrawer(""), []);
  const editFromDrawer = useCallback((customer) => {
    setDrawer("");
    setForm({ mode: "edit", customer });
  }, []);
  function changeFilter(name, value) {
    setPage(1);
    setFilters((current) => ({ ...current, [name]: value }));
  }
  function selectCustomerType(value) {
    setCustomerType(value);
    setQuery("");
    setDebounced("");
    setQuick("ALL");
    setFilters({
      lastPurchase: [],
      spending: [],
      purchaseCount: [],
      sort: "lastPurchase",
      order: "desc",
    });
    setPage(1);
    setMenu(null);
  }
  function clear() {
    setQuery("");
    setDebounced("");
    setQuick("ALL");
    setFilters({
      lastPurchase: [],
      spending: [],
      purchaseCount: [],
      sort: "lastPurchase",
      order: "desc",
    });
    setPage(1);
  }
  async function remove(customer) {
    setMenu(null);
    const inactive =
      customer.active === false || customer.status === "INACTIVE";
    if (inactive) {
      if (
        !(await confirmAction({
          title: `Reactivate ${customer.name}?`,
          description:
            "This customer will become active and available for future sales.",
          confirmText: "Reactivate",
          cancelText: "Cancel",
          variant: "success",
        }))
      )
        return;
      try {
        await api(`/api/customers/${customer._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...customer, status: "ACTIVE" }),
        });
        toast.success("Customer reactivated.");
        load();
      } catch (error) {
        toast.error(error.message);
      }
      return;
    }
    if (
      !(await confirmAction({
        title: `Deactivate or delete ${customer.name}?`,
        description:
          "Customers with purchase history will be deactivated so invoices remain intact.",
        confirmText: "Continue",
        cancelText: "Cancel",
        variant: "danger",
      }))
    )
      return;
    try {
      const result = await api(`/api/customers/${customer._id}`, {
        method: "DELETE",
      });
      toast.success(
        result.archived
          ? "Customer deactivated. Purchase history was preserved."
          : "Customer deleted.",
      );
      load();
    } catch (error) {
      toast.error(error.message);
    }
  }
  function startSale(customer) {
    sessionStorage.setItem(
      "oushadi-preselected-customer",
      JSON.stringify(customer),
    );
    window.location.assign("/sales");
  }
  async function exportCsv() {
    try {
      const params = new URLSearchParams({
          q: debounced,
          customerType,
          quick,
          status: quick === "INACTIVE" ? "INACTIVE" : "ACTIVE",
          limit: "500",
          ...Object.fromEntries(serializedFilterEntries(filters)),
        }),
        data = await api(`/api/customers?${params}`),
        headers = [
          "Customer Type",
          "Name",
          "Business Name",
          "Phone",
          "Email",
          "GSTIN",
          "Address",
          "Status",
          "Total Purchases",
          "Total Spent",
          "Average Bill",
          "First Purchase",
          "Last Purchase",
          "Created At",
        ],
        lines = [
          headers,
          ...data.rows.map((row) => [
            row.customerType || "RETAIL",
            row.name,
            row.businessName,
            row.phone,
            row.email,
            row.gstin,
            row.customerType === "WHOLESALE"
              ? row.billingAddress || row.address
              : row.address,
            row.active === false ? "Inactive" : "Active",
            row.purchaseCount,
            row.totalSpent,
            row.averageBill,
            row.firstPurchaseAt || "",
            row.lastPurchaseAt || "",
            row.createdAt,
          ]),
        ].map((line) =>
          line
            .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`)
            .join(","),
        );
      const url = URL.createObjectURL(
          new Blob([lines.join("\n")], { type: "text/csv" }),
        ),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${customerType.toLowerCase()}-customers-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success(
        `${customerType === "WHOLESALE" ? "Wholesale" : "Retail"} customer export downloaded.`,
      );
    } catch (error) {
      toast.error(error.message);
    }
  }
  const showing = useMemo(
    () =>
      meta.total
        ? `${(meta.page - 1) * meta.limit + 1}–${Math.min(meta.page * meta.limit, meta.total)} of ${meta.total}`
        : "0 customers",
    [meta],
  );
  const customerTypeLabel =
    customerType === "WHOLESALE" ? "Wholesale" : "Retail";
  const wholesale = customerType === "WHOLESALE";
  const displayName = (customer) =>
    wholesale ? customer.businessName || customer.name : customer.name;
  const extraFilters =
    filters.lastPurchase.length +
    filters.spending.length +
    filters.purchaseCount.length;
  const filtered = Boolean(query || quick !== "ALL" || extraFilters);
  const goPage = (value) => {
    setPage(value);
    setMenu(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const toggleMenu = (event, customer) => {
    event.stopPropagation();
    const trigger = event.currentTarget;
    if (menu?.customer._id === customer._id) {
      setMenu(null);
      return;
    }
    setMenu({ customer, trigger, ...actionMenuPosition(trigger) });
  };
  const statusBadge = (customer) =>
    isInactive(customer) ? (
      <span className="recent-badge">Inactive</span>
    ) : wholesale && Number(customer.outstandingAmount || 0) > 0 ? (
      <span className="recent-badge is-amber">Due {money(customer.outstandingAmount)}</span>
    ) : customer.purchaseCount >= 2 ? (
      <span className="recent-badge is-green">Repeat</span>
    ) : customer.purchaseCount === 0 ? (
      <span className="recent-badge">No bills yet</span>
    ) : (
      <span className="recent-badge is-green">Active</span>
    );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-[var(--green)]">
            Customer directory
          </p>
          <h1 className="mt-1 text-3xl font-extrabold">Customers</h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--muted)]">
            Find a customer, see what they buy and start a sale for them.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button className="btn max-sm:!flex-[1_1_0%]" onClick={exportCsv}>
            <Download size={17} />
            Export
          </button>
          <button
            className="btn btn-primary max-sm:!flex-[2_1_0%]"
            onClick={() => setForm({ mode: "create", customerType })}
          >
            <Plus size={17} />
            Add customer
          </button>
        </div>
      </header>

      <div className="sales-mode-switch cust-type-switch" role="group" aria-label="Customer type">
        {[
          ["RETAIL", "Retail", "Shoppers", UserRound],
          ["WHOLESALE", "Wholesale", "Businesses", Building2],
        ].map(([value, label, help, Icon]) => (
          <button
            type="button"
            key={value}
            onClick={() => selectCustomerType(value)}
            aria-pressed={customerType === value}
          >
            <Icon size={17} />
            {label}
            <span className="hidden font-medium text-[var(--muted)] sm:inline">· {help}</span>
          </button>
        ))}
      </div>

      <section className="stat-grid grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["Customers", kpis.totalCustomers, "Active profiles", Users],
          ["New this month", kpis.newThisMonth, "Profiles added", UserRound],
          ["Repeat customers", kpis.repeatCustomers, "2 or more bills", RotateCcw],
          ["Revenue", money(kpis.customerRevenue), "From saved customers", Activity],
        ].map(([label, value, help, Icon]) => (
          <div className="card p-4" key={label}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--muted)]">{label}</p>
                <p className="mt-2 truncate text-2xl font-extrabold tabular-nums">
                  {loading ? "—" : value || 0}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">{help}</p>
              </div>
              <span className="consult-kpi-icon">
                <Icon size={19} />
              </span>
            </div>
          </div>
        ))}
      </section>

      <section className="card p-3 sm:p-4">
        <div className="flex gap-2">
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search customers</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              size={18}
            />
            <input
              className="field !pl-11 !pr-10"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                wholesale
                  ? "Business, contact, GSTIN or phone"
                  : "Name, phone or email"
              }
            />
            {query && (
              <button
                type="button"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                onClick={() => setQuery("")}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            )}
          </label>
          <button
            type="button"
            className="btn relative !px-3 sm:!hidden"
            aria-expanded={showFilters}
            aria-controls="customer-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {extraFilters > 0 && <span className="recent-filter-count">{extraFilters}</span>}
          </button>
        </div>
        <div className="chip-row mt-3 flex gap-2" role="group" aria-label="Quick filters">
          {[
            ["ALL", "All"],
            ["NEW", "New this month"],
            ["REPEAT", "Repeat"],
            ["HIGH_VALUE", "₹10k+ spent"],
            ["INACTIVE", "Inactive"],
          ].map(([value, label]) => (
            <button
              type="button"
              className="sales-filter-chip"
              aria-pressed={quick === value}
              key={value}
              onClick={() => {
                setQuick(value);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          id="customer-filters"
          className={`filter-grid mt-3 gap-2 sm:grid sm:grid-cols-2 lg:grid-cols-4 ${showFilters ? "grid" : "hidden"}`}
        >
          <Filter
            multiple
            label="Last purchase"
            value={filters.lastPurchase}
            onChange={(value) => changeFilter("lastPurchase", value)}
            options={[
              ["", "Any time"],
              ["TODAY", "Today"],
              ["7_DAYS", "Last 7 days"],
              ["30_DAYS", "Last 30 days"],
              ["3_MONTHS", "Last 3 months"],
              ["NO_RECENT", "No recent purchase"],
            ]}
          />
          <Filter
            multiple
            label="Spending"
            value={filters.spending}
            onChange={(value) => changeFilter("spending", value)}
            options={[
              ["", "Any amount"],
              ["UNDER_1000", "Under ₹1,000"],
              ["1000_5000", "₹1,000–₹5,000"],
              ["5000_10000", "₹5,000–₹10,000"],
              ["ABOVE_10000", "Above ₹10,000"],
            ]}
          />
          <Filter
            multiple
            label="Bills"
            value={filters.purchaseCount}
            onChange={(value) => changeFilter("purchaseCount", value)}
            options={[
              ["", "Any count"],
              ["1", "1 bill"],
              ["2_5", "2–5 bills"],
              ["6_10", "6–10 bills"],
              ["10_PLUS", "10+ bills"],
            ]}
          />
          <label className="col-span-2 sm:col-span-1">
            <span className="sr-only">Sort customers</span>
            <select
              className="field"
              value={`${filters.sort}:${filters.order}`}
              onChange={(event) => {
                const [sort, order] = event.target.value.split(":");
                setPage(1);
                setFilters((current) => ({ ...current, sort, order }));
              }}
            >
              {SORTS.map(([value, label]) => (
                <option value={value} key={value}>
                  Sort: {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filtered && (
          <div className="mt-3 flex items-center justify-between gap-2 text-sm">
            <span className="text-[var(--muted)]">
              {loading ? "Searching…" : `${meta.total} ${meta.total === 1 ? "customer" : "customers"} found`}
            </span>
            <button type="button" className="font-bold text-[var(--green)]" onClick={clear}>
              Clear filters
            </button>
          </div>
        )}
      </section>

      {failed ? (
        <div className="card grid min-h-64 place-items-center p-6 text-center">
          <div>
            <b className="block">Customers couldn’t be loaded.</b>
            <small className="mt-1 block text-[var(--muted)]">Check the connection and try again.</small>
            <button className="btn mx-auto mt-4" onClick={load}>
              <RotateCcw size={16} />
              Try again
            </button>
          </div>
        </div>
      ) : loading ? (
        <Skeleton />
      ) : rows.length ? (
        <>
          <div className="card table-wrap hidden md:block">
            <table className="recent-table cust-table" data-keep-table>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Mobile</th>
                  <th className="!text-right">Bills</th>
                  <th className="!text-right">Total spent</th>
                  <th className="hidden !text-right xl:table-cell">Avg bill</th>
                  <th>Last purchase</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((customer) => (
                  <tr
                    className={`cursor-pointer ${isInactive(customer) ? "opacity-60" : ""}`}
                    key={customer._id}
                    onClick={() => setDrawer(customer._id)}
                  >
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="cust-avatar" aria-hidden="true">
                          {initials(displayName(customer))}
                        </span>
                        <span className="min-w-0">
                          <button
                            type="button"
                            className="block max-w-[16rem] truncate text-left hover:text-[var(--green)]"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDrawer(customer._id);
                            }}
                          >
                            <span className="font-bold">{displayName(customer)}</span>
                          </button>
                          <small className="block max-w-[16rem] truncate text-[var(--muted)]">
                            {wholesale && customer.businessName
                              ? customer.name
                              : customer.email || `Since ${date(customer.createdAt)}`}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{customer.phone || <span className="text-[var(--muted)]">—</span>}</td>
                    <td className="!text-right tabular-nums">{customer.purchaseCount}</td>
                    <td className="!text-right font-bold tabular-nums">{money(customer.totalSpent)}</td>
                    <td className="hidden !text-right tabular-nums xl:table-cell">{money(customer.averageBill)}</td>
                    <td className="whitespace-nowrap">
                      {customer.lastPurchaseAt ? date(customer.lastPurchaseAt) : <span className="text-[var(--muted)]">Never</span>}
                    </td>
                    <td>{statusBadge(customer)}</td>
                    <td onClick={(event) => event.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">
                        {!isInactive(customer) && (
                          <button
                            type="button"
                            className="recent-icon-btn"
                            title="Start a sale"
                            aria-label={`Start a sale for ${customer.name}`}
                            onClick={() => startSale(customer)}
                          >
                            <ShoppingCart size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="recent-icon-btn"
                          aria-label={`More actions for ${customer.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menu?.customer._id === customer._id}
                          onClick={(event) => toggleMenu(event, customer)}
                        >
                          <MoreVertical size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid gap-2.5 md:hidden">
            {rows.map((customer) => (
              <li
                className={`recent-card items-start ${isInactive(customer) ? "opacity-70" : ""}`}
                key={customer._id}
              >
                <span className="cust-avatar" aria-hidden="true">
                  {initials(displayName(customer))}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      className="recent-card-link min-w-0 truncate text-left"
                      onClick={() => setDrawer(customer._id)}
                    >
                      <span className="font-bold">{displayName(customer)}</span>
                    </button>
                  </div>
                  <small className="block truncate text-[var(--muted)]">
                    {[customer.phone || "No mobile", wholesale && customer.businessName ? customer.name : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--muted)]">
                    <span>
                      <b className="text-sm text-[var(--ink)] tabular-nums">{money(customer.totalSpent)}</b>{" "}
                      · {customer.purchaseCount} {customer.purchaseCount === 1 ? "bill" : "bills"}
                    </span>
                    {statusBadge(customer)}
                  </div>
                  {customer.lastPurchaseAt && (
                    <small className="mt-1 block text-xs text-[var(--muted)]">
                      Last bought {date(customer.lastPurchaseAt)}
                    </small>
                  )}
                </div>
                <button
                  type="button"
                  className="recent-icon-btn relative z-[1] shrink-0"
                  aria-label={`Actions for ${customer.name}`}
                  aria-haspopup="menu"
                  aria-expanded={menu?.customer._id === customer._id}
                  onClick={(event) => toggleMenu(event, customer)}
                >
                  <MoreVertical size={16} />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-start">
              <p className="text-sm text-[var(--muted)]">Showing {showing}</p>
              <label className="flex items-center gap-2 text-sm font-bold">
                <span className="sr-only">Customers per page</span>
                <select
                  className="field !min-h-9 !w-auto !py-1.5"
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                    setMenu(null);
                  }}
                >
                  {[10, 20, 50].map((size) => (
                    <option value={size} key={size}>
                      {size} per page
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {meta.pages > 1 && (
              <nav
                className="flex max-w-full items-center justify-center gap-1 overflow-x-auto"
                aria-label="Customer pagination"
              >
                <button
                  className="btn !min-h-9 !px-3"
                  disabled={page <= 1}
                  onClick={() => goPage(page - 1)}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={16} />
                  <span className="hidden sm:inline">Previous</span>
                </button>
                {paginationItems(meta.page, meta.pages).map((item) =>
                  typeof item === "string" ? (
                    <span
                      className="grid min-h-9 min-w-8 place-items-center text-sm text-[var(--muted)]"
                      key={item}
                    >
                      …
                    </span>
                  ) : (
                    <button
                      className={`grid min-h-9 min-w-9 place-items-center rounded-lg border px-2 text-sm font-extrabold ${item === meta.page ? "border-[var(--green)] bg-[var(--green)] text-white" : "border-[var(--line)] bg-white hover:bg-[var(--green-soft)]"}`}
                      key={item}
                      onClick={() => goPage(item)}
                      aria-current={item === meta.page ? "page" : undefined}
                      aria-label={`Page ${item}`}
                    >
                      {item}
                    </button>
                  ),
                )}
                <button
                  className="btn !min-h-9 !px-3"
                  disabled={page >= meta.pages}
                  onClick={() => goPage(page + 1)}
                  aria-label="Next page"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight size={16} />
                </button>
              </nav>
            )}
          </div>
        </>
      ) : (
        <div className="card grid min-h-72 place-items-center p-8 text-center">
          <div className="grid justify-items-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green-dark)]">
              {filtered ? <Search size={24} /> : <Users size={26} />}
            </span>
            <h2 className="mt-4 text-lg font-extrabold">
              {filtered
                ? "No customers match"
                : `No ${customerTypeLabel.toLowerCase()} customers yet`}
            </h2>
            <p className="mt-1 max-w-sm text-sm text-[var(--muted)]">
              {filtered
                ? "Try a different name or phone number, or clear the filters."
                : "Customers saved at checkout or added here will show up in this list."}
            </p>
            <button
              className="btn btn-primary mt-5"
              onClick={
                filtered
                  ? clear
                  : () => setForm({ mode: "create", customerType })
              }
            >
              {filtered ? (
                "Clear filters"
              ) : (
                <>
                  <Plus size={17} />
                  Add {customerTypeLabel.toLowerCase()} customer
                </>
              )}
            </button>
          </div>
        </div>
      )}
      {menu &&
        createPortal(
          <div
            className="fixed inset-0 z-[109] bg-black/25 sm:pointer-events-none sm:bg-transparent"
            onMouseDown={(event) =>
              event.target === event.currentTarget && setMenu(null)
            }
          >
            <div
              data-customer-action-menu
              role="menu"
              aria-label={`Actions for ${menu.customer.name}`}
              className={`fixed max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border bg-white p-2 shadow-2xl sm:pointer-events-auto sm:w-60 sm:rounded-xl ${menu.mobile ? "inset-x-3 bottom-3" : ""}`}
              style={
                menu.mobile ? undefined : { top: menu.top, left: menu.left }
              }
              onMouseDown={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between px-3 pb-2 pt-1 sm:hidden">
                <div>
                  <p className="text-xs font-semibold text-[var(--muted)]">
                    Customer actions
                  </p>
                  <b className="block max-w-[70vw] truncate">
                    {menu.customer.businessName || menu.customer.name}
                  </b>
                </div>
                <button
                  type="button"
                  className="grid size-10 place-items-center rounded-full hover:bg-slate-100"
                  onClick={() => setMenu(null)}
                  aria-label="Close customer actions"
                >
                  <X size={18} />
                </button>
              </div>
              {[
                [
                  UserRound,
                  "View customer",
                  () => setDrawer(menu.customer._id),
                ],
                [
                  Edit3,
                  "Edit customer",
                  () => setForm({ mode: "edit", customer: menu.customer }),
                ],
                [ShoppingCart, "Start a sale", () => startSale(menu.customer)],
                [
                  FileText,
                  "Purchase history",
                  () => setDrawer(menu.customer._id),
                ],
              ].map(([Icon, label, action], index) => (
                <button
                  type="button"
                  role="menuitem"
                  autoFocus={index === 0}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-bold hover:bg-[#f3f6f1] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--green)]"
                  key={label}
                  onClick={() => {
                    setMenu(null);
                    action();
                  }}
                >
                  <Icon size={16} />
                  {label}
                </button>
              ))}
              <div className="my-1 border-t" />
              <button
                type="button"
                role="menuitem"
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-bold text-[var(--red)] hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--red)]"
                onClick={() => remove(menu.customer)}
              >
                {menu.customer.active === false ? (
                  <RotateCcw size={16} />
                ) : (
                  <Trash2 size={16} />
                )}{" "}
                {menu.customer.active === false
                  ? "Reactivate customer"
                  : "Deactivate or delete"}
              </button>
            </div>
          </div>,
          document.body,
        )}
      {form && (
        <CustomerForm
          customer={form.customer}
          initialType={form.customerType}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            load();
          }}
        />
      )}
      <DetailDrawer
        id={drawer}
        onClose={closeDrawer}
        onEdit={editFromDrawer}
        onChanged={load}
      />
    </div>
  );
}
function Filter({ label, value, onChange, options, multiple = false }) {
  if (multiple) {
    const clearOption = options.find(([key]) => key === "");
    return (
      <MultiSelectFilter
        label={label}
        placeholder={`${label}: ${clearOption?.[1] || "Any"}`}
        clearLabel={`${label}: ${clearOption?.[1] || "Any"}`}
        values={value}
        options={options
          .filter(([key]) => key !== "")
          .map(([key, text]) => ({ value: key, label: text }))}
        onChange={onChange}
      />
    );
  }
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select
        className="field"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([key, text]) => (
          <option value={key} key={key}>
            {label}: {text}
          </option>
        ))}
      </select>
    </label>
  );
}
function Skeleton() {
  return (
    <div className="card space-y-3 p-4">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          className="h-14 loading-shimmer rounded-xl bg-[#eef2ee]"
          key={index}
        />
      ))}
    </div>
  );
}
