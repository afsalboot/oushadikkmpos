"use client";
import LoadingShimmer, { LoadingPlaceholder } from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Papa from "papaparse";
import { importProductsWithProgress } from "@/lib/product-import-progress";
import { PRODUCT_DUPLICATE_OPTIONS } from "@/lib/product-import-duplicates";
import { productMergeProblem } from "@/lib/product-duplicates";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  AlertTriangle,
  Archive,
  Boxes,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  History,
  Info,
  Layers3,
  MoreVertical,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import CategoryScroller from "@/components/CategoryScroller";
import BulkProductEntry from "@/components/BulkProductEntry";
import ExpiredStockWarning from "@/components/ExpiredStockWarning";
import {
  BASE_UNITS,
  LOOSE_CONVERSION_TYPES,
  LOOSE_PRICING_METHODS,
  LOOSE_UNITS,
  PACKAGE_TYPES,
  calculateLooseUnitPrice,
  capitalizeProductWords,
  parseBoolean,
  normalizeProductInput,
  validateProductInput,
} from "@/lib/product-validation";
import { calculateLineGST } from "@/services/gst.service";
import BarcodeInput from "@/components/barcode/BarcodeInput";
import { detectBarcodeType } from "@/lib/barcode";
import { BULK_PRODUCT_FIELDS, parseBulkProductChanges } from "@/lib/product-bulk-fields";
import { PRODUCT_IMPORT_FIELDS, REQUIRED_PRODUCT_IMPORT_FIELDS, productImportAliases, cleanProductImportRow, productCategoryKey } from "@/lib/product-import-fields";
import { PRODUCT_SAMPLE_FIELDS, productImportSampleRows } from "@/lib/product-import-sample";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const number = (value) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(
    Number(value || 0),
  );
const date = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date(value))
    : "—";
const plural = (word, count) =>
  count === 1
    ? word
    : word === "Box"
      ? "Boxes"
      : word === "Piece"
        ? "Pieces"
        : `${word}s`;

async function api(url, options) {
  const response = await resourceFetch(url, options);
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "Request failed");
    error.status = response.status;
    throw error;
  }
  return result.data;
}

function Modal({ children, onClose, wide = false }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <div
      className="product-modal fixed inset-0 z-[80] grid place-items-center bg-black/45 p-3 sm:p-5"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        role="dialog"
        aria-modal="true"
        className={`card relative max-h-[94dvh] w-full ${wide ? "max-w-5xl" : "max-w-2xl"} overflow-y-auto overscroll-contain p-5 sm:p-7`}
      >
        {children}
      </section>
    </div>
  );
}

function Drawer({ children, onClose }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", escape);
    };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[75] bg-black/35"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Product details"
        className="product-drawer absolute inset-y-0 right-0 w-full max-w-xl overflow-y-auto overscroll-contain bg-white p-5 shadow-2xl sm:p-7"
      >
        {children}
      </aside>
    </div>
  );
}

function Pill({ children, tone = "green" }) {
  const tones = {
    green: "is-green",
    amber: "is-amber",
    red: "is-red",
    gray: "",
    blue: "is-blue",
  };
  return <span className={`recent-badge ${tones[tone] ?? ""}`}>{children}</span>;
}

const STEP_SHORT_NAMES = {
  "Basic Information": "Basics",
  "Package & Stock Measurement": "Package",
  "How Can This Product Be Sold?": "Selling",
  Pricing: "Pricing",
  "GST & Tax": "GST",
  "Current Stock & Low Stock Alert": "Stock",
  "Batch & Expiry": "Batches",
};

