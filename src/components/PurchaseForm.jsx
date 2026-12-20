"use client";
import LoadingShimmer, { LoadingPlaceholder } from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";

import { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Info,
  IndianRupee,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import ModalSheet from "@/components/ModalSheet";
import {calculatePurchaseTotals} from "@/lib/purchase-calculations";
import {usesUtgst} from "@/lib/gst-compliance";

const TODAY = new Date().toLocaleDateString("en-CA");
const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const blankForm = () => ({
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
async function api(url, options) {
  const response = await resourceFetch(url, options);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "Something went wrong");
  return json.data;
}

function Tip({ label, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = (event) => event.detail !== label && setOpen(false);
    window.addEventListener("purchase-tip", close);
    return () => window.removeEventListener("purchase-tip", close);
  }, [label]);
  const show = () => {
    window.dispatchEvent(new CustomEvent("purchase-tip", { detail: label }));
    setOpen(true);
  };
  const toggle = (event) => {
    event.stopPropagation();
    open ? setOpen(false) : show();
  };
  const onKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle(event);
    }
    if (event.key === "Escape") setOpen(false);
  };
  return (
    <span
      className="relative ml-1 inline-flex align-middle"
      onMouseLeave={() => setOpen(false)}
    >
      <span
        role="button"
        tabIndex={0}
        aria-label={`Help for ${label}`}
        aria-expanded={open}
        className="inline-flex cursor-help text-[var(--green)]"
        onMouseEnter={show}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onClick={toggle}
        onKeyDown={onKeyDown}
      >
        <Info size={15} />
      </span>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-[120] mb-2 w-72 -translate-x-1/2 rounded-xl bg-[#0d2a1d] px-3 py-2 text-left text-xs font-medium normal-case leading-5 tracking-normal text-white shadow-xl"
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
      {help && <Tip label={String(children)}>{help}</Tip>}
    </span>
  );
}
function SectionTitle({ number, icon: Icon, title, description, action }) {
  return (
    <div className="mb-4 flex flex-wrap items-start gap-3">
      <span className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green)]">
        <Icon size={18} />
        <span className="purchase-step-num">{number}</span>
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-extrabold">{title}</h3>
        {description && (
          <p className="mt-0.5 text-sm text-[var(--muted)]">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function PurchaseItem({ item, onChange, onRemove, gstEnabled, taxType }) {
  const product = item.product || item.productSnapshot || {};
  const packageName = product.packageType || "Package";
  const pluralPackage = `${packageName}${packageName.toLowerCase().endsWith("s") ? "" : "s"}`;
  const quantity = Number(item.packageQuantity || 0),
    cost = Number(item.unitCost || 0),
    rate = gstEnabled ? Number(item.gstRate || 0) : 0,
    gross = quantity * cost;
  const included = item.gstPriceMode !== "EXCLUSIVE";
  const taxable = included && rate ? gross / (1 + rate / 100) : gross;
  const gst = included ? gross - taxable : (taxable * rate) / 100;
  const lineTotal = gross + (included ? 0 : gst);
  return (
    <article className="rounded-2xl border border-[var(--line)] bg-white p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="font-extrabold">{product.name}</h4>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            {product.packageSize} {product.baseUnit} / {packageName} ·{" "}
            {product.sku}
          </p>
        </div>
        <button
          type="button"
          className="checkout-close !size-9 shrink-0 !text-[var(--red)] hover:!bg-rose-50"
          onClick={onRemove}
          aria-label={`Remove ${product.name}`}
        >
          <Trash2 size={17} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label>
          <Label
            help={`Enter how many complete ${pluralPackage.toLowerCase()} you are receiving.`}
          >
            Qty ({pluralPackage.toLowerCase()}) *
          </Label>
          <input
            className="field font-bold"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={item.packageQuantity}
            onChange={(e) => onChange({ packageQuantity: e.target.value })}
            required
          />
        </label>
        <label>
          <Label help="Extra packages supplied free of charge. Buy 10 + Get 1 Free means enter 1 here.">
            Free {pluralPackage.toLowerCase()}
          </Label>
          <input
            className="field"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            value={item.freeQuantity}
            onChange={(e) => onChange({ freeQuantity: e.target.value })}
          />
        </label>
        <label className="col-span-2 sm:col-span-1">
          <Label help="Amount the supplier charged for one complete package, not the selling price.">
            Cost per {packageName.toLowerCase()} *
          </Label>
          <div className="relative">
            <IndianRupee
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              size={16}
            />
            <input
              className="field !pl-9 font-bold"
              type="number"
              inputMode="decimal"
              min="0"
              step=".01"
              value={item.unitCost}
              onChange={(e) => onChange({ unitCost: e.target.value })}
              required
            />
          </div>
        </label>
        <label className="col-span-2 sm:col-span-1">
          <Label help="Batch or lot number printed on the product.">
            Batch no. {product.batchTracking && "*"}
          </Label>
          <input
            className="field font-bold"
            placeholder="Example: B240812"
            value={item.batchNumber}
            onChange={(e) => onChange({ batchNumber: e.target.value })}
            required={product.batchTracking}
          />
        </label>
        <label>
          <Label help="Date this batch was manufactured, if available.">
            Made on
          </Label>
          <input
            className="field"
            type="date"
            value={item.manufacturingDate}
            onChange={(e) => onChange({ manufacturingDate: e.target.value })}
          />
        </label>
        <label>
          <Label help="Date this batch expires. It is used for expiry alerts and stock control.">
            Expires on {product.expiryTracking && "*"}
          </Label>
          <input
            className="field"
            type="date"
            value={item.expiryDate}
            onChange={(e) => onChange({ expiryDate: e.target.value })}
            required={product.expiryTracking}
          />
        </label>
        {gstEnabled && (
          <>
            <label>
              <Label help="GST is prefilled from the product, but you can change it to match the supplier invoice.">
                GST Rate
              </Label>
              <select
                className="field"
                value={item.gstRate ?? 0}
                onChange={(e) => onChange({ gstRate: e.target.value })}
              >
                {[0, 3, 5, 12, 18, 28].map((value) => (
                  <option key={value} value={value}>
                    {value}%
                  </option>
                ))}
              </select>
            </label>
            <label>
              <Label help="Choose whether the entered cost price already includes GST.">
                Cost includes GST?
              </Label>
              <select
                className="field"
                value={item.gstPriceMode || "INCLUSIVE"}
                onChange={(e) => onChange({ gstPriceMode: e.target.value })}
              >
                <option value="INCLUSIVE">Yes, included</option>
                <option value="EXCLUSIVE">No, add GST</option>
              </select>
            </label>
          </>
        )}
      </div>
      {gstEnabled && rate > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#f3f6f1] p-3 text-xs sm:grid-cols-4">
          <span className="text-[var(--muted)]">
            Taxable Amount
            <strong className="block text-[var(--ink)]">
              {money(taxable)}
            </strong>
          </span>
          {taxType === "IGST" ? (
            <span className="text-[var(--muted)]">
              IGST {rate}%
              <strong className="block text-[var(--ink)]">{money(gst)}</strong>
            </span>
          ) : (
            <>
              <span className="text-[var(--muted)]">
                CGST {rate / 2}%
                <strong className="block text-[var(--ink)]">
                  {money(gst / 2)}
                </strong>
              </span>
              <span className="text-[var(--muted)]">
                SGST {rate / 2}%
                <strong className="block text-[var(--ink)]">
                  {money(gst / 2)}
                </strong>
              </span>
            </>
          )}
          <span className="text-[var(--muted)]">
            Line Total
            <strong className="block text-[var(--ink)]">
              {money(lineTotal)}
            </strong>
          </span>
        </div>
      )}
      <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-3 text-sm">
        <span className="text-[var(--muted)]">
          Inventory received:{" "}
          <strong className="text-[var(--ink)]">
            {(quantity + Number(item.freeQuantity || 0)) *
              Number(product.packageSize || 0)}{" "}
            {product.baseUnit}
          </strong>
        </span>
        <span>
          Item Subtotal{" "}
          <Tip label="Item Subtotal">
            Purchased quantity × cost price before tax, discounts and other
            adjustments.
          </Tip>{" "}
          <strong className="text-lg">{money(gross)}</strong>
        </span>
      </div>
    </article>
  );
}

function AddSupplierModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    name: "",
    code: "",
    phone: "",
    email: "",
    taxNumber: "",
    address: "",
  });
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const supplier = await api("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      toast.success("Supplier created successfully.");
      onCreated(supplier);
    } catch (error) {
      toast.error(error.message || "Unable to create supplier.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalSheet
      as="form"
      size="md"
      z={140}
      title="New supplier"
      description="Saved to your supplier list and picked for this purchase."
      onClose={onClose}
      busy={saving}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? (
              <LoadingShimmer className="loading-shimmer-icon" size={17} />
            ) : (
              <Plus size={17} />
            )}
            {saving ? "Saving…" : "Add supplier"}
          </button>
        </>
      }
    >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="label">Supplier name *</span>
            <input
              className="field"
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              autoFocus
              required
            />
          </label>
          <label>
            <span className="label">Supplier code</span>
            <input
              className="field"
              value={form.code}
              onChange={(event) =>
                setForm({ ...form, code: event.target.value })
              }
            />
          </label>
          <label>
            <span className="label">Phone</span>
            <input
              className="field"
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(event) =>
                setForm({ ...form, phone: event.target.value })
              }
            />
          </label>
          <label>
            <span className="label">Email</span>
            <input
              className="field"
              type="email"
              value={form.email}
              onChange={(event) =>
                setForm({ ...form, email: event.target.value })
              }
            />
          </label>
          <label>
            <span className="label">GSTIN</span>
            <input
              className="field uppercase"
              value={form.taxNumber}
              onChange={(event) =>
                setForm({
                  ...form,
                  taxNumber: event.target.value.toUpperCase(),
                })
              }
              maxLength={15}
            />
          </label>
          <label className="sm:col-span-2">
            <span className="label">Address</span>
            <textarea
              className="field min-h-20"
              value={form.address}
              onChange={(event) =>
                setForm({ ...form, address: event.target.value })
              }
            />
          </label>
        </div>
    </ModalSheet>
  );
}

