"use client";
import { resourceFetch } from "@/lib/resource-fetch";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Ban, ChevronLeft, ChevronRight, FileBarChart, Plus, RefreshCw, RotateCcw, Search, SlidersHorizontal, Stethoscope, UserRoundCheck, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { dashboardToday } from "@/lib/dashboard-dates";
import ConsultationPrintButton from "@/components/ConsultationTicket";
import ConsultationActions from "@/components/ConsultationActions";
import { consultationTokenNumber } from "@/lib/consultation";

const money = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value || 0);
const dateTime = value => new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
async function api(url, options) { const response = await resourceFetch(url, { cache: "no-store", ...options }); const result = await response.json(); if (!response.ok) throw new Error(result.error || "Request failed"); return result.data; }
const post = body => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const time = value => new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const shortDate = value => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const METHOD_LABELS = { CASH: "Cash", UPI: "UPI", BANK: "Bank", CARD: "Card" };
const patientMeta = person => [person?.age !== undefined && person?.age !== null && person?.age !== "" ? `${person.age} yrs` : "", person?.gender || ""].filter(Boolean).join(", ");
function StatusPill({ status }) {
  return status === "CANCELLED" ? <span className="recent-badge is-red">Cancelled</span> : <span className="recent-badge is-green">Completed</span>;
}
function Dialog({ title, children, close, busy = false, wide = false }) {
  const ref = useRef(null);
  const pressRef = useRef(false); // backdrop close needs the press to start on the backdrop too
  useEffect(() => { const element = ref.current; element.showModal(); return () => element.close(); }, []);
  return <dialog ref={ref} aria-label={title} className={`consult-dialog ${wide ? "is-wide" : ""}`} onCancel={event => { event.preventDefault(); if (!busy) close(); }} onPointerDown={event => { pressRef.current = event.target === ref.current; }} onClick={event => { if (event.target === ref.current && pressRef.current && !busy) close(); }}>
    <div className="consult-dialog-head"><h2 className="text-lg font-extrabold sm:text-xl">{title}</h2><button type="button" className="checkout-close" disabled={busy} onClick={close} aria-label="Close"><X size={18} /></button></div>
    <div className="consult-dialog-body">{children}</div>
  </dialog>;
}
const blank = () => ({ patient: { name: "", phone: "", age: "", gender: "" }, startingToken: "", doctorId: "", consultationFee: "", paymentMethod: "", paymentReference: "", customerId: "", requestId: crypto.randomUUID() });
export default function ConsultationWorkspace({ report = false }) {
  const [tokenReset, setTokenReset] = useState(null);
  const [editing, setEditing] = useState(null), [deleting, setDeleting] = useState(null), [deleteReason, setDeleteReason] = useState("");
  const [options, setOptions] = useState(null), [data, setData] = useState(null), [error, setError] = useState(""), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState({ from: dashboardToday(), to: dashboardToday(), search: "", doctor: "", paymentMethod: "", status: "", page: 1 });
  const [showFilters, setShowFilters] = useState(false);
  const [form, setForm] = useState(null), [saving, setSaving] = useState(false), [matches, setMatches] = useState([]), [looking, setLooking] = useState(false);
  const [detail, setDetail] = useState(null), [cancel, setCancel] = useState(null), [reason, setReason] = useState(""), [refundConfirmed, setRefundConfirmed] = useState(false), [refundReference, setRefundReference] = useState("");
  useEffect(() => { let active = true; api("/api/consultations/options").then(value => { if (active) setOptions(value); }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api(`/api/consultations?${new URLSearchParams(filters)}`, { signal: controller.signal }).then(value => { if (!controller.signal.aborted) { setData(value); setError(""); } }).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, revision]);
  const capabilities = options?.capabilities || {};
  const changeFilter = (key, value) => setFilters(current => ({ ...current, [key]: value, page: key === "page" ? value : 1 }));
  const patient = (key, value) => { setForm(current => ({ ...current, customerId: ["name", "phone"].includes(key) ? "" : current.customerId, patient: { ...current.patient, [key]: value } })); setMatches([]); };
  async function findCustomer() { setLooking(true); try { setMatches(await api(`/api/customers/search?q=${encodeURIComponent(form.patient.phone)}&limit=10`)); } catch (e) { toast.error(e.message); } finally { setLooking(false); } }
  async function create(event) {
    event.preventDefault(); if (saving) return; setSaving(true);
    try { const row = await api("/api/consultations", post(form)); setForm(null); setDetail(row); setRevision(value => value + 1); toast.success("Consultation created"); } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }
  async function view(row) { try { const current = await api(`/api/consultations/${row._id}`); setDetail(current); } catch (e) { toast.error(e.message); } }
  async function cancelRecord(event) {
    event.preventDefault(); if (saving) return; setSaving(true);
    try { await api(`/api/consultations/${cancel._id}/cancel`, post({ reason, refundConfirmed, refundReference })); setCancel(null); setDetail(null); setRevision(value => value + 1); toast.success("Consultation cancelled and refund recorded"); } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }
  async function resetTokens(event) {
    event.preventDefault(); if (saving) return; setSaving(true);
    try {
      const result = await api("/api/consultations/reset-tokens", post({ ...tokenReset, confirmed: true }));
      setTokenReset(null); setRevision(value => value + 1);
      toast.success(result.alreadyReset ? "This token reset was already completed" : "OP tokens reset. The next token will be 1.");
    } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }
  async function editRecord(row) {
    try {
      const current = await api(`/api/consultations/${row._id}`);
      setEditing({ ...current, patient: { name: "", phone: "", age: "", gender: "", ...current.patient } });
    } catch (e) { toast.error(e.message); }
  }
  async function saveUpdate(event) {
    event.preventDefault(); if (saving) return; setSaving(true);
    try {
      await api(`/api/consultations/${editing._id}`, { ...post({ patient: editing.patient, doctorId: editing.doctorId }), method: "PATCH" });
      setEditing(null); setRevision(value => value + 1); toast.success("Consultation updated");
    } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }
  async function deleteRecord(event) {
    event.preventDefault(); if (saving) return; setSaving(true);
    try {
      await api(`/api/consultations/${deleting._id}`, { ...post({ reason: deleteReason }), method: "DELETE" });
      setDeleting(null); changeFilter("page", 1); setRevision(value => value + 1); toast.success("Consultation deleted from the list");
    } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }
  const iso = value => { const year = value.getFullYear(), month = String(value.getMonth() + 1).padStart(2, "0"), day = String(value.getDate()).padStart(2, "0"); return `${year}-${month}-${day}`; };
  const todayKey = dashboardToday(),
    shift = days => { const value = new Date(`${todayKey}T12:00:00`); value.setDate(value.getDate() + days); return iso(value); },
    monthStart = `${todayKey.slice(0, 8)}01`,
    ranges = [["today", "Today", todayKey, todayKey], ["yesterday", "Yesterday", shift(-1), shift(-1)], ["7d", "Last 7 days", shift(-6), todayKey], ["month", "This month", monthStart, todayKey]],
    activeRange = ranges.find(([, , from, to]) => filters.from === from && filters.to === to)?.[0] || "custom",
    extraFilters = [filters.doctor, filters.paymentMethod, filters.status, activeRange === "custom"].filter(Boolean).length,
    rangeLabel = ranges.find(([key]) => key === activeRange)?.[1] || "Selected dates",
    openNew = () => { setForm({ ...blank(), paymentMethod: options?.payments.enabledMethods[0] || "" }); setMatches([]); },
    activeDoctors = options?.doctors.filter(row => row.active) || [],
    actionsFor = row => <ConsultationActions row={row} capabilities={capabilities} onView={() => view(row)} onPrint={() => view(row)} onUpdate={() => editRecord(row)} onCancel={() => { setCancel(row); setReason(""); setRefundConfirmed(false); setRefundReference(""); }} onDelete={() => { setDeleting(row); setDeleteReason(""); }} />;
  return <div className="space-y-4 sm:space-y-5">
    {tokenReset && <Dialog title="Reset today's OP tokens" busy={saving} close={() => setTokenReset(null)}><form onSubmit={resetTokens} className="space-y-4"><p>The next token issued today ({tokenReset.dayKey}) will start from <b>1</b>.</p><p className="text-sm text-[var(--muted)]">Existing tickets and OP numbers stay unchanged. Earlier tickets will still print their original token number.</p><div className="consult-dialog-actions"><button type="button" className="btn" disabled={saving} onClick={() => setTokenReset(null)}>Keep current numbering</button><button className="btn btn-primary" disabled={saving}>{saving ? "Resetting…" : "Reset tokens to 1"}</button></div></form></Dialog>}
    {editing && <Dialog title={`Update ${editing.opNumber}`} busy={saving} close={() => setEditing(null)}><form onSubmit={saveUpdate}><fieldset disabled={saving} className="space-y-4">
      <p className="text-sm text-[var(--muted)]">Update patient and doctor details. The collected fee, payment and ticket numbers stay unchanged.</p>
      <label className="block"><span className="label">Patient name *</span><input className="field" required maxLength={120} value={editing.patient.name} onChange={e => setEditing({ ...editing, patient: { ...editing.patient, name: e.target.value } })} /></label>
      <label className="block"><span className="label">Phone</span><input className="field" type="tel" inputMode="tel" maxLength={24} value={editing.patient.phone} onChange={e => setEditing({ ...editing, patient: { ...editing.patient, phone: e.target.value } })} /></label>
      <div className="grid grid-cols-2 gap-3"><label><span className="label">Age</span><input className="field" type="number" inputMode="numeric" min="0" max="130" step="1" value={editing.patient.age ?? ""} onChange={e => setEditing({ ...editing, patient: { ...editing.patient, age: e.target.value } })} /></label>
      <label><span className="label">Gender</span><select className="field" value={editing.patient.gender} onChange={e => setEditing({ ...editing, patient: { ...editing.patient, gender: e.target.value } })}><option value="">Not specified</option><option>Male</option><option>Female</option><option>Other</option></select></label></div>
      <label className="block"><span className="label">Doctor *</span><select className="field" required value={editing.doctorId} onChange={e => setEditing({ ...editing, doctorId: e.target.value })}>{options.doctors.filter(doctor => doctor.active || doctor._id === editing.doctorId).map(doctor => <option key={doctor._id} value={doctor._id}>{doctor.name}{doctor.active ? "" : " (inactive)"}</option>)}</select></label>
      <div className="consult-dialog-actions"><button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button><button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button></div>
    </fieldset></form></Dialog>}
    {deleting && <Dialog title={`Delete ${deleting.opNumber}`} busy={saving} close={() => setDeleting(null)}>{deleting.status !== "CANCELLED" ? <div className="space-y-4"><p>Cancel and refund this consultation using Cancel / Refund before deleting it.</p><div className="consult-dialog-actions"><button type="button" className="btn" onClick={() => setDeleting(null)}>Close</button></div></div> : <form onSubmit={deleteRecord} className="space-y-4"><p>Remove this ticket from the consultation list? Payment, refund and audit history will be retained.</p><label className="block"><span className="label">Reason *</span><textarea className="field" required maxLength={500} value={deleteReason} disabled={saving} onChange={e => setDeleteReason(e.target.value)} /></label><div className="consult-dialog-actions"><button type="button" className="btn" disabled={saving} onClick={() => setDeleting(null)}>Keep ticket</button><button className="btn btn-danger" disabled={saving}>{saving ? "Deleting…" : "Delete consultation"}</button></div></form>}</Dialog>}
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p className="text-[13px] font-semibold text-[var(--green)]">{report ? "Consultation report" : "Reception"}</p>
        <h1 className="mt-1 text-3xl font-extrabold">{report ? "Consultation report" : "Consultations"}</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{report ? "Collections, refunds and tickets for any date range." : "Register patients, collect the fee and print OP tickets."}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {!report && capabilities.create && <button className="btn btn-primary" disabled={!options} onClick={openNew}><Plus size={17} />New consultation</button>}
        <Link className="btn" href={report ? "/consultations" : "/consultations/report"}>{report ? <><Stethoscope size={16} />Reception</> : <><FileBarChart size={16} />Report</>}</Link>
        {!report && capabilities.resetTokens && <button type="button" className="btn" onClick={() => setTokenReset({ dayKey: dashboardToday(), requestId: crypto.randomUUID() })}><RotateCcw size={16} />Reset tokens</button>}
        <button type="button" className="btn !px-3" onClick={() => setRevision(value => value + 1)} aria-label="Refresh" title="Refresh"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
      </div>
    </header>
    <section className="stat-grid grid gap-3 sm:grid-cols-3">
      {[["Completed", data?.summary.count ?? "—", `${rangeLabel}`, UserRoundCheck, ""], ["Collected", data ? money(data.summary.collection) : "—", "Consultation fees", Wallet, ""], ["Cancelled / refunded", data?.summary.cancelled ?? "—", "Refunds recorded", Ban, "is-red"]].map(([label, value, note, Icon, tone]) => <div className="card p-4" key={label}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[13px] font-semibold text-[var(--muted)]">{label}</p><p className="mt-2 text-2xl font-extrabold tabular-nums">{value}</p><p className="mt-1 text-xs text-[var(--muted)]">{note}</p></div><span className={`consult-kpi-icon ${tone}`}><Icon size={19} /></span></div></div>)}
    </section>
    <section className="card p-3 sm:p-4">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" size={18} /><input className="field !pl-10" type="search" enterKeyHint="search" aria-label="Search consultations" placeholder="Search patient, phone or OP number" value={filters.search} onChange={e => changeFilter("search", e.target.value)} /></div>
        <button type="button" className="btn relative !px-3 sm:!hidden" aria-expanded={showFilters} aria-controls="consultation-filters" onClick={() => setShowFilters(value => !value)}><SlidersHorizontal size={17} />Filters{extraFilters > 0 && <span className="recent-filter-count">{extraFilters}</span>}</button>
      </div>
      <div className="chip-row mt-3 flex flex-wrap gap-2" role="group" aria-label="Date range">
        {ranges.map(([key, label, from, to]) => <button key={key} type="button" className="sales-filter-chip" aria-pressed={activeRange === key} onClick={() => setFilters(current => ({ ...current, from, to, page: 1 }))}>{label}</button>)}
        {activeRange === "custom" && <button type="button" className="sales-filter-chip" aria-pressed="true" onClick={() => setShowFilters(true)}>Custom dates</button>}
      </div>
      <div id="consultation-filters" className={`filter-grid mt-3 gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-5 ${showFilters ? "grid" : "hidden"}`}>
        <label><span className="label">From</span><input className="field" type="date" value={filters.from} max={filters.to} onChange={e => changeFilter("from", e.target.value)} /></label>
        <label><span className="label">To</span><input className="field" type="date" value={filters.to} min={filters.from} onChange={e => changeFilter("to", e.target.value)} /></label>
        <label><span className="label">Doctor</span><select className="field" value={filters.doctor} onChange={e => changeFilter("doctor", e.target.value)}><option value="">All doctors</option>{options?.doctors.map(row => <option key={row._id} value={row._id}>{row.name}{row.active ? "" : " (inactive)"}</option>)}</select></label>
        <label><span className="label">Payment</span><select className="field" value={filters.paymentMethod} onChange={e => changeFilter("paymentMethod", e.target.value)}><option value="">All methods</option>{["CASH", "UPI", "BANK"].map(method => <option key={method} value={method}>{METHOD_LABELS[method]}</option>)}</select></label>
        <label><span className="label">Status</span><select className="field" value={filters.status} onChange={e => changeFilter("status", e.target.value)}><option value="">All statuses</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option></select></label>
      </div>
    </section>
    {error && <p className="card border-red-200 p-4 text-red-700" role="alert">{error}</p>}
    <div className={`transition-opacity ${loading && data ? "opacity-60" : ""}`} aria-busy={loading}>
      {data?.rows.length ? <>
        <section className="card table-wrap hidden lg:block">
          <table className="consult-table" data-keep-table>
            <thead><tr><th>Token</th><th>Patient</th><th>Doctor</th><th className="!text-right">Fee</th><th>Time</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{data.rows.map(row => <tr key={row._id} className={row.status === "CANCELLED" ? "is-cancelled" : ""}>
              <td><button type="button" className="consult-token" onClick={() => view(row)} aria-label={`Open ticket ${row.opNumber}`}>{consultationTokenNumber(row)}</button></td>
              <td><span className="block font-semibold">{row.patient.name}</span><small className="block text-xs text-[var(--muted)]">{[row.opNumber, row.patient.phone, patientMeta(row.patient)].filter(Boolean).join(" · ")}</small></td>
              <td><span className="block">{row.doctorSnapshot.name}</span>{row.doctorSnapshot.qualification && <small className="block text-xs text-[var(--muted)]">{row.doctorSnapshot.qualification}</small>}</td>
              <td className="!text-right"><span className="block font-bold tabular-nums">{money(row.consultationFee)}</span><small className="block text-xs text-[var(--muted)]">{METHOD_LABELS[row.paymentMethod] || row.paymentMethod}</small></td>
              <td><span className="block tabular-nums">{time(row.createdAt)}</span><small className="block text-xs text-[var(--muted)]">{shortDate(row.createdAt)}{row.creatorSnapshot?.name ? ` · ${row.creatorSnapshot.name}` : ""}</small></td>
              <td><StatusPill status={row.status} /></td>
              <td><div className="flex justify-end">{actionsFor(row)}</div></td>
            </tr>)}</tbody>
          </table>
        </section>
        <ul className="space-y-2 lg:hidden">{data.rows.map(row => <li key={row._id} className={`consult-card ${row.status === "CANCELLED" ? "is-cancelled" : ""}`}>
          <button type="button" className="consult-token" onClick={() => view(row)} aria-label={`Open ticket ${row.opNumber}`}>{consultationTokenNumber(row)}</button>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="block truncate">{row.patient.name}</b><small className="block truncate text-xs text-[var(--muted)]">{[row.opNumber, row.patient.phone].filter(Boolean).join(" · ")}</small></div><b className="shrink-0 tabular-nums">{money(row.consultationFee)}</b></div>
            <p className="mt-1 truncate text-sm">{row.doctorSnapshot.name}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]"><span className="font-semibold text-[var(--ink)]">{time(row.createdAt)}</span>{activeRange !== "today" && <span>{shortDate(row.createdAt)}</span>}<span className="recent-badge">{METHOD_LABELS[row.paymentMethod] || row.paymentMethod}</span><StatusPill status={row.status} /></div>
          </div>
          <div className="self-start">{actionsFor(row)}</div>
        </li>)}</ul>
        <nav aria-label="Consultation pages" className="mt-4 flex flex-col items-center justify-between gap-3 text-sm sm:flex-row"><span className="text-[var(--muted)]">{data.pagination.total} {data.pagination.total === 1 ? "record" : "records"}{data.pagination.pages > 1 ? ` · Page ${data.pagination.page} of ${data.pagination.pages}` : ""}</span>{data.pagination.pages > 1 && <div className="flex gap-2"><button type="button" className="btn !min-h-10" disabled={filters.page <= 1 || loading} onClick={() => changeFilter("page", filters.page - 1)}><ChevronLeft size={16} />Previous</button><button type="button" className="btn !min-h-10" disabled={filters.page >= data.pagination.pages || loading} onClick={() => changeFilter("page", filters.page + 1)}>Next<ChevronRight size={16} /></button></div>}</nav>
      </> : <section className="card grid min-h-64 place-items-center p-8 text-center">{loading && !data ? <p className="text-[var(--muted)]" role="status">Loading consultations…</p> : <div><Stethoscope className="mx-auto text-[var(--green)]" size={34} /><h2 className="mt-3 text-lg font-extrabold">No consultations {activeRange === "custom" ? "for these dates" : rangeLabel.toLowerCase()}</h2><p className="mt-1 text-sm text-[var(--muted)]">{filters.search || filters.doctor || filters.paymentMethod || filters.status ? "Try another search or clear the filters." : report ? "Pick a wider date range." : "Registered patients will appear here."}</p>{!report && capabilities.create && <button type="button" className="btn btn-primary mt-4" disabled={!options} onClick={openNew}><Plus size={17} />New consultation</button>}</div>}</section>}
    </div>
    {form && <Dialog title="New consultation" busy={saving} close={() => setForm(null)} wide><form onSubmit={create}><fieldset disabled={saving} className="space-y-5">
      <section className="space-y-3"><h3 className="consult-step">Patient</h3>
        <div className="grid gap-3 sm:grid-cols-2"><label><span className="label">Patient name *</span><input autoFocus className="field" required maxLength={120} autoComplete="off" value={form.patient.name} onChange={e => patient("name", e.target.value)} /></label>
        <label><span className="label">Phone</span><div className="flex gap-2"><input className="field min-w-0 flex-1" type="tel" inputMode="tel" maxLength={24} autoComplete="off" value={form.patient.phone} onChange={e => patient("phone", e.target.value)} />{capabilities.customers && <button type="button" className="btn shrink-0 !px-3" disabled={looking || form.patient.phone.length < 4} onClick={findCustomer} title="Find an existing customer by phone">{looking ? "…" : <><Search size={16} /><span className="hidden sm:inline">Find</span></>}</button>}</div></label></div>
        {form.customerId && <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--green-soft)] px-3 py-1 text-sm font-semibold text-[var(--green-dark)]"><UserRoundCheck size={15} />Linked to existing customer</p>}
        {matches.length > 0 && <div className="consult-matches" role="listbox" aria-label="Matching customers">{matches.map(row => <button key={row._id} type="button" role="option" aria-selected="false" onClick={() => { setForm(current => ({ ...current, customerId: row._id, patient: { ...current.patient, name: row.name, phone: row.phone || "" } })); setMatches([]); }}><b>{row.name}</b><span>{row.phone}</span></button>)}</div>}
        <div className="grid grid-cols-2 gap-3"><label><span className="label">Age</span><input className="field" type="number" inputMode="numeric" min="0" max="130" step="1" value={form.patient.age} onChange={e => patient("age", e.target.value)} /></label><label><span className="label">Gender</span><select className="field" value={form.patient.gender} onChange={e => patient("gender", e.target.value)}><option value="">Not specified</option><option>Male</option><option>Female</option><option>Other</option></select></label></div>
      </section>
      <fieldset className="space-y-2"><legend className="consult-step">Doctor</legend>
        {activeDoctors.length ? <div className="grid gap-2 sm:grid-cols-2">{activeDoctors.map(row => <label key={row._id} className="consult-option"><input type="radio" name="doctorId" required value={row._id} checked={form.doctorId === row._id} onChange={() => setForm(current => ({ ...current, doctorId: row._id, consultationFee: row.consultationFee ?? "" }))} /><span className="min-w-0 flex-1"><b className="block truncate">{row.name}</b>{row.qualification && <small className="block truncate text-xs text-[var(--muted)]">{row.qualification}</small>}</span><span className="font-bold tabular-nums">{money(row.consultationFee)}</span></label>)}</div> : <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">No active doctors yet. Ask the owner to add one in Consultation → Doctors.</p>}
      </fieldset>
      <section className="space-y-3"><h3 className="consult-step">Payment</h3>
        <div className="grid grid-cols-2 gap-3"><label><span className="label">Consultation fee *</span><input className="field" type="number" inputMode="decimal" min="0" max="99999999" step="0.01" required readOnly={!capabilities.overrideFee} title={capabilities.overrideFee ? undefined : "Set by the selected doctor"} value={form.consultationFee} onChange={e => setForm({ ...form, consultationFee: e.target.value })} /></label>
        <label><span className="label">Reference{options.payments.requireReference[form.paymentMethod] && Number(form.consultationFee) > 0 ? " *" : ""}</span><input className="field" placeholder={form.paymentMethod === "CASH" ? "Not needed for cash" : "UTR / transaction ID"} required={options.payments.requireReference[form.paymentMethod] && Number(form.consultationFee) > 0} maxLength={120} value={form.paymentReference} onChange={e => setForm({ ...form, paymentReference: e.target.value })} /></label></div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(options.payments.enabledMethods.length, 4) || 1}, minmax(0, 1fr))` }} role="radiogroup" aria-label="Payment method">{options.payments.enabledMethods.map(method => <label key={method} className="consult-pay"><input type="radio" name="paymentMethod" required value={method} checked={form.paymentMethod === method} onChange={() => setForm({ ...form, paymentMethod: method, paymentReference: "" })} /><span>{METHOD_LABELS[method] || method}</span></label>)}</div>
      </section>
      <details className="consult-advanced"><summary>Start from a specific token</summary><label className="mt-3 block"><span className="label">Starting token (optional)</span><input className="field" type="number" min="1" max="1000000" step="1" inputMode="numeric" placeholder="Leave blank to continue today's sequence" value={form.startingToken} onChange={e => setForm(current => ({ ...current, startingToken: e.target.value }))} /><span className="mt-1 block text-sm text-[var(--muted)]">Enter 18 to issue token 18, then continue with 19, 20 and so on.</span></label></details>
      <div className="consult-submit"><div><small className="block text-xs text-[var(--muted)]">Collect</small><b className="text-xl tabular-nums">{money(form.consultationFee)}</b></div><button className="btn btn-primary flex-1" disabled={saving || !form.doctorId}>{saving ? "Creating…" : form.doctorId ? "Collect & create ticket" : "Choose a doctor"}</button></div>
    </fieldset></form></Dialog>}
    {detail && <Dialog title={detail.status === "CANCELLED" ? "Cancelled consultation" : "Consultation ticket"} close={() => setDetail(null)}><div className="space-y-4">
      <div className={`consult-ticket ${detail.status === "CANCELLED" ? "is-cancelled" : ""}`}><small>Token</small><b>{consultationTokenNumber(detail)}</b><span>{detail.opNumber}</span></div>
      <dl className="consult-details">
        <div><dt>Patient</dt><dd>{detail.patient.name}{patientMeta(detail.patient) ? <small> · {patientMeta(detail.patient)}</small> : null}</dd></div>
        <div><dt>Phone</dt><dd>{detail.patient.phone || "Not given"}</dd></div>
        <div><dt>Doctor</dt><dd>{detail.doctorSnapshot.name}{detail.doctorSnapshot.qualification ? <small> · {detail.doctorSnapshot.qualification}</small> : null}</dd></div>
        <div><dt>Date</dt><dd>{dateTime(detail.createdAt)}</dd></div>
        <div><dt>Fee</dt><dd className="font-bold">{money(detail.consultationFee)} · {METHOD_LABELS[detail.paymentMethod] || detail.paymentMethod}</dd></div>
        {detail.status === "CANCELLED" && <div><dt>Refund</dt><dd className="text-[var(--red)]">{money(detail.refundedAmount)}{detail.cancellationReason ? ` · ${detail.cancellationReason}` : ""}</dd></div>}
      </dl>
      <div className="consult-dialog-actions"><button type="button" className="btn" onClick={() => setDetail(null)}>Done</button>{capabilities.print && <ConsultationPrintButton key={detail._id} record={detail} receipt={options.receipt} />}</div>
    </div></Dialog>}
    {cancel && <Dialog title={`Cancel ${cancel.opNumber}`} busy={saving} close={() => setCancel(null)}><form onSubmit={cancelRecord} className="space-y-4"><p className="text-sm text-[var(--muted)]">{cancel.patient.name} with {cancel.doctorSnapshot.name}, {money(cancel.consultationFee)} paid by {METHOD_LABELS[cancel.paymentMethod] || cancel.paymentMethod}.</p><label className="block"><span className="label">Cancellation reason *</span><textarea className="field" required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>{cancel.consultationFee > 0 && <label className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 shrink-0" required checked={refundConfirmed} onChange={e => setRefundConfirmed(e.target.checked)} /><span>I have returned {money(cancel.consultationFee)} through {METHOD_LABELS[cancel.paymentMethod] || cancel.paymentMethod}. This records the refund; it does not send money.</span></label>}<label className="block"><span className="label">Refund reference</span><input className="field" maxLength={120} value={refundReference} onChange={e => setRefundReference(e.target.value)} /></label><div className="consult-dialog-actions"><button type="button" className="btn" disabled={saving} onClick={() => setCancel(null)}>Keep consultation</button><button className="btn btn-danger" disabled={saving}>{saving ? "Cancelling…" : "Confirm cancellation"}</button></div></form></Dialog>}
  </div>;
}
