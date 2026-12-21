"use client";

import { useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertCircle, Check, Minus, Plus, ShoppingBag, X } from "lucide-react";
import { buildExternalPurchase } from "@/lib/external-purchase";
import { multiplyMoney } from "@/lib/money";
import { BASE_UNITS, LOOSE_UNITS, PACKAGE_TYPES } from "@/lib/product-validation";
import { WHOLESALE_UNITS } from "@/lib/wholesale";

const MEASURE_UNITS = new Set(["ml", "l", "litre", "liter", "g", "gm", "mg", "kg"]);
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Every unit the app knows, plus any the loaded products use; deduped case-insensitively.
function unitGroups(products = []) {
  const seen = new Map();
  const add = unit => {
    const value = String(unit || "").trim();
    if (!value || value.toLowerCase() === "other" || seen.has(value.toLowerCase())) return;
    seen.set(value.toLowerCase(), value);
  };
  ["pcs", ...BASE_UNITS, ...PACKAGE_TYPES, ...WHOLESALE_UNITS, ...LOOSE_UNITS].forEach(add);
  products.forEach(product => [product.packageType, product.baseUnit, product.looseUnit].forEach(add));
  const all = [...seen.values()];
  return [
    { label: "Pack & count", units: all.filter(unit => !MEASURE_UNITS.has(unit.toLowerCase())) },
    { label: "Weight & volume", units: all.filter(unit => MEASURE_UNITS.has(unit.toLowerCase())) },
  ].filter(group => group.units.length);
}