export default function PurchaseForm({
  initial,
  suppliers,
  setSuppliers,
  products,
  paymentMethods,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(initial || blankForm()),
    [supplierQuery, setSupplierQuery] = useState(""),
    [productQuery, setProductQuery] = useState(""),
    [supplierOpen, setSupplierOpen] = useState(false),
    [productOpen, setProductOpen] = useState(false),
    [addSupplierOpen, setAddSupplierOpen] = useState(false),
    [saving, setSaving] = useState(false),
    [settings, setSettings] = useState(null);
  const [picker, setPicker] = useState({ rows: products || [], pagination: { page: 1, pages: 1, total: 0 } });
  const [pickerPage, setPickerPage] = useState(1);
  const [pickerLoading, setPickerLoading] = useState(false);
  useEffect(() => {
    if (!productOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPickerLoading(true);
      try {
        const params = new URLSearchParams({ page: String(pickerPage), limit: '30', q: productQuery });
        const result = await api('/api/products?' + params, { signal: controller.signal });
        if (!controller.signal.aborted) setPicker(result);
      } catch (error) { if (!controller.signal.aborted) toast.error(error.message); }
      finally { if (!controller.signal.aborted) setPickerLoading(false); }
    }, 200);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [productOpen, productQuery, pickerPage]);
  useEffect(() => {
    const ids = [...new Set((initial?.items || []).map(item => item.productId?._id || item.productId).filter(Boolean).map(String))];
    if (!ids.length) return;
    const controller = new AbortController();
    api('/api/products?ids=' + ids.join(','), { signal: controller.signal }).then(rows => {
      const byId = new Map(rows.map(product => [String(product._id), product]));
      if (!controller.signal.aborted) setForm(current => ({ ...current, items: current.items.map(item => ({ ...item, product: byId.get(String(item.productId?._id || item.productId)) || item.product })) }));
    }).catch(error => { if (!controller.signal.aborted) toast.error(error.message); });
    return () => controller.abort();
  }, [initial]);
  useEffect(() => {
    api("/api/settings")
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);
  useEffect(() => {
    const scanned = (event) => {
      const product = event.detail;
      if (!product) return;
      setForm((current) => {
        const existing = current.items.findIndex(
          (item) => String(item.productId) === String(product._id),
        );
        if (existing < 0)
          return { ...current, items: [...current.items, blankItem(product)] };
        return {
          ...current,
          items: current.items.map((item, index) =>
            index === existing
              ? {
                  ...item,
                  packageQuantity: Number(item.packageQuantity || 0) + 1,
                }
              : item,
          ),
        };
      });
      setProductQuery("");
      setPickerPage(1);
    };
    window.addEventListener("oushadi-purchase-barcode-product", scanned);
    return () =>
      window.removeEventListener("oushadi-purchase-barcode-product", scanned);
  }, []);
  const gstEnabled = Boolean(form.supplier?.taxNumber),
    storeStateCode = String(settings?.store?.stateCode || "32"),
    supplierStateCode = String(form.supplier?.taxNumber || "").slice(0, 2),
    taxType =
      gstEnabled && supplierStateCode && supplierStateCode !== storeStateCode
        ? "IGST"
        : gstEnabled
          ? usesUtgst(storeStateCode) ? "CGST_UTGST" : "CGST_SGST"
          : "NONE";
  const supplierResults = useMemo(
    () =>
      suppliers
        .filter((s) =>
          `${s.name} ${s.phone} ${s.taxNumber} ${s.code}`
            .toLowerCase()
            .includes(supplierQuery.toLowerCase()),
        )
        .slice(0, 20),
    [suppliers, supplierQuery],
  );
  const productResults = useMemo(
    () =>
      picker.rows
        .filter((p) =>
          `${p.name} ${p.sku} ${p.barcode || ""}`
            .toLowerCase()
            .includes(productQuery.toLowerCase()),
        )
        .slice(0, 30),
    [picker.rows, productQuery],
  );
  const totals = useMemo(() => {
    try {
      const result=calculatePurchaseTotals(form.items.map(item=>({...item,gstRate:gstEnabled?item.gstRate:0,taxType})),{...form,additionalCharges:Number(form.additionalCharges||0),discountValue:Number(form.discountValue||0)});
      return {...result,charges:result.additionalCharges,taxable:result.taxableAmount};
    } catch(error) {
      return {subtotal:0,charges:0,discount:0,taxable:0,totalGst:0,cgst:0,sgst:0,utgst:0,igst:0,total:0,error:error.message};
    }
  }, [form, gstEnabled, taxType]);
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
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));
  const changeItem = (index, changes) =>
    setForm((current) => ({
      ...current,
      items: current.items.map((item, i) =>
        i === index ? { ...item, ...changes } : item,
      ),
    }));
  async function save(purchaseStatus) {
    if(totals.error)return toast.error(totals.error);
    if (!form.supplierId) return toast.error("Please select a supplier.");
    if (!form.items.length)
      return toast.error("Please add at least one product.");
    setSaving(true);
    try {
      const result = await api(
        initial ? `/api/purchases/${initial._id}` : "/api/purchases",
        {
          method: initial ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            additionalCharges: form.additionalCharges || 0,
            discountValue: form.discountValue || 0,
            purchaseStatus,
            gstEnabled,
            supplierStateCode,
            storeStateCode,
          }),
        },
      );
      toast.success(
        purchaseStatus === "DRAFT"
          ? "Purchase draft saved."
          : "Purchase received successfully.",
      );
      onSaved(result);
    } catch (error) {
      toast.error(error.message || "Unable to save purchase.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
    <ModalSheet
      size="xl"
      z={70}
      busy={saving}
      bodyClassName="!p-0"
      title={initial ? "Edit purchase" : "New purchase"}
      description="Receive stock from a supplier: items, batches, cost and payment."
      onClose={onClose}
      footer={
        <div className="purchase-footbar">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--muted)]">
              {counts.products} {counts.products === 1 ? "item" : "items"} ·{" "}
              {form.paymentStatus === "PARTIAL"
                ? "Partly paid"
                : form.paymentStatus === "PAID"
                  ? "Paid"
                  : "Unpaid"}
            </p>
            <p className="text-xl font-extrabold tabular-nums">
              {money(totals.total)}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              className="btn"
              type="button"
              disabled={saving}
              onClick={() => save("DRAFT")}
            >
              Save draft
            </button>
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
              Receive stock
            </button>
          </div>
        </div>
      }
    >
        <div className="grid items-start gap-5 p-4 lg:grid-cols-[minmax(0,7fr)_minmax(290px,3fr)] lg:p-6">
          <main className="space-y-5">
            <section className="card p-5">
              <SectionTitle
                number="1"
                icon={Truck}
                title="Supplier & invoice"
                description="Who sent the stock and their bill details."
              />
              <div className="relative">
                <div className="mb-2 flex justify-between">
                  <Label help="Choose the supplier from whom you are receiving these products.">
                    Supplier *
                  </Label>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-sm font-bold text-[var(--green)] hover:underline"
                    onClick={() => setAddSupplierOpen(true)}
                  >
                    <Plus size={15} />
                    New supplier
                  </button>
                </div>
                {form.supplier ? (
                  <div className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 py-1 pl-3 pr-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <Truck size={16} className="shrink-0 text-[var(--green)]" />
                      <strong className="truncate">{form.supplier.name}</strong>
                    </span>
                    <button
                      type="button"
                      className="checkout-close !size-9"
                      aria-label="Change supplier"
                      onClick={() => set({ supplier: null, supplierId: "" })}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                      size={17}
                    />
                    <input
                      className="field !pl-10"
                      type="search"
                      aria-label="Search suppliers"
                      value={supplierQuery}
                      onFocus={() => setSupplierOpen(true)}
                      onChange={(e) => {
                        setSupplierQuery(e.target.value);
                        setSupplierOpen(true);
                      }}
                      placeholder="Search name, phone or GSTIN…"
                    />
                  </div>
                )}
                {supplierOpen && !form.supplier && (
                  <div className="absolute z-40 mt-2 max-h-64 w-full overflow-auto rounded-xl border bg-white p-2 shadow-xl">
                    {!supplierResults.length && (
                      <div className="p-3 text-sm text-[var(--muted)]">
                        No supplier found.{" "}
                        <button
                          type="button"
                          className="font-bold text-[var(--green)] hover:underline"
                          onClick={() => setAddSupplierOpen(true)}
                        >
                          Add a new supplier
                        </button>
                      </div>
                    )}
                    {supplierResults.map((supplier) => (
                      <button
                        type="button"
                        key={supplier._id}
                        className="w-full rounded-lg p-3 text-left hover:bg-[#f3f6f1]"
                        onClick={() => {
                          set({ supplier, supplierId: supplier._id });
                          setSupplierOpen(false);
                        }}
                      >
                        <strong>{supplier.name}</strong>
                        <p className="text-xs text-[var(--muted)]">
                          {supplier.phone || "No phone"}
                          {supplier.taxNumber
                            ? ` · GSTIN ${supplier.taxNumber}`
                            : ""}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {form.supplier && gstEnabled && (
                <div className="mt-3 grid gap-3 rounded-xl bg-[#f3f6f1] p-3 text-sm sm:grid-cols-3">
                  <span>
                    <Label help="The GST registration number saved for this supplier.">
                      Supplier GSTIN
                    </Label>
                    <strong>
                      {form.supplier.taxNumber || "GSTIN not available"}
                    </strong>
                  </span>
                  <span>
                    <Label help="Used to determine whether this purchase uses CGST + SGST or IGST.">
                      Supplier State
                    </Label>
                    <strong>
                      {supplierStateCode
                        ? `${supplierStateCode === "32" ? "Kerala" : "State"} (${supplierStateCode})`
                        : "Not available"}
                    </strong>
                  </span>
                  <span>
                    <span className="label">Tax Type</span>
                    <strong>
                      {taxType === "IGST" ? "IGST" : taxType === "CGST_UTGST" ? "CGST + UTGST" : "CGST + SGST"}
                    </strong>
                  </span>
                </div>
              )}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label>
                  <Label help="The invoice or bill number provided by the supplier.">
                    Supplier Invoice Number
                  </Label>
                  <input
                    className="field"
                    placeholder="Example: INV-1024"
                    value={form.supplierInvoiceNumber}
                    onChange={(e) =>
                      set({ supplierInvoiceNumber: e.target.value })
                    }
                  />
                </label>
                <label>
                  <Label help="The date of this supplier purchase.">
                    Purchase / Invoice Date *
                  </Label>
                  <input
                    className="field"
                    type="date"
                    value={form.purchasedAt}
                    onChange={(e) => set({ purchasedAt: e.target.value })}
                    required
                  />
                </label>
                <label className="sm:col-span-2">
                  <Label help="Optional notes or references for this purchase.">
                    Reference / Notes
                  </Label>
                  <textarea
                    className="field min-h-20"
                    placeholder="Add an optional note or reference..."
                    value={form.notes}
                    onChange={(e) => set({ notes: e.target.value })}
                  />
                </label>
              </div>
            </section>
            <section className="card p-5">
              <SectionTitle
                number="2"
                icon={Boxes}
                title="Items received"
                description="Quantity, cost, batch and expiry for each product."
                action={
                  form.items.length > 0 && (
                    <button
                      type="button"
                      className="btn !min-h-10 max-sm:w-full"
                      onClick={() => setProductOpen(true)}
                    >
                      <Plus size={16} />
                      Add product
                    </button>
                  )
                }
              />
              {form.items.length ? (
                <div className="space-y-3">
                  {form.items.map((item, index) => (
                    <PurchaseItem
                      key={`${item.productId}-${index}`}
                      item={item}
                      gstEnabled={gstEnabled}
                      taxType={taxType}
                      onChange={(changes) => changeItem(index, changes)}
                      onRemove={() =>
                        set({ items: form.items.filter((_, i) => i !== index) })
                      }
                    />
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setProductOpen(true)}
                  className="grid min-h-40 w-full place-items-center rounded-2xl border border-dashed border-[#b8c5ba] text-center"
                >
                  <span>
                    <PackageCheck className="mx-auto text-[var(--green)]" />
                    <strong className="mt-3 block">Add the first product</strong>
                    <small className="mt-1 block px-4 text-[var(--muted)]">
                      Search by name, SKU or barcode for each item on the
                      supplier&apos;s bill.
                    </small>
                  </span>
                </button>
              )}
            </section>
            <section className="card p-5">
              <SectionTitle
                number="3"
                icon={IndianRupee}
                title="Charges & discount"
                description="Delivery or handling charges, and any supplier discount."
              />
              <div className="grid gap-4 sm:grid-cols-3">
                <label>
                  <Label help="Additional supplier charges such as delivery, handling or packing.">
                    Other Charges
                  </Label>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    step=".01"
                    placeholder="₹ 0.00"
                    value={form.additionalCharges}
                    onChange={(e) => set({ additionalCharges: e.target.value })}
                  />
                </label>
                <label>
                  <Label help="How the supplier discount is calculated.">
                    Discount Method
                  </Label>
                  <select
                    className="field"
                    value={form.discountType}
                    onChange={(e) => set({ discountType: e.target.value })}
                  >
                    <option value="FIXED">Fixed Amount (₹)</option>
                    <option value="PERCENTAGE">Percentage (%)</option>
                  </select>
                </label>
                <label>
                  <Label help="Discount provided by the supplier.">
                    Supplier Discount
                  </Label>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    step=".01"
                    placeholder={
                      form.discountType === "PERCENTAGE" ? "0%" : "₹ 0.00"
                    }
                    value={form.discountValue}
                    onChange={(e) => set({ discountValue: e.target.value })}
                  />
                </label>
              </div>
            </section>
            <section className="card p-5">
              <SectionTitle
                number="4"
                icon={Wallet}
                title="Payment"
                description="How much you have paid the supplier so far."
              />
              <div
                className="sales-mode-switch is-3 sm:max-w-md"
                role="group"
                aria-label="Payment status"
              >
                {[
                  ["PAID", "Paid in full"],
                  ["PARTIAL", "Partly paid"],
                  ["UNPAID", "Not paid"],
                ].map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={form.paymentStatus === value}
                    onClick={() => set({ paymentStatus: value })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {form.paymentStatus !== "UNPAID" && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label>
                    <Label help="How payment was made to the supplier.">
                      Payment Method
                    </Label>
                    <select
                      className="field"
                      value={form.paymentMethod}
                      onChange={(e) => set({ paymentMethod: e.target.value })}
                    >
                      {paymentMethods.map((method) => (
                        <option key={method}>{method}</option>
                      ))}
                    </select>
                  </label>
                  {form.paymentStatus === "PARTIAL" && (
                    <label>
                      <Label help="How much has already been paid to the supplier.">
                        Amount Paid
                      </Label>
                      <input
                        className="field"
                        type="number"
                        min=".01"
                        max={totals.total}
                        step=".01"
                        value={form.amountPaid}
                        onChange={(e) => set({ amountPaid: e.target.value })}
                      />
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Remaining Amount:{" "}
                        <strong>
                          {money(
                            Math.max(
                              0,
                              totals.total - Number(form.amountPaid || 0),
                            ),
                          )}
                        </strong>
                      </p>
                    </label>
                  )}
                </div>
              )}
            </section>
          </main>
          <aside className="card top-0 p-5 lg:sticky">
            <h3 className="font-extrabold">Summary</h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Check the totals before you receive the stock.
            </p>
            <div className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-[var(--muted)]">Supplier</span>
                <strong>{form.supplier?.name || "Not Selected"}</strong>
              </div>
              <div className="flex justify-between">
                <span>
                  Products{" "}
                  <Tip label="Products">
                    Number of different products added to this purchase.
                  </Tip>
                </span>
                <strong>{counts.products}</strong>
              </div>
              <div className="flex justify-between">
                <span>
                  Purchased Quantity{" "}
                  <Tip label="Purchased Quantity">
                    Total number of paid packages being received.
                  </Tip>
                </span>
                <strong>{counts.purchased}</strong>
              </div>
              <div className="flex justify-between">
                <span>
                  Free Quantity{" "}
                  <Tip label="Free Quantity">
                    Total packages received free from the supplier.
                  </Tip>
                </span>
                <strong>{counts.free}</strong>
              </div>
              <div className="border-t pt-3">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <strong>{money(totals.subtotal)}</strong>
                </div>
                <div className="mt-2 flex justify-between">
                  <span>Supplier Discount</span>
                  <strong>-{money(totals.discount)}</strong>
                </div>
                <div className="mt-2 flex justify-between">
                  <span>Taxable Amount</span>
                  <strong>{money(totals.taxable)}</strong>
                </div>
                {gstEnabled && ["CGST_SGST","CGST_UTGST"].includes(taxType) && (
                  <>
                    <div className="mt-2 flex justify-between">
                      <span>CGST</span>
                      <strong>{money(totals.cgst)}</strong>
                    </div>
                    <div className="mt-2 flex justify-between">
                      <span>{taxType === "CGST_UTGST" ? "UTGST" : "SGST"}</span>
                      <strong>{money(totals.sgst+totals.utgst)}</strong>
                    </div>
                  </>
                )}
                {gstEnabled && taxType === "IGST" && (
                  <div className="mt-2 flex justify-between">
                    <span>IGST</span>
                    <strong>{money(totals.igst)}</strong>
                  </div>
                )}
                {gstEnabled && (
                  <div className="mt-2 flex justify-between">
                    <span>
                      Total GST{" "}
                      <Tip label="Total GST">
                        Total GST charged by the supplier for this purchase.
                      </Tip>
                    </span>
                    <strong>{money(totals.totalGst)}</strong>
                  </div>
                )}
                <div className="mt-2 flex justify-between">
                  <span>Other Charges</span>
                  <strong>{money(totals.charges)}</strong>
                </div>
              </div>
              <div className="flex items-end justify-between border-t pt-4">
                <span className="font-extrabold">Total</span>
                <strong className="text-2xl">{money(totals.total)}</strong>
              </div>
              <div className="rounded-xl bg-[#f3f6f1] p-3">
                <div className="flex justify-between">
                  <span>Payment Status</span>
                  <strong>
                    {form.paymentStatus === "PARTIAL"
                      ? "Partly Paid"
                      : form.paymentStatus === "PAID"
                        ? "Paid"
                        : "Unpaid"}
                  </strong>
                </div>
                {form.paymentStatus === "PARTIAL" && (
                  <>
                    <div className="mt-2 flex justify-between">
                      <span>Paid</span>
                      <strong>{money(form.amountPaid)}</strong>
                    </div>
                    <div className="mt-2 flex justify-between text-amber-700">
                      <span>Balance</span>
                      <strong>
                        {money(
                          Math.max(
                            0,
                            totals.total - Number(form.amountPaid || 0),
                          ),
                        )}
                      </strong>
                    </div>
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>
    </ModalSheet>
      {addSupplierOpen && (
        <AddSupplierModal
          onClose={() => setAddSupplierOpen(false)}
          onCreated={(supplier) => {
            setSuppliers((current) => [
              supplier,
              ...current.filter((item) => item._id !== supplier._id),
            ]);
            set({ supplier, supplierId: supplier._id });
            setSupplierOpen(false);
            setAddSupplierOpen(false);
          }}
        />
      )}
      {productOpen && (
        <ModalSheet
          size="md"
          z={100}
          title="Add product"
          description="Search by name, SKU or scan a barcode."
          onClose={() => setProductOpen(false)}
          bodyClassName="!pt-3"
          footer={
            picker.pagination.pages > 1 ? (
              <>
                <span className="msheet-foot-note">
                  Page {picker.pagination.page} of {picker.pagination.pages}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={pickerLoading || pickerPage <= 1}
                  onClick={() => setPickerPage((page) => page - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={pickerLoading || pickerPage >= picker.pagination.pages}
                  onClick={() => setPickerPage((page) => page + 1)}
                >
                  Next
                </button>
              </>
            ) : null
          }
        >
          <div className="sticky -top-3 z-10 -mx-1 bg-white px-1 pb-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                size={17}
              />
              <input
                autoFocus
                className="field !pl-10"
                type="search"
                aria-label="Search products"
                value={productQuery}
                onChange={(e) => {
                  setProductQuery(e.target.value);
                  setPickerPage(1);
                }}
                placeholder="Product, SKU or barcode…"
              />
            </div>
          </div>
          <div className="mt-1">
            {pickerLoading && (
              <LoadingPlaceholder label="Loading products…" className="p-3" />
            )}
            {!pickerLoading && !productResults.length && (
              <p className="p-6 text-center text-sm text-[var(--muted)]">
                No products match “{productQuery}”.
              </p>
            )}
            {!pickerLoading &&
              productResults.map((product) => {
                const added = form.items.some(
                  (item) => item.productId === product._id,
                );
                return (
                  <button
                    type="button"
                    className="purchase-pick"
                    key={product._id}
                    onClick={() => {
                      set({ items: [...form.items, blankItem(product)] });
                      setProductOpen(false);
                      setProductQuery("");
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate">{product.name}</strong>
                      <span className="block truncate text-xs text-[var(--muted)]">
                        {product.sku} · {product.packageSize}{" "}
                        {product.baseUnit} / {product.packageType}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      <span className="block font-bold">{product.stockLabel}</span>
                      {added && (
                        <span className="text-[var(--green)]">Already added</span>
                      )}
                    </span>
                    <Plus size={17} className="shrink-0 text-[var(--green)]" />
                  </button>
                );
              })}
          </div>
        </ModalSheet>
      )}
    </>
  );
}
