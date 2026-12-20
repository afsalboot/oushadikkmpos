"use client";
import { LoadingPlaceholder } from "@/components/LoadingShimmer";
import { Pencil, Plus, Search, Stethoscope, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const blank = { name: "", qualification: "", consultationFee: "", active: true };
const QUALIFICATIONS = ["BAMS", "MD (Ayu)", "MS (Ayu)", "BHMS", "MBBS"];
const QUICK_FEES = [200, 300, 500];
const money = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value || 0));
const initial = name => String(name || "").replace(/^dr\.?\s*/i, "").charAt(0).toUpperCase() || "?";
const splitQualification = value => String(value || "").split(",").map(part => part.trim()).filter(Boolean);

function Dialog({ title, children, close, busy = false }) {
  const ref = useRef(null);
  const pressRef = useRef(false); // backdrop close needs the press to start on the backdrop too
  useEffect(() => { const element = ref.current; element.showModal(); return () => element.close(); }, []);
  return <dialog ref={ref} aria-label={title} className="consult-dialog" onCancel={event => { event.preventDefault(); if (!busy) close(); }} onPointerDown={event => { pressRef.current = event.target === ref.current; }} onClick={event => { if (event.target === ref.current && pressRef.current && !busy) close(); }}>
    <div className="consult-dialog-head"><h2 className="text-lg font-extrabold sm:text-xl">{title}</h2><button type="button" className="checkout-close" disabled={busy} onClick={close} aria-label="Close"><X size={18} /></button></div>
    <div className="consult-dialog-body">{children}</div>
  </dialog>;
}

function Switch({ checked, onChange, disabled, label }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="doctor-switch" onClick={() => onChange(!checked)}><span /></button>;
}