export default function ExternalPurchaseModal({ products = [], initial = {}, onClose, onSave }) {
  const editing = Boolean(initial.externalPurchaseId);
  const [form, setForm] = useState({ ...(editing ? initial : {}), name: initial.name || "", productId: initial.productId || null,
    quantity: initial.quantity || 1, packageType: initial.packageType || "pcs",
    unitPrice: initial.unitPrice ?? initial.packageSellingPrice ?? "",
    externalPurchaseNotes: initial.externalPurchaseNotes || "", externalPurchaseId: initial.externalPurchaseId || crypto.randomUUID() });
  const [error, setError] = useState("");
  const [notesOpen, setNotesOpen] = useState(Boolean(initial.externalPurchaseNotes));
  const groups = useMemo(() => unitGroups(products), [products]);
  const field = (key, value) => { setError(""); setForm(current => ({ ...current, [key]: value })); };

  const quantity = Number(form.quantity), price = Number(form.unitPrice);
  const unit = String(form.packageType || "").trim();
  const known = groups.some(group => group.units.some(value => value.toLowerCase() === unit.toLowerCase()));
  const total = quantity > 0 && form.unitPrice !== "" && price >= 0 ? multiplyMoney(quantity, price) : null;
  const dirty = form.name.trim() !== (initial.name || "") || String(form.unitPrice) !== String(initial.unitPrice ?? initial.packageSellingPrice ?? "");

  function step(delta) {
    const current = Number(form.quantity) || 0;
    field("quantity", Math.max(1, Math.round((current + delta) * 1000) / 1000));
  }

  function save(event) {
    event.preventDefault();
    try {
      const line = buildExternalPurchase(form);
      onSave({ ...line, productId: form.productId || null, packageSellingPrice: line.unitPrice,
        _id: editing ? initial._id : `external-${line.externalPurchaseId}`, billedLineIndex: initial.billedLineIndex });
      onClose();
    } catch (failure) { setError(failure.message); }
  }

  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px]" />
      <Dialog.Content
        onInteractOutside={event => { if (dirty) event.preventDefault(); }}
        className="fixed inset-x-0 bottom-0 z-[81] flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[var(--radius-dialog)] bg-white shadow-[var(--shadow-lg)] outline-none [animation:sheet-rise_240ms_cubic-bezier(.2,.85,.25,1)_both] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90dvh] sm:w-[calc(100%_-_2rem)] sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-dialog)] sm:[animation:none]">
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-[var(--line-strong)] sm:hidden" aria-hidden="true" />
        <header className="flex shrink-0 items-start gap-3 border-b border-[var(--line)] px-4 pb-3 pt-3 sm:px-6 sm:pt-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green)]" aria-hidden="true"><ShoppingBag size={20} /></span>
          <div className="min-w-0 flex-1">
            <Dialog.Title className="text-lg font-extrabold leading-tight sm:text-xl">{editing ? "Edit External Purchase" : "External Purchase"}</Dialog.Title>
            <Dialog.Description className="mt-0.5 text-sm text-[var(--muted)]">Add an item bought outside the shop. Your stock stays unchanged.</Dialog.Description>
          </div>
          <Dialog.Close className="btn !min-h-10 !w-10 shrink-0 !p-0" aria-label="Close External Purchase"><X size={18} /></Dialog.Close>
        </header>

        <form id="external-purchase-form" onSubmit={save} noValidate className="grid flex-1 gap-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          <label className="block">
            <span className="label">Product name <span className="text-[var(--red)]">*</span></span>
            <input autoFocus className="field !min-h-12 text-base" required maxLength={160} autoComplete="off" placeholder="e.g. Dhanwantharam Thailam 200ml"
              value={form.name} aria-invalid={error && !form.name.trim() ? "true" : undefined} onChange={event => field("name", event.target.value)} />
          </label>

          <div className="grid gap-4 min-[420px]:grid-cols-2">
            <div>
              <label className="label" htmlFor="external-qty">Quantity <span className="text-[var(--red)]">*</span></label>
              <div className="flex items-stretch gap-1.5">
                <button type="button" className="btn !min-h-12 !w-12 shrink-0 !p-0" aria-label="Decrease quantity" disabled={!(quantity > 1)} onClick={() => step(-1)}><Minus size={18} /></button>
                <input id="external-qty" className="field !min-h-12 min-w-0 text-center text-base font-bold tabular-nums" type="number" inputMode="decimal" required min="0.001" max="99999999" step="0.001"
                  value={form.quantity} onFocus={event => event.target.select()} onChange={event => field("quantity", event.target.value)} />
                <button type="button" className="btn !min-h-12 !w-12 shrink-0 !p-0" aria-label="Increase quantity" onClick={() => step(1)}><Plus size={18} /></button>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="external-price">Selling price per {unit || "unit"} <span className="text-[var(--red)]">*</span></label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center font-bold text-[var(--muted)]" aria-hidden="true">₹</span>
                <input id="external-price" className="field !min-h-12 !pl-8 text-base font-bold tabular-nums" type="number" inputMode="decimal" required min="0" max="99999999" step="0.01" placeholder="0.00"
                  value={form.unitPrice} aria-invalid={error && form.unitPrice === "" ? "true" : undefined} onFocus={event => event.target.select()} onChange={event => field("unitPrice", event.target.value)} />
              </div>
            </div>
          </div>

          <fieldset className="min-w-0">
            <legend className="label">Unit <span className="text-[var(--red)]">*</span></legend>
            <input className="field" required maxLength={40} autoComplete="off" placeholder="Type a unit or pick one below" aria-label="Unit"
              value={form.packageType} aria-invalid={error && !unit ? "true" : undefined} onChange={event => field("packageType", event.target.value)} />
            {unit && !known && <p className="field-help">Custom unit “{unit}” will be used.</p>}
            <div className="mt-3 grid gap-3 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--panel-soft)] p-3">
              {groups.map(group => <div key={group.label}>
                <p className="mb-2 text-[0.7rem] font-bold uppercase tracking-wide text-[var(--muted)]">{group.label}</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label={group.label}>
                  {group.units.map(value => {
                    const active = value.toLowerCase() === unit.toLowerCase();
                    return <button key={value} type="button" aria-pressed={active} onClick={() => field("packageType", value)}
                      className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3.5 text-sm font-semibold transition-colors ${active ? "border-[var(--green-dark)] bg-[var(--green)] text-white shadow-sm" : "border-[var(--line-strong)] bg-white text-[var(--ink)] hover:border-[var(--green)] hover:text-[var(--green)]"}`}>
                      {active && <Check size={14} aria-hidden="true" />}{value}
                    </button>;
                  })}
                </div>
              </div>)}
            </div>
          </fieldset>

          {notesOpen
            ? <label className="block"><span className="label">Notes <span className="font-normal text-[var(--muted)]">(optional)</span></span>
                <textarea className="field" rows={2} maxLength={1000} placeholder="Supplier, reason, or anything to remember" autoFocus={!initial.externalPurchaseNotes}
                  value={form.externalPurchaseNotes} onChange={event => field("externalPurchaseNotes", event.target.value)} /></label>
            : <button type="button" className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-[var(--green)] hover:underline" onClick={() => setNotesOpen(true)}><Plus size={15} /> Add a note</button>}

          {error && <p role="alert" className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[#ecc8c3] bg-[var(--red-soft)] px-3 py-2.5 text-sm font-semibold text-[var(--red)]"><AlertCircle size={17} className="mt-px shrink-0" />{error}</p>}
        </form>

        <footer className="flex shrink-0 flex-col gap-3 border-t border-[var(--line)] bg-[var(--panel-soft)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <div className="flex items-baseline justify-between gap-3 sm:block" aria-live="polite">
            <p className="text-xs font-semibold text-[var(--muted)]">{quantity > 0 ? `${quantity} ${unit || "unit"} × ${form.unitPrice === "" ? "—" : inr.format(price || 0)}` : "Line total"}</p>
            <p className="text-xl font-extrabold tabular-nums text-[var(--ink)]">{total == null ? "₹—" : inr.format(total)}</p>
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-2 sm:flex">
            <Dialog.Close className="btn !min-h-12 sm:!min-h-11" type="button">Cancel</Dialog.Close>
            <button className="btn btn-primary !min-h-12 sm:!min-h-11 sm:min-w-36" type="submit" form="external-purchase-form">{editing ? "Save changes" : "Add to Cart"}</button>
          </div>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