function Section({
  title,
  subtitle,
  children,
  sectionRef,
  hidden = false,
}) {
  if (hidden) return null;
  const step = typeof title === "string" ? /^(\d+)\.\s*(.+)$/.exec(title) : null;
  return (
    <section
      ref={sectionRef}
      data-step={step ? step[2] : undefined}
      className="product-section scroll-mt-28 rounded-2xl border border-[var(--line)] p-4 sm:p-5"
    >
      <div className="mb-4 flex items-start gap-3">
        {step && (
          <span className="product-step-num" aria-hidden="true">
            {step[1]}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-base font-extrabold">{step ? step[2] : title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-sm text-[var(--muted)]">{subtitle}</p>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

function StepNav({ formRef }) {
  const [steps, setSteps] = useState([]);
  const [active, setActive] = useState("");
  useEffect(() => {
    const root = formRef.current;
    if (!root) return;
    const scroller = root.closest(".card");
    const read = () => {
      const next = [...root.querySelectorAll("section[data-step]")].map((element) => element.dataset.step);
      setSteps((current) => (current.join("|") === next.join("|") ? current : next));
    };
    const track = () => {
      const top = scroller.getBoundingClientRect().top + 150;
      let current = "";
      for (const element of root.querySelectorAll("section[data-step]"))
        if (element.getBoundingClientRect().top <= top) current = element.dataset.step;
      setActive(current);
    };
    read();
    track();
    const observer = new MutationObserver(read);
    observer.observe(root, { childList: true, subtree: true });
    scroller?.addEventListener("scroll", track, { passive: true });
    return () => {
      observer.disconnect();
      scroller?.removeEventListener("scroll", track);
    };
  }, [formRef]);
  if (steps.length < 2) return null;
  return (
    <nav className="product-steps" aria-label="Form sections">
      {steps.map((step, index) => (
        <button
          type="button"
          key={step}
          aria-current={(active || steps[0]) === step ? "step" : undefined}
          onClick={() =>
            formRef.current
              ?.querySelector(`section[data-step="${CSS.escape(step)}"]`)
              ?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        >
          <span>{index + 1}</span>
          {STEP_SHORT_NAMES[step] || step}
        </button>
      ))}
    </nav>
  );
}

function ToggleCard({ name, checked, onChange, title, help, children }) {
  return (
    <label
      className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 ${checked ? "border-emerald-300 bg-emerald-50/60" : "border-[var(--line)]"}`}
    >
      <span>
        <strong className="flex items-center gap-1.5 text-sm">
          {title}
          {help && <FieldLabel help={help} />}
        </strong>
        <small className="mt-1 block leading-5 text-[var(--muted)]">
          {children}
        </small>
      </span>
      <input
        className="toggle-switch mt-0.5"
        type="checkbox"
        role="switch"
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function FieldLabel({ children, help }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const anchorRef = useRef(null);
  const show = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(288, window.innerWidth - 32);
    setPosition({
      left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
      top: rect.top > 150 ? rect.top - 8 : rect.bottom + 8,
      width,
      above: rect.top > 150,
    });
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event) => {
      if (!anchorRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);
  return (
    <span className="label flex items-center gap-1.5">
      {children}
      {help && (
        <span ref={anchorRef} className="inline-flex">
          <button
            type="button"
            className="inline-flex rounded-full text-emerald-700/65 transition hover:text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            aria-label={`More information about ${typeof children === "string" ? children.replace(/\s*\*$/, "") : "this field"}`}
            aria-expanded={open}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (open) setOpen(false);
              else show();
            }}
            onMouseEnter={show}
            onMouseLeave={() => setOpen(false)}
          >
            <Info size={15} aria-hidden="true" />
          </button>
          {open &&
            position &&
            createPortal(
              <span
                role="tooltip"
                className="fixed z-[200] rounded-lg border border-emerald-100 bg-white p-3 text-left text-xs font-medium normal-case leading-5 tracking-normal text-slate-700 shadow-xl"
                style={{
                  left: position.left,
                  top: position.top,
                  width: position.width,
                  transform: position.above ? "translateY(-100%)" : undefined,
                }}
              >
                {help}
              </span>,
              document.body,
            )}
        </span>
      )}
    </span>
  );
}

function CategoryModal({ onClose, onCreated, category: existingCategory }) {
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!String(values.name || "").trim())
      return toast.error("Category name is required");
    setSaving(true);
    try {
      const category = await api("/api/categories", {
        method: existingCategory ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, id: existingCategory?._id }),
      });
      toast.success(existingCategory ? "Category updated successfully." : "Category created successfully.");
      onCreated(category);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit}>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[13px] font-semibold text-[var(--green)]">
              Product category
            </p>
            <h2 className="mt-1 text-2xl font-extrabold">{existingCategory ? "Edit category" : "Add category"}</h2>
          </div>
          <button type="button" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="mt-6 grid gap-4">
          <label>
            <span className="label">Category name *</span>
            <input autoFocus className="field" name="name" defaultValue={existingCategory?.name || ""} />
          </label>
          <label>
            <span className="label">Description</span>
            <textarea className="field min-h-24" name="description" defaultValue={existingCategory?.description || ""} />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? "Saving..." : existingCategory ? "Save category" : "Add category"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const initialProduct = {
  name: "",
  sku: "",
  barcode: "",
  barcodeType: "EAN13",
  manufacturer: "",
  hsnCode: "",
  taxable: true,
  useDefaultGstRate: true,
  gstRate: "",
  gstPriceMode: "STORE",
  categoryId: "",
  baseUnit: "ml",
  packageUnit: "ml",
  packageType: "Bottle",
  packageSize: "",
  stockPackType: "Box",
  unitsPerStockPack: 1,
  packageSellingPrice: "",
  loosePricingMethod: "PROPORTIONAL",
  loosePricePerUnit: "",
  looseUnit: "tablet",
  looseConversionType: LOOSE_CONVERSION_TYPES.COUNT_ON_OPEN,
  unitsPerPackage: "",
  priceTiers: [],
  wholesaleEnabled: false,
  wholesalePrice: "",
  wholesaleMinQty: 1,
  wholesaleUnit: "Box",
  unitsPerWholesalePack: 1,
  wholesalePriceTiers: [],
  allowWholesaleLooseSale: false,
  freeSchemeEnabled: false,
  freeSchemeType: "SAME_PRODUCT",
  freeSchemeBuyQty: 1,
  freeSchemeFreeQty: 1,
  freeSchemeFreeProduct: "",
  reorderLevel: "",
  openingPackages: "",
  openingStockPacks: "",
  openingQuantity: "",
  batchNumber: "",
  manufacturingDate: "",
  expiryDate: "",
  purchasePrice: "",
  supplierId: "",
  allowPackageSale: true,
  allowLooseSale: false,
  allowMixture: false,
  visibleInSales: true,
  active: true,
  batchTracking: false,
};

function ProductEditor({
  product,
  mode,
  products,
  categories,
  suppliers,
  settings,
  onCategory,
  onStockSaved,
  onClose,
  onSaved,
}) {
  const edit = Boolean(product?._id);
  const [form, setForm] = useState(() =>
    product
      ? {
          ...initialProduct,
          ...product,
          barcodeType: product.barcodeType || detectBarcodeType(product.barcode),
          categoryId: product.categoryId?._id || product.categoryId || "",
          priceTiers: product.priceTiers || [],
          batchTracking: Boolean(product.batchTracking),
          visibleInSales: product.visibleInSales !== false,
          active: product.active !== false,
        }
      : initialProduct,
  );
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stockSaving, setStockSaving] = useState(false);
  const formRef = useRef(null);
  const focusedTitle = {
    sale: "Edit Product Sale",
    pricing: "Edit Pricing",
    wholesale: "Edit Wholesale",
  }[mode];
  const set = (name, value) =>
    setForm((current) => ({
      ...current,
      [name]: ["name", "manufacturer"].includes(name) ? capitalizeProductWords(value) : value,
    }));
  const rate = calculateLooseUnitPrice(
    form.packageSellingPrice,
    form.packageSize,
  );
  const gstEnabled = Boolean(settings?.gst?.enabled);
  const taxable = form.taxable !== false;
  const useDefaultGstRate = form.useDefaultGstRate !== false;
  const storeGstRate = Number(settings?.gst?.defaultRate || 0);
  const effectiveGstRate = taxable
    ? useDefaultGstRate
      ? storeGstRate
      : Number(form.gstRate || 0)
    : 0;
  const storePriceMode =
    settings?.gst?.priceMode === "EXCLUSIVE" ? "EXCLUSIVE" : "INCLUSIVE";
  const selectedPriceMode =
    form.gstPriceMode === "EXCLUSIVE" || form.gstPriceMode === "INCLUSIVE"
      ? form.gstPriceMode
      : storePriceMode;
  const taxPreview =
    form.packageSellingPrice !== ""
      ? calculateLineGST(
          {
            amount: form.packageSellingPrice,
            taxable,
            gstRate: effectiveGstRate,
            useDefaultGstRate: false,
            gstPriceMode: selectedPriceMode,
          },
          {
            settings: {
              ...settings,
              gst: {
                ...settings?.gst,
                enabled: gstEnabled,
                calculationMethod: "PRODUCT",
                allowProductSpecificRate: true,
              },
            },
            placeOfSupply: settings?.store?.stateCode,
          },
        )
      : null;
  const openingSealedPackages = Number(form.openingPackages || 0);
  const openingTotal = openingSealedPackages * Number(form.packageSize || 0);
  const displayUnit =
    form.baseUnit === "ml"
      ? "ml"
      : form.baseUnit === "g"
        ? "g"
        : form.baseUnit === "pcs"
          ? "pieces"
          : form.baseUnit;
  const packageName = form.packageType.toLowerCase();
  const amountLabel =
    form.baseUnit === "ml"
      ? `Volume inside One ${form.packageType} (ml)`
      : form.baseUnit === "g" || form.baseUnit === "kg"
        ? `Weight inside One ${form.packageType} (${form.baseUnit})`
        : form.baseUnit === "tablets"
          ? `Tablets in One ${form.packageType}`
      : form.baseUnit === "pcs"
        ? `Pieces in One ${form.packageType}`
        : `Amount in One ${form.packageType}`;
  const capabilityNames =
    [
      form.allowPackageSale && "Full Package",
      form.allowLooseSale && "Loose",
      form.allowLooseSale &&
        form.loosePricingMethod === LOOSE_PRICING_METHODS.COUNT_BASED &&
        "Count Based",
      form.allowMixture && "Custom Mix",
    ]
      .filter(Boolean)
      .join(" · ") || "None";
  function addTier() {
    set("priceTiers", [...form.priceTiers, { quantity: "", price: "" }]);
  }
  function updateTier(index, field, value) {
    set(
      "priceTiers",
      form.priceTiers.map((tier, i) =>
        i === index ? { ...tier, [field]: value } : tier,
      ),
    );
  }
  async function submit(event) {
    event.preventDefault();
    if (stockSaving) return;
    if (
      !form.name.trim() ||
      !form.categoryId ||
      !(Number(form.packageSize) > 0)
    )
      return toast.error("Please complete the required product fields.");
    if (!form.allowPackageSale && !form.allowLooseSale)
      return toast.error("Enable package sale or loose sale.");
    if (
      form.allowLooseSale &&
      form.loosePricingMethod === LOOSE_PRICING_METHODS.COUNT_BASED
    ) {
      if (!form.looseUnit || !(Number(form.loosePricePerUnit) > 0))
        return toast.error(
          "Enter a loose selling unit and price greater than zero.",
        );
      if (
        form.looseConversionType === LOOSE_CONVERSION_TYPES.FIXED &&
        (!Number.isInteger(Number(form.unitsPerPackage)) ||
          Number(form.unitsPerPackage) <= 0)
      )
        return toast.error(
          "Units per package must be a positive whole number.",
        );
    }
    if (
      form.wholesaleEnabled &&
      (!(Number(form.wholesalePrice) >= 0) ||
        !Number.isInteger(Number(form.wholesaleMinQty)) ||
        Number(form.wholesaleMinQty) <= 0 ||
        !Number.isInteger(Number(form.unitsPerWholesalePack)) ||
        Number(form.unitsPerWholesalePack) <= 0)
    )
      return toast.error(
        "Complete the wholesale price, MOQ, and pack conversion.",
      );
    if (
      form.freeSchemeEnabled &&
      (!(Number(form.freeSchemeBuyQty) > 0) ||
        !(Number(form.freeSchemeFreeQty) > 0) ||
        (form.freeSchemeType === "DIFFERENT_PRODUCT" &&
          !form.freeSchemeFreeProduct))
    )
      return toast.error("Complete the wholesale free scheme.");
    if (
      !Number.isInteger(Number(form.unitsPerStockPack)) ||
      Number(form.unitsPerStockPack) <= 0 ||
      !Number.isInteger(Number(form.openingPackages || 0)) ||
      Number(form.openingPackages || 0) < 0
    )
      return toast.error(
        "Enter valid whole numbers for full stock and packages per box.",
      );
    if (form.batchTracking && !form.expiryDate)
      return toast.error("Expiry date is required for batch tracking.");
    if (
      form.manufacturingDate &&
      form.expiryDate &&
      new Date(form.expiryDate) <= new Date(form.manufacturingDate)
    )
      return toast.error("Expiry date must be after manufacturing date.");
    setSaving(true);
    try {
      const payload = {
        ...form,
        openingPackages: undefined,
        openingStockPacks: Math.floor(openingSealedPackages / Number(form.unitsPerStockPack)),
        openingIndividualPackages: openingSealedPackages % Number(form.unitsPerStockPack),
        openingQuantity: 0,
        id: product?._id,
        status: form.active ? "ACTIVE" : "INACTIVE",
      };
      await api("/api/products", {
        method: edit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      toast.success(
        edit
          ? "Product updated successfully."
          : "Product created successfully.",
      );
      onSaved();
    } catch (error) {
      if (/barcode.*(assigned|belongs|already)/i.test(error.message || "")) {
        const assignedTo = error.message.match(/^This barcode is already assigned to (.+)\.$/i)?.[1];
        toast.error("Barcode already in use", { description: assignedTo ? `This barcode is already assigned to “${assignedTo}”. Please use another barcode.` : "This barcode is already assigned to another product. Please use another barcode." });
      } else toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <Modal onClose={onClose} wide={!mode}>
        <form ref={formRef} onSubmit={submit}>
          <div className="sticky -top-5 z-10 -mx-5 -mt-5 border-b border-[var(--line)] bg-white px-5 pb-3 pt-4 sm:-top-7 sm:-mx-7 sm:-mt-7 sm:px-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[var(--green)]">
                {mode ? product.name : edit ? "Product master" : "New product"}
              </p>
              <h2 className="mt-0.5 truncate text-xl font-extrabold sm:text-2xl">
                {focusedTitle || (edit ? "Edit product" : "Add product")}
              </h2>
            </div>
            <button type="button" className="checkout-close shrink-0" aria-label="Close product form" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
          {!mode && <StepNav formRef={formRef} />}
          </div>
          <div className="mt-6 grid gap-5">
            <Section
              title="1. Basic Information"
              subtitle="Enter the basic details used to identify this product."
              hidden={Boolean(mode)}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <FieldLabel help="The name shown to staff and customers. Example: Dasamoolarishtam 450 ml.">
                    Product / Medicine Name *
                  </FieldLabel>
                  <input
                    className="field"
                    placeholder="Enter product name"
                    value={form.name}
                    onChange={(e) => set("name", e.target.value)}
                  />
                </label>
                <div className="min-w-0 sm:col-span-2">
                  <FieldLabel help="Enter the barcode printed on the product or scan it using a barcode scanner.">
                    Barcode (Optional)
                  </FieldLabel>
                  <BarcodeInput
                    value={form.barcode || ""}
                    onChange={(value) => set("barcode", value)}
                    barcodeType={form.barcodeType || "EAN13"}
                    onTypeChange={(value) => set("barcodeType", value)}
                    allowGenerate
                  />
                </div>
                <label>
                  <FieldLabel help="The company or manufacturer that makes the product. Example: Oushadhi, Kottakkal or Vaidyaratnam.">
                    Brand / Manufacturer
                  </FieldLabel>
                  <input
                    className="field"
                    placeholder="Enter brand or manufacturer"
                    value={form.manufacturer || ""}
                    onChange={(e) => set("manufacturer", e.target.value)}
                  />
                </label>
                <label className="min-w-0">
                  <FieldLabel help="The group this product belongs to for easier searching and reporting. Examples: Arishtam, Tablets, Oils and Choornam.">
                    Category *
                  </FieldLabel>
<div>
                    <select
                      className="field"
                      value={form.categoryId}
                      onChange={(e) => set("categoryId", e.target.value)}
                    >
                      <option value="">Choose a category</option>
                      {categories
                        .filter((item) => item.active !== false)
                        .map((item) => (
                          <option key={item._id} value={item._id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-[var(--green)]"
                        onClick={() => setCategoryOpen(true)}
                      >
                        <Plus size={14} />
                        New category
                      </button>
                      {form.categoryId && (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-[var(--green)]"
                          onClick={() => setCategoryOpen(categories.find((item) => item._id === form.categoryId))}
                        >
                          <Edit3 size={14} />
                          Edit category
                        </button>
                      )}
                    </div>
                  </div>
                </label>
                <label>
                  <FieldLabel help="Controls whether this product is active or inactive.">
                    Status
                  </FieldLabel>
                  <select
                    className="field"
                    value={form.active ? "ACTIVE" : "INACTIVE"}
                    onChange={(e) => set("active", e.target.value === "ACTIVE")}
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </label>
                <label className="flex items-center gap-3 pt-7 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={form.visibleInSales}
                    onChange={(e) => set("visibleInSales", e.target.checked)}
                  />
                  <span className="inline-flex items-center gap-1.5">
                    Show in Sales Screen{" "}
                    <FieldLabel help="Controls whether staff can see this product on the POS sales screen." />
                  </span>
                </label>
              </div>
            </Section>
            <Section
              title="2. Package & Stock Measurement"
              subtitle="Tell us how this product is packed and how much is inside one package."
              hidden={Boolean(mode)}
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label>
                  <FieldLabel help="How the quantity inside the package is measured. For example, Arishtam uses milliliters, Choornam uses grams, and tablets use tablets.">
                    Measured In *
                  </FieldLabel>
                  <select
                    className="field"
                    value={form.baseUnit}
                    onChange={(e) =>
                      setForm((current) => ({
                        ...current,
                        baseUnit: e.target.value,
                        packageUnit: e.target.value,
                      }))
                    }
                  >
                    {BASE_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit === "ml"
                          ? "Milliliters (ml)"
                          : unit === "g"
                            ? "Grams (g)"
                            : unit}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <FieldLabel help="The physical package this product comes in. Examples: Bottle, Packet, Strip, Box or Jar.">
                    Package Type *
                  </FieldLabel>
                  <select
                    className="field"
                    value={form.packageType}
                    onChange={(e) => set("packageType", e.target.value)}
                  >
                    {PACKAGE_TYPES.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <FieldLabel
                    help={`Enter how much product is inside one complete package. If one ${packageName} contains ${form.baseUnit === "ml" ? "450 ml" : form.baseUnit === "g" ? "100 g" : form.baseUnit === "tablets" ? "10 tablets" : "12 pieces"}, enter that amount.`}
                  >
                    {amountLabel} *
                  </FieldLabel>
                  <input
                    className="field"
                    type="number"
                    min="0"
                    step="any"
                    placeholder={`Enter quantity inside one ${packageName}`}
                    value={form.packageSize}
                    onChange={(e) => set("packageSize", e.target.value)}
                  />
                </label>
              </div>
              <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
                <strong>
                  One {form.packageType} Contains
                  <br />
                  {number(form.packageSize)} {displayUnit}
                </strong>
                <p className="mt-1">
                  Full stock is counted in {plural(form.packageType, 2).toLowerCase()}.
                </p>
              </div>
              {edit &&
                (product.stock?.hasStock ??
                  product.stock?.totalBaseQuantity > 0) && (
                  <p className="mt-3 text-xs text-[var(--muted)]">
                    Package size is locked while inventory exists. Use Stock
                    Adjustment for quantity changes.
                  </p>
                )}
            </Section>
            <Section
              title={mode ? "Product Sale" : "3. How Can This Product Be Sold?"}
              subtitle="Choose all the ways this product can be sold in the POS."
              hidden={Boolean(mode && mode !== "pricing")}
            >
              <div className="grid gap-3 md:grid-cols-3">
                <ToggleCard
                  title="Sell Full Package"
                  help="Allows customers to buy the complete package."
                  checked={form.allowPackageSale}
                  onChange={(v) => set("allowPackageSale", v)}
                >
                  Sell the complete {packageName}. Enable this when customers
                  can buy the whole package.
                </ToggleCard>
                <ToggleCard
                  title="Sell Loose Quantity"
                  help="Allows customers to buy only part of an opened package."
                  checked={form.allowLooseSale}
                  onChange={(v) => set("allowLooseSale", v)}
                >
                  Sell only part of an opened package. Example:{" "}
                  {form.baseUnit === "ml"
                    ? "100 ml from a 450 ml bottle."
                    : form.baseUnit === "g"
                      ? "25 g from a 100 g packet."
                      : "2 tablets from a strip."}
                </ToggleCard>
                <ToggleCard
                  title="Allow in Custom Mix"
                  help="Allows this product to be combined with other products in a custom mixture."
                  checked={form.allowMixture}
                  onChange={(v) => set("allowMixture", v)}
                >
                  Allow this product to be used as an ingredient in a mixture.
                </ToggleCard>
              </div>
            </Section>
            <Section
              title={mode === "pricing" ? "Pricing" : "4. Pricing"}
              hidden={Boolean(mode && mode !== "pricing")}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                {form.allowPackageSale && (
                  <label>
                    <FieldLabel help="The selling price of one complete package. Example: one 450 ml bottle = ₹180.">
                      Full Package Selling Price
                    </FieldLabel>
                    <input
                      className="field"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Enter selling price"
                      value={form.packageSellingPrice}
                      onChange={(e) =>
                        set("packageSellingPrice", e.target.value)
                      }
                    />
                  </label>
                )}
                {form.allowLooseSale && (
                  <div className="rounded-xl bg-[#f4f7f3] p-4 text-sm">
                    <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                      {form.loosePricingMethod ===
                      LOOSE_PRICING_METHODS.COUNT_BASED
                        ? "Loose Selling Rate"
                        : "Calculated Price Per Unit"}{" "}
                      <FieldLabel help="Automatically calculated price for one ml, gram, tablet or piece." />
                    </span>
                    <strong className="mt-1 block text-lg">
                      {money(
                        form.loosePricingMethod ===
                          LOOSE_PRICING_METHODS.COUNT_BASED
                          ? form.loosePricePerUnit
                          : rate,
                      )}{" "}
                      /{" "}
                      {form.loosePricingMethod ===
                      LOOSE_PRICING_METHODS.COUNT_BASED
                        ? form.looseUnit
                        : form.baseUnit}
                    </strong>
                  </div>
                )}
              </div>
              {form.allowLooseSale && (
                <div className="mt-5">
                  <span className="label">Loose pricing method</span>
                  <div className="flex flex-wrap gap-4 text-sm font-bold">
                    {[
                      ["PROPORTIONAL", "Proportional package rate"],
                      ["CUSTOM", "Custom loose rate"],
                      ["TIERS", "Quantity price tiers"],
                      [
                        LOOSE_PRICING_METHODS.COUNT_BASED,
                        "Count-based loose sale",
                      ],
                    ].map(([value, label]) => (
                      <label key={value}>
                        <input
                          type="radio"
                          name="looseMethod"
                          checked={form.loosePricingMethod === value}
                          onChange={() => set("loosePricingMethod", value)}
                        />{" "}
                        {label}
                      </label>
                    ))}
                  </div>
                  {form.loosePricingMethod === "CUSTOM" && (
                    <label className="mt-4 block max-w-sm">
                      <span className="label">
                        Loose rate / {form.baseUnit}
                      </span>
                      <input
                        className="field"
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.loosePricePerUnit}
                        onChange={(e) =>
                          set("loosePricePerUnit", e.target.value)
                        }
                      />
                    </label>
                  )}
                  {form.loosePricingMethod === "TIERS" && (
                    <div className="mt-4 space-y-2">
                      {form.priceTiers.map((tier, index) => (
                        <div className="flex gap-2" key={index}>
                          <input
                            className="field"
                            type="number"
                            placeholder={`Quantity (${form.baseUnit})`}
                            value={tier.quantity}
                            onChange={(e) =>
                              updateTier(index, "quantity", e.target.value)
                            }
                          />
                          <input
                            className="field"
                            type="number"
                            placeholder="Price"
                            value={tier.price}
                            onChange={(e) =>
                              updateTier(index, "price", e.target.value)
                            }
                          />
                          <button
                            type="button"
                            className="btn !px-3"
                            onClick={() =>
                              set(
                                "priceTiers",
                                form.priceTiers.filter((_, i) => i !== index),
                              )
                            }
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ))}
                      <button type="button" className="btn" onClick={addTier}>
                        <Plus size={16} />
                        Add price tier
                      </button>
                    </div>
                  )}
                  {form.loosePricingMethod ===
                    LOOSE_PRICING_METHODS.COUNT_BASED && (
                    <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label>
                          <span className="label">Loose selling unit *</span>
                          <select
                            className="field"
                            value={form.looseUnit}
                            onChange={(e) => set("looseUnit", e.target.value)}
                          >
                            {LOOSE_UNITS.map((unit) => (
                              <option key={unit} value={unit}>
                                {unit.charAt(0).toUpperCase() + unit.slice(1)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span className="label">
                            Selling price per loose unit *
                          </span>
                          <div className="flex rounded-xl border border-[var(--line)] bg-white">
                            <span className="grid px-3 font-bold">₹</span>
                            <input
                              className="min-w-0 flex-1 px-2 outline-none"
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={form.loosePricePerUnit}
                              onChange={(e) =>
                                set("loosePricePerUnit", e.target.value)
                              }
                            />
                            <span className="grid border-l px-3 text-sm font-bold text-[var(--muted)]">
                              / {form.looseUnit}
                            </span>
                          </div>
                        </label>
                      </div>
                      <div className="mt-4">
                        <span className="label">
                          Quantity inside one {form.packageType}
                        </span>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="rounded-xl border bg-white p-3 text-sm font-bold">
                            <input
                              type="radio"
                              name="looseConversion"
                              checked={
                                form.looseConversionType ===
                                LOOSE_CONVERSION_TYPES.FIXED
                              }
                              onChange={() =>
                                set(
                                  "looseConversionType",
                                  LOOSE_CONVERSION_TYPES.FIXED,
                                )
                              }
                            />{" "}
                            Fixed quantity
                          </label>
                          <label className="rounded-xl border bg-white p-3 text-sm font-bold">
                            <input
                              type="radio"
                              name="looseConversion"
                              checked={
                                form.looseConversionType ===
                                LOOSE_CONVERSION_TYPES.COUNT_ON_OPEN
                              }
                              onChange={() =>
                                set(
                                  "looseConversionType",
                                  LOOSE_CONVERSION_TYPES.COUNT_ON_OPEN,
                                )
                              }
                            />{" "}
                            Unknown — count when package is opened
                          </label>
                        </div>
                      </div>
                      {form.looseConversionType ===
                      LOOSE_CONVERSION_TYPES.FIXED ? (
                        <label className="mt-4 block max-w-sm">
                          <span className="label">
                            {form.looseUnit.charAt(0).toUpperCase() +
                              form.looseUnit.slice(1)}
                            s per {form.packageType} *
                          </span>
                          <input
                            className="field"
                            type="number"
                            min="1"
                            step="1"
                            value={form.unitsPerPackage}
                            onChange={(e) =>
                              set("unitsPerPackage", e.target.value)
                            }
                          />
                          <small className="mt-2 block text-[var(--muted)]">
                            1 {form.packageType} ={" "}
                            {number(form.unitsPerPackage)} {form.looseUnit}s
                          </small>
                        </label>
                      ) : (
                        <p className="mt-4 text-sm text-emerald-900">
                          The quantity is not predefined. When a sealed{" "}
                          {form.packageType} is opened for loose sales, the
                          cashier will enter the actual {form.looseUnit} count.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Section>
            <Section
              title="5. GST & Tax"
              subtitle="Choose how GST should be applied to this product."
              hidden={Boolean(mode)}
            >
              {!gstEnabled ? (
                <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-800">
                  GST calculations are currently disabled in Store Settings.
                  Your saved product tax details will remain unchanged.
                </p>
              ) : (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="space-y-4">
                    <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-3 text-sm font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        Taxable Product{" "}
                        <FieldLabel help="Turn this on when GST applies to this product." />
                      </span>
                      <input
                        className="size-4 accent-[var(--green)]"
                        type="checkbox"
                        checked={taxable}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            taxable: event.target.checked,
                            gstExempt: !event.target.checked,
                            gstRate: event.target.checked ? current.gstRate : 0,
                          }))
                        }
                      />
                    </label>
                    {!taxable && (
                      <p className="rounded-xl bg-[#f4f7f3] p-3 text-sm text-[var(--muted)]">
                        GST will not be charged for this product.
                      </p>
                    )}
                    <label
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-sm font-bold ${taxable ? "border-[var(--line)]" : "border-[var(--line)] opacity-55"}`}
                    >
                      <span>
                        <span className="inline-flex items-center gap-1.5">
                          Use Store Default GST Rate{" "}
                          <FieldLabel help="Use the GST percentage configured in your store settings." />
                        </span>
                        <small className="mt-1 block font-medium text-[var(--muted)]">
                          Current Store Rate: {storeGstRate}%
                        </small>
                      </span>
                      <input
                        className="size-4 accent-[var(--green)]"
                        type="checkbox"
                        disabled={!taxable}
                        checked={useDefaultGstRate}
                        onChange={(event) =>
                          set("useDefaultGstRate", event.target.checked)
                        }
                      />
                    </label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label>
                        <FieldLabel help="The GST percentage applied when this product is sold.">
                          GST Rate
                        </FieldLabel>
                        <select
                          className="field"
                          disabled={!taxable || useDefaultGstRate}
                          value={
                            useDefaultGstRate
                              ? String(storeGstRate)
                              : [0, 3, 5, 12, 18, 28].includes(
                                    Number(form.gstRate),
                                  )
                                ? String(form.gstRate)
                                : "CUSTOM"
                          }
                          onChange={(event) => {
                            const value = event.target.value;
                            set(
                              "gstRate",
                              value === "CUSTOM" ? "" : Number(value),
                            );
                          }}
                        >
                          {[0, 3, 5, 12, 18, 28].map((value) => (
                            <option value={value} key={value}>
                              {value}%
                              {useDefaultGstRate && value === storeGstRate
                                ? " • Store Default"
                                : ""}
                            </option>
                          ))}
                          {!useDefaultGstRate && (
                            <option value="CUSTOM">Custom</option>
                          )}
                        </select>
                      </label>
                      <label>
                        <FieldLabel help="The GST classification code for this product.">
                          HSN Code
                          {settings?.gst?.requireHsn && taxable ? " *" : ""}
                        </FieldLabel>
                        <input
                          className="field"
                          placeholder="Enter HSN code"
                          value={form.hsnCode || ""}
                          onChange={(event) =>
                            set("hsnCode", event.target.value)
                          }
                        />
                      </label>
                    </div>
                    {taxable &&
                      !useDefaultGstRate &&
                      ![0, 3, 5, 12, 18, 28].includes(Number(form.gstRate)) && (
                        <label className="block max-w-xs">
                          <FieldLabel help="Enter a GST rate from 0% to 100%.">
                            Custom GST Rate
                          </FieldLabel>
                          <input
                            className="field"
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={form.gstRate}
                            onChange={(event) =>
                              set("gstRate", event.target.value)
                            }
                            placeholder="Enter GST rate"
                          />
                        </label>
                      )}
                    <label className="block max-w-sm">
                      <FieldLabel help="Choose whether GST is already included in the selling price or added during checkout.">
                        Selling Price GST Mode
                      </FieldLabel>
                      <select
                        className="field"
                        disabled={!taxable}
                        value={form.gstPriceMode || "STORE"}
                        onChange={(event) =>
                          set("gstPriceMode", event.target.value)
                        }
                      >
                        <option value="STORE">Use Store Setting</option>
                        <option value="INCLUSIVE">GST Included in Price</option>
                        <option value="EXCLUSIVE">GST Added at Checkout</option>
                      </select>
                      <small className="mt-2 block text-[var(--muted)]">
                        {form.gstPriceMode === "STORE" || !form.gstPriceMode
                          ? `Store setting: GST is ${storePriceMode === "INCLUSIVE" ? "already included in the selling price." : "added during checkout."}`
                          : selectedPriceMode === "INCLUSIVE"
                            ? "GST is already included in the selling price."
                            : "GST will be added during checkout."}
                      </small>
                    </label>
                  </div>
                  <aside className="h-fit rounded-xl bg-[#f4f7f3] p-4 text-sm">
                    <strong>Tax Preview</strong>
                    {taxPreview ? (
                      <div className="mt-3 space-y-2">
                        <div className="flex justify-between">
                          <span>Selling Price</span>
                          <b>{money(form.packageSellingPrice)}</b>
                        </div>
                        <div className="flex justify-between">
                          <span>Taxable Value</span>
                          <b>{money(taxPreview.taxableValue)}</b>
                        </div>
                        <div className="flex justify-between">
                          <span>GST {effectiveGstRate}%</span>
                          <b>{money(taxPreview.totalGST)}</b>
                        </div>
                        <div className="flex justify-between border-t border-[var(--line)] pt-2">
                          <span>Customer Pays</span>
                          <b>{money(taxPreview.total)}</b>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                        Enter a selling price to preview GST.
                      </p>
                    )}
                  </aside>
                </div>
              )}
            </Section>
            <Section
              title="6. Current Stock & Low Stock Alert"
              hidden={Boolean(mode)}
              subtitle={
                edit
                  ? "Set the full stock currently available and record the reason for the change."
                  : "Enter stock already available in your shop. Future stock can be added through Purchases."
              }
            >
              <label className="block max-w-sm">
                <FieldLabel
                  help={`The number of full-package equivalents at which the system should warn that stock is running low. Open stock counts as a fraction of one ${form.packageType}.`}
                >
                  Low Stock Alert At ({plural(form.packageType, 2)})
                </FieldLabel>
                <input
                  className="field"
                  type="number"
                  min="0"
                  step="any"
                  value={form.reorderLevel}
                  onChange={(e) => set("reorderLevel", e.target.value)}
                />
              </label>
              {edit && (
                <AdjustmentModal
                  product={product}
                  embedded
                  disabled={saving}
                  onBusyChange={setStockSaving}
                  onSaved={onStockSaved}
                />
              )}
              {!edit && (
                <div className="mt-5 grid gap-4">
                  <label className="block max-w-sm">
                    <FieldLabel help={`Enter the total number of full ${plural(form.packageType, 2).toLowerCase()} in stock, including those inside boxes or cartons.`}>
                      Full Stock ({plural(form.packageType, 2)})
                    </FieldLabel>
                    <input
                      className="field"
                      type="number"
                      min="0"
                      step="1"
                      value={form.openingPackages}
                      onChange={(e) => set("openingPackages", e.target.value)}
                    />
                  </label>
                  <div className="rounded-xl bg-[#f4f7f3] p-4 text-sm">
                    <FieldLabel help="This is the total stock that will be saved when the product is created.">
                      Starting Stock
                    </FieldLabel>
                    <strong className="mt-1 block">
                      {number(openingSealedPackages)}{" "}
                      {plural(form.packageType, openingSealedPackages)}
                    </strong>
                    <p className="mt-1 text-[var(--muted)]">
                      {form.loosePricingMethod ===
                      LOOSE_PRICING_METHODS.COUNT_BASED
                        ? "Package weight and loose count remain separate."
                        : `Total Starting Stock: ${number(openingTotal)} ${displayUnit}`}
                    </p>
                  </div>
                </div>
              )}
            </Section>
            {!edit && (
              <Section
                title="7. Batch & Expiry"
                subtitle="The same product name can be added with a different batch or selling price."
              >
                <label className="flex items-center gap-3 text-sm font-bold">
                  <input
                    type="checkbox"
                    checked={form.batchTracking}
                    onChange={(e) => set("batchTracking", e.target.checked)}
                  />
                  <span className="inline-flex items-center gap-1.5">
                    Track Batch & Expiry{" "}
                    <FieldLabel help="Track stock using its batch number and expiry date." />
                  </span>
                </label>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label>
                      <FieldLabel help="The batch or lot number printed on the package.">
                        Batch Number {form.batchTracking ? "*" : "(Optional)"}
                      </FieldLabel>
                      <input
                        className="field"
                        placeholder="Example: B240812"
                        value={form.batchNumber}
                        onChange={(e) => set("batchNumber", e.target.value)}
                      />
                    </label>
                </div>
                {form.batchTracking && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label>
                      <FieldLabel help="The supplier who provided this stock. Leave it empty if no supplier needs to be recorded.">
                        Supplier
                      </FieldLabel>
                      <select
                        className="field"
                        value={form.supplierId}
                        onChange={(e) => set("supplierId", e.target.value)}
                      >
                        <option value="">Select supplier (Optional)</option>
                        {suppliers.map((supplier) => (
                          <option key={supplier._id} value={supplier._id}>
                            {supplier.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <FieldLabel help="The date this batch was manufactured, if available.">
                        Manufactured On
                      </FieldLabel>
                      <input
                        className="field"
                        type="date"
                        value={form.manufacturingDate}
                        onChange={(e) =>
                          set("manufacturingDate", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      <FieldLabel help="The date after which this batch should no longer be sold.">
                        Expiry Date *
                      </FieldLabel>
                      <input
                        className="field"
                        type="date"
                        value={form.expiryDate}
                        onChange={(e) => set("expiryDate", e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </Section>
            )}
            {!mode && (
              <section className="rounded-2xl bg-[#0d2a1d] p-5 text-white">
              <p className="text-[13px] font-semibold text-emerald-200">
                Product summary
              </p>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-5">
                <div>
                  <span className="text-emerald-100/70">Product</span>
                  <strong className="block">
                    {form.name || "Not entered yet"}
                  </strong>
                </div>
                <div>
                  <span className="text-emerald-100/70">Package</span>
                  <strong className="block">
                    {form.packageType} • {number(form.packageSize)}{" "}
                    {displayUnit}
                  </strong>
                </div>
                <div>
                  <span className="text-emerald-100/70">Selling Options</span>
                  <strong className="block">{capabilityNames}</strong>
                </div>
                <div>
                  <span className="text-emerald-100/70">Starting Stock</span>
                  <strong className="block">
                    {edit
                      ? "Unchanged"
                      : form.loosePricingMethod ===
                          LOOSE_PRICING_METHODS.COUNT_BASED
                        ? `${number(openingSealedPackages)} ${plural(form.packageType, openingSealedPackages)}`
                        : `${number(openingTotal)} ${form.baseUnit}`}
                  </strong>
                </div>
                <div>
                  <span className="text-emerald-100/70">Tax</span>
                  <strong className="block">
                    {!gstEnabled
                      ? "GST Disabled"
                      : !taxable
                        ? "Not Taxable"
                        : `${useDefaultGstRate ? "Store Default • " : ""}GST ${effectiveGstRate}%${form.hsnCode ? ` • HSN ${form.hsnCode}` : ""}`}
                  </strong>
                </div>
              </div>
              </section>
            )}
          </div>
          <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-6 flex justify-end gap-3 border-t border-[var(--line)] bg-white px-5 py-4 sm:-bottom-7 sm:-mx-7 sm:-mb-7 sm:px-7">
            <button type="button" className="btn flex-1 sm:flex-none" onClick={onClose}>
              Cancel
            </button>
            <button className="btn btn-primary flex-1 sm:flex-none" disabled={saving || stockSaving}>
              {saving
                ? "Saving…"
                : mode
                  ? `Save ${focusedTitle.replace("Edit ", "").toLowerCase()}`
                  : edit
                    ? "Save changes"
                    : "Create product"}
            </button>
          </div>
        </form>
      </Modal>
      {categoryOpen && (
        <CategoryModal
          category={typeof categoryOpen === "object" ? categoryOpen : undefined}
          onClose={() => setCategoryOpen(false)}
          onCreated={(category) => {
            onCategory(category);
            set("categoryId", category._id);
            setCategoryOpen(false);
          }}
        />
      )}
    </>
  );
}

function AdjustmentModal({
  product,
  onClose,
  onSaved,
  embedded = false,
  disabled = false,
  onBusyChange,
}) {
  const [stock, setStock] = useState(product.stock || {});
  const [fullStock, setFullStock] = useState(String(product.stock?.sealedPackages || 0));
  const [reason, setReason] = useState("Physical Count Correction");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const currentFullStock = Number(stock.sealedPackages || 0);
  const difference = Number(fullStock) - currentFullStock;
  const countBased = product.loosePricingMethod === LOOSE_PRICING_METHODS.COUNT_BASED;

  async function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    if (saving || disabled) return;
    const sealedPackages = Number(fullStock);
    if (fullStock.trim() === "" || !Number.isSafeInteger(sealedPackages) || sealedPackages < 0)
      return toast.error("Enter a non-negative whole number for full stock.");
    if (sealedPackages === currentFullStock)
      return toast.error("Enter a different full stock quantity.");
    setSaving(true);
    onBusyChange?.(true);
    try {
      const updated = await api(`/api/products/${product._id}/stock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullStockOnly: true,
          sealedPackages,
          expectedSealedPackages: currentFullStock,
          reason,
          note: notes,
        }),
      });
      setStock(updated);
      setFullStock(String(updated.sealedPackages));
      setNotes("");
      toast.success("Stock adjusted successfully.");
      onSaved?.(updated);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
      onBusyChange?.(false);
    }
  }
  const content = (
    <>
      {!embedded && (
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[13px] font-semibold text-[var(--green)]">Stock adjustment</p>
            <h2 className="mt-1 text-2xl font-extrabold">{product.name}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close stock adjustment"><X /></button>
        </div>
      )}
      <div className="mt-5 rounded-xl bg-[#f4f7f3] p-4 text-sm">
        <span className="text-xs uppercase text-[var(--muted)]">Current full stock</span>
        <strong className="mt-1 block">{number(currentFullStock)} {plural(product.packageType, currentFullStock)}</strong>
        {Number(stock.openQuantity) > 0 && (
          <p className="mt-1 text-[var(--muted)]">
            Open stock: {number(stock.openQuantity)} {countBased ? product.looseUnit : product.baseUnit}. This stays unchanged.
          </p>
        )}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label>
          <FieldLabel help="Enter the total number of full packages currently in stock. Use zero to clear full stock.">
            Full Stock ({plural(product.packageType, 2)})
          </FieldLabel>
          <input className="field" type="number" min="0" step="1" value={fullStock}
            disabled={saving || disabled}
            onChange={(event) => setFullStock(event.target.value)} />
        </label>
        <label>
          <span className="label">Reason *</span>
          <select className="field" value={reason} disabled={saving || disabled} onChange={(event) => setReason(event.target.value)}>
            {["Physical Count Correction", "Damage", "Expired", "Broken Package", "Lost Stock", "Manual Correction", "Other"].map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className="label">Notes</span>
          <textarea className="field min-h-20" value={notes} disabled={saving || disabled} onChange={(event) => setNotes(event.target.value)} />
        </label>
      </div>
      <div className="mt-3 text-sm text-[var(--muted)]" aria-live="polite">
        {fullStock.trim() !== "" && Number.isSafeInteger(Number(fullStock)) && Number(fullStock) >= 0
          ? difference === 0 ? "No stock change." : `${difference > 0 ? "Add" : "Remove"} ${number(Math.abs(difference))} ${plural(product.packageType, Math.abs(difference)).toLowerCase()}.`
          : "Enter a valid full stock quantity."}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        {!embedded && <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>}
        <button type="button" className="btn btn-primary" onClick={submit} disabled={saving || disabled || difference === 0}>
          {saving ? "Applying…" : "Apply Stock Change"}
        </button>
      </div>
      {embedded && <p className="mt-2 text-xs text-[var(--muted)]">Apply stock changes here before saving other product details.</p>}
    </>
  );
  return embedded ? <div>{content}</div> : <Modal onClose={saving ? () => {} : onClose}><form onSubmit={submit}>{content}</form></Modal>;
}

function ProductDrawer({
  productId,
  initialSection,
  onClose,
  onEdit,
  onAdjust,
}) {
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  const stockHistoryRef = useRef(null);
  const salesHistoryRef = useRef(null);
  const batchesRef = useRef(null);
  useEffect(() => {
    api(`/api/products/${productId}`)
      .then(setProduct)
      .catch((e) => setError(e.message));
  }, [productId]);
  useEffect(() => {
    if (!product) return;
    const target =
      initialSection === "batches"
        ? batchesRef
        : initialSection === "stockHistory"
        ? stockHistoryRef
        : initialSection === "salesHistory"
          ? salesHistoryRef
          : null;
    if (!target?.current) return;
    const frame = window.requestAnimationFrame(() =>
      target.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [initialSection, product]);
  if (!product)
    return (
      <Drawer onClose={onClose}>
        <div className="flex justify-end">
          <button type="button" className="checkout-close" onClick={onClose} aria-label="Close product details">
            <X size={18} />
          </button>
        </div>
        <div className="grid min-h-64 place-items-center text-sm text-[var(--muted)]">
          {error || <LoadingPlaceholder label="Loading product details…" className="w-full p-5" />}
        </div>
      </Drawer>
    );
  const countBased =
    product.loosePricingMethod === LOOSE_PRICING_METHODS.COUNT_BASED;
  return (
    <Drawer onClose={onClose}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[13px] font-semibold text-[var(--green)]">
            Product details
          </p>
          <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">{product.name}</h2>
          <p className="text-sm text-[var(--muted)]">{product.sku}</p>
        </div>
        <button type="button" className="checkout-close shrink-0" onClick={onClose} aria-label="Close product details">
          <X size={18} />
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Pill tone={product.active !== false ? "green" : "gray"}>
          {product.active !== false ? "Active" : "Inactive"}
        </Pill>
        <Pill tone={product.visibleInSales !== false ? "blue" : "gray"}>
          {product.visibleInSales !== false ? "Visible" : "Hidden"}
        </Pill>
        {product.allowMixture && <Pill>Mix enabled</Pill>}
        {countBased && <Pill tone="amber">Count Based</Pill>}
      </div>
      <div className="mt-6 space-y-5">
        <Section title="Product">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-[var(--muted)]">Category</dt>
              <dd className="font-bold">{product.categoryId?.name || "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Brand</dt>
              <dd className="font-bold">{product.manufacturer || "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Barcode</dt>
              <dd className="flex items-center gap-2 font-bold">{product.barcode || "—"}{product.barcode&&<button type="button" className="text-[var(--green)]" title="Copy barcode" aria-label={`Copy barcode ${product.barcode}`} onClick={async()=>{await navigator.clipboard.writeText(product.barcode);toast.success("Barcode copied");}}><Copy size={15}/></button>}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Package</dt>
              <dd className="font-bold">
                {number(product.packageSize)} {product.baseUnit} /{" "}
                {product.packageType}
              </dd>
            </div>
          </dl>
        </Section>
        <Section title="Inventory">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-[var(--muted)]">Physical stock</span>
              <strong className="block">{product.stockLabel}</strong>
            </div>
            {!countBased && (
              <div>
                <span className="text-[var(--muted)]">Total stock</span>
                <strong className="block">
                  {number(product.stock.totalBaseQuantity)} {product.baseUnit}
                </strong>
              </div>
            )}
            <div>
              <span className="text-[var(--muted)]">Reorder level</span>
              <strong className="block">
                {number(product.reorderLevel)}{" "}
                {plural(product.packageType, Number(product.reorderLevel))}
              </strong>
            </div>
            <div>
              <span className="text-[var(--muted)]">Batches</span>
              <strong className="block">
                {product.activeBatchCount} active
              </strong>
            </div>
          </div>
        </Section>
        <Section title="Pricing">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-[var(--muted)]">Package price</span>
              <strong className="block">
                {money(product.packageSellingPrice)}
              </strong>
            </div>
            {product.allowLooseSale && (
              <div>
                <span className="text-[var(--muted)]">Loose price</span>
                <strong className="block">
                  {money(product.loosePricePerUnit)} /{" "}
                  {countBased ? product.looseUnit : product.baseUnit}
                </strong>
              </div>
            )}
          </div>
        </Section>
        <Section title="Capabilities">
          <div className="flex flex-wrap gap-2">
            {product.allowPackageSale && <Pill>Package sale</Pill>}
            {product.allowLooseSale && <Pill>Loose sale</Pill>}
            {product.allowMixture && <Pill>Custom mix</Pill>}
          </div>
        </Section>
        <Section title="Batches" sectionRef={batchesRef}>
          {product.batches.length ? (
            <div className="divide-y">
              {product.batches.map((batch) => (
                <div
                  className="flex justify-between gap-4 py-3 text-sm"
                  key={batch._id}
                >
                  <div>
                    <strong>{batch.batchNumber}</strong>
                    <p className="text-[var(--muted)]">
                      Expiry: {date(batch.expiryDate)}
                    </p>
                  </div>
                  <div className="text-right">
                    <strong>
                      {countBased ? (
                        `${number(batch.sealedPackages)} ${plural(product.packageType, Number(batch.sealedPackages))}${Number(batch.openQuantity) > 0 ? ` + ${number(batch.openQuantity)} ${product.looseUnit}s` : ""}`
                      ) : (
                        <>
                          {number(
                            Number(batch.sealedPackages) *
                              Number(batch.packageSize) +
                              Number(batch.openQuantity),
                          )}{" "}
                          {product.baseUnit}
                        </>
                      )}
                    </strong>
                    <p className="text-[var(--muted)]">
                      {batch.supplierId?.name || "No supplier"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">No batches recorded.</p>
          )}
        </Section>
        <Section title="Stock history" sectionRef={stockHistoryRef}>
          {product.history.length ? (
            <div className="divide-y">
              {product.history.slice(0, 20).map((entry) => (
                <div
                  className="flex justify-between gap-4 py-3 text-sm"
                  key={entry._id}
                >
                  <div>
                    <strong>{entry.type.replaceAll("_", " ")}</strong>
                    <p className="text-[var(--muted)]">
                      {entry.reason ||
                        entry.note ||
                        entry.referenceType ||
                        "Inventory movement"}{" "}
                      · {date(entry.createdAt)}
                    </p>
                  </div>
                  <strong
                    className={
                      entry.baseQuantity >= 0
                        ? "text-[var(--green)]"
                        : "text-red-700"
                    }
                  >
                    {entry.type === "PACKAGE_OPENED" ? (
                      `Opened 1 ${product.packageType} → ${number(entry.looseQuantity || entry.baseQuantity)} ${entry.looseUnit || product.looseUnit}s`
                    ) : (
                      <>
                        {entry.baseQuantity >= 0 ? "+" : ""}
                        {number(entry.baseQuantity)}{" "}
                        {entry.unit || product.baseUnit}
                      </>
                    )}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">
              No stock movements recorded.
            </p>
          )}
        </Section>
        <Section title="Sales history" sectionRef={salesHistoryRef}>
          {product.salesHistory?.length ? (
            <div className="divide-y">
              {product.salesHistory.map((sale) => (
                <div
                  className="flex justify-between gap-4 py-3 text-sm"
                  key={sale._id}
                >
                  <div>
                    <strong>{sale.invoiceNumber}</strong>
                    <p className="text-[var(--muted)]">
                      {sale.customerSnapshot?.name || "Walk-in Customer"} ·{" "}
                      {date(sale.createdAt)}
                    </p>
                  </div>
                  <strong>
                    {money(
                      sale.items
                        .filter(
                          (item) =>
                            String(item.productId) === String(product._id) ||
                            item.ingredients?.some(
                              (ingredient) =>
                                String(ingredient.productId) ===
                                String(product._id),
                            ),
                        )
                        .reduce(
                          (sum, item) => sum + Number(item.total || 0),
                          0,
                        ),
                    )}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">
              No sales recorded for this product.
            </p>
          )}
        </Section>
      </div>
      <div className="sticky -bottom-5 -mx-5 -mb-5 mt-6 flex gap-2 border-t bg-white px-5 py-4 sm:-bottom-7 sm:-mx-7 sm:-mb-7 sm:px-7">
        <button className="btn flex-1" onClick={() => onEdit(product)}>
          <Edit3 size={16} />
          Edit product
        </button>
        <button
          className="btn btn-primary flex-1"
          onClick={() => onAdjust(product)}
        >
          <SlidersHorizontal size={16} />
          Adjust stock
        </button>
      </div>
    </Drawer>
  );
}

const IMPORT_FIELDS = ["Ignore Column", ...PRODUCT_IMPORT_FIELDS];
const REQUIRED_IMPORT = REQUIRED_PRODUCT_IMPORT_FIELDS;
const aliases = {
  ...productImportAliases,
  ...Object.fromEntries(IMPORT_FIELDS.slice(1).map((field) => [field, field])),
  "medicine name": "name",
  name: "name",
  "product code": "sku",
  sku: "sku",
  "barcode number": "barcode",
  barcode: "barcode",
  brand: "manufacturer",
  manufacturer: "manufacturer",
  type: "category",
  category: "category",
  unit: "base_unit",
  base_unit: "base_unit",
  pack: "package_type",
  package_type: "package_type",
  "pack qty": "package_size",
  package_size: "package_size",
  mrp: "package_price",
  package_price: "package_price",
};

function ImportWizard({ categories, onClose, onImported, manualEntry = false }) {
  const [manual, setManual] = useState(manualEntry);
  const [manualRows, setManualRows] = useState([]);
  const inputRef = useRef(null);
  const [step, setStep] = useState(1);
  const [headers, setHeaders] = useState([]);
  const [rawRows, setRawRows] = useState([]);
  const [mapping, setMapping] = useState({});
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ completed: 0, total: 0, percent: 0 });
  const [result, setResult] = useState(null);
  const [errorsOnly, setErrorsOnly] = useState(true);
  const [duplicateBy, setDuplicateBy] = useState("DETAILS");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [duplicateCheck, setDuplicateCheck] = useState(null);
  function load(file) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024)
      return toast.error("CSV must be 10 MB or smaller");
    setFileName(file.name);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete: (parsed) => {
        const fields = parsed.meta.fields || [];
        setHeaders(fields);
        setRawRows(parsed.data);
        setMapping(
          Object.fromEntries(
            fields.map((header) => [
              header,
              aliases[header.trim().toLowerCase()] || "Ignore Column",
            ]),
          ),
        );
        setStep(2);
      },
      error: (error) => toast.error(error.message),
    });
  }
  const mappedRows = useMemo(
    () =>
      rawRows.map((row) =>
        Object.fromEntries(
          headers.flatMap((header) =>
            mapping[header] && mapping[header] !== "Ignore Column"
              ? [[mapping[header], row[header]]]
              : [],
          ),
        ),
      ),
    [rawRows, headers, mapping],
  );
  const categoryNames = useMemo(
    () => new Set(categories.map((item) => productCategoryKey(item.name))),
    [categories],
  );
  useEffect(() => {
    if (step !== 3) return;
    let cancelled = false;
    api("/api/products/import", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: mappedRows.map(cleanProductImportRow), previewOnly: true, duplicateBy, duplicateMode: "SKIP" }),
    }).then(response => { if (!cancelled) setDuplicateCheck({ rows: mappedRows, duplicateBy, results: response.results }); })
      .catch(error => { if (!cancelled) setDuplicateCheck({ rows: mappedRows, duplicateBy, error: error.message }); });
    return () => { cancelled = true; };
  }, [step, mappedRows, duplicateBy]);
  const currentCheck = duplicateCheck?.rows === mappedRows && duplicateCheck?.duplicateBy === duplicateBy;
  const checkError = currentCheck ? duplicateCheck?.error || "" : "";
  const checkReady = currentCheck && Array.isArray(duplicateCheck?.results);
  const preview = useMemo(
    () =>
      mappedRows.map((row, index) => {
        const errors = [];
        const clean = cleanProductImportRow(row);
        const category = categories.find(item => productCategoryKey(item.name) === productCategoryKey(row.category));
        errors.push(...validateProductInput(normalizeProductInput({ ...clean, sku: clean.sku || "AUTO-GENERATED", categoryId: category?._id })));
        for (const field of REQUIRED_IMPORT)
          if (!String(row[field] ?? "").trim())
            errors.push(`${field} is required`);
        if (row.base_unit && !BASE_UNITS.includes(String(row.base_unit).trim()))
          errors.push(`Invalid base unit \"${row.base_unit}\"`);
        if (row.package_size && !(Number(row.package_size) > 0))
          errors.push("Package size must be greater than zero");
        if (
          row.category &&
          !categoryNames.has(productCategoryKey(row.category))
        )
          errors.push("Unknown category");
        const sku = String(row.sku || "").toUpperCase();
        if (
          sku &&
          mappedRows.findIndex(
            (candidate) => String(candidate.sku || "").toUpperCase() === sku,
          ) !== index
        )
          errors.push("Duplicate SKU in file");
        const checked = checkReady ? duplicateCheck.results[index] : null;
        const duplicate = checked?.status === "SKIPPED";
        if (checked?.status === "ERROR") errors.push(...checked.errors);
        return { row, index: index + 2, duplicate, duplicateReason: duplicate ? checked.errors.join("; ") : "", errors: duplicate ? [] : [...new Set(errors)] };
      }),
    [mappedRows, categoryNames, categories, checkReady, duplicateCheck],
  );
  const valid = preview.filter((entry) => !entry.errors.length && !entry.duplicate);
  const failed = preview.filter((entry) => entry.errors.length);
  const duplicates = preview.filter(entry => entry.duplicate);
  const issues = preview.filter(entry => entry.errors.length || entry.duplicate);
  function template() {
    const csv = Papa.unparse(
      productImportSampleRows(categories.find(category => category.active !== false)?.name),
      {
        columns: PRODUCT_SAMPLE_FIELDS,
        newline: "\r\n",
      },
    );
    const url = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "oushadhi-products-template.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }
  function errorReport() {
    const entries = step === 3
      ? issues.map(entry => ({ row: entry.index, name: entry.row.name, status: entry.duplicate ? "DUPLICATE" : "ERROR", errors: entry.duplicate ? [entry.duplicateReason] : entry.errors }))
      : result?.results || [];
    const rows = entries
      .filter((entry) => entry.status !== "IMPORTED")
      .map((entry) => ({
        row: entry.row,
        sku: mappedRows[entry.row - 2]?.sku || "",
        product_name: entry.name,
        category: mappedRows[entry.row - 2]?.category || "",
        status: entry.status,
        error: (entry.errors || []).join("; "),
      }));
    const url = URL.createObjectURL(
      new Blob(["\ufeff", Papa.unparse(rows, { escapeFormulae: true })], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "oushadi-product-import-report.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }
  async function run() {
    if (importing) return;
    if (!checkReady || checkError) return toast.error("Wait for duplicate checking to finish.");
    setImporting(true);
    try {
      const response = await importProductsWithProgress(mappedRows.map(cleanProductImportRow), rows => api("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows,
          createMissingCategories: false,
          duplicateMode: skipDuplicates ? "SKIP" : "ERROR",
          duplicateBy,
        }),
      }), setImportProgress);
      setResult(response);
      setStep(4);
      if (response.interrupted) toast.error(`Import interrupted: ${response.error}`);
      if (response.imported) {
        toast.success(`${response.imported} products imported successfully.`);
        onImported();
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setImporting(false);
    }
  }
  return (
    <Modal onClose={importing ? () => {} : onClose} wide>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[13px] font-semibold text-[var(--green)]">
            Bulk product import
          </p>
          <h2 className="mt-1 text-2xl font-extrabold">Import products</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Add multiple products and opening stock using CSV.
          </p>
        </div>
        <button onClick={onClose} disabled={importing} aria-label="Close import" className="disabled:opacity-40">
          <X />
        </button>
      </div>
      <div className="mt-6 grid grid-cols-4 gap-2">
        {["Upload", "Map columns", "Validate", "Import"].map((label, index) => (
          <div
            className={`rounded-xl border p-3 text-center text-xs font-extrabold ${step === index + 1 ? "border-[var(--green)] bg-emerald-50 text-[var(--green)]" : step > index + 1 ? "border-emerald-200 text-[var(--green)]" : "text-[var(--muted)]"}`}
            key={label}
          >
            {step > index + 1 ? (
              <Check className="mr-1 inline" size={14} />
            ) : (
              index + 1
            )}
            . {label}
          </div>
        ))}
      </div>
      {step === 1 && manual && <BulkProductEntry categories={categories} initialRows={manualRows} onCancel={() => setManual(false)} onReview={rows => { setManualRows(rows); setHeaders(PRODUCT_IMPORT_FIELDS); setRawRows(rows); setMapping(Object.fromEntries(PRODUCT_IMPORT_FIELDS.map(field => [field, field]))); setFileName("Manual bulk entry"); setStep(3); }} />}
      {step === 1 && !manual && (
        <div className="mt-6">
          <button type="button" className="btn mb-4" onClick={() => setManual(true)}>Enter products manually</button>
          <button
            className="grid min-h-64 w-full place-items-center rounded-2xl border-2 border-dashed border-[#9eb1a2] bg-[#f7faf6] p-8 text-center"
            onClick={() => inputRef.current?.click()}
          >
            <span>
              <Upload className="mx-auto text-[var(--green)]" size={34} />
              <strong className="mt-4 block text-lg">
                Drag & drop CSV here
              </strong>
              <span className="mt-2 block text-sm text-[var(--muted)]">
                or choose a CSV file · Maximum size 10 MB
              </span>
              <input
                ref={inputRef}
                className="hidden"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => load(e.target.files?.[0])}
              />
            </span>
          </button>
          <button className="btn mt-4" onClick={template}>
            <Download size={16} />
            Download CSV template
          </button>
        </div>
      )}
      {step === 2 && (
        <div className="mt-6">
          <div className="mb-4">
            <strong>{fileName}</strong>
            <p className="text-sm text-[var(--muted)]">
              Map each CSV column to a product field.
            </p>
          </div>
          <div className="card max-h-[52vh] divide-y overflow-auto">
            {headers.map((header) => (
              <div
                className="grid items-center gap-3 p-3 sm:grid-cols-[1fr_auto_1fr]"
                key={header}
              >
                <strong className="text-sm">{header}</strong>
                <ChevronRight size={16} />
                <select
                  className="field !min-h-10"
                  value={mapping[header]}
                  aria-label={`System field for ${header}`}
                  onChange={(e) =>
                    setMapping((current) => ({
                      ...current,
                      [header]: e.target.value,
                    }))
                  }
                >
                  {IMPORT_FIELDS.map((field) => (
                    <option key={field} value={field}>{field === "manufacturer" ? "Brand name" : field}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="mt-5 flex justify-between">
            <button className="btn" onClick={() => setStep(1)}>
              Back
            </button>
            <button className="btn btn-primary" onClick={() => setStep(3)}>
              Validate rows
            </button>
          </div>
        </div>
      )}
      {importing && (
        <div className="my-10 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 sm:p-10" aria-busy="true">
          <div role="status" aria-live="polite">
            <h3 className="text-xl font-extrabold text-[var(--green)]">Adding your products</h3>
            <p className="mt-2 text-sm text-[var(--muted)]">{importProgress.completed} of {importProgress.total} rows processed. Keep this window open until the import finishes.</p>
          </div>
          <p className="mt-4 text-right text-xl font-extrabold tabular-nums text-[var(--green)]">{importProgress.percent}%</p>
          <div role="progressbar" aria-label="Product import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={importProgress.percent} className="mt-2 h-3 overflow-hidden rounded-full bg-emerald-100">
            <div className="h-full rounded-full bg-[var(--green)] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${importProgress.percent}%` }} />
          </div>
        </div>
      )}
      {step === 3 && !importing && (
        <div className="mt-6">
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <label><span className="label">Check duplicates by</span><select className="field" value={duplicateBy} onChange={event => setDuplicateBy(event.target.value)}>{PRODUCT_DUPLICATE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <div className="self-center"><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={skipDuplicates} onChange={event => setSkipDuplicates(event.target.checked)} />Skip duplicates</label><p className="mt-1 text-xs text-[var(--muted)]">{skipDuplicates ? "Matching products are skipped without adding stock." : "Matching products are reported as errors; no duplicate products are created."} SKU and barcode uniqueness always applies.</p></div>
          </div>
          {!checkReady && !checkError && <p role="status" className="mb-3 text-sm">Checking existing products and duplicate rows in this sheet…</p>}
          {checkError && <p role="alert" className="mb-3 text-sm text-red-700">Duplicate check failed: {checkError}. Go Back and validate again.</p>}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="card p-4">
              <small className="text-[var(--muted)]">Valid</small>
              <strong className="mt-1 block text-2xl text-[var(--green)]">
                {checkReady ? valid.length : "—"}
              </strong>
            </div>
            <div className="card p-4">
              <small className="text-[var(--muted)]">Errors</small>
              <strong className="mt-1 block text-2xl text-red-700">
                {failed.length}
              </strong>
            </div>
            <div className="card p-4">
              <small className="text-[var(--muted)]">Total rows</small>
              <strong className="mt-1 block text-2xl">{preview.length}</strong>
            </div>
            <div className="card p-4"><small className="text-[var(--muted)]">Duplicates</small><strong className="mt-1 block text-2xl text-amber-700">{checkReady ? duplicates.length : "—"}</strong></div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={errorsOnly} onChange={event => setErrorsOnly(event.target.checked)} />
              Errors and duplicates only ({issues.length})
            </label>
            {issues.length > 0 && <button type="button" className="btn" onClick={errorReport}><Download size={16} />Download issues report ({issues.length})</button>}
          </div>
          <p className="mt-2 text-sm text-[var(--muted)]" role="status">{errorsOnly ? `${failed.length} errors and ${duplicates.length} duplicates` : `All ${preview.length} products`}. Row numbers refer to your uploaded sheet, including the header.</p>
          <div className="table-wrap card mt-4 max-h-80">
            <table>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Category</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(errorsOnly ? issues : preview).map((entry) => (
                  <tr key={entry.index}>
                    <td>{entry.index}</td>
                    <td className="font-bold">{entry.row.name || "—"}</td>
                    <td>{entry.row.sku || "—"}</td>
                    <td>{entry.row.category || "—"}</td>
                    <td className="!whitespace-normal min-w-64">
                      {entry.duplicate ? <span className="text-xs font-bold text-amber-700">{skipDuplicates ? "Will skip" : "Duplicate error"}: {entry.duplicateReason}</span> : entry.errors.length ? (
                        <ul className="list-disc space-y-1 pl-4 text-xs font-bold text-red-700">
                          {entry.errors.map(error => <li key={error}>{error}</li>)}
                        </ul>
                      ) : (
                        <span className="text-xs font-bold text-[var(--green)]">
                          <CheckCircle2 className="mr-1 inline" size={14} />
                          Valid
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {errorsOnly && !issues.length && <tr><td colSpan={5} className="text-center text-[var(--green)]">{checkReady ? "No errors or duplicates found." : "Waiting for duplicate check…"}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-5 flex justify-between">
            <button className="btn" disabled={importing} onClick={() => setStep(manual ? 1 : 2)}>
              Back
            </button>
            <button
              className="btn btn-primary"
              disabled={!checkReady || Boolean(checkError) || !valid.length || importing}
              onClick={run}
            >
              {`Import ${valid.length} products`}
            </button>
          </div>
        </div>
      )}
      {step === 4 && (
        <div className="mt-8 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100 text-[var(--green)]">
            <CheckCircle2 size={38} />
          </span>
          <h3 className="mt-4 text-2xl font-extrabold">{result?.interrupted ? "Import interrupted" : "Import completed — 100%"}</h3>
          {result?.interrupted && <p className="mt-2 text-sm text-red-700">Some rows were not confirmed or attempted. Download the report and check saved products before retrying.</p>}
          <div className="mx-auto mt-5 grid max-w-2xl grid-cols-3 gap-3">
            <div className="card p-4">
              <strong className="text-2xl text-[var(--green)]">
                {result?.imported || 0}
              </strong>
              <p className="text-sm text-[var(--muted)]">Products created</p>
            </div>
            <div className="card p-4">
              <strong className="text-2xl text-amber-700">
                {result?.skipped || 0}
              </strong>
              <p className="text-sm text-[var(--muted)]">Existing skipped</p>
            </div>
            <div className="card p-4">
              <strong className="text-2xl text-red-700">
                {result?.failed || 0}
              </strong>
              <p className="text-sm text-[var(--muted)]">Rows failed</p>
            </div>
          </div>
          <div className="mt-6 flex justify-center gap-2">
            {(result?.interrupted || (result?.failed || result?.skipped) > 0) && (
              <button className="btn" onClick={errorReport}>
                <Download size={16} />
                Download import report
              </button>
            )}
            <button className="btn btn-primary" onClick={onClose}>
              View products
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

const BULK_GROUP_HELP = {
  Details: "Category, brand, status and reorder level",
  Packaging: "Units and pack sizes",
  Pricing: "Selling price and loose sale",
  "Custom Mix": "Use as a mixture ingredient",
  GST: "HSN code and tax rate",
  Tracking: "Batch and expiry tracking",
  Wholesale: "Wholesale prices and packs",
  "Free scheme": "Buy X get Y free offers",
};
const BULK_OPTION_LABELS = {
  PROPORTIONAL: "Proportional to package price",
  CUSTOM: "Custom price per unit",
  TIERS: "Price tiers",
  count_based: "Count based",
  fixed: "Fixed",
  count_on_open: "Count when opened",
  STORE: "Use store setting",
  INCLUSIVE: "Price includes GST",
  EXCLUSIVE: "GST added on top",
  FIXED: "Fixed price",
  DISCOUNT_FROM_RETAIL: "Discount from retail price",
  PACKAGE: "Package",
  WHOLESALE_PACK: "Wholesale pack",
  LOOSE_UNIT: "Loose unit",
  SAME_PRODUCT: "Same product free",
  DIFFERENT_PRODUCT: "Different product free",
};
const bulkMoneyField = (key) => /price/i.test(key) && !/tiers/i.test(key) && key !== "loosePricingMethod" && key !== "wholesalePricingMethod";
const bulkPercentField = (key) => /percent|gstRate/i.test(key);

function BulkUpdateModal({ count, categories, products, onClose, onApply }) {
  const [changes, setChanges] = useState({}), [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [openGroups, setOpenGroups] = useState(() => new Set(["Details"]));
  async function submit(event) {
    event.preventDefault();
    let parsed;
    try { parsed = parseBulkProductChanges(changes); } catch (error) { return toast.error(error.message); }
    setSaving(true);
    try { await onApply(parsed); } finally { setSaving(false); }
  }
  const toggleField = (key, type, on) =>
    setChanges((current) => {
      const next = { ...current };
      if (on) next[key] = type === "boolean" ? true : "";
      else delete next[key];
      return next;
    });
  const setValue = (key, value) => setChanges((current) => ({ ...current, [key]: value }));
  const term = search.trim().toLowerCase();
  const groups = [...new Set(BULK_PRODUCT_FIELDS.map((field) => field[2]))]
    .map((group) => [group, BULK_PRODUCT_FIELDS.filter((field) => field[2] === group && (!term || field[1].toLowerCase().includes(term) || group.toLowerCase().includes(term)))])
    .filter(([, fields]) => fields.length);
  const changed = BULK_PRODUCT_FIELDS.filter(([key]) => key in changes);
  const choicesFor = (type) =>
    type === "category"
      ? categories.filter((row) => row.active !== false).map((row) => [row._id, row.name])
      : type === "product"
        ? products.filter((row) => row.active !== false).map((row) => [row._id, row.name])
        : Array.isArray(type)
          ? type.map((value) => [value, BULK_OPTION_LABELS[value] || value])
          : null;
  return <Modal wide onClose={() => !saving && onClose()}><form onSubmit={submit}>
    <div className="sticky -top-5 z-10 -mx-5 -mt-5 border-b border-[var(--line)] bg-white px-5 pb-3 pt-4 sm:-top-7 sm:-mx-7 sm:-mt-7 sm:px-7">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[var(--green)]">Bulk update</p>
          <h2 className="mt-0.5 text-xl font-extrabold sm:text-2xl">Update {count} {count === 1 ? "product" : "products"}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Switch on only what you want to change. Everything else stays as it is.</p>
        </div>
        <button type="button" className="checkout-close shrink-0" disabled={saving} onClick={onClose} aria-label="Close bulk update"><X size={18} /></button>
      </div>
      <label className="relative mt-3 block">
        <span className="sr-only">Find a field</span>
        <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <input className="field !min-h-10 !pl-9" type="search" placeholder="Find a field, e.g. price, GST, category" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
    </div>
    <fieldset disabled={saving} className="mt-4 space-y-3">
      <p className="flex gap-2 rounded-xl bg-[var(--panel-soft)] p-3 text-xs text-[var(--muted)]"><Info size={15} className="mt-px shrink-0" />Stock quantities are changed with Adjust stock. Units and conversions can’t change while a product has stock.</p>
      {!groups.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-[var(--muted)]">No field matches “{search}”.</p>}
      {groups.map(([group, fields]) => {
        const open = Boolean(term) || openGroups.has(group);
        const groupChanges = fields.filter(([key]) => key in changes).length;
        return <section key={group} className="bulk-group">
          <button type="button" className="bulk-group-head" aria-expanded={open} onClick={() => setOpenGroups((current) => { const next = new Set(current); if (next.has(group)) next.delete(group); else next.add(group); return next; })}>
            <span className="min-w-0 text-left">
              <b className="block">{group}</b>
              <small className="block text-xs text-[var(--muted)]">{BULK_GROUP_HELP[group] || `${fields.length} fields`}</small>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {groupChanges > 0 && <span className="recent-badge is-green">{groupChanges} on</span>}
              <ChevronRight size={18} className={`text-[var(--muted)] transition-transform ${open ? "rotate-90" : ""}`} />
            </span>
          </button>
          {open && <div className="grid items-start gap-2.5 p-3 pt-0 sm:grid-cols-2">
            {fields.map(([key, label, , type, min, max]) => {
              const enabled = key in changes;
              const choices = choicesFor(type);
              const id = `bulk-${key}`;
              return <div key={key} className={`bulk-field ${enabled ? "is-on" : ""}`}>
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="min-w-0 text-sm font-semibold">{label}</span>
                  <input type="checkbox" role="switch" className="toggle-switch" checked={enabled} aria-label={`Change ${label}`} onChange={(event) => toggleField(key, type, event.target.checked)} />
                </label>
                {key === "allowMixture" && <p className="mt-1 text-xs text-[var(--muted)]">Lets these products be used as ingredients in a custom mix.</p>}
                {enabled && <div className="mt-2.5">
                  {type === "boolean" ? (
                    <div className="sales-mode-switch" role="group" aria-label={label}>
                      {[[true, "Yes"], [false, "No"]].map(([value, title]) => <button type="button" key={title} aria-pressed={changes[key] === value} onClick={() => setValue(key, value)}>{title}</button>)}
                    </div>
                  ) : choices ? (
                    <select id={id} className="field" aria-label={label} required value={String(changes[key] ?? "")} onChange={(event) => setValue(key, event.target.value)}>
                      <option value="">Choose…</option>
                      {choices.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                    </select>
                  ) : (
                    <span className={bulkMoneyField(key) ? "doctor-money" : bulkPercentField(key) ? "cust-suffix" : "block"}>
                      {bulkMoneyField(key) && <span aria-hidden="true">₹</span>}
                      <input id={id} className="field" aria-label={label} required autoFocus type={["number", "integer"].includes(type) ? "number" : "text"} inputMode={["number", "integer"].includes(type) ? "decimal" : undefined} min={min} max={max} step={type === "integer" ? "1" : "any"} placeholder={type === "tiers" ? "e.g. 10:100 | 20:180" : "New value"} value={changes[key] ?? ""} onChange={(event) => setValue(key, event.target.value)} />
                      {bulkPercentField(key) && <span aria-hidden="true">%</span>}
                    </span>
                  )}
                  {type === "tiers" && <small className="mt-1 block text-xs text-[var(--muted)]">Quantity:price pairs separated by |</small>}
                </div>}
              </div>;
            })}
          </div>}
        </section>;
      })}
    </fieldset>
    <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-5 border-t border-[var(--line)] bg-white px-5 py-3 sm:-bottom-7 sm:-mx-7 sm:-mb-7 sm:px-7">
      {changed.length > 0 && <div className="bulk-changes" aria-label="Fields that will change">
        {changed.map(([key, label]) => <button type="button" key={key} className="bulk-change-chip" onClick={() => toggleField(key, null, false)} aria-label={`Don’t change ${label}`}>{label}<X size={13} /></button>)}
      </div>}
      <div className="flex items-center gap-2">
        <span className="hidden text-sm text-[var(--muted)] sm:block sm:flex-1">{changed.length ? `${changed.length} ${changed.length === 1 ? "field" : "fields"} will change` : "Nothing selected yet"}</span>
        <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-primary flex-1 sm:flex-none" disabled={saving || !changed.length}>{saving ? "Updating…" : changed.length ? `Update ${count} ${count === 1 ? "product" : "products"}` : "Choose a field"}</button>
      </div>
    </div>
  </form></Modal>;
}

function ProductActions({ product, actions }) {
  const item =
    "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-bold outline-none hover:bg-[#f3f6f1] focus:bg-[#f3f6f1]";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="recent-icon-btn"
          aria-label={`Actions for ${product.name}`}
        >
          <MoreVertical size={16} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-[90] min-w-56 rounded-xl border bg-white p-1.5 shadow-xl"
        >
          <DropdownMenu.Item className={item} onSelect={actions.edit}>
            <Edit3 size={16} />
            Edit product
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.editPricing}>
            <FileSpreadsheet size={16} />
            Edit pricing
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.add}>
            <Boxes size={16} />
            Add stock
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.adjust}>
            <SlidersHorizontal size={16} />
            Stock adjustment
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.viewBatches}>
            <Layers3 size={16} />
            Manage batches
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.viewStockHistory}>
            <History size={16} />
            View stock history
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.viewSalesHistory}>
            <FileSpreadsheet size={16} />
            View sales history
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.duplicate}>
            <Package size={16} />
            Duplicate product
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.visibility}>
            {product.visibleInSales === false ? (
              <Eye size={16} />
            ) : (
              <EyeOff size={16} />
            )}{" "}
            {product.visibleInSales === false ? "Show in POS" : "Hide from POS"}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={actions.status}>
            <Archive size={16} />
            {product.active === false ? "Activate" : "Deactivate"}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-[var(--line)]" />
          <DropdownMenu.Item
            className={`${item} text-red-700 hover:bg-red-50 focus:bg-red-50`}
            onSelect={actions.remove}
          >
            <Trash2 size={16} />
            Delete product
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function ProductRow({
  product,
  onOpen,
  onSelect,
  selected,
  actions,
  mobile = false,
}) {
  const countBased =
      product.loosePricingMethod === LOOSE_PRICING_METHODS.COUNT_BASED,
    hasStock =
      product.stock.hasStock ??
      (product.stock.sealedPackages > 0 || product.stock.openQuantity > 0);
  const inactive = product.active === false;
  const hidden = product.visibleInSales === false;
  const packLabel = `${number(product.packageSize)} ${product.baseUnit} ${product.packageType}`;
  const looseLabel = product.allowLooseSale
    ? `${money(product.loosePricePerUnit)} / ${countBased ? product.looseUnit : product.baseUnit}`
    : "";
  const stockPill = !hasStock ? (
    <Pill tone="red">Out of stock</Pill>
  ) : product.lowStock ? (
    <Pill tone="amber">Low stock</Pill>
  ) : (
    <Pill>In stock</Pill>
  );
  const sells = [
    product.allowPackageSale && "Package",
    product.allowLooseSale && (countBased ? "Loose (count)" : "Loose"),
    product.allowMixture && "Mix",
  ].filter(Boolean);
  const statusPills = (
    <>
      {inactive && <Pill tone="gray">Inactive</Pill>}
      {hidden && <Pill tone="gray">Hidden from POS</Pill>}
    </>
  );
  const checkbox = (
    <input
      type="checkbox"
      className="size-4 shrink-0 accent-[var(--green)]"
      checked={selected}
      aria-label={`Select ${product.name}`}
      onClick={(event) => event.stopPropagation()}
      onChange={onSelect}
    />
  );
  if (mobile)
    return (
      <article
        className={`product-card ${inactive ? "is-inactive" : ""} ${selected ? "is-selected" : ""}`}
        onClick={onOpen}
      >
        <div className="flex items-start gap-3">
          <span className="pt-1">{checkbox}</span>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              className="block text-left leading-snug"
              onClick={(event) => {
                event.stopPropagation();
                onOpen();
              }}
            >
              <span className="font-bold">{product.name}</span>
            </button>
            <p className="truncate text-xs text-[var(--muted)]">
              {[product.categoryId?.name || "Uncategorized", packLabel].join(" · ")}
            </p>
          </div>
          <div onClick={(event) => event.stopPropagation()}>
            <ProductActions product={product} actions={actions} />
          </div>
        </div>
        <div className="mt-3 flex items-end justify-between gap-3 pl-7">
          <div className="min-w-0">
            <b className="block text-sm">{hasStock ? product.stockLabel : "No stock"}</b>
            {!countBased && hasStock && (
              <small className="block text-xs text-[var(--muted)]">
                {number(product.stock.totalBaseQuantity)} {product.baseUnit} total
              </small>
            )}
          </div>
          <div className="shrink-0 text-right">
            <b className="text-base tabular-nums">{money(product.packageSellingPrice)}</b>
            <small className="text-xs text-[var(--muted)]"> / {product.packageType}</small>
            {looseLabel && (
              <small className="block text-xs text-[var(--muted)]">{looseLabel}</small>
            )}
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1 pl-7">
          {stockPill}
          {statusPills}
          {product.expiringSoon && <Pill tone="amber">Expires {date(product.nearestExpiry)}</Pill>}
          {sells.filter((item) => item !== "Package").map((item) => (
            <Pill tone="blue" key={item}>{item}</Pill>
          ))}
        </div>
        <div className="pl-7">
          <ExpiredStockWarning product={product} />
        </div>
      </article>
    );
  return (
    <tr
      className={`cursor-pointer ${inactive ? "opacity-60" : ""} ${selected ? "bg-[#f4faf5]" : ""}`}
      onClick={onOpen}
    >
      <td onClick={(event) => event.stopPropagation()}>{checkbox}</td>
      <td>
        <b className="block">{product.name}</b>
        <small className="block text-xs text-[var(--muted)]">
          {[product.sku, packLabel, product.barcode].filter(Boolean).join(" · ")}
        </small>
      </td>
      <td>{product.categoryId?.name || <span className="text-[var(--muted)]">Uncategorized</span>}</td>
      <td>
        <b className="block">{hasStock ? product.stockLabel : "No stock"}</b>
        {!countBased && hasStock && (
          <small className="block text-xs text-[var(--muted)]">
            {number(product.stock.totalBaseQuantity)} {product.baseUnit} total
            {product.activeBatchCount > 1 ? ` · ${product.activeBatchCount} batches` : ""}
          </small>
        )}
        <div className="mt-1 flex flex-wrap gap-1">
          {stockPill}
          {product.stock.sealedPackages === 0 && product.stock.openQuantity > 0 && (
            <Pill tone="blue">Opened only</Pill>
          )}
          {product.expiringSoon && <Pill tone="amber">Expires {date(product.nearestExpiry)}</Pill>}
        </div>
        <ExpiredStockWarning product={product} />
      </td>
      <td className="!text-right">
        <b className="block whitespace-nowrap tabular-nums">
          {money(product.packageSellingPrice)}
          <small className="font-medium text-[var(--muted)]"> / {product.packageType}</small>
        </b>
        {looseLabel && (
          <small className="block whitespace-nowrap text-xs text-[var(--muted)]">{looseLabel}</small>
        )}
      </td>
      <td>
        <span className="text-sm">{sells.join(" · ") || "—"}</span>
      </td>
      <td>
        <div className="flex flex-wrap gap-1">
          {!inactive && !hidden ? <Pill>Active</Pill> : statusPills}
        </div>
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            className="recent-icon-btn"
            title="Adjust stock"
            aria-label={`Adjust stock for ${product.name}`}
            onClick={actions.adjust}
          >
            <Boxes size={16} />
          </button>
          <ProductActions product={product} actions={actions} />
        </div>
      </td>
    </tr>
  );
}

function DuplicateProducts({ onClose, onMerged }) {
  const confirmAction = useConfirm();
  const [matchBy, setMatchBy] = useState("DETAILS");
  const [groups, setGroups] = useState([]);
  const [canMerge, setCanMerge] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [targets, setTargets] = useState({});
  const [excluded, setExcluded] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    api(`/api/products/duplicates?matchBy=${matchBy}`).then(result => {
      if (!active) return;
      setGroups(result.groups);
      setCanMerge(result.canMerge);
      setTargets({});
      setExcluded(new Set());
    }).catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [matchBy, revision]);
  async function merge(target, sources) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const accepted = await confirmAction({ title: "Merge duplicate products?", description: `Keep ${target.name} (${target.sku}) and its prices and settings. Move stock and linked history from ${sources.map(product => product.sku).join(", ")} into it, then remove those duplicate catalogue records. Historical invoice details stay intact.`, confirmText: "Merge products", variant: "danger" });
      if (!accepted) return;
      await api("/api/products/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetId: target._id, sourceIds: sources.map(product => product._id), matchBy }) });
      toast.success(`Merged ${sources.length} duplicate products`);
      onMerged();
      setLoading(true);
      setError("");
      setRevision(value => value + 1);
    } catch (error) { toast.error(error.message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Modal wide onClose={() => { if (!busy) onClose(); }}>
    <div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-extrabold">Check duplicate products</h2><p className="mt-1 text-sm text-[var(--muted)]">Checks the entire catalogue, including inactive products. Select a record to keep and duplicates to merge into it.</p></div><button className="btn" aria-label="Close duplicate check" disabled={busy} onClick={onClose}><X size={18} /></button></div>
    <label className="mt-5 block text-sm font-bold">Match duplicates by<select className="field mt-2" value={matchBy} disabled={busy} onChange={event => { setLoading(true); setError(""); setMatchBy(event.target.value); }}>{PRODUCT_DUPLICATE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <p className="mt-3 text-sm text-[var(--muted)]">The kept product supplies future prices, tax and sales settings. Batches retain their quantities, costs and expiry dates. Merging requires matching brands and stock conversions.</p>
    {!canMerge && !loading && <p className="mt-3 text-sm">Only the owner can merge products.</p>}
    {loading ? <p className="py-8">Checking products…</p> : error ? <p role="alert" className="py-5 text-red-600">{error}</p> : !groups.length ? <p className="py-8">No duplicates found for this matching option.</p> : <div className="mt-5 space-y-4">{groups.map(group => {
      const groupId = group[0]._id;
      const target = group.find(product => product._id === targets[groupId]) || group[0];
      const sources = group.filter(product => product._id !== target._id && !excluded.has(product._id));
      const problem = sources.map(source => productMergeProblem(target, source)).find(Boolean);
      return <section key={groupId} className="rounded-xl border p-4"><h3 className="font-extrabold">{group[0].name} · {group.length} matches</h3>
        <label className="mt-3 block text-sm font-bold">Product to keep<select className="field mt-1" value={target._id} disabled={busy} onChange={event => setTargets(current => ({ ...current, [groupId]: event.target.value }))}>{group.map(product => <option key={product._id} value={product._id}>{product.name} · {product.sku} · {product.packageSize} {product.packageUnit || product.baseUnit} · {money(product.packageSellingPrice)}</option>)}</select></label>
        <div className="my-3 space-y-2">{group.map(product => <label key={product._id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" disabled={busy || product._id === target._id} checked={product._id === target._id || !excluded.has(product._id)} onChange={event => setExcluded(current => { const next = new Set(current); if (event.target.checked) next.delete(product._id); else next.add(product._id); return next; })} /><span><strong>{product.sku}</strong> · {product.manufacturer || "No brand"} · {product.packageSize} {product.packageUnit || product.baseUnit} {product.packageType} · {product.stockLabel} · {money(product.packageSellingPrice)}{product._id === target._id ? " · Keeping" : ""}{product.active === false ? " · Inactive" : ""}</span></label>)}</div>
        {problem && <p className="mb-3 text-sm text-amber-700">{problem} Deselect incompatible products to merge the others.</p>}
        <button className="btn btn-primary" disabled={busy || !canMerge || !sources.length || Boolean(problem)} onClick={() => merge(target, sources)}>{busy ? "Please wait…" : `Merge ${sources.length} into kept product`}</button>
      </section>;
    })}</div>}
  </Modal>;
}

export default function ProductCatalogue() {
  const pageSize = 20;
  const [catalogue, setCatalogue] = useState({ pagination: { total: 0, pages: 1 }, selectionIds: [], brandOptions: [], metrics: { total: 0, low: 0, opened: 0, expiring: 0, inactive: 0, sellingValue: 0 } });
  const [catalogueReload, setCatalogueReload] = useState(0);
  const [productChoices, setProductChoices] = useState([]);
  const confirmAction = useConfirm();
  const [products, setProducts] = useState([]),
    [categories, setCategories] = useState([]),
    [suppliers, setSuppliers] = useState([]),
    [settings, setSettings] = useState(null),
    [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [category, setCategory] = useState("ALL"),
    [brands, setBrands] = useState([]),
    [stockFilter, setStockFilter] = useState([]),
    [capability, setCapability] = useState([]),
    [visibility, setVisibility] = useState([]),
    [more, setMore] = useState([]);
  const [editor, setEditor] = useState(null),
    [duplicatesOpen, setDuplicatesOpen] = useState(false),
    [editorMode, setEditorMode] = useState(null),
    [drawer, setDrawer] = useState(null),
    [adjustment, setAdjustment] = useState(null),
    [importOpen, setImportOpen] = useState(false),
    [selected, setSelected] = useState(() => new Set()),
    [bulkUpdateOpen, setBulkUpdateOpen] = useState(false),
    [bulkBusy, setBulkBusy] = useState(false),
    [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    const barcode = new URLSearchParams(window.location.search).get("newBarcode")?.trim();
    if (!barcode) return;
    const timer = window.setTimeout(() => {
      setEditorMode(null);
      setEditor({ barcode });
    }, 0);
    window.history.replaceState({}, "", window.location.pathname);
    return () => window.clearTimeout(timer);
  }, []);
  const replaceProducts = useCallback(result => {
    setProducts(result.rows);
    setCatalogue(result);
    setPage(current => Math.min(current, result.pagination.pages));
  }, []);
  function openEditor(product, mode = null) {
    setEditorMode(mode);
    setEditor(product);
  }
  function openDrawer(productId, initialSection = null) {
    setDrawer({ productId, initialSection });
  }
  const catalogueQuery = useMemo(() => {
    const params = new URLSearchParams({ view: 'catalogue', q: query, category, page: String(page), limit: String(pageSize) });
    for (const [key, values] of [['brand', brands], ['stock', stockFilter], ['capability', capability], ['visibility', visibility], ['more', more]]) for (const value of values) params.append(key, value);
    return params.toString();
  }, [query, category, page, brands, stockFilter, capability, visibility, more]);
  const selectedRef = useRef(selected);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  async function load() { setCatalogueReload(value => value + 1); }
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams(catalogueQuery);
        const submittedSelection = [...selectedRef.current];
        for (const id of submittedSelection) params.append('selected', id);
        const result = await api('/api/products?' + params, { signal: controller.signal });
        if (!controller.signal.aborted) {
          replaceProducts(result);
          const available = new Set(result.availableSelectionIds);
          const submitted = new Set(submittedSelection);
          setSelected(current => new Set([...current].filter(id => !submitted.has(id) || available.has(id))));
        }
      } catch (error) {
        if (!controller.signal.aborted) toast.error(error.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [catalogueQuery, catalogueReload, replaceProducts]);
  useEffect(() => {
    if (!bulkUpdateOpen && !editor) return;
    let active = true;
    api('/api/products?view=options').then(rows => { if (active) setProductChoices(rows); }).catch(error => { if (active) toast.error(error.message); });
    return () => { active = false; };
  }, [bulkUpdateOpen, editor]);
  useEffect(() => {
    api("/api/categories")
      .then(setCategories)
      .catch((e) => toast.error(e.message));
    api("/api/suppliers")
      .then(setSuppliers)
      .catch(() => {});
    api("/api/settings")
      .then(setSettings)
      .catch(() => {});
  }, []);
  const filtered = products;
  const hasFilters = Boolean(query || category !== 'ALL' || brands.length || stockFilter.length || capability.length || visibility.length || more.length);
  const brandOptions = useMemo(() => {
    const options = new Map(brands.map(brand => [brand, brand === '__unbranded__' ? 'No brand' : brand]));
    for (const option of catalogue.brandOptions) options.set(option.value, option.label);
    return [...options].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogue.brandOptions, brands]);
  const totalPages = catalogue.pagination.pages;
  const currentPage = Math.min(page, totalPages);
  const paginated = products;
  const selectedIds = [...selected];
  const filteredIds = catalogue.selectionIds;
  const allFilteredSelected = catalogue.pagination.total > 0 && catalogue.pagination.total <= selected.size && filteredIds.every(id => selected.has(id));
  const allPageSelected = paginated.length > 0 && paginated.every(product => selected.has(String(product._id)));
  function toggleProduct(productId) {
    const id = String(productId);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < 200) next.add(id);
      else toast.error("Select no more than 200 products at a time.");
      return next;
    });
  }
  function toggleAllFiltered() {
    setSelected((current) => {
      const next = new Set(current);
      if (allFilteredSelected) {
        for (const id of filteredIds) next.delete(id);
      } else {
        for (const id of filteredIds) {
          if (next.has(id)) continue;
          if (next.size >= 200) break;
          next.add(id);
        }
        if (filteredIds.some(id => !next.has(id)))
          toast.error("Only the first 200 products can be selected at once.");
      }
      return next;
    });
  }
  function toggleCurrentPage() {
    setSelected((current) => {
      const next = new Set(current);
      if (allPageSelected) {
        for (const product of paginated) next.delete(String(product._id));
      } else {
        for (const product of paginated) {
          if (next.has(String(product._id))) continue;
          if (next.size >= 200) break;
          next.add(String(product._id));
        }
        if (paginated.some((product) => !next.has(String(product._id))))
          toast.error("Select no more than 200 products at a time.");
      }
      return next;
    });
  }
  async function applyBulkUpdate(changes) {
    if (
      !(await confirmAction({
        title: `Update ${selected.size} selected ${selected.size === 1 ? "product" : "products"}?`,
        description:
          "Only the checked fields will change for every selected product.",
        confirmText: "Update products",
        cancelText: "Cancel",
      }))
    )
      return;
    try {
      const result = await api("/api/products/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds, changes }),
      });
      toast.success(`${result.updated} products updated successfully.`);
      setBulkUpdateOpen(false);
      setSelected(new Set());
      await load();
    } catch (error) {
      toast.error(error.message);
    }
  }
  async function bulkDelete() {
    if (
      !(await confirmAction({
        title: `Delete ${selected.size} selected products?`,
        description:
          "Products and their remaining inventory will be permanently deleted. Existing invoices and transaction history will be retained.",
        confirmText: "Delete selected",
        cancelText: "Cancel",
        variant: "danger",
      }))
    )
      return;
    setBulkBusy(true);
    try {
      const result = await api("/api/products/bulk", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      toast.success(
        `${result.deleted} products permanently deleted.`,
      );
      setSelected(new Set());
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBulkBusy(false);
    }
  }
  const metrics = {
    ...catalogue.metrics,
  };
  const reset = () => {
    setPage(1);
    setCategory("ALL");
    setStockFilter([]);
    setCapability([]);
    setVisibility([]);
    setMore([]);
    setBrands([]);
    setQuery("");
  };
  async function patchProduct(product, changes, message) {
    try {
      await api("/api/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: product._id, ...changes }),
      });
      toast.success(message);
      load();
    } catch (error) {
      toast.error(error.message);
    }
  }
  async function remove(product) {
    if (
      !(await confirmAction({
        title: `Delete ${product.name}?`,
        description: "The product and remaining inventory will be permanently deleted. Existing invoices and transaction history will be retained.",
        confirmText: "Delete",
        cancelText: "Cancel",
        variant: "danger",
      }))
    )
      return;
    try {
      await api(`/api/products?id=${product._id}`, { method: "DELETE" });
      setSelected(current => new Set([...current].filter(id => id !== String(product._id))));
      toast.success("Product deleted successfully.");
      load();
    } catch (error) {
      toast.error(error.message);
    }
  }
  const actions = (product) => ({
    edit: () => openEditor(product),
    editPricing: () => openEditor(product, "pricing"),
    viewBatches: () => openDrawer(product._id, "batches"),
    viewStockHistory: () => openDrawer(product._id, "stockHistory"),
    viewSalesHistory: () => openDrawer(product._id, "salesHistory"),
    add: () => {
      setAdjustment(product);
    },
    adjust: () => {
      setAdjustment(product);
    },
    duplicate: () =>
      openEditor({
        ...product,
        _id: undefined,
        name: `${product.name} Copy`,
        sku: "",
        barcode: "",
        openingPackages: "",
        openingStockPacks: "",
        openingQuantity: "",
      }),
    visibility: () =>
      patchProduct(
        product,
        { visibleInSales: product.visibleInSales === false },
        product.visibleInSales === false
          ? "Product is visible in POS."
          : "Product hidden from POS.",
      ),
    status: () =>
      patchProduct(
        product,
        { active: product.active === false },
        product.active === false
          ? "Product activated."
          : "Product deactivated.",
      ),
    remove: () => remove(product),
  });
  const filterCount =
    stockFilter.length + capability.length + visibility.length + more.length + brands.length;
  const toggleQuick = (setter, value) => {
    setPage(1);
    setter((current) => (current.length === 1 && current[0] === value ? [] : [value]));
  };
  const goPage = (value) => {
    setPage(value);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const filterTrigger = "btn !min-h-10 w-full justify-between sm:w-auto sm:min-w-40";
  const kpiCards = [
    ["Products", metrics.total, "In the catalogue", Package, "", null, false],
    ["Low stock", metrics.low, "At or below reorder level", AlertTriangle, "is-amber", () => toggleQuick(setStockFilter, "LOW"), stockFilter.length === 1 && stockFilter[0] === "LOW"],
    ["Opened stock", metrics.opened, "Partly used packages", Boxes, "", () => toggleQuick(setStockFilter, "OPEN"), stockFilter.length === 1 && stockFilter[0] === "OPEN"],
    ["Expiring soon", metrics.expiring, "Batches to sell first", Clock3, "is-amber", () => toggleQuick(setMore, "EXPIRING"), more.length === 1 && more[0] === "EXPIRING"],
    ["Stock value", money(metrics.sellingValue), "At selling price", Archive, "", null, false],
  ];
  return (
    <div className={`space-y-5 ${selected.size ? "max-sm:pb-36" : ""}`}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-[var(--green)]">
            Inventory
          </p>
          <h1 className="mt-1 text-3xl font-extrabold">Products</h1>
          <p className="mt-1 max-w-xl text-sm text-[var(--muted)]">
            Add products, keep stock up to date and choose what shows at the counter.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button className="btn max-sm:!flex-[1_1_0%]" onClick={() => setImportOpen(true)}>
            <FileSpreadsheet size={17} />
            Import
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button className="btn max-sm:!flex-none !px-3" aria-label="More product tools">
                <MoreVertical size={17} />
                <span className="hidden sm:inline">More</span>
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="z-[90] min-w-56 rounded-xl border bg-white p-1.5 shadow-xl"
              >
                <DropdownMenu.Item
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold outline-none hover:bg-[#f3f6f1] focus:bg-[#f3f6f1]"
                  onSelect={() => setImportOpen("MANUAL")}
                >
                  <Plus size={16} />
                  Add many products
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-bold outline-none hover:bg-[#f3f6f1] focus:bg-[#f3f6f1]"
                  onSelect={() => setDuplicatesOpen(true)}
                >
                  <Copy size={16} />
                  Check duplicates
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <button className="btn btn-primary max-sm:!flex-[2_1_0%]" onClick={() => openEditor({})}>
            <Plus size={17} />
            Add product
          </button>
        </div>
      </header>

      <div className="stat-grid grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpiCards.map(([label, value, note, Icon, tone, onPress, pressed], index) => {
          const body = (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--muted)]">{label}</p>
                <p className="mt-2 truncate text-2xl font-extrabold tabular-nums">{value}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{note}</p>
              </div>
              <span className={`consult-kpi-icon ${tone}`}>
                <Icon size={19} />
              </span>
            </div>
          );
          const span = index === kpiCards.length - 1 ? "col-span-2 lg:col-span-1" : "";
          return onPress ? (
            <button
              type="button"
              key={label}
              className={`card product-kpi p-4 text-left ${span}`}
              aria-pressed={pressed}
              title={pressed ? "Show all products" : `Show ${label.toLowerCase()} products`}
              onClick={onPress}
            >
              {body}
            </button>
          ) : (
            <div className={`card p-4 ${span}`} key={label}>
              {body}
            </div>
          );
        })}
      </div>

      <section className="card p-3 sm:p-4">
        <div className="flex gap-2">
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search products</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              size={18}
            />
            <input
              className="field !pl-11 !pr-10"
              type="search"
              value={query}
              onChange={(e) => {
                setPage(1);
                setQuery(e.target.value);
              }}
              placeholder="Name, SKU, barcode or brand"
            />
            {query && (
              <button
                type="button"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel-soft)]"
                onClick={() => {
                  setPage(1);
                  setQuery("");
                }}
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
            aria-controls="product-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {filterCount > 0 && <span className="recent-filter-count">{filterCount}</span>}
          </button>
        </div>
        <CategoryScroller>
          {[{ _id: "ALL", name: "All" }, ...categories.filter((item) => item.active !== false)].map((item) => (
            <button
              type="button"
              className="sales-filter-chip"
              aria-pressed={category === item._id}
              key={item._id}
              onClick={() => {
                setPage(1);
                setCategory(item._id);
              }}
            >
              {item.name}
            </button>
          ))}
        </CategoryScroller>
        <div
          id="product-filters"
          className={`filter-grid mt-3 gap-2 sm:flex sm:flex-wrap ${showFilters ? "grid" : "hidden"}`}
        >
          <MultiSelectFilter
            triggerClassName={filterTrigger}
            openTriggerClassName="border-[var(--green)] ring-2 ring-emerald-100"
            clearLabel="Any stock status"
            label="Stock"
            values={stockFilter}
            options={[
              { value: "IN", label: "In stock" },
              { value: "LOW", label: "Low stock" },
              { value: "OUT", label: "Out of stock" },
              { value: "OPEN", label: "Opened stock" },
            ]}
            onChange={(values) => {
              setPage(1);
              setStockFilter(values);
            }}
          />
          <MultiSelectFilter
            triggerClassName={filterTrigger}
            openTriggerClassName="border-[var(--green)] ring-2 ring-emerald-100"
            clearLabel="Any way of selling"
            label="Sold as"
            values={capability}
            options={[
              { value: "PACKAGE", label: "Full package" },
              { value: "LOOSE", label: "Loose quantity" },
              { value: "MIX", label: "Custom mix" },
            ]}
            onChange={(values) => {
              setPage(1);
              setCapability(values);
            }}
          />
          <MultiSelectFilter
            triggerClassName={filterTrigger}
            openTriggerClassName="border-[var(--green)] ring-2 ring-emerald-100"
            clearLabel="Shown or hidden"
            label="At counter"
            values={visibility}
            options={[
              { value: "VISIBLE", label: "Shown in POS" },
              { value: "HIDDEN", label: "Hidden from POS" },
            ]}
            onChange={(values) => {
              setPage(1);
              setVisibility(values);
            }}
          />
          <MultiSelectFilter
            label="Brand"
            searchable
            clearLabel="All brands"
            values={brands}
            options={brandOptions}
            triggerClassName={filterTrigger}
            openTriggerClassName="border-[var(--green)] ring-2 ring-emerald-100"
            onChange={(values) => {
              setPage(1);
              setBrands(values);
            }}
          />
          <MultiSelectFilter
            triggerClassName={filterTrigger}
            openTriggerClassName="border-[var(--green)] ring-2 ring-emerald-100"
            clearLabel="Any"
            label="More"
            values={more}
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "INACTIVE", label: "Inactive" },
              { value: "EXPIRING", label: "Expiring soon" },
              { value: "EXPIRED", label: "Expired" },
              { value: "MULTI", label: "Multiple batches" },
            ]}
            onChange={(values) => {
              setPage(1);
              setMore(values);
            }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-sm">
          <span className="text-[var(--muted)]">
            {loading
              ? "Loading…"
              : catalogue.pagination.total
                ? `${catalogue.pagination.total} ${catalogue.pagination.total === 1 ? "product" : "products"}${hasFilters ? " found" : ""}`
                : "No products"}
          </span>
          {hasFilters && (
            <button type="button" className="font-bold text-[var(--green)]" onClick={reset}>
              Clear filters
            </button>
          )}
        </div>
      </section>

      {selected.size > 0 && (
        <section className="product-bulkbar" aria-label="Selected products">
          <div className="flex min-w-0 items-baseline gap-2 whitespace-nowrap">
            <b>
              {selected.size} selected
            </b>
            <button
              type="button"
              className="text-sm font-bold text-[var(--green)]"
              onClick={toggleAllFiltered}
              disabled={bulkBusy}
            >
              {allFilteredSelected ? "Unselect all" : `Select all ${catalogue.pagination.total}`}
            </button>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              className="btn !min-h-9"
              onClick={() => setBulkUpdateOpen(true)}
              disabled={bulkBusy}
            >
              <Edit3 size={15} /> Update
            </button>
            <button
              className="btn !min-h-9 !border-red-200 !text-red-700"
              onClick={bulkDelete}
              disabled={bulkBusy}
            >
              {bulkBusy ? (
                <LoadingShimmer className="loading-shimmer-icon" size={15} />
              ) : (
                <Trash2 size={15} />
              )}
              {bulkBusy ? "Deleting…" : "Delete"}
            </button>
            <button
              className="btn !min-h-9 !px-2.5"
              onClick={() => setSelected(new Set())}
              disabled={bulkBusy}
              aria-label="Clear selection"
            >
              <X size={16} />
            </button>
          </div>
        </section>
      )}

      {loading ? (
        <div className="card space-y-3 p-5">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              className="h-14 loading-shimmer rounded-xl bg-[#edf1ec]"
              key={index}
            />
          ))}
        </div>
      ) : filtered.length ? (
        <>
          <div className="products-table-scroll card table-wrap hidden md:block">
            <table className="recent-table" data-keep-table>
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--green)]"
                      checked={allPageSelected}
                      aria-label="Select all products on this page"
                      onChange={toggleCurrentPage}
                    />
                  </th>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Stock</th>
                  <th className="!text-right">Price</th>
                  <th>Sold as</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((product) => (
                  <ProductRow
                    key={product._id}
                    product={product}
                    selected={selected.has(String(product._id))}
                    onSelect={() => toggleProduct(product._id)}
                    onOpen={() => openDrawer(product._id)}
                    actions={actions(product)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-2.5 md:hidden">
            {paginated.map((product) => (
              <ProductRow
                mobile
                key={product._id}
                product={product}
                selected={selected.has(String(product._id))}
                onSelect={() => toggleProduct(product._id)}
                onOpen={() => openDrawer(product._id)}
                actions={actions(product)}
              />
            ))}
          </div>
          {totalPages > 1 && (
            <nav
              className="flex items-center justify-between gap-3"
              aria-label="Product pagination"
            >
              <button
                type="button"
                className="btn !min-h-9"
                disabled={currentPage === 1}
                onClick={() => goPage(currentPage - 1)}
              >
                <ChevronLeft size={16} /> Previous
              </button>
              <span className="text-sm text-[var(--muted)]">
                Page <b className="text-[var(--ink)]">{currentPage}</b> of {totalPages}
              </span>
              <button
                type="button"
                className="btn !min-h-9"
                disabled={currentPage === totalPages}
                onClick={() => goPage(currentPage + 1)}
              >
                Next <ChevronRight size={16} />
              </button>
            </nav>
          )}
        </>
      ) : (
        <div className="card grid min-h-72 place-items-center p-8 text-center">
          <div className="grid justify-items-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green)]">
              {hasFilters ? <Search /> : <Package />}
            </span>
            <h2 className="mt-4 text-lg font-extrabold">
              {hasFilters || catalogue.metrics.total ? "No products match" : "No products yet"}
            </h2>
            <p className="mt-1 max-w-sm text-sm text-[var(--muted)]">
              {hasFilters || catalogue.metrics.total
                ? "Try another name or barcode, or clear the filters."
                : "Add your first product, or import your list from a CSV file."}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              {hasFilters || catalogue.metrics.total ? (
                <button className="btn" onClick={reset}>
                  Clear filters
                </button>
              ) : (
                <>
                  <button className="btn" onClick={() => setImportOpen(true)}>
                    <FileSpreadsheet size={16} />
                    Import CSV
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={() => openEditor({})}
                  >
                    <Plus size={16} />
                    Add product
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {duplicatesOpen && <DuplicateProducts onClose={() => setDuplicatesOpen(false)} onMerged={() => { setDrawer(null); setSelected(new Set()); load(); }} />}
      {editor && (
        <ProductEditor
          product={Object.keys(editor).length ? editor : null}
          mode={editorMode}
          products={productChoices.length ? productChoices : products}
          categories={categories}
          suppliers={suppliers}
          settings={settings}
          onStockSaved={() => load()}
          onCategory={(item) => {
            setCategories((current) => [...current.filter((entry) => entry._id !== item._id), item].sort((a, b) => a.name.localeCompare(b.name)));
            load();
          }}
          onClose={() => {
            setEditor(null);
            setEditorMode(null);
          }}
          onSaved={() => {
            setEditor(null);
            setEditorMode(null);
            load();
          }}
        />
      )}
      {drawer && (
        <ProductDrawer
          productId={drawer.productId}
          initialSection={drawer.initialSection}
          onClose={() => setDrawer(null)}
          onEdit={(product) => {
            setDrawer(null);
            openEditor(product);
          }}
          onAdjust={(product) => {
            setDrawer(null);
            setAdjustment(product);
          }}
        />
      )}
      {adjustment && (
        <AdjustmentModal
          product={adjustment}
          onClose={() => setAdjustment(null)}
          onSaved={() => {
            setAdjustment(null);
            load();
          }}
        />
      )}
      {importOpen && (
        <ImportWizard
          manualEntry={importOpen === "MANUAL"}
          categories={categories}
          onClose={() => setImportOpen(false)}
          onImported={() => load()}
        />
      )}
      {bulkUpdateOpen && (
        <BulkUpdateModal
          categories={categories}
          products={productChoices.length ? productChoices : products}
          count={selected.size}
          onClose={() => setBulkUpdateOpen(false)}
          onApply={applyBulkUpdate}
        />
      )}
    </div>
  );
}