export default function DoctorSettings() {
  const [data, setData] = useState(null), [form, setForm] = useState(blank), [editing, setEditing] = useState(null), [saving, setSaving] = useState(false), [error, setError] = useState(""), [formError, setFormError] = useState("");
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [show, setShow] = useState("all"), [toggling, setToggling] = useState(null);
  async function load() { try { const response = await fetch("/api/doctors", { cache: "no-store" }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setData(result.data); } catch (e) { setError(e.message); } }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/doctors", { cache: "no-store", signal: controller.signal }).then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error); return result.data; }).then(setData).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, []);
  async function send(id, values) {
    const response = await fetch(id ? `/api/doctors/${id}` : "/api/doctors", { method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error); return result;
  }
  async function save(event) {
    event.preventDefault(); if (saving) return; setSaving(true); setFormError("");
    try { await send(editing, form); toast.success(editing ? "Changes saved" : `${form.name.trim()} added`); setForm(blank); setEditing(null); setOpen(false); await load(); } catch (e) { setFormError(e.message || "Could not save the doctor."); } finally { setSaving(false); }
  }
  async function toggle(row) {
    if (toggling) return; setToggling(row._id);
    try { await send(row._id, { name: row.name, qualification: row.qualification || "", consultationFee: row.consultationFee, active: !row.active }); toast.success(row.active ? `${row.name} hidden from reception` : `${row.name} is now at reception`); await load(); } catch (e) { toast.error(e.message); } finally { setToggling(null); }
  }
  const openNew = () => { setFormError(""); setEditing(null); setForm(blank); setOpen(true); };
  const startEdit = row => { setFormError(""); setEditing(row._id); setForm({ name: row.name, qualification: row.qualification || "", consultationFee: row.consultationFee, active: row.active }); setOpen(true); };
  const close = () => { if (saving) return; setOpen(false); setEditing(null); setForm(blank); };
  const toggleQualification = item => { const parts = splitQualification(form.qualification); const next = parts.some(part => part.toLowerCase() === item.toLowerCase()) ? parts.filter(part => part.toLowerCase() !== item.toLowerCase()) : [...parts, item]; setForm({ ...form, qualification: next.join(", ").slice(0, 120) }); };

  const header = <header className="flex flex-wrap items-end justify-between gap-3">
    <div><p className="text-[13px] font-semibold text-[var(--green)]">Consultation</p><h1 className="mt-1 text-3xl font-extrabold">Doctors</h1><p className="mt-1 max-w-xl text-sm text-[var(--muted)]">Active doctors appear at reception. Past tickets keep the details they were issued with.</p></div>
    {data?.canManage && <div><button type="button" className="btn btn-primary" onClick={openNew}><Plus size={18} /> Add doctor</button></div>}
  </header>;
  if (error) return <div className="space-y-5">{header}<p className="card p-5" role="alert">{error}</p></div>;
  if (!data) return <div className="space-y-5">{header}<LoadingPlaceholder label="Loading doctors…" className="card p-5" /></div>;

  const rows = data.rows, activeCount = rows.filter(row => row.active).length;
  const counts = { all: rows.length, active: activeCount, inactive: rows.length - activeCount };
  const term = query.trim().toLowerCase();
  const visible = rows.filter(row => (show === "all" || (show === "active") === row.active) && (!term || `${row.name} ${row.qualification || ""}`.toLowerCase().includes(term)));
  const chosen = splitQualification(form.qualification).map(part => part.toLowerCase());

  return <div className="space-y-5">
    {header}
    {rows.length > 0 && <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="chip-row flex gap-2" role="group" aria-label="Show doctors">
        {[["all", "All"], ["active", "At reception"], ["inactive", "Inactive"]].map(([key, label]) => <button key={key} type="button" className="sales-filter-chip" aria-pressed={show === key} onClick={() => setShow(key)}>{label} <span className="tabular-nums opacity-70">{counts[key]}</span></button>)}
      </div>
      {rows.length > 4 && <label className="relative block sm:w-72"><span className="sr-only">Search doctors</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input className="field !pl-9" type="search" placeholder="Search name or qualification" value={query} onChange={e => setQuery(e.target.value)} /></label>}
    </div>}

    {!rows.length ? <div className="card grid min-h-64 place-items-center p-8 text-center">
      <div className="grid justify-items-center gap-2">
        <span className="grid size-14 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green-dark)]"><Stethoscope size={26} /></span>
        <b className="mt-1 text-lg">No doctors yet</b>
        <small className="max-w-xs text-sm text-[var(--muted)]">{data.canManage ? "Add a doctor so reception can create consultation tickets." : "Ask the owner to add doctors."}</small>
        {data.canManage && <button type="button" className="btn btn-primary mt-2" onClick={openNew}><Plus size={18} /> Add first doctor</button>}
      </div>
    </div> : !visible.length ? <div className="card grid min-h-40 place-items-center p-6 text-center"><div><b className="block">No doctors match</b><button type="button" className="btn mt-3" onClick={() => { setQuery(""); setShow("all"); }}>Show all doctors</button></div></div>
    : <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{visible.map(row => <li key={row._id} className={`doctor-card ${row.active ? "" : "is-inactive"}`}>
      <div className="flex items-start gap-3">
        <span className="doctor-avatar" aria-hidden="true">{initial(row.name)}</span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-base">{row.name}</b>
          <small className="block truncate text-sm text-[var(--muted)]">{row.qualification || "No qualification added"}</small>
        </div>
        <div className="text-right"><small className="block text-xs text-[var(--muted)]">Fee</small><b className="text-lg tabular-nums">{money(row.consultationFee)}</b></div>
      </div>
      <div className="doctor-card-foot">
        {data.canManage ? <label className="flex min-w-0 items-center gap-2.5 text-sm font-semibold"><Switch checked={row.active} disabled={toggling === row._id} onChange={() => toggle(row)} label={`Show ${row.name} at reception`} /><span className="truncate">{toggling === row._id ? "Saving…" : row.active ? "At reception" : "Hidden"}</span></label>
          : <span className={`recent-badge ${row.active ? "is-green" : ""}`}>{row.active ? "At reception" : "Inactive"}</span>}
        {data.canManage && <button type="button" className="btn !min-h-9" onClick={() => startEdit(row)}><Pencil size={15} /> Edit</button>}
      </div>
    </li>)}</ul>}

    {open && <Dialog title={editing ? "Edit doctor" : "Add doctor"} close={close} busy={saving}>
      <form onSubmit={save}>
        <fieldset disabled={saving} className="space-y-5">
          <label className="block"><span className="label">Doctor name *</span><input className="field" autoFocus required maxLength={120} autoComplete="off" placeholder="e.g. Dr. Anjali Menon" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><small className="mt-1 block text-xs text-[var(--muted)]">Printed on tickets exactly as typed.</small></label>
          <div>
            <label className="block"><span className="label">Qualification</span><input className="field" maxLength={120} autoComplete="off" placeholder="e.g. BAMS, MD (Ayu)" value={form.qualification} onChange={e => setForm({ ...form, qualification: e.target.value })} /></label>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Common qualifications">{QUALIFICATIONS.map(item => <button key={item} type="button" className="doctor-chip" aria-pressed={chosen.includes(item.toLowerCase())} onClick={() => toggleQualification(item)}>{item}</button>)}</div>
          </div>
          <div>
            <label className="block"><span className="label">Consultation fee *</span><span className="doctor-money"><span aria-hidden="true">₹</span><input className="field" type="number" inputMode="decimal" min="0" max="99999999" step="0.01" required placeholder="0" value={form.consultationFee} onChange={e => setForm({ ...form, consultationFee: e.target.value })} /></span></label>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Common fees">{QUICK_FEES.map(fee => <button key={fee} type="button" className="doctor-chip" aria-pressed={Number(form.consultationFee) === fee && form.consultationFee !== ""} onClick={() => setForm({ ...form, consultationFee: String(fee) })}>₹{fee}</button>)}</div>
          </div>
          <label className="doctor-status-row">
            <span className="min-w-0"><b className="block text-sm">Show at reception</b><small className="block text-xs text-[var(--muted)]">{form.active ? "Reception can create tickets for this doctor." : "Hidden from new tickets. Past tickets are kept."}</small></span>
            <Switch checked={form.active} onChange={value => setForm({ ...form, active: value })} label="Show at reception" />
          </label>
          <div>
            <span className="label">Reception will see</span>
            <div className={`doctor-preview ${form.active ? "" : "is-inactive"}`}>
              <span className="doctor-avatar" aria-hidden="true">{initial(form.name)}</span>
              <span className="min-w-0 flex-1"><b className="block truncate">{form.name.trim() || "Doctor name"}</b><small className="block truncate text-xs text-[var(--muted)]">{form.qualification.trim() || "Qualification"}</small></span>
              <b className="tabular-nums">{money(form.consultationFee)}</b>
            </div>
          </div>
          {/* Shown in the dialog: toasts sit behind a modal dialog and would be missed. */}
          {formError && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">{formError}</p>}
          <div className="consult-submit">
            <button type="button" className="btn" onClick={close}>Cancel</button>
            <button className="btn btn-primary flex-1" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add doctor"}</button>
          </div>
        </fieldset>
      </form>
    </Dialog>}
  </div>;
}
