"use client";
import LoadingShimmer from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { serializedFilterEntries } from "@/lib/filter-utils";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import { useConfirm } from "@/components/ConfirmDialog";
import ModalSheet from "@/components/ModalSheet";
import {
  AlertTriangle,
  ArrowDownToLine,
  BarChart3,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Copy,
  Ellipsis,
  Eye,
  FolderCog,
  IndianRupee,
  Landmark,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";

const inputDate = (value) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const TODAY = inputDate(new Date());
const emptyForm = () => ({
  categoryId: "",
  staffId: "",
  title: "",
  description: "",
  amount: "",
  expenseDate: TODAY,
  paymentMethod: "CASH",
  paymentReference: "",
  paidTo: "",
  notes: "",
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
async function api(url, options) {
  const response = await resourceFetch(url, options);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "Something went wrong");
  return json.data;
}

function Badge({ value }) {
  const tones = {
    MANUAL: "bg-emerald-50 text-emerald-700",
    PURCHASE: "bg-indigo-50 text-indigo-700",
    EXTERNAL_PURCHASE: "bg-amber-50 text-amber-700",
    ACTIVE: "bg-emerald-50 text-emerald-700",
    VOID: "bg-slate-100 text-slate-600",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-extrabold ${tones[value] || "bg-slate-100 text-slate-600"}`}
    >
      {value === "EXTERNAL_PURCHASE" ? "External Purchase" : String(value || "—").charAt(0) +
        String(value || "—")
          .slice(1)
          .toLowerCase()}
    </span>
  );
}

function ActionMenu({ row, onView, onEdit, onDuplicate, onVoid }) {
  const router = useRouter();
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState({ top: 0, right: 0 });
  const button = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    document.addEventListener("mousedown", close);
    return () => {
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
      document.removeEventListener("mousedown", close);
    };
  }, [open]);
  function toggle(event) {
    event.stopPropagation();
    if (!open) {
      const box = button.current.getBoundingClientRect();
      setPosition({
        top: box.bottom + 6,
        right: window.innerWidth - box.right,
      });
    }
    setOpen(!open);
  }
  const item = (label, Icon, action, danger = false) => (
    <button
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold hover:bg-slate-50 ${danger ? "text-[var(--red)]" : ""}`}
      onClick={(event) => {
        event.stopPropagation();
        setOpen(false);
        action();
      }}
    >
      <Icon size={15} />
      {label}
    </button>
  );
  return (
    <>
      <button
        ref={button}
        className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"
        onClick={toggle}
        aria-label={`Actions for ${row.expenseNumber || row.title}`}
      >
        <Ellipsis size={18} />
      </button>
      {open &&
        createPortal(
          <div
            style={position}
            className="fixed z-[90] w-56 overflow-hidden rounded-xl border border-[var(--line)] bg-white py-1 shadow-xl"
            onMouseDown={(event) => event.stopPropagation()}
          >
            {item("View details", Eye, onView)}
            {row.source === "PURCHASE" ? (
              item("View purchase", ShoppingBag, () =>
                router.push(
                  `/purchases?search=${encodeURIComponent(row.purchase?.purchaseNumber || "")}`,
                ),
              )
            ) : row.source === "EXTERNAL_PURCHASE" ? (
              item("View sale", ShoppingBag, () => router.push(`/sales/${row.referenceId}`))
            ) : (
              <>
                {item("Edit expense", Pencil, onEdit)}
                {item("Duplicate expense", Copy, onDuplicate)}
                {row.status !== "VOID" && (
                  <>
                    <div className="my-1 border-t border-[var(--line)]" />
                    {item("Void expense", RotateCcw, onVoid, true)}
                  </>
                )}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

// Everyday running costs for a small Ayurvedic shop, offered as one-tap names.
const CATEGORY_SUGGESTIONS = [
  ["Rent", "Monthly shop or godown rent"],
  ["Electricity", "KSEB and other power bills"],
  ["Salary", "Staff wages and advances"],
  ["Water", "Water bill or drinking-water cans"],
  ["Internet & phone", "Broadband, mobile recharge, landline"],
  ["Transport", "Auto, delivery and courier charges"],
  ["Packing material", "Covers, bottles, labels and boxes"],
  ["Cleaning", "Cleaning supplies and housekeeping"],
  ["Repairs & maintenance", "Fixing equipment, furniture or the shop"],
  ["Stationery & printing", "Bill rolls, paper, pens and printing"],
  ["Tea & snacks", "Refreshments for staff and visitors"],
  ["Licence & fees", "Drug licence, trade licence, renewals"],
  ["Bank charges", "Bank, UPI and card machine fees"],
  ["Marketing", "Notices, banners and advertisements"],
  ["Software & subscriptions", "POS, accounting and other apps"],
];

function CategoryForm({ category, existing = [], onClose, onSaved }) {
  const [saving, setSaving] = useState(false),
    [name, setName] = useState(category?.name || ""),
    [description, setDescription] = useState(category?.description || "");
  const taken = new Set(
      existing.map((entry) => String(entry.name || "").trim().toLowerCase()),
    ),
    suggestions = category
      ? []
      : CATEGORY_SUGGESTIONS.filter(([label]) => !taken.has(label.toLowerCase()));
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await api(
        category
          ? `/api/expense-categories/${category._id}`
          : "/api/expense-categories",
        {
          method: category ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            Object.fromEntries(new FormData(event.currentTarget)),
          ),
        },
      );
      toast.success(
        category ? "Expense category updated." : "Expense category created.",
      );
      onSaved(result);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalSheet
      as="form"
      size="sm"
      z={110}
      busy={saving}
      title={category ? "Edit category" : "New category"}
      description="Group similar costs so reports add them up together."
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? (
              <LoadingShimmer className="loading-shimmer-icon" size={16} />
            ) : (
              <Check size={16} />
            )}
            {category ? "Save changes" : "Add category"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="label">Name *</span>
          <input
            className="field"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="For example: Electricity"
            autoFocus
            required
          />
        </label>
        {suggestions.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold text-[var(--muted)]">
              Common categories. Tap one to use it.
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested names">
              {suggestions.map(([label, hint]) => (
                <button
                  type="button"
                  className="perm-chip"
                  aria-pressed={name.trim().toLowerCase() === label.toLowerCase()}
                  title={hint}
                  key={label}
                  onClick={() => {
                    const previous = CATEGORY_SUGGESTIONS.find(
                      ([entry]) => entry === name,
                    );
                    setName(label);
                    if (!description.trim() || description === previous?.[1])
                      setDescription(hint);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="block">
          <span className="label">Description</span>
          <textarea
            className="field min-h-20"
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional: what goes in this category"
          />
        </label>
      </div>
    </ModalSheet>
  );
}

function CategoriesManager({ categories, setCategories, onClose }) {
  const confirmAction = useConfirm();
  const [editing, setEditing] = useState(null),
    [showForm, setShowForm] = useState(false),
    [saving, setSaving] = useState(false);
  async function refresh() {
    try {
      setCategories(await api("/api/expense-categories?includeInactive=true"));
    } catch (error) {
      toast.error(error.message);
    }
  }
  async function toggle(category) {
    setSaving(true);
    try {
      await api(`/api/expense-categories/${category._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: category.name,
          description: category.description,
          active: !category.active,
        }),
      });
      toast.success(
        category.active ? "Category deactivated." : "Category activated.",
      );
      await refresh();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  async function remove(category) {
    if (
      !(await confirmAction({
        title: `Delete ${category.name}?`,
        description: "This action cannot be undone.",
        confirmText: "Delete",
        cancelText: "Cancel",
        variant: "danger",
      }))
    )
      return;
    try {
      await api(`/api/expense-categories/${category._id}`, {
        method: "DELETE",
      });
      toast.success("Category deleted.");
      await refresh();
    } catch (error) {
      toast.error(error.message);
    }
  }
  const manual = categories.filter((category) => category.type !== "SYSTEM"),
    system = categories.filter((category) => category.type === "SYSTEM");
  function row(category) {
    const locked = category.type === "SYSTEM";
    return (
      <article
        className={`expense-cat ${!category.active ? "is-inactive" : ""}`}
        key={category._id}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="truncate">{category.name}</strong>
            {!category.active && (
              <span className="recent-badge is-red">Inactive</span>
            )}
            {locked && <span className="recent-badge">Built-in</span>}
          </div>
          {category.description && (
            <p className="mt-0.5 truncate text-sm text-[var(--muted)]">
              {category.description}
            </p>
          )}
          <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
            {category.expenseCount}{" "}
            {category.expenseCount === 1 ? "expense" : "expenses"} ·{" "}
            {money(category.totalAmount)}
          </p>
        </div>
        {!locked && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              role="switch"
              aria-checked={category.active}
              aria-label={`${category.name} in use`}
              title={category.active ? "In use — tap to hide" : "Hidden — tap to use again"}
              className="doctor-switch"
              disabled={saving}
              onClick={() => toggle(category)}
            >
              <span />
            </button>
            <button
              type="button"
              className="recent-icon-btn"
              onClick={() => {
                setEditing(category);
                setShowForm(true);
              }}
              aria-label={`Edit ${category.name}`}
            >
              <Pencil size={15} />
            </button>
            {category.expenseCount === 0 && (
              <button
                type="button"
                className="recent-icon-btn !text-[var(--red)]"
                onClick={() => remove(category)}
                aria-label={`Delete ${category.name}`}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        )}
      </article>
    );
  }
  return (
    <>
      <ModalSheet
        variant="drawer"
        size="md"
        z={80}
        title="Expense categories"
        description="Turn a category off to hide it from new expenses."
        onClose={onClose}
        footer={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
          >
            <Plus size={17} />
            New category
          </button>
        }
      >
        <div className="space-y-2">{manual.map(row)}</div>
        {!manual.length && (
          <p className="rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-sm text-[var(--muted)]">
            No categories yet. Add one for costs like rent or electricity.
          </p>
        )}
        {system.length > 0 && (
          <>
            <h3 className="mb-2 mt-6 text-[13px] font-bold text-[var(--muted)]">
              Built in (used by purchases)
            </h3>
            <div className="space-y-2">{system.map(row)}</div>
          </>
        )}
      </ModalSheet>
      {showForm && (
        <CategoryForm
          category={editing}
          existing={categories}
          onClose={() => setShowForm(false)}
          onSaved={async () => {
            setShowForm(false);
            await refresh();
          }}
        />
      )}
    </>
  );
}

function ExpenseForm({
  initial,
  categories,
  setCategories,
  staff,
  paymentMethods,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(initial || emptyForm()),
    [saving, setSaving] = useState(false),
    [categoryForm, setCategoryForm] = useState(false);
  const selected = categories.find(
      (category) => String(category._id) === String(form.categoryId),
    ),
    salarySelected = selected?.name?.toLowerCase() === "salary";
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const result = await api(
        initial?._id ? `/api/expenses/${initial._id}` : "/api/expenses",
        {
          method: initial?._id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      toast.success(
        initial?._id
          ? "Expense updated successfully."
          : "Expense saved successfully.",
      );
      onSaved(result);
    } catch (error) {
      toast.error(error.message || "Unable to save expense.");
    } finally {
      setSaving(false);
    }
  }
  const activeCategories = categories.filter(
    (category) => category.active && category.type === "MANUAL",
  );
  return (
    <>
      <ModalSheet
        as="form"
        size="md"
        z={70}
        busy={saving}
        title={initial?._id ? "Edit expense" : "Add expense"}
        description="Money paid out for running the shop."
        onClose={onClose}
        onSubmit={save}
        footer={
          <>
            <span className="msheet-foot-note">
              <b className="text-base font-extrabold tabular-nums text-[var(--ink)]">
                {money(form.amount)}
              </b>
              {selected ? ` · ${selected.name}` : ""}
            </span>
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" disabled={saving}>
              {saving ? (
                <LoadingShimmer className="loading-shimmer-icon" size={17} />
              ) : (
                <Check size={17} />
              )}
              {saving ? "Saving…" : initial?._id ? "Save changes" : "Add expense"}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 sm:col-span-1">
            <span className="label">Amount *</span>
            <span className="relative block">
              <IndianRupee
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                size={18}
              />
              <input
                className="field expense-amount !pl-10"
                type="number"
                inputMode="decimal"
                min=".01"
                step=".01"
                placeholder="0"
                autoFocus
                value={form.amount}
                onChange={(event) =>
                  setForm({ ...form, amount: event.target.value })
                }
                required
              />
            </span>
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="label">Date *</span>
            <input
              className="field"
              type="date"
              max={TODAY}
              value={form.expenseDate}
              onChange={(event) =>
                setForm({ ...form, expenseDate: event.target.value })
              }
              required
            />
          </label>
          <div className="col-span-2">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="label !mb-0">Category *</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-sm font-bold text-[var(--green)] hover:underline"
                onClick={() => setCategoryForm(true)}
              >
                <Plus size={15} />
                New category
              </button>
            </div>
            <select
              className="field"
              aria-label="Category"
              value={form.categoryId}
              onChange={(event) => {
                const categoryId = event.target.value,
                  category = categories.find(
                    (entry) => String(entry._id) === categoryId,
                  );
                setForm({
                  ...form,
                  categoryId,
                  staffId:
                    category?.name?.toLowerCase() === "salary"
                      ? form.staffId
                      : "",
                });
              }}
              required
            >
              <option value="">Choose a category</option>
              {activeCategories.map((category) => (
                <option key={category._id} value={category._id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          {salarySelected && (
            <label className="col-span-2">
              <span className="label">Employee *</span>
              <select
                className="field"
                value={form.staffId || ""}
                onChange={(event) =>
                  setForm({ ...form, staffId: event.target.value })
                }
                required
              >
                <option value="">Choose who was paid</option>
                {staff.map((employee) => (
                  <option key={employee._id} value={employee._id}>
                    {employee.name} · {employee.role}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="col-span-2">
            <span className="label">What was it for? *</span>
            <input
              className="field"
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
              placeholder="For example: December electricity bill"
              required
            />
          </label>
        </div>
        <div className="mt-5">
          <span className="label">Paid by</span>
          <div
            className={`sales-mode-switch expense-methods ${paymentMethods.length >= 4 ? "is-4" : paymentMethods.length === 3 ? "is-3" : ""}`}
            role="group"
            aria-label="Payment method"
          >
            {paymentMethods.map((method) => (
              <button
                type="button"
                aria-pressed={form.paymentMethod === method}
                onClick={() =>
                  setForm({
                    ...form,
                    paymentMethod: method,
                    paymentReference:
                      method === "CASH" ? "" : form.paymentReference,
                  })
                }
                key={method}
              >
                {method === "BANK"
                    ? "Bank"
                    : method === "UPI"
                      ? "UPI"
                      : method.charAt(0) + method.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          {form.paymentMethod !== "CASH" && (
            <label className="mt-3 block">
              <span className="label">
                {form.paymentMethod === "UPI"
                  ? "UPI reference"
                  : "Payment reference"}
              </span>
              <input
                className="field"
                value={form.paymentReference}
                placeholder="Optional"
                onChange={(event) =>
                  setForm({ ...form, paymentReference: event.target.value })
                }
              />
            </label>
          )}
        </div>
        <details
          className="msheet-more mt-5"
          open={Boolean(form.paidTo || form.description || form.notes)}
        >
          <summary>More details (optional)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Paid to</span>
              <input
                className="field"
                value={form.paidTo}
                onChange={(event) =>
                  setForm({ ...form, paidTo: event.target.value })
                }
                placeholder="Shop, person or company"
              />
            </label>
            <label>
              <span className="label">Notes</span>
              <input
                className="field"
                value={form.notes}
                onChange={(event) =>
                  setForm({ ...form, notes: event.target.value })
                }
                placeholder="Bill number, month…"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="label">Description</span>
              <textarea
                className="field min-h-20"
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
                placeholder="Anything else worth remembering"
              />
            </label>
          </div>
        </details>
      </ModalSheet>
      {categoryForm && (
        <CategoryForm
          existing={categories}
          onClose={() => setCategoryForm(false)}
          onSaved={(category) => {
            setCategories((current) => [...current, category]);
            setForm((current) => ({ ...current, categoryId: category._id }));
            setCategoryForm(false);
          }}
        />
      )}
    </>
  );
}

function ExpenseDrawer({ expense, onClose, onEdit, onDuplicate, onVoid }) {
  const router = useRouter(),
    purchase = expense.purchase;
  const isPurchase = expense.source === "PURCHASE",
    isVoid = expense.status === "VOID",
    canChange = !isPurchase && !isVoid;
  return (
    <ModalSheet
      variant="drawer"
      size="md"
      z={60}
      onClose={onClose}
      title={expense.title || expense.description || "Expense"}
      description={
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <Badge value={expense.source} />
          <Badge value={expense.status || "ACTIVE"} />
          <span>{expense.expenseNumber || "Legacy expense"}</span>
        </span>
      }
      headerExtra={
        canChange && (
          <button
            type="button"
            className="checkout-close"
            onClick={() => onDuplicate(expense)}
            aria-label="Duplicate expense"
            title="Duplicate"
          >
            <Copy size={17} />
          </button>
        )
      }
      footer={
        isPurchase ? (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => router.push("/accounts")}
            >
              <Landmark size={16} />
              Accounts
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                router.push(
                  `/purchases?search=${encodeURIComponent(purchase?.purchaseNumber || "")}`,
                )
              }
            >
              View purchase
            </button>
          </>
        ) : canChange ? (
          <>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => onVoid(expense)}
            >
              <RotateCcw size={16} />
              Void
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onEdit(expense)}
            >
              <Pencil size={16} />
              Edit
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn"
            onClick={() => router.push("/accounts")}
          >
            <Landmark size={16} />
            View in Accounts
          </button>
        )
      }
    >
      <div className={`expense-hero ${isVoid ? "is-void" : ""}`}>
        <p className="text-3xl font-extrabold tabular-nums">
          {money(expense.accountAmount)}
        </p>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {date(expense.expenseDate, true)}
          {!isPurchase && ` · ${expense.category}`}
        </p>
        {isVoid && (
          <p className="mt-3 text-sm font-semibold text-[var(--red)]">
            Voided {date(expense.voidedAt, true)}
            {expense.voidReason ? ` — ${expense.voidReason}` : ""}
          </p>
        )}
      </div>
      {isPurchase ? (
        <>
          <dl className="purchase-facts mt-5">
            <div>
              <dt>Purchase</dt>
              <dd>{purchase?.purchaseNumber || "—"}</dd>
            </div>
            <div>
              <dt>Supplier</dt>
              <dd>{purchase?.supplierSnapshot?.name || "—"}</dd>
            </div>
            <div>
              <dt>Supplier invoice</dt>
              <dd>{purchase?.supplierInvoiceNumber || "—"}</dd>
            </div>
            <div>
              <dt>Purchase date</dt>
              <dd>{date(purchase?.purchasedAt)}</dd>
            </div>
            <div>
              <dt>Purchase total</dt>
              <dd>{money(expense.amount)}</dd>
            </div>
            <div>
              <dt>Paid</dt>
              <dd>{money(expense.paidAmount ?? expense.amount)}</dd>
            </div>
            <div>
              <dt>Balance due</dt>
              <dd className="text-amber-700">{money(expense.balanceDue)}</dd>
            </div>
            <div>
              <dt>Payment</dt>
              <dd>{purchase?.paymentStatus || expense.paymentMethod}</dd>
            </div>
          </dl>
          <p className="mt-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-800">
            This expense comes from a purchase. Change or cancel it from the
            purchase.
          </p>
        </>
      ) : (
        <dl className="purchase-facts mt-5">
          <div>
            <dt>Paid by</dt>
            <dd>
              {expense.paymentMethod}
              {expense.paymentReference && (
                <span className="block text-xs font-normal text-[var(--muted)]">
                  Ref {expense.paymentReference}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>Paid to</dt>
            <dd>{expense.paidTo || "—"}</dd>
          </div>
          {expense.source === "EXTERNAL_PURCHASE" && (
            <div className="col-span-2">
              <dt>External purchase</dt>
              <dd>
                Paid {money(expense.paidAmount || 0)} · Pending{" "}
                {money(expense.balanceDue || 0)}
                <Link
                  className="ml-2 text-[var(--green)] hover:underline"
                  href={`/sales/${expense.referenceId}`}
                >
                  View sale
                </Link>
              </dd>
            </div>
          )}
          {(expense.staffId || expense.staffSnapshot) && (
            <div className="col-span-2">
              <dt>Employee</dt>
              <dd>
                {expense.staffId?.name || expense.staffSnapshot?.name}
                <span className="block text-xs font-normal text-[var(--muted)]">
                  {expense.staffId?.email || expense.staffSnapshot?.email || ""}
                </span>
              </dd>
            </div>
          )}
          {expense.description && (
            <div className="col-span-2">
              <dt>Description</dt>
              <dd className="!font-normal">{expense.description}</dd>
            </div>
          )}
          {expense.notes && (
            <div className="col-span-2">
              <dt>Notes</dt>
              <dd className="!font-normal">{expense.notes}</dd>
            </div>
          )}
        </dl>
      )}
      <h3 className="mb-2 mt-6 text-[13px] font-bold text-[var(--muted)]">
        History
      </h3>
      <ol className="cust-timeline">
        <li>
          <b className="block">Recorded</b>
          <span className="block text-sm text-[var(--muted)]">
            {date(expense.createdAt, true)} ·{" "}
            {expense.actorId?.name || expense.creatorSnapshot?.name || "System"}
          </span>
        </li>
        {expense.editedBy && (
          <li>
            <b className="block">Edited</b>
            <span className="block text-sm text-[var(--muted)]">
              {date(expense.updatedAt, true)} · {expense.editedBy.name}
            </span>
          </li>
        )}
        {isVoid && (
          <li>
            <b className="block">Voided</b>
            <span className="block text-sm text-[var(--muted)]">
              {date(expense.voidedAt, true)}
            </span>
          </li>
        )}
      </ol>
      <p className="mt-5 flex items-start gap-2 rounded-xl border border-[var(--line)] p-3 text-sm text-[var(--muted)]">
        <Landmark size={16} className="mt-0.5 shrink-0 text-[var(--green)]" />
        {isVoid
          ? "Not counted in Accounts totals because it was voided."
          : `Shown in Accounts as ${money(expense.accountAmount)} paid out by ${expense.paymentMethod}.`}
      </p>
    </ModalSheet>
  );
}

function VoidModal({ expense, onClose, onVoided }) {
  const [reason, setReason] = useState(""),
    [saving, setSaving] = useState(false);
  async function submit() {
    setSaving(true);
    try {
      const result = await api(`/api/expenses/${expense._id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      toast.success("Expense voided successfully.");
      onVoided(result);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalSheet
      size="sm"
      z={100}
      busy={saving}
      title="Void this expense?"
      description={`${expense.title} · ${money(expense.accountAmount || expense.amount)}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Keep expense
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={saving || !reason.trim()}
            onClick={submit}
          >
            {saving ? "Voiding…" : "Void expense"}
          </button>
        </>
      }
    >
      <div className="mb-4 flex gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <p>
          It stays in the history but is no longer counted in Accounts totals.
        </p>
      </div>
      <label className="block">
        <span className="label">Reason *</span>
        <textarea
          className="field min-h-24"
          autoFocus
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="For example: entered twice"
          required
        />
      </label>
    </ModalSheet>
  );
}

export default function ExpensesWorkspace() {
  const router = useRouter();
  const [data, setData] = useState(null),
    [categories, setCategories] = useState([]),
    [staff, setStaff] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [debouncedSearch, setDebouncedSearch] = useState(""),
    [quick, setQuick] = useState("all"),
    [filters, setFilters] = useState({
      category: [],
      paymentMethod: [],
      staff: [],
      source: "",
      status: [],
      dateFrom: "",
      dateTo: "",
      sort: "date",
      order: "desc",
    }),
    [page, setPage] = useState(1),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [detailLoading, setDetailLoading] = useState(false),
    [manageCategories, setManageCategories] = useState(false),
    [voidTarget, setVoidTarget] = useState(null),
    [showFilters, setShowFilters] = useState(false);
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
    api(`/api/expenses?${params}`)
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
    Promise.all([
      api("/api/expense-categories?includeInactive=true"),
      api("/api/staff/options"),
    ])
      .then(([categoryRows, staffRows]) => {
        setCategories(categoryRows);
        setStaff(staffRows);
      })
      .catch((failure) => toast.error(failure.message));
  }, []);
  function reload() {
    setFilters((current) => ({ ...current }));
  }
  async function openDetail(row) {
    setDetailLoading(true);
    try {
      setDetail(await api(`/api/expenses/${row._id}`));
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setDetailLoading(false);
    }
  }
  const filterCount =
    filters.category.length +
    filters.paymentMethod.length +
    filters.staff.length +
    filters.status.length +
    (filters.source ? 1 : 0) +
    (quick === "custom" && (filters.dateFrom || filters.dateTo) ? 1 : 0);
  function range(type) {
    const now = new Date(),
      from = new Date(now),
      to = new Date(now);
    if (type === "week") from.setDate(now.getDate() - 6);
    else if (type === "month") from.setDate(1);
    setQuick(type);
    setPage(1);
    setFilters((current) => ({
      ...current,
      dateFrom: type === "all" ? "" : inputDate(from),
      dateTo: type === "all" ? "" : inputDate(to),
    }));
  }
  function edit(row) {
    if (row.source !== "MANUAL") return;
    setDetail(null);
    setForm({
      ...emptyForm(),
      ...row,
      categoryId: row.categoryId?._id || row.categoryId || "",
      staffId: row.staffId?._id || row.staffId || "",
      expenseDate: row.expenseDate?.slice(0, 10) || TODAY,
    });
  }
  function duplicate(row) {
    setDetail(null);
    setForm({
      ...emptyForm(),
      categoryId: row.categoryId?._id || row.categoryId || "",
      staffId: row.staffId?._id || row.staffId || "",
      title: `${row.title || row.description} (copy)`,
      description: row.description || "",
      amount: row.amount,
      paymentMethod: row.paymentMethod,
      paymentReference: "",
      paidTo: row.paidTo || "",
      notes: row.notes || "",
    });
  }
  async function exportCsv() {
    try {
      const params = new URLSearchParams({
        search: debouncedSearch,
        page: "1",
        limit: "1000",
        ...Object.fromEntries(serializedFilterEntries(filters)),
      });
      const result = await api(`/api/expenses?${params}`);
      const headers = [
        "Expense Number",
        "Date",
        "Title",
        "Category",
        "Description",
        "Staff",
        "Source",
        "Payment Method",
        "Reference",
        "Amount",
        "Status",
        "Purchase Number",
      ];
      const cell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
      const csv = [
        headers,
        ...result.rows.map((row) => [
          row.expenseNumber,
          row.expenseDate,
          row.title || row.description,
          row.category,
          row.description,
          row.staffId?.name ||
            row.staffSnapshot?.name ||
            row.actorId?.name ||
            row.creatorSnapshot?.name,
          row.source,
          row.paymentMethod,
          row.paymentReference,
          row.accountAmount,
          row.status || "ACTIVE",
          row.purchase?.purchaseNumber,
        ]),
      ]
        .map((line) => line.map(cell).join(","))
        .join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" }),
        url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `expenses-${TODAY}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Expenses exported.");
    } catch (failure) {
      toast.error(failure.message);
    }
  }
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const rows = data?.rows || [],
    kpis = data?.kpis || {},
    monthLabel = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "numeric",
    }).format(new Date());
  const maxCategory = Math.max(
    1,
    ...(data?.categoryBreakdown || []).map((entry) => Number(entry.value)),
  );
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight">Expenses</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Shop running costs and supplier payments in one place.
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <button className="btn max-sm:!flex-[1_1_0%]" onClick={exportCsv}>
            <ArrowDownToLine size={17} />
            Export
          </button>
          <button
            className="btn max-sm:!flex-[1_1_0%]"
            onClick={() => setManageCategories(true)}
          >
            <FolderCog size={17} />
            Categories
          </button>
          <button
            className="btn btn-primary max-sm:!flex-[1_1_100%]"
            onClick={() => setForm(emptyForm())}
          >
            <Plus size={18} />
            Add expense
          </button>
        </div>
      </header>
      <div className="stat-grid mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Today's expenses",
            value: kpis.today,
            note: `${kpis.todayCount || 0} transactions · Today`,
            icon: CalendarDays,
          },
          {
            label: "This month",
            value: kpis.month,
            note: `${kpis.monthCount || 0} transactions · ${monthLabel}`,
            icon: CircleDollarSign,
          },
          {
            label: "Manual expenses",
            value: kpis.manual,
            note: `Operating costs · ${monthLabel}`,
            icon: ReceiptText,
          },
          {
            label: "Purchase expenses",
            value: kpis.purchase,
            note: `Paid supplier costs · ${monthLabel}`,
            icon: ShoppingBag,
          },
        ].map(({ label, value, note, icon: Icon }) => (
          <div className="card p-4" key={label}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--muted)]">
                  {label}
                </p>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">
                  {loading ? "—" : money(value)}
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
      {data?.categoryBreakdown?.length > 0 && (
        <section className="card mb-5 p-5">
          <div className="flex items-center gap-2">
            <BarChart3 size={18} className="text-[var(--green)]" />
            <h2 className="font-extrabold">Expenses by category</h2>
            <span className="ml-auto text-xs font-bold text-[var(--muted)]">
              {monthLabel}
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.categoryBreakdown.map((entry) => (
              <div key={entry.name}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-bold">{entry.name}</span>
                  <span>{money(entry.value)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[var(--green)]"
                    style={{
                      width: `${Math.max(4, (entry.value / maxCategory) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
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
              aria-label="Search expenses"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search expenses…"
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
            aria-controls="expense-filters"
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
          id="expense-filters"
          className={`filter-grid mt-3 gap-2 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${showFilters ? "grid" : "hidden"}`}
        >
          <div
            className="sales-mode-switch is-4 sm:col-span-2"
            role="group"
            aria-label="Expense source"
          >
            {[
              ["", "All sources"],
              ["MANUAL", "Manual"],
              ["PURCHASE", "Purchase"],
              ["EXTERNAL_PURCHASE", "External"],
            ].map(([value, label]) => (
              <button
                type="button"
                aria-pressed={filters.source === value}
                key={label}
                onClick={() => {
                  setPage(1);
                  setFilters({ ...filters, source: value });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <MultiSelectFilter
            label="Categories"
            placeholder="All categories"
            clearLabel="All categories"
            values={filters.category}
            options={categories.map((category) => ({
              value: category.name,
              label: category.name,
            }))}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, category: values });
            }}
          />
          <MultiSelectFilter
            label="Payments"
            placeholder="All payments"
            clearLabel="All payments"
            values={filters.paymentMethod}
            options={(
              data?.paymentMethods || ["CASH", "UPI", "CARD", "BANK"]
            ).map((method) => ({ value: method, label: method }))}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, paymentMethod: values });
            }}
          />
          <MultiSelectFilter
            label="Staff"
            placeholder="All staff"
            clearLabel="All staff"
            values={filters.staff}
            options={staff.map((user) => ({
              value: user._id,
              label: user.name,
            }))}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, staff: values });
            }}
          />
          <MultiSelectFilter
            label="Statuses"
            placeholder="All statuses"
            clearLabel="All statuses"
            values={filters.status}
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "VOID", label: "Void" },
            ]}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, status: values });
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
            aria-label="Sort expenses"
            value={`${filters.sort}:${filters.order}`}
            onChange={(event) => {
              const [sort, order] = event.target.value.split(":");
              setFilters({ ...filters, sort, order });
            }}
          >
            <option value="date:desc">Newest first</option>
            <option value="date:asc">Oldest first</option>
            <option value="amount:desc">Highest amount</option>
            <option value="amount:asc">Lowest amount</option>
            <option value="category:asc">Category A–Z</option>
            <option value="source:asc">Source</option>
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
                  category: [],
                  paymentMethod: [],
                  staff: [],
                  source: "",
                  status: [],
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
            <h2 className="mt-3 font-extrabold">Unable to load expenses</h2>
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
                  <th>Date</th>
                  <th>Expense</th>
                  <th>Category</th>
                  <th>Source</th>
                  <th>Staff</th>
                  <th>Payment</th>
                  <th>Amount</th>
                  <th>Status / Link</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    className={`cursor-pointer hover:bg-[#f8faf7] ${row.status === "VOID" ? "opacity-55" : ""}`}
                    key={row._id}
                    onClick={() => openDetail(row)}
                  >
                    <td>{date(row.expenseDate, true)}</td>
                    <td>
                      <strong>
                        {row.title || row.description || "Expense"}
                      </strong>
                      <p className="mt-1 max-w-56 truncate text-xs text-[var(--muted)]">
                        {row.source === "PURCHASE"
                          ? `${row.purchase?.purchaseNumber || row.expenseNumber} · ${row.purchase?.supplierSnapshot?.name || "Supplier"}`
                          : row.description || row.expenseNumber}
                      </p>
                    </td>
                    <td>
                      <strong>{row.category}</strong>
                    </td>
                    <td>
                      <Badge value={row.source} />
                    </td>
                    <td>
                      <strong>
                        {row.staffId?.name ||
                          row.staffSnapshot?.name ||
                          row.actorId?.name ||
                          row.creatorSnapshot?.name ||
                          "System"}
                      </strong>
                    </td>
                    <td>
                      <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-extrabold">
                        {row.paymentMethod}
                      </span>
                      {row.paymentReference && (
                        <p className="mt-1 max-w-24 truncate text-xs text-[var(--muted)]">
                          {row.paymentReference}
                        </p>
                      )}
                    </td>
                    <td>
                      <strong className="text-base">
                        {money(row.accountAmount)}
                      </strong>
                      {["PURCHASE", "EXTERNAL_PURCHASE"].includes(row.source) &&
                        Number(row.balanceDue) > 0 && (
                          <p className="mt-1 text-xs font-bold text-amber-700">
                            {money(row.balanceDue)} due
                          </p>
                        )}
                    </td>
                    <td>
                      {row.status === "VOID" ? (
                        <Badge value="VOID" />
                      ) : row.source === "PURCHASE" ? (
                        <button
                          className="text-xs font-extrabold text-indigo-700"
                          onClick={(event) => {
                            event.stopPropagation();
                            window.location.assign(
                              `/purchases?search=${encodeURIComponent(row.purchase?.purchaseNumber || "")}`,
                            );
                          }}
                        >
                          Linked purchase
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-[var(--muted)]">
                          Recorded
                        </span>
                      )}
                    </td>
                    <td>
                      <ActionMenu
                        row={row}
                        onView={() => openDetail(row)}
                        onEdit={() => edit(row)}
                        onDuplicate={() => duplicate(row)}
                        onVoid={() => setVoidTarget(row)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="space-y-3 lg:hidden">
            {rows.map((row) => (
              <article
                className={`card p-4 ${row.status === "VOID" ? "opacity-55" : ""}`}
                key={row._id}
                onClick={() => openDetail(row)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <strong>{row.title || row.description}</strong>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {row.category} · {row.source}
                    </p>
                  </div>
                  <ActionMenu
                    row={row}
                    onView={() => openDetail(row)}
                    onEdit={() => edit(row)}
                    onDuplicate={() => duplicate(row)}
                    onVoid={() => setVoidTarget(row)}
                  />
                </div>
                <div className="mt-4 flex items-end justify-between">
                  <div className="text-sm text-[var(--muted)]">
                    <p>{date(row.expenseDate)}</p>
                    <p className="mt-1">
                      {row.paymentMethod} ·{" "}
                      {row.staffId?.name ||
                        row.staffSnapshot?.name ||
                        row.actorId?.name ||
                        row.creatorSnapshot?.name ||
                        "System"}
                    </p>
                  </div>
                  <strong className="text-lg">
                    {money(row.accountAmount)}
                  </strong>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-5 flex flex-col items-center justify-between gap-3 text-sm sm:flex-row">
            <p className="text-[var(--muted)]">
              Showing {(data.pagination.page - 1) * data.pagination.limit + 1}–
              {Math.min(
                data.pagination.page * data.pagination.limit,
                data.pagination.total,
              )}{" "}
              of {data.pagination.total} expenses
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
            <ReceiptText className="mx-auto text-[var(--green)]" size={36} />
            <h2 className="mt-4 text-lg font-extrabold">
              {debouncedSearch ||
              filters.category.length ||
              filters.paymentMethod.length ||
              filters.source ||
              filters.status.length
                ? "No expenses found"
                : "No expenses yet"}
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {debouncedSearch ||
              filters.category.length ||
              filters.paymentMethod.length ||
              filters.source ||
              filters.status.length
                ? "Try changing your search or filters."
                : "Manual expenses and linked purchase expenses will appear here."}
            </p>
            <button
              className="btn btn-primary mt-5"
              onClick={() => setForm(emptyForm())}
            >
              <Plus size={17} />
              Add expense
            </button>
          </div>
        </div>
      )}
      {form && (
        <ExpenseForm
          initial={form}
          categories={categories}
          setCategories={setCategories}
          staff={staff}
          paymentMethods={
            data?.paymentMethods || ["CASH", "UPI", "CARD", "BANK"]
          }
          onClose={() => setForm(null)}
          onSaved={(expense) => {
            setForm(null);
            reload();
            openDetail(expense);
          }}
        />
      )}
      {detailLoading && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/35 text-white">
          <LoadingShimmer className="loading-shimmer-icon" />
          <span className="mt-2">Loading expense…</span>
        </div>
      )}
      {detail && (
        <ExpenseDrawer
          expense={detail}
          onClose={() => setDetail(null)}
          onEdit={edit}
          onDuplicate={duplicate}
          onVoid={(expense) => setVoidTarget(expense)}
        />
      )}{" "}
      {manageCategories && (
        <CategoriesManager
          categories={categories}
          setCategories={setCategories}
          onClose={() => setManageCategories(false)}
        />
      )}{" "}
      {voidTarget && (
        <VoidModal
          expense={voidTarget}
          onClose={() => setVoidTarget(null)}
          onVoided={(expense) => {
            setVoidTarget(null);
            setDetail(expense);
            reload();
          }}
        />
      )}
    </>
  );
}
