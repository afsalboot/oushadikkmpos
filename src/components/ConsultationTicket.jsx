"use client";
/* Plain images are required because this markup is copied to the isolated print frame. */
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { printThermalReceipt } from "@/components/ThermalReceiptPrinter";
import { consultationTokenNumber } from "@/lib/consultation";
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value || 0);
const METHOD_LABELS = { CASH: "Cash", UPI: "UPI", BANK: "Bank transfer", CARD: "Card" };
const zone = { timeZone: "Asia/Kolkata" };
const day = (value) => new Intl.DateTimeFormat("en-IN", { ...zone, day: "numeric", month: "short", year: "numeric" }).format(value);
const time = (value) => new Intl.DateTimeFormat("en-IN", { ...zone, hour: "numeric", minute: "2-digit" }).format(value);
const validDate = (value) => { const parsed = value ? new Date(value) : null; return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null; };

// Compact token ticket for thermal printers: the token number sits beside the
// doctor and patient so the slip stays short. Pure black only: no greys or fills.
export function ConsultationTicket({ record, receipt = record.receiptSnapshot || {}, includeFee = false, printedAt }) {
  const store = record.storeSnapshot || {};
  const storeName = (store.name || "Oushadhi").replace(/\bOushadi\b/gi, "Oushadhi");
  const token = consultationTokenNumber(record);
  const cancelled = record.status === "CANCELLED";
  const printed = validDate(printedAt) || new Date();
  const issued = validDate(record.createdAt) || printed;
  // A reprint keeps the original issue time and notes when it was printed again.
  const reprinted = printed.getTime() - issued.getTime() > 5 * 60 * 1000;
  const patient = record.patient || {};
  const patientLine = [patient.age != null && `${patient.age} yrs`, patient.gender, patient.phone].filter(Boolean).join(" · ");
  const contact = [receipt.showAddress !== false && store.address, receipt.showPhone !== false && store.phone].filter(Boolean).join(" · ");
  const uploadedLogo = receipt.showLogo && store.logoUrl;
  return <div className="thermal-receipt token-ticket" data-receipt-width={receipt.width || "80mm"}>
    {/* Blank lead-in above the logo, marked like the cut space at the bottom. */}
    <div className="token-top-space" aria-hidden="true"><span className="receipt-end-mark" /></div>
    <header className="receipt-center">
      {uploadedLogo
        ? <img className="receipt-logo receipt-logo-upload" src={store.logoUrl} alt={storeName} />
        : <img className="receipt-logo" src="/brand/oushadhi-receipt-logo.svg" alt="Oushadhi" loading="eager" />}
      {contact && <p className="token-small">{contact}</p>}
    </header>
    <section className="token-main">
      <div className={`token-box ${cancelled ? "is-cancelled" : ""}`}>
        <span className="token-label">OP Token</span>
        <strong className="token-number">{token}</strong>
      </div>
      <div className="token-people">
        <strong>{record.doctorSnapshot?.name}</strong>
        {record.doctorSnapshot?.qualification && <span>{record.doctorSnapshot.qualification}</span>}
        <strong className="token-patient">{patient.name}</strong>
        {patientLine && <span>{patientLine}</span>}
      </div>
    </section>
    {cancelled && <p className="token-cancelled">CANCELLED{record.refundedAmount > 0 && <span className="token-refund"><span className="token-refund-sep"> · </span>Refunded {money(record.refundedAmount)}</span>}</p>}
    <dl className="token-meta">
      <div><dt>{record.opNumber}</dt><dd>{day(issued)}, {time(issued)}</dd></div>
      {(receipt.showCashier !== false || includeFee) && <div>
        <dt>{receipt.showCashier !== false && (record.creatorSnapshot?.name || "Staff")}</dt>
        {includeFee && <dd className="token-fee">Fee {money(record.consultationFee)} · {METHOD_LABELS[record.paymentMethod] || record.paymentMethod}</dd>}
      </div>}
      {reprinted && <div><dt>Reprinted</dt><dd>{day(printed)}, {time(printed)}</dd></div>}
    </dl>
    <footer className="receipt-center token-footer">
      {receipt.footerLine1 && <p>{receipt.footerLine1}</p>}
      {receipt.footerLine2 && <p>{receipt.footerLine2}</p>}
      <div className="receipt-cut-space" aria-hidden="true"><span className="receipt-end-mark" /></div>
    </footer>
  </div>;
}
export default function ConsultationPrintButton({ record, receipt }) {
  const source = useRef(null), started = useRef(false), [printing, setPrinting] = useState(false);
  const [includeFee, setIncludeFee] = useState(false);
  const [printedAt, setPrintedAt] = useState(() => new Date());
  useEffect(() => { if (!printing || !source.current || started.current) return; started.current = true; printThermalReceipt(source.current, () => { started.current = false; setPrinting(false); }); }, [printing]);
  return <><label className="flex w-full items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--green)]" checked={includeFee} disabled={printing} onChange={event => setIncludeFee(event.target.checked)} />Include consultation fee in print</label><button type="button" className="btn" disabled={printing} onClick={() => { setPrintedAt(new Date()); setPrinting(true); }}><Printer size={16} />{printing ? "Preparing…" : "Print Ticket"}</button>{printing && <div className="hidden" ref={source} aria-hidden="true"><ConsultationTicket record={record} receipt={receipt} includeFee={includeFee} printedAt={printedAt} /></div>}</>;
}
