import test from "node:test";
import assert from "node:assert/strict";
import { cardLayout, flowValue, formatCell, formatKpi, humanize, periodLabel, tone, visibleKpis } from "../src/lib/report-display.js";

test("system codes read as words, acronyms and real names stay as they are", () => {
  assert.equal(humanize("COMMERCIAL_INVOICE"), "Commercial invoice");
  assert.equal(humanize("NON_GST_SUPPLIER"), "Non GST supplier");
  assert.equal(humanize("BANK"), "Bank transfer");
  assert.equal(humanize("UPI"), "UPI");
  assert.equal(humanize("Arishtam"), "Arishtam");
});

test("only code columns are humanized; batch numbers and invoices are kept", () => {
  assert.equal(formatCell({ batch: "OPENING" }, { key: "batch" }).text, "OPENING");
  assert.equal(formatCell({ documentType: "COMMERCIAL_INVOICE" }, { key: "documentType" }).text, "Commercial invoice");
  assert.deepEqual(formatCell({ status: "Out of Stock" }, { key: "status" }), { text: "Out of Stock", tone: "red" });
  assert.equal(tone("FINALIZED"), "green");
  assert.equal(tone("Expiring Soon"), "amber");
});

test("cells format money, units, rates, days left and signed stock", () => {
  assert.equal(formatCell({ total: 1234.5 }, { key: "total", type: "money" }).text, "₹1,234.50");
  assert.equal(formatCell({ stockValue: null }, { key: "stockValue", type: "moneyNullable" }).text, "Cost unavailable");
  assert.equal(formatCell({ open: 23350, baseUnit: "ml" }, { key: "open", unitKey: "baseUnit" }).text, "23,350 ml");
  assert.equal(formatCell({ rate: 12 }, { key: "rate" }).text, "12%");
  assert.deepEqual(formatCell({ daysLeft: -3 }, { key: "daysLeft" }), { text: "Expired 3 days ago", tone: "red" });
  assert.deepEqual(formatCell({ daysLeft: 20 }, { key: "daysLeft" }), { text: "20 days", tone: "amber" });
  const moved = formatCell({ quantity: -900, unit: "ml" }, { key: "quantity", unitKey: "unit" }, { signed: true });
  assert.equal(moved.text, "-900 ml");
  assert.equal(moved.tone, "red");
  assert.equal(formatCell({ looseSold: 0, baseUnit: "g" }, { key: "looseSold", unitKey: "baseUnit" }).muted, true);
  assert.equal(formatCell({ moneyIn: 0 }, { key: "moneyIn", type: "money" }).text, "—");
  assert.deepEqual(flowValue({ moneyIn: 0, moneyOut: 320 }), { text: "−₹320.00", tone: "red" });
});

test("KPIs format text quantities and hide unused external-purchase figures", () => {
  assert.equal(formatKpi({ value: "23350 ml" }), "23,350 ml");
  assert.equal(formatKpi({ value: 4005, type: "money" }), "₹4,005.00");
  const kpis = [{ label: "Gross Sales", value: 10 }, { label: "External Purchase Sales", value: 0 }, { label: "External Purchase Cost", value: 0 }];
  assert.deepEqual(visibleKpis(kpis).map((item) => item.label), ["Gross Sales"]);
  kpis[1].value = 5;
  assert.equal(visibleKpis(kpis).length, 3);
});

test("phone cards pick a title, value and badge and keep every other column", () => {
  const columns = ["invoice", "date", "customer", "items", "total", "status", "gst"].map((key) => ({ key, ...(key === "total" || key === "gst" ? { type: "money" } : {}), ...(key === "date" ? { type: "date" } : {}) }));
  const layout = cardLayout("sales", columns);
  assert.equal(layout.title, "invoice");
  assert.equal(layout.value, "total");
  assert.equal(layout.badge, "status");
  assert.deepEqual(layout.details.map((column) => column.key), ["items", "gst"]);
  const fallback = cardLayout("unknown-report", [{ key: "name" }, { key: "amount", type: "money" }]);
  assert.equal(fallback.title, "name");
  assert.equal(fallback.value, "amount");
});

test("period label collapses a single day", () => {
  assert.equal(periodLabel("2026-12-20", "2026-12-20"), "20 Dec 2026");
  assert.match(periodLabel("2026-11-21", "2026-12-20"), /21 Nov 2026 – 20 Dec 2026/);
});
