"use client";
import LoadingShimmer from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";

import { useEffect, useMemo, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { toast } from "sonner";
import {
  AlertTriangle,
  Boxes,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Copy,
  Ellipsis,
  Eye,
  FileText,
  IndianRupee,
  Info,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { serializedFilterEntries } from "@/lib/filter-utils";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import PurchaseForm from "@/components/PurchaseForm";
import ModalSheet from "@/components/ModalSheet";
import { useConfirm } from "@/components/ConfirmDialog";

const inputDate = (value) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const TODAY = inputDate(new Date());
const blankItem = (product) => ({
  productId: product._id,
  product,
  batchNumber: "",
  manufacturingDate: "",
  expiryDate: "",
  packageQuantity: 1,
  freeQuantity: 0,
  unitCost: "",
  gstRate: product.gstRate ?? 0,
  gstPriceMode: "INCLUSIVE",
});
const emptyForm = () => ({
  supplierId: "",
  supplier: null,
  supplierInvoiceNumber: "",
  purchasedAt: TODAY,
  notes: "",
  items: [],
  additionalCharges: "",
  discountType: "FIXED",
  discountValue: "",
  paymentStatus: "PAID",
  paymentMethod: "CASH",
  amountPaid: "",
  paymentReference: "",
});
const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const date = (value, withTime = false) =>
  value
    ? new Intl.DateTimeFormat(
        "en-IN",
        withTime
          ? { dateStyle: "medium", timeStyle: "short" }
          : { dateStyle: "medium" },
      ).format(new Date(value))
    : "—";
const plural = (value, singular) =>
  `${value} ${singular}${Number(value) === 1 ? "" : "s"}`;
async function api(url, options) {
  const response = await resourceFetch(url, options);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "Something went wrong");
  return json.data;
}

function Help({ label, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("purchase-help-open", close);
    return () => window.removeEventListener("purchase-help-open", close);
  }, []);
  function toggle() {
    if (!open) window.dispatchEvent(new Event("purchase-help-open"));
    setOpen((value) => !value);
  }
  return (
    <span className="relative ml-1 inline-flex align-middle">
      <button
        type="button"
        aria-label={`Help: ${label}`}
        aria-expanded={open}
        className="inline-flex cursor-help text-[var(--green)]"
        onClick={toggle}
        onMouseEnter={() => {
          window.dispatchEvent(new Event("purchase-help-open"));
          setOpen(true);
        }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => {
          window.dispatchEvent(new Event("purchase-help-open"));
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
      >
        <Info size={15} />
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-0 z-[110] mb-2 w-72 rounded-lg bg-[#0d2a1d] px-3 py-2 text-left text-xs font-medium leading-5 text-white shadow-xl"
        >
          {children}
        </span>
      )}
    </span>
  );
}
function Label({ children, help }) {
  return (
    <span className="label">
      {children}
      {help && (
        <Help label={typeof children === "string" ? children : "Field"}>
          {help}
        </Help>
      )}
    </span>
  );
}

function Badge({ value, type = "status" }) {
  const normalized = value || "—";
  const tones = {
    RECEIVED: "bg-emerald-50 text-emerald-700",
    PAID: "bg-emerald-50 text-emerald-700",
    DRAFT: "bg-amber-50 text-amber-700",
    PARTIAL: "bg-amber-50 text-amber-700",
    UNPAID: "bg-rose-50 text-rose-700",
    CANCELLED: "bg-slate-100 text-slate-600",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold ${tones[normalized] || "bg-slate-100 text-slate-600"}`}
    >
      {type === "status" && (
        <span className="size-1.5 rounded-full bg-current" />
      )}
      {normalized.charAt(0) + normalized.slice(1).toLowerCase()}
    </span>
  );
}

function ActionMenu({
  row,
  onView,
  onEdit,
  onPrint,
  onDuplicate,
  onCancel,
  onDelete,
}) {
  const itemClass =
    "flex w-full cursor-pointer select-none items-center gap-2 px-3 py-2 text-left text-sm font-bold outline-none hover:bg-slate-50 focus:bg-slate-50";
  const item = (label, Icon, handler, danger = false) => (
    <DropdownMenu.Item
      className={`${itemClass} ${danger ? "text-[var(--red)]" : ""}`}
      onSelect={handler}
    >
      <Icon size={15} />
      {label}
    </DropdownMenu.Item>
  );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"
          onClick={(event) => event.stopPropagation()}
          aria-label={`Actions for ${row.purchaseNumber}`}
        >
          <Ellipsis size={18} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          avoidCollisions
          className="z-[90] max-h-[var(--radix-dropdown-menu-content-available-height)] w-52 overflow-y-auto rounded-xl border border-[var(--line)] bg-white py-1 shadow-xl"
          onClick={(event) => event.stopPropagation()}
        >
          {item("View purchase", Eye, onView)}
          {item("Edit purchase", FileText, onEdit)}
          {item("Print purchase", Printer, onPrint)}
          {item("Duplicate purchase", Copy, onDuplicate)}
          <DropdownMenu.Separator className="my-1 h-px bg-[var(--line)]" />
          {row.purchaseStatus === "DRAFT"
            ? item("Delete draft", Trash2, onDelete, true)
            : row.purchaseStatus !== "CANCELLED" &&
              item("Cancel purchase", RotateCcw, onCancel, true)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function SearchSelect({
  label,
  placeholder,
  value,
  onClear,
  query,
  setQuery,
  results,
  renderResult,
  loading,
  action,
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <div className="mb-2 flex items-center justify-between">
        <span className="label !mb-0">{label}</span>
        {action}
      </div>
      {value ? (
        <div className="flex min-h-12 items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/60 px-3">
          <div>{renderResult(value, true)}</div>
          <button
            type="button"
            onClick={() => {
              onClear();
              setOpen(true);
            }}
            aria-label="Clear selection"
          >
            <X size={17} />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search
            className="absolute left-3 top-3.5 text-[var(--muted)]"
            size={17}
          />
          <input
            className="field !pl-10"
            value={query}
            placeholder={placeholder}
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
          />
        </div>
      )}
      {open && !value && (
        <div className="absolute z-40 mt-2 max-h-72 w-full overflow-auto rounded-xl border border-[var(--line)] bg-white p-2 shadow-xl">
          {loading ? (
            <p className="p-4 text-sm text-[var(--muted)]">Searching…</p>
          ) : results.length ? (
            results.map((result) => (
              <button
                type="button"
                key={result._id}
                className="w-full rounded-lg p-3 text-left hover:bg-[#f3f6f1]"
                onClick={() => {
                  renderResult(result, false, true);
                  setOpen(false);
                }}
              >
                {renderResult(result)}
              </button>
            ))
          ) : (
            <p className="p-4 text-sm text-[var(--muted)]">No matches found.</p>
          )}
        </div>
      )}
    </div>
  );
}

function PurchaseItem({ item, index, onChange, onRemove }) {
  const product = item.product || item.productSnapshot || {};
  const existing = product.batches?.find(
    (batch) =>
      String(batch.batchNumber).toLowerCase() ===
      String(item.batchNumber).trim().toLowerCase(),
  );
  const received =
    Number(item.packageQuantity || 0) + Number(item.freeQuantity || 0);
  const expiryDays = item.expiryDate
    ? Math.ceil((new Date(item.expiryDate) - new Date(TODAY)) / 86400000)
    : null;
  return (
    <article className="rounded-2xl border border-[var(--line)] bg-white p-4">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h4 className="font-extrabold">{product.name}</h4>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {product.packageSize} {product.baseUnit} / {product.packageType} ·{" "}
            {product.sku}
          </p>
        </div>
        <button
          type="button"
          className="text-[var(--red)]"
          onClick={onRemove}
          aria-label={`Remove ${product.name}`}
        >
          <Trash2 size={17} />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label>
          <span className="label">
            Batch number {product.batchTracking && "*"}
          </span>
          <input
            className="field font-bold"
            value={item.batchNumber}
            onChange={(event) => onChange({ batchNumber: event.target.value })}
            required={product.batchTracking}
          />
        </label>
        <label>
          <span className="label">Manufacturing date</span>
          <input
            className="field"
            type="date"
            value={item.manufacturingDate}
            onChange={(event) =>
              onChange({ manufacturingDate: event.target.value })
            }
          />
        </label>
        <label>
          <span className="label">
            Expiry date {product.expiryTracking && "*"}
          </span>
          <input
            className="field"
            type="date"
            value={item.expiryDate}
            onChange={(event) => onChange({ expiryDate: event.target.value })}
            required={product.expiryTracking}
          />
        </label>
        <label>
          <span className="label">Purchased packages *</span>
          <input
            className="field"
            type="number"
            min="1"
            step="1"
            value={item.packageQuantity}
            onChange={(event) =>
              onChange({ packageQuantity: event.target.value })
            }
            required
          />
        </label>
        <label>
          <span className="label">Free packages</span>
          <input
            className="field"
            type="number"
            min="0"
            step="1"
            value={item.freeQuantity}
            onChange={(event) => onChange({ freeQuantity: event.target.value })}
          />
        </label>
        <label>
          <span className="label">Cost / {product.packageType} *</span>
          <div className="relative">
            <IndianRupee
              className="absolute left-3 top-3.5 text-[var(--muted)]"
              size={16}
            />
            <input
              className="field !pl-9"
              type="number"
              min="0"
              step=".01"
              value={item.unitCost}
              onChange={(event) => onChange({ unitCost: event.target.value })}
              required
            />
          </div>
        </label>
      </div>
      {item.manufacturingDate &&
        item.expiryDate &&
        new Date(item.expiryDate) <= new Date(item.manufacturingDate) && (
          <p className="mt-3 flex items-center gap-2 text-sm font-bold text-[var(--red)]">
            <AlertTriangle size={16} />
            Expiry date must be after manufacturing date.
          </p>
        )}
      {expiryDays !== null && expiryDays >= 0 && expiryDays <= 90 && (
        <p className="mt-3 flex items-center gap-2 text-sm font-bold text-amber-700">
          <AlertTriangle size={16} />
          This batch expires within 90 days.
        </p>
      )}
      {existing && item.batchNumber && (
        <div className="mt-4 rounded-xl bg-[#f3f6f1] p-3 text-sm">
          <p className="font-extrabold text-[var(--green)]">
            Existing batch found
          </p>
          <p className="mt-1">
            {existing.batchNumber} · Current{" "}
            {plural(existing.sealedPackages, product.packageType)} · Receiving{" "}
            {plural(received, product.packageType)} · After{" "}
            {plural(
              Number(existing.sealedPackages) + received,
              product.packageType,
            )}
          </p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 text-sm">
        <span className="text-[var(--muted)]">
          Inventory received:{" "}
          <strong className="text-[var(--ink)]">
            {received * Number(product.packageSize || 0)} {product.baseUnit}
          </strong>
        </span>
        <span>
          Line total{" "}
          <strong className="text-lg">
            {money(
              Number(item.packageQuantity || 0) * Number(item.unitCost || 0),
            )}
          </strong>
        </span>
      </div>
    </article>
  );
}

function AddSupplierModal({ onClose, onCreated }) {
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const supplier = await api("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          Object.fromEntries(new FormData(event.currentTarget)),
        ),
      });
      toast.success("Supplier created successfully.");
      onCreated(supplier);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/45 p-4">
      <form onSubmit={submit} className="card w-full max-w-xl p-6">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <p className="text-[13px] font-semibold text-[var(--green)]">
              Purchase supplier
            </p>
            <h2 className="mt-1 text-2xl font-extrabold">Add supplier</h2>
          </div>
          <button type="button" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="label">Supplier name *</span>
            <input className="field" name="name" autoFocus required />
          </label>
          <label>
            <span className="label">Supplier code</span>
            <input className="field" name="code" />
          </label>
          <label>
            <span className="label">Phone</span>
            <input className="field" name="phone" />
          </label>
          <label>
            <span className="label">Email</span>
            <input className="field" type="email" name="email" />
          </label>
          <label>
            <span className="label">GSTIN</span>
            <input className="field" name="taxNumber" />
          </label>
          <label className="sm:col-span-2">
            <span className="label">Address</span>
            <textarea className="field min-h-20" name="address" />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? (
              <LoadingShimmer className="loading-shimmer-icon" size={17} />
            ) : (
              <Plus size={17} />
            )}
            Add supplier
          </button>
        </div>
      </form>
    </div>
  );
}

function LegacyPurchaseForm({
  initial,
  suppliers,
  setSuppliers,
  products,
  paymentMethods,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(initial || emptyForm()),
    [supplierQuery, setSupplierQuery] = useState(""),
    [productQuery, setProductQuery] = useState(""),
    [productPicker, setProductPicker] = useState(false),
    [addSupplier, setAddSupplier] = useState(false),
    [saving, setSaving] = useState(false),
    [success, setSuccess] = useState(null);
  const supplierResults = useMemo(
    () =>
      suppliers
        .filter((entry) =>
          `${entry.name} ${entry.phone} ${entry.taxNumber} ${entry.code}`
            .toLowerCase()
            .includes(supplierQuery.toLowerCase()),
        )
        .slice(0, 20),
    [suppliers, supplierQuery],
  );
  const productResults = useMemo(
    () =>
      products
        .filter((entry) =>
          `${entry.name} ${entry.sku} ${entry.barcode || ""}`
            .toLowerCase()
            .includes(productQuery.toLowerCase()),
        )
        .slice(0, 30),
    [products, productQuery],
  );
  const totals = useMemo(() => {
    const subtotal = form.items.reduce(
      (sum, item) =>
        sum + Number(item.packageQuantity || 0) * Number(item.unitCost || 0),
      0,
    );
    const charges = Number(form.additionalCharges || 0),
      value = Number(form.discountValue || 0),
      discount =
        form.discountType === "PERCENTAGE" ? (subtotal * value) / 100 : value,
      total = Math.max(0, subtotal + charges - discount);
    return { subtotal, charges, discount, total };
  }, [form]);
  const counts = useMemo(
    () => ({
      products: new Set(form.items.map((item) => item.productId)).size,
      purchased: form.items.reduce(
        (sum, item) => sum + Number(item.packageQuantity || 0),
        0,
      ),
      free: form.items.reduce(
        (sum, item) => sum + Number(item.freeQuantity || 0),
        0,
      ),
    }),
    [form.items],
  );
  function changeItem(index, changes) {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...changes } : item,
      ),
    }));
  }
  function selectSupplier(supplier) {
    setForm((current) => ({ ...current, supplierId: supplier._id, supplier }));
    setSupplierQuery("");
  }
  function addProduct(product) {
    setForm((current) => ({
      ...current,
      items: [...current.items, blankItem(product)],
    }));
    setProductPicker(false);
    setProductQuery("");
  }
  async function save(purchaseStatus) {
    if (saving) return;
    if (!form.supplierId) return toast.error("Select a supplier");
    if (!form.items.length) return toast.error("Add at least one product");
    setSaving(true);
    try {
      const method = initial ? "PUT" : "POST";
      const result = await api(
        initial ? `/api/purchases/${initial._id}` : "/api/purchases",
        {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...form, purchaseStatus }),
        },
      );
      toast.success(
        purchaseStatus === "DRAFT"
          ? "Purchase draft saved."
          : "Purchase received successfully.",
      );
      if (purchaseStatus === "RECEIVED") setSuccess({ ...result, counts });
      else {
        onSaved(result);
        onClose();
      }
    } catch (error) {
      toast.error(error.message || "Unable to receive purchase.");
    } finally {
      setSaving(false);
    }
  }
  const supplierRenderer = (supplier, selected, choose) => {
    if (choose) {
      selectSupplier(supplier);
      return null;
    }
    return (
      <>
        <p className="font-extrabold">{supplier.name}</p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          {supplier.phone || "No phone"}
          {supplier.taxNumber ? ` · GSTIN ${supplier.taxNumber}` : ""}
          {!selected && ` · Outstanding ${money(supplier.outstanding)}`}
        </p>
      </>
    );
  };
  if (success)
    return (
      <div className="fixed inset-0 z-[80] grid place-items-center bg-[#0d2a1d]/95 p-4 text-white">
        <div className="w-full max-w-lg text-center">
          <div className="success-check">
            <svg viewBox="0 0 52 52">
              <circle cx="26" cy="26" r="24" />
              <path d="m15 27 7 7 15-16" />
            </svg>
          </div>
          <h2 className="mt-5 text-3xl font-extrabold">Purchase received</h2>
          <p className="mt-2 text-emerald-100">{success.purchaseNumber}</p>
          <div className="mt-7 rounded-2xl bg-white/10 p-5 text-left">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <span className="text-emerald-100">Supplier</span>
              <strong className="text-right">
                {success.supplierSnapshot?.name}
              </strong>
              <span className="text-emerald-100">Products</span>
              <strong className="text-right">{counts.products}</strong>
              <span className="text-emerald-100">Purchased packages</span>
              <strong className="text-right">{counts.purchased}</strong>
              <span className="text-emerald-100">Free packages</span>
              <strong className="text-right">{counts.free}</strong>
              <span className="text-emerald-100">Purchase total</span>
              <strong className="text-right text-xl">
                {money(success.total)}
              </strong>
              <span className="text-emerald-100">Payment</span>
              <strong className="text-right">
                {success.paymentStatus} · {success.paymentMethod}
              </strong>
            </div>
          </div>
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            <button
              className="btn bg-white text-[var(--green)]"
              onClick={() => {
                onSaved(success);
                onClose();
              }}
            >
              View purchase
            </button>
            <button
              className="btn border-white/30 bg-white/10 text-white"
              onClick={() => window.print()}
            >
              <Printer size={16} />
              Print
            </button>
            <button
              className="btn border-white/30 bg-white/10 text-white"
              onClick={() => {
                onSaved(success);
                setSuccess(null);
                setForm(emptyForm());
              }}
            >
              New purchase
            </button>
          </div>
        </div>
      </div>
    );
  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/45 p-0 sm:p-4">
      <section
        className="mx-auto min-h-screen w-full max-w-[1180px] bg-[#f7f8f4] sm:min-h-0 sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
      >
        <header className="sticky top-0 z-30 flex items-start justify-between border-b border-[var(--line)] bg-white px-5 py-4 sm:rounded-t-2xl">
          <div>
            <p className="text-[13px] font-semibold text-[var(--green)]">
              New purchase
            </p>
            <h2 className="mt-1 text-2xl font-extrabold">
              Receive supplier stock
            </h2>
          </div>
          <button onClick={onClose} aria-label="Close">
            <X />
          </button>
        </header>
        <div className="grid items-start gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_330px] lg:p-6">
          <main className="space-y-5">
            <section className="card p-5">
              <div className="mb-5 flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green)]">
                  <Truck size={18} />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--muted)]">
                    1. Purchase information
                  </p>
                  <h3 className="font-extrabold">
                    Supplier and document details
                  </h3>
                </div>
              </div>
              <SearchSelect
                label="Supplier *"
                placeholder="Search supplier, phone, GSTIN or code…"
                value={form.supplier}
                onClear={() =>
                  setForm((current) => ({
                    ...current,
                    supplier: null,
                    supplierId: "",
                  }))
                }
                query={supplierQuery}
                setQuery={setSupplierQuery}
                results={supplierResults}
                renderResult={supplierRenderer}
                action={
                  <button
                    type="button"
                    className="text-xs font-extrabold text-[var(--green)]"
                    onClick={() => setAddSupplier(true)}
                  >
                    + Add supplier
                  </button>
                }
              />
              {form.supplier && (
                <div className="mt-3 grid gap-2 rounded-xl bg-[#f3f6f1] p-3 text-sm sm:grid-cols-4">
                  <span>
                    <small className="block text-[var(--muted)]">Phone</small>
                    {form.supplier.phone || "—"}
                  </span>
                  <span>
                    <small className="block text-[var(--muted)]">GSTIN</small>
                    {form.supplier.taxNumber || "—"}
                  </span>
                  <span>
                    <small className="block text-[var(--muted)]">Code</small>
                    {form.supplier.code || "—"}
                  </span>
                  <span>
                    <small className="block text-[var(--muted)]">
                      Outstanding
                    </small>
                    <strong>{money(form.supplier.outstanding)}</strong>
                  </span>
                </div>
              )}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label>
                  <span className="label">Supplier invoice number</span>
                  <input
                    className="field"
                    value={form.supplierInvoiceNumber}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        supplierInvoiceNumber: event.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  <span className="label">Purchase date *</span>
                  <input
                    className="field"
                    type="date"
                    value={form.purchasedAt}
                    onChange={(event) =>
                      setForm({ ...form, purchasedAt: event.target.value })
                    }
                    required
                  />
                </label>
                <label className="sm:col-span-2">
                  <span className="label">Reference / notes</span>
                  <textarea
                    className="field min-h-20"
                    value={form.notes}
                    onChange={(event) =>
                      setForm({ ...form, notes: event.target.value })
                    }
                  />
                </label>
              </div>
            </section>
            <section className="card p-5">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-lg bg-[var(--green-soft)] text-[var(--green)]">
                    <Boxes size={18} />
                  </span>
                  <div>
                    <p className="text-[13px] font-semibold text-[var(--muted)]">
                      2. Purchase items
                    </p>
                    <h3 className="font-extrabold">
                      Batches, expiry and purchase cost
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn !min-h-9"
                  onClick={() => setProductPicker(true)}
                >
                  <Plus size={16} />
                  Add product
                </button>
              </div>
              {form.items.length ? (
                <div className="space-y-3">
                  {form.items.map((item, index) => (
                    <PurchaseItem
                      key={`${item.productId}-${index}`}
                      item={item}
                      index={index}
                      onChange={(changes) => changeItem(index, changes)}
                      onRemove={() =>
                        setForm((current) => ({
                          ...current,
                          items: current.items.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        }))
                      }
                    />
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setProductPicker(true)}
                  className="grid min-h-40 w-full place-items-center rounded-2xl border border-dashed border-[#b8c5ba] text-center"
                >
                  <span>
                    <PackageCheck className="mx-auto text-[var(--green)]" />
                    <strong className="mt-3 block">
                      Add products to receive
                    </strong>
                    <small className="mt-1 block text-[var(--muted)]">
                      Search by product, SKU, or barcode.
                    </small>
                  </span>
                </button>
              )}
            </section>
            <section className="card p-5">
              <p className="text-[13px] font-semibold text-[var(--muted)]">
                3. Charges & discount
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label>
                  <span className="label">Additional charges</span>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    step=".01"
                    value={form.additionalCharges}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        additionalCharges: event.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  <span className="label">Discount method</span>
                  <select
                    className="field"
                    value={form.discountType}
                    onChange={(event) =>
                      setForm({ ...form, discountType: event.target.value })
                    }
                  >
                    <option value="FIXED">₹ Fixed</option>
                    <option value="PERCENTAGE">% Percentage</option>
                  </select>
                </label>
                <label>
                  <span className="label">Discount value</span>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    step=".01"
                    value={form.discountValue}
                    onChange={(event) =>
                      setForm({ ...form, discountValue: event.target.value })
                    }
                  />
                </label>
              </div>
            </section>
            <section className="card p-5">
              <p className="text-[13px] font-semibold text-[var(--muted)]">
                4. Payment
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {["PAID", "PARTIAL", "UNPAID"].map((status) => (
                  <button
                    type="button"
                    key={status}
                    className={`btn !min-h-9 ${form.paymentStatus === status ? "btn-primary" : ""}`}
                    onClick={() => setForm({ ...form, paymentStatus: status })}
                  >
                    {status.charAt(0) + status.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
              {form.paymentStatus !== "UNPAID" && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label>
                    <span className="label">Payment method</span>
                    <select
                      className="field"
                      value={form.paymentMethod}
                      onChange={(event) =>
                        setForm({ ...form, paymentMethod: event.target.value })
                      }
                    >
                      {paymentMethods.map((method) => (
                        <option key={method}>{method}</option>
                      ))}
                    </select>
                  </label>
                  {form.paymentStatus === "PARTIAL" && (
                    <label>
                      <span className="label">Amount paid</span>
                      <input
                        className="field"
                        type="number"
                        min=".01"
                        max={totals.total}
                        step=".01"
                        value={form.amountPaid}
                        onChange={(event) =>
                          setForm({ ...form, amountPaid: event.target.value })
                        }
                      />
                    </label>
                  )}
                  {form.paymentMethod !== "CASH" && (
                    <label className="sm:col-span-2">
                      <span className="label">Payment reference</span>
                      <input
                        className="field"
                        value={form.paymentReference}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            paymentReference: event.target.value,
                          })
                        }
                      />
                    </label>
                  )}
                </div>
              )}
              {form.paymentStatus !== "PAID" && (
                <div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                  Supplier outstanding after this purchase will increase by{" "}
                  <strong>
                    {money(
                      form.paymentStatus === "UNPAID"
                        ? totals.total
                        : Math.max(
                            0,
                            totals.total - Number(form.amountPaid || 0),
                          ),
                    )}
                  </strong>
                  .
                </div>
              )}
            </section>
          </main>
          <aside className="card top-24 p-5 lg:sticky">
            <p className="text-[13px] font-semibold text-[var(--green)]">
              Purchase summary
            </p>
            <div className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[var(--muted)]">Supplier</span>
                <strong className="text-right">
                  {form.supplier?.name || "Not selected"}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Products</span>
                <strong>{counts.products}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Purchased packages</span>
                <strong>{counts.purchased}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Free packages</span>
                <strong>{counts.free}</strong>
              </div>
              <div className="border-t border-[var(--line)] pt-3">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <strong>{money(totals.subtotal)}</strong>
                </div>
                <div className="mt-2 flex justify-between">
                  <span>Additional charges</span>
                  <strong>{money(totals.charges)}</strong>
                </div>
                <div className="mt-2 flex justify-between">
                  <span>Discount</span>
                  <strong>- {money(totals.discount)}</strong>
                </div>
              </div>
              <div className="flex items-end justify-between border-t border-[var(--line)] pt-4">
                <span className="font-extrabold">Purchase total</span>
                <strong className="text-2xl">{money(totals.total)}</strong>
              </div>
              <div className="rounded-xl bg-[#f3f6f1] p-3">
                <div className="flex justify-between">
                  <span>Payment</span>
                  <strong>{form.paymentStatus}</strong>
                </div>
                {form.paymentStatus === "PARTIAL" && (
                  <div className="mt-2 flex justify-between text-amber-700">
                    <span>Balance due</span>
                    <strong>
                      {money(
                        Math.max(
                          0,
                          totals.total - Number(form.amountPaid || 0),
                        ),
                      )}
                    </strong>
                  </div>
                )}
              </div>
            </div>
            <div className="mt-6 grid gap-2">
              <button
                className="btn btn-primary"
                type="button"
                disabled={saving}
                onClick={() => save("RECEIVED")}
              >
                {saving ? (
                  <LoadingShimmer className="loading-shimmer-icon" size={17} />
                ) : (
                  <PackageCheck size={17} />
                )}
                Complete purchase
              </button>
              <button
                className="btn"
                type="button"
                disabled={saving}
                onClick={() => save("DRAFT")}
              >
                Save as draft
              </button>
            </div>
          </aside>
        </div>
      </section>
      {productPicker && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4">
          <div className="card max-h-[86vh] w-full max-w-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-5">
              <div>
                <p className="text-[13px] font-semibold text-[var(--green)]">
                  Purchase items
                </p>
                <h3 className="text-xl font-extrabold">Add product</h3>
              </div>
              <button onClick={() => setProductPicker(false)}>
                <X />
              </button>
            </div>
            <div className="p-4">
              <div className="relative">
                <Search
                  className="absolute left-3 top-3.5 text-[var(--muted)]"
                  size={17}
                />
                <input
                  autoFocus
                  className="field !pl-10"
                  value={productQuery}
                  onChange={(event) => setProductQuery(event.target.value)}
                  placeholder="Search product, SKU or scan barcode…"
                />
              </div>
              <div className="mt-3 max-h-[55vh] space-y-1 overflow-auto">
                {productResults.map((product) => (
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl p-3 text-left hover:bg-[#f3f6f1]"
                    key={product._id}
                    onClick={() => addProduct(product)}
                  >
                    <div>
                      <strong>{product.name}</strong>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {product.sku} · {product.packageSize} {product.baseUnit}{" "}
                        / {product.packageType}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <span className="block text-[var(--muted)]">Current</span>
                      <strong>{product.stockLabel}</strong>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {addSupplier && (
        <AddSupplierModal
          onClose={() => setAddSupplier(false)}
          onCreated={(supplier) => {
            setSuppliers((current) => [supplier, ...current]);
            selectSupplier(supplier);
            setAddSupplier(false);
          }}
        />
      )}
    </div>
  );
}

function PurchaseDrawer({
  purchase,
  onClose,
  onRefresh,
  onDuplicate,
  onEditDraft,
  autoPrint = false,
}) {
  const [tab, setTab] = useState("overview"),
    [editing, setEditing] = useState(false),
    [invoice, setInvoice] = useState(purchase.supplierInvoiceNumber || ""),
    [notes, setNotes] = useState(purchase.notes || ""),
    [saving, setSaving] = useState(false),
    [cancelling, setCancelling] = useState(false),
    [reason, setReason] = useState("");
  const items = purchase.items || [];
  const packages = items.reduce(
      (sum, item) => sum + Number(item.packageQuantity || 0),
      0,
    ),
    free = items.reduce((sum, item) => sum + Number(item.freeQuantity || 0), 0);
  async function saveMetadata() {
    setSaving(true);
    try {
      const result = await api(`/api/purchases/${purchase._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ supplierInvoiceNumber: invoice, notes }),
      });
      toast.success("Purchase updated successfully.");
      setEditing(false);
      onRefresh(result);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  async function cancel() {
    setSaving(true);
    try {
      const result = await api(`/api/purchases/${purchase._id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      toast.success("Purchase cancelled successfully.");
      setCancelling(false);
      onRefresh(result);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  function print() {
    document.body.classList.add("printing-purchase");
    window.print();
    setTimeout(() => document.body.classList.remove("printing-purchase"), 250);
  }
  useEffect(() => {
    if (!autoPrint) return;
    const timer = setTimeout(() => {
      document.body.classList.add("printing-purchase");
      window.print();
      setTimeout(
        () => document.body.classList.remove("printing-purchase"),
        250,
      );
    }, 120);
    return () => clearTimeout(timer);
  }, [autoPrint]);
  const status = purchase.purchaseStatus || "RECEIVED",
    supplierName =
      purchase.supplierId?.name || purchase.supplierSnapshot?.name || "—",
    supplierPhone =
      purchase.supplierId?.phone || purchase.supplierSnapshot?.phone || "";
  return (
    <>
      <ModalSheet
        variant="drawer"
        size="lg"
        z={60}
        className="purchase-print"
        busy={saving}
        onClose={onClose}
        title={purchase.purchaseNumber}
        description={
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <Badge value={status} />
            <Badge value={purchase.paymentStatus || "PAID"} />
            <span>{date(purchase.purchasedAt, true)}</span>
          </span>
        }
        headerExtra={
          <div className="flex gap-1">
            <button
              type="button"
              className="checkout-close"
              onClick={print}
              aria-label="Print purchase"
              title="Print"
            >
              <Printer size={17} />
            </button>
            <button
              type="button"
              className="checkout-close"
              onClick={() => onDuplicate(purchase)}
              aria-label="Duplicate purchase"
              title="Duplicate"
            >
              <Copy size={17} />
            </button>
          </div>
        }
        footer={
          editing ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEditing(false);
                  setInvoice(purchase.supplierInvoiceNumber || "");
                  setNotes(purchase.notes || "");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={saveMetadata}
              >
                {saving ? "Saving…" : "Save details"}
              </button>
            </>
          ) : status === "DRAFT" ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onEditDraft(purchase)}
            >
              <Pencil size={16} />
              Continue draft
            </button>
          ) : status !== "CANCELLED" ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setCancelling(true)}
              >
                <RotateCcw size={16} />
                Cancel purchase
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setTab("overview");
                  setEditing(true);
                }}
              >
                <Pencil size={16} />
                Edit details
              </button>
            </>
          ) : null
        }
      >
        <div
          className="msheet-tabs sales-mode-switch is-3 mb-5"
          role="group"
          aria-label="Purchase sections"
        >
          {[
            ["overview", "Overview"],
            ["items", `Items (${items.length})`],
            ["stock entries", "Stock entries"],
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
        {tab === "overview" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="cust-stat">
                <span>Total</span>
                <strong>{money(purchase.total)}</strong>
              </div>
              <div className="cust-stat">
                <span>Balance due</span>
                <strong
                  className={
                    Number(purchase.balanceDue) > 0 ? "text-amber-700" : ""
                  }
                >
                  {money(purchase.balanceDue)}
                </strong>
              </div>
            </div>
            <dl className="purchase-facts">
              <div className="col-span-2 sm:col-span-1">
                <dt>Supplier</dt>
                <dd>
                  {supplierName}
                  {supplierPhone && (
                    <a
                      className="block text-sm font-semibold text-[var(--green)]"
                      href={`tel:${supplierPhone}`}
                    >
                      {supplierPhone}
                    </a>
                  )}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt>Supplier invoice</dt>
                <dd>
                  {editing ? (
                    <input
                      className="field"
                      autoFocus
                      aria-label="Supplier invoice"
                      value={invoice}
                      onChange={(event) => setInvoice(event.target.value)}
                    />
                  ) : (
                    purchase.supplierInvoiceNumber || "—"
                  )}
                </dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>
                  {purchase.paymentMethod || "—"}
                  {purchase.paymentReference && (
                    <span className="block text-xs font-normal text-[var(--muted)]">
                      Ref {purchase.paymentReference}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Received</dt>
                <dd>
                  {packages} paid{free ? ` + ${free} free` : ""}
                </dd>
              </div>
              <div className="col-span-2">
                <dt>Notes</dt>
                <dd className="!font-normal">
                  {editing ? (
                    <textarea
                      className="field min-h-20"
                      aria-label="Notes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                    />
                  ) : (
                    purchase.notes || "—"
                  )}
                </dd>
              </div>
            </dl>
              <section className="rounded-2xl bg-[#f3f6f1] p-5">
                <h3 className="mb-3 font-extrabold">Totals</h3>
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                  <span>Products</span>
                  <strong className="text-right">
                    {new Set(items.map((item) => String(item.productId))).size}
                  </strong>
                  <span>Purchased packages</span>
                  <strong className="text-right">{packages}</strong>
                  <span>Free packages</span>
                  <strong className="text-right">{free}</strong>
                  <span>Subtotal</span>
                  <strong className="text-right">
                    {money(purchase.subtotal)}
                  </strong>
                  <span>Additional charges</span>
                  <strong className="text-right">
                    {money(purchase.additionalCharges)}
                  </strong>
                  <span>Discount</span>
                  <strong className="text-right">
                    - {money(purchase.discount)}
                  </strong>
                  <span className="border-t border-[#d8dfd8] pt-3 font-extrabold">
                    Grand total
                  </span>
                  <strong className="border-t border-[#d8dfd8] pt-3 text-right text-lg">
                    {money(purchase.total)}
                  </strong>
                  <span>Amount paid</span>
                  <strong className="text-right">
                    {money(purchase.amountPaid ?? purchase.total)}
                  </strong>
                  <span>Balance due</span>
                  <strong className="text-right text-amber-700">
                    {money(purchase.balanceDue)}
                  </strong>
                </div>
              </section>
              {purchase.purchaseStatus === "CANCELLED" && (
                <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
                  <strong>Cancelled {date(purchase.cancelledAt, true)}</strong>
                  <p className="mt-1">
                    {purchase.cancellationReason || "No reason recorded."}
                  </p>
                </div>
              )}
          </div>
        )}
          {tab === "items" && (
            <div className="space-y-3">
              {items.map((item, index) => {
                const product = item.productSnapshot || item.productId || {};
                return (
                  <article
                    className="rounded-2xl border border-[var(--line)] p-4"
                    key={`${item.batchNumber}-${index}`}
                  >
                    <h3 className="font-extrabold">
                      {product.name || item.name}
                    </h3>
                    <p className="text-sm text-[var(--muted)]">
                      {product.packageSize} {product.baseUnit} /{" "}
                      {product.packageType}
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                      <span>
                        <small className="label">Batch</small>
                        <strong>{item.batchNumber}</strong>
                      </span>
                      <span>
                        <small className="label">Mfg</small>
                        {date(item.manufacturingDate)}
                      </span>
                      <span>
                        <small className="label">Expiry</small>
                        {date(item.expiryDate)}
                      </span>
                      <span>
                        <small className="label">Purchased</small>
                        {item.packageQuantity} {product.packageType}
                      </span>
                      <span>
                        <small className="label">Free</small>
                        {item.freeQuantity || 0}
                      </span>
                      <span>
                        <small className="label">Cost</small>
                        {money(item.unitCost)} / {product.packageType}
                      </span>
                      <span className="sm:col-span-2">
                        <small className="label">Line total</small>
                        <strong className="text-lg">{money(item.total)}</strong>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {tab === "stock entries" && (
            <div className="space-y-3">
              {purchase.stockEntries?.length ? (
                purchase.stockEntries.map((entry) => (
                  <article
                    className="flex items-center justify-between gap-4 rounded-xl border border-[var(--line)] p-4"
                    key={entry._id}
                  >
                    <div>
                      <strong>{entry.productId?.name}</strong>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {entry.type} · Batch {entry.batchId?.batchNumber || "—"}{" "}
                        · {date(entry.createdAt, true)}
                      </p>
                    </div>
                    <strong
                      className={
                        entry.direction === "OUT"
                          ? "text-[var(--red)]"
                          : "text-[var(--green)]"
                      }
                    >
                      {entry.direction === "OUT" ? "−" : "+"}
                      {entry.baseQuantity} {entry.unit}
                    </strong>
                  </article>
                ))
              ) : (
                <p className="py-10 text-center text-sm text-[var(--muted)]">
                  No stock entries were posted for this draft.
                </p>
              )}
            </div>
          )}
      </ModalSheet>
      {cancelling && (
        <ModalSheet
          size="sm"
          z={80}
          busy={saving}
          title="Cancel this purchase?"
          description="Stock is reversed only if every package received is still on the shelf."
          onClose={() => setCancelling(false)}
          footer={
            <>
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={() => setCancelling(false)}
              >
                Keep purchase
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={saving}
                onClick={cancel}
              >
                {saving ? "Cancelling…" : "Cancel purchase"}
              </button>
            </>
          }
        >
          <div className="mb-4 flex gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <p>
              The original purchase and the reversal both stay in the history.
            </p>
          </div>
          <label className="block">
            <span className="label">Reason</span>
            <textarea
              className="field min-h-24"
              autoFocus
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="For example: wrong supplier, items returned"
            />
          </label>
        </ModalSheet>
      )}
    </>
  );
}

export default function PurchasesWorkspace() {
  const confirmAction = useConfirm();
  const [data, setData] = useState(null),
    [suppliers, setSuppliers] = useState([]),
    [products] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [debouncedSearch, setDebouncedSearch] = useState(""),
    [quick, setQuick] = useState("all"),
    [filters, setFilters] = useState({
      supplier: [],
      paymentStatus: [],
      purchaseStatus: [],
      dateFrom: "",
      dateTo: "",
      sort: "date",
      order: "desc",
    }),
    [page, setPage] = useState(1),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [detailLoading, setDetailLoading] = useState(false),
    [autoPrint, setAutoPrint] = useState(false),
    [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search).get("search");
    if (!query) return;
    const timer = setTimeout(() => setSearch(query), 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      search: debouncedSearch,
      page: String(page),
      limit: "20",
      ...Object.fromEntries(serializedFilterEntries(filters)),
    });
    api(`/api/purchases?${params}`)
      .then((value) => {
        if (active) {
          setData(value);
          setError("");
        }
      })
      .catch((failure) => active && setError(failure.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [debouncedSearch, filters, page]);
  useEffect(() => {
    api("/api/suppliers").then(setSuppliers)
      .catch((failure) => toast.error(failure.message));
  }, []);
  function reload() {
    setFilters((current) => ({ ...current }));
  }
  async function openDetail(row, printAfterLoad = false) {
    setAutoPrint(printAfterLoad);
    setDetailLoading(true);
    try {
      setDetail(await api(`/api/purchases/${row._id}`));
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setDetailLoading(false);
    }
  }
  const filterCount =
    filters.supplier.length +
    filters.paymentStatus.length +
    filters.purchaseStatus.length +
    (quick === "custom" && (filters.dateFrom || filters.dateTo) ? 1 : 0);
  function range(type) {
    const now = new Date(),
      from = new Date(now),
      to = new Date(now);
    if (type === "today") {
    } else if (type === "week") from.setDate(now.getDate() - 6);
    else if (type === "month") from.setDate(1);
    setQuick(type);
    setPage(1);
    setFilters((current) => ({
      ...current,
      dateFrom: type === "all" ? "" : inputDate(from),
      dateTo: type === "all" ? "" : inputDate(to),
    }));
  }
  function duplicate(purchase) {
    const supplier = suppliers.find(
      (entry) =>
        String(entry._id) ===
        String(purchase.supplierId?._id || purchase.supplierId),
    );
    const items = purchase.items
      .map((item) => {
        const product = products.find(
          (entry) =>
            String(entry._id) === String(item.productId?._id || item.productId),
        ) || (item.productId?._id ? { ...item.productSnapshot, ...item.productId } : item.productSnapshot ? { ...item.productSnapshot, _id: item.productId } : null);
        return product
          ? {
              ...blankItem(product),
              packageQuantity: item.packageQuantity,
              freeQuantity: item.freeQuantity || 0,
              unitCost: item.unitCost,
            }
          : null;
      })
      .filter(Boolean);
    setDetail(null);
    setForm({
      ...emptyForm(),
      supplierId: supplier?._id || "",
      supplier: supplier || null,
      items,
      notes: `Duplicated from ${purchase.purchaseNumber}`,
    });
  }
  function editDraft(purchase) {
    const supplier = suppliers.find(
      (entry) =>
        String(entry._id) ===
        String(purchase.supplierId?._id || purchase.supplierId),
    );
    const items = purchase.items
      .map((item) => {
        const product = products.find(
          (entry) =>
            String(entry._id) === String(item.productId?._id || item.productId),
        ) || (item.productId?._id ? { ...item.productSnapshot, ...item.productId } : item.productSnapshot ? { ...item.productSnapshot, _id: item.productId } : null);
        return product
          ? {
              ...item,
              product,
              productId: product._id,
              manufacturingDate: item.manufacturingDate?.slice(0, 10) || "",
              expiryDate: item.expiryDate?.slice(0, 10) || "",
            }
          : null;
      })
      .filter(Boolean);
    setDetail(null);
    setForm({
      ...purchase,
      supplierId: supplier?._id || purchase.supplierId,
      supplier: supplier || purchase.supplierId,
      items,
      purchasedAt: purchase.purchasedAt?.slice(0, 10),
      additionalCharges: purchase.additionalCharges || "",
      discountValue: purchase.discountValue || "",
      amountPaid: purchase.amountPaid || "",
    });
  }
  async function deleteDraft(row) {
    if (
      !(await confirmAction({
        title: `Delete draft ${row.purchaseNumber}?`,
        description: "This draft will be permanently removed.",
        confirmText: "Delete draft",
        cancelText: "Cancel",
        variant: "danger",
      }))
    )
      return;
    try {
      await api(`/api/purchases/${row._id}`, { method: "DELETE" });
      toast.success("Draft deleted.");
      reload();
    } catch (failure) {
      toast.error(failure.message);
    }
  }
  const rows = data?.rows || [],
    kpis = data?.kpis || {};
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight">Purchases</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Receive supplier stock, record batches and keep track of what you
            owe.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            className="btn btn-primary max-sm:!flex-[1_1_100%]"
            onClick={() => setForm(emptyForm())}
          >
            <Plus size={18} />
            New purchase
          </button>
        </div>
      </header>
      <div className="stat-grid mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Purchases today",
            value: money(kpis.todayValue),
            note: plural(kpis.todayCount || 0, "purchase"),
            icon: CalendarDays,
          },
          {
            label: "This month",
            value: money(kpis.monthValue),
            note: "Purchase value",
            icon: CircleDollarSign,
          },
          {
            label: "Packages received",
            value: kpis.monthPackages || 0,
            note: "This month",
            icon: PackageCheck,
          },
          {
            label: "Supplier outstanding",
            value: money(kpis.outstanding),
            note: "Received purchases",
            icon: Truck,
          },
        ].map(({ label, value, note, icon: Icon }) => (
          <div className="card p-4" key={label}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--muted)]">
                  {label}
                </p>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">
                  {loading ? "—" : value}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">{note}</p>
              </div>
              <span className="consult-kpi-icon">
                <Icon size={19} />
              </span>
            </div>
          </div>
        ))}
      </div>
      <section className="card mb-5 p-4">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              size={18}
            />
            <input
              className="field !pl-10 !pr-10"
              type="search"
              value={search}
              aria-label="Search purchases"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search purchases…"
            />
            {search && (
              <button
                type="button"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-slate-100"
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
            aria-controls="purchase-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {filterCount > 0 && (
              <span className="recent-filter-count">{filterCount}</span>
            )}
          </button>
        </div>
        <div className="chip-row mt-3 flex gap-2">
          {[
            ["all", "All dates"],
            ["today", "Today"],
            ["week", "Last 7 days"],
            ["month", "This month"],
          ].map(([value, label]) => (
            <button
              type="button"
              className="sales-filter-chip"
              aria-pressed={quick === value}
              key={value}
              onClick={() => range(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          id="purchase-filters"
          className={`filter-grid mt-3 gap-2 sm:grid sm:grid-cols-2 lg:grid-cols-3 ${showFilters ? "grid" : "hidden"}`}
        >
          <MultiSelectFilter
            label="Suppliers"
            placeholder="All suppliers"
            clearLabel="All suppliers"
            values={filters.supplier}
            options={suppliers.map((supplier) => ({
              value: supplier._id,
              label: supplier.name,
            }))}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, supplier: values });
            }}
          />
          <MultiSelectFilter
            label="Payments"
            placeholder="All payments"
            clearLabel="All payments"
            values={filters.paymentStatus}
            options={[
              { value: "PAID", label: "Paid" },
              { value: "PARTIAL", label: "Partial" },
              { value: "UNPAID", label: "Unpaid" },
            ]}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, paymentStatus: values });
            }}
          />
          <MultiSelectFilter
            label="Statuses"
            placeholder="All statuses"
            clearLabel="All statuses"
            values={filters.purchaseStatus}
            options={[
              { value: "DRAFT", label: "Draft" },
              { value: "RECEIVED", label: "Received" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, purchaseStatus: values });
            }}
          />
          <label className="date-prefix">
            <span>From</span>
            <input
              className="field"
              type="date"
              value={filters.dateFrom}
              max={filters.dateTo || undefined}
              onChange={(event) => {
                setQuick("custom");
                setPage(1);
                setFilters({ ...filters, dateFrom: event.target.value });
              }}
            />
          </label>
          <label className="date-prefix">
            <span>To</span>
            <input
              className="field"
              type="date"
              value={filters.dateTo}
              min={filters.dateFrom || undefined}
              onChange={(event) => {
                setQuick("custom");
                setPage(1);
                setFilters({ ...filters, dateTo: event.target.value });
              }}
            />
          </label>
          <select
            className="field"
            aria-label="Sort purchases"
            value={`${filters.sort}:${filters.order}`}
            onChange={(event) => {
              const [sort, order] = event.target.value.split(":");
              setFilters({ ...filters, sort, order });
            }}
          >
            <option value="date:desc">Newest first</option>
            <option value="date:asc">Oldest first</option>
            <option value="supplier:asc">Supplier A–Z</option>
            <option value="total:desc">Highest total</option>
            <option value="total:asc">Lowest total</option>
            <option value="paymentStatus:asc">Payment status</option>
          </select>
          {(filterCount > 0 || quick !== "all") && (
            <button
              type="button"
              className="btn"
              onClick={() => {
              setSearch("");
              setQuick("all");
              setPage(1);
              setFilters({
                supplier: [],
                paymentStatus: [],
                purchaseStatus: [],
                dateFrom: "",
                dateTo: "",
                sort: "date",
                order: "desc",
              });
            }}
            >
              <RotateCcw size={16} />
              Clear filters
            </button>
          )}
        </div>
      </section>
      {error ? (
        <div className="card grid min-h-72 place-items-center p-8 text-center">
          <div>
            <AlertTriangle className="mx-auto text-[var(--red)]" />
            <h2 className="mt-3 font-extrabold">Unable to load purchases</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            <button className="btn mt-4" onClick={reload}>
              Retry
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="card p-5">
          <div className="space-y-4">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                className="h-16 loading-shimmer rounded-xl bg-slate-100"
                key={index}
              />
            ))}
          </div>
        </div>
      ) : rows.length ? (
        <>
          <div className="card table-wrap hidden lg:block">
            <table>
              <thead>
                <tr>
                  <th>Purchase</th>
                  <th>Supplier</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const paid = row.items.reduce(
                      (sum, item) => sum + Number(item.packageQuantity || 0),
                      0,
                    ),
                    free = row.items.reduce(
                      (sum, item) => sum + Number(item.freeQuantity || 0),
                      0,
                    ),
                    batches = new Set(
                      row.items.map(
                        (item) => `${item.productId}:${item.batchNumber}`,
                      ),
                    ).size;
                  return (
                    <tr
                      className="cursor-pointer hover:bg-[#f8faf7]"
                      key={row._id}
                      onClick={() => openDetail(row)}
                    >
                      <td>
                        <strong>{row.purchaseNumber}</strong>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          Invoice: {row.supplierInvoiceNumber || "—"}
                        </p>
                      </td>
                      <td>
                        <strong>
                          {row.supplierId?.name || row.supplierSnapshot?.name}
                        </strong>
                      </td>
                      <td>{date(row.purchasedAt, true)}</td>
                      <td>
                        <strong>
                          {plural(
                            new Set(
                              row.items.map((item) => String(item.productId)),
                            ).size,
                            "product",
                          )}
                        </strong>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {paid} paid{free ? ` + ${free} free` : ""} ·{" "}
                          {plural(batches, "batch")}
                        </p>
                      </td>
                      <td>
                        <span className="text-sm font-bold">
                          {row.paymentMethod}
                        </span>
                        <div className="mt-1">
                          <Badge
                            value={row.paymentStatus || "PAID"}
                            type="payment"
                          />
                          {Number(row.balanceDue) > 0 && (
                            <span className="ml-2 text-xs font-bold text-amber-700">
                              {money(row.balanceDue)} due
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="font-extrabold">{money(row.total)}</td>
                      <td>
                        <Badge value={row.purchaseStatus || "RECEIVED"} />
                      </td>
                      <td>
                        <ActionMenu
                          row={row}
                          onView={() => openDetail(row)}
                          onEdit={() =>
                            row.purchaseStatus === "DRAFT"
                              ? editDraft(row)
                              : openDetail(row)
                          }
                          onPrint={() => openDetail(row, true)}
                          onDuplicate={() => duplicate(row)}
                          onCancel={() => openDetail(row)}
                          onDelete={() => deleteDraft(row)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 lg:hidden">
            {rows.map((row) => (
              <button
                className="card w-full p-4 text-left"
                key={row._id}
                onClick={() => openDetail(row)}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <strong>{row.purchaseNumber}</strong>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {row.supplierId?.name || row.supplierSnapshot?.name}
                    </p>
                  </div>
                  <Badge value={row.purchaseStatus || "RECEIVED"} />
                </div>
                <div className="mt-4 flex items-end justify-between">
                  <span className="text-sm text-[var(--muted)]">
                    {date(row.purchasedAt)} ·{" "}
                    {plural(row.items.length, "product")}
                  </span>
                  <strong className="text-lg">{money(row.total)}</strong>
                </div>
              </button>
            ))}
          </div>
          <div className="mt-5 flex flex-col items-center justify-between gap-3 text-sm sm:flex-row">
            <p className="text-[var(--muted)]">
              Showing {(data.pagination.page - 1) * data.pagination.limit + 1}–
              {Math.min(
                data.pagination.page * data.pagination.limit,
                data.pagination.total,
              )}{" "}
              of {data.pagination.total} purchases
            </p>
            <div className="flex items-center gap-2">
              <button
                className="btn !min-h-9 !px-3"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <span className="px-2 font-bold">
                {page} / {data.pagination.pages}
              </span>
              <button
                className="btn !min-h-9 !px-3"
                disabled={page >= data.pagination.pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="card grid min-h-72 place-items-center p-8 text-center">
          <div>
            <ClipboardList className="mx-auto text-[var(--green)]" size={36} />
            <h2 className="mt-4 text-lg font-extrabold">
              {debouncedSearch ||
              filters.supplier.length ||
              filters.paymentStatus.length ||
              filters.purchaseStatus.length
                ? "No purchases found"
                : "No purchases yet"}
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {debouncedSearch ||
              filters.supplier.length ||
              filters.paymentStatus.length ||
              filters.purchaseStatus.length
                ? "Try changing your search or filters."
                : "Receive your first supplier stock to begin tracking inventory."}
            </p>
            <button
              className="btn btn-primary mt-5"
              onClick={() => setForm(emptyForm())}
            >
              <Plus size={17} />
              New purchase
            </button>
          </div>
        </div>
      )}
      {form && (
        <PurchaseForm
          initial={form._id ? form : null}
          suppliers={suppliers}
          setSuppliers={setSuppliers}
          products={products}
          paymentMethods={
            data?.paymentMethods || ["CASH", "UPI", "CARD", "BANK"]
          }
          onClose={() => setForm(null)}
          onSaved={(purchase) => {
            setForm(null);
            reload();
            openDetail(purchase);
          }}
        />
      )}
      {detailLoading && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/35 text-white">
          <LoadingShimmer className="loading-shimmer-icon" />
          <span className="mt-2">Loading purchase…</span>
        </div>
      )}
      {detail && (
        <PurchaseDrawer
          purchase={detail}
          autoPrint={autoPrint}
          onClose={() => {
            setDetail(null);
            setAutoPrint(false);
          }}
          onRefresh={(purchase) => {
            setDetail(purchase);
            reload();
          }}
          onDuplicate={duplicate}
          onEditDraft={editDraft}
        />
      )}
    </>
  );
}
