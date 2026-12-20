// Presentation helpers for the generic report renderer: turn the raw
// columns/rows the report API returns into readable text, tones and card layouts.

const moneyFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const numberFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const money = (value) => moneyFormat.format(Number(value || 0));
export const number = (value) => numberFormat.format(Number(value || 0));
export const shortDate = (value) => {
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? dateFormat.format(parsed) : "—";
};

// Reports that read current stock and ignore the date range.
export const LIVE_REPORTS = new Set(["inventory", "inventory-valuation", "low-stock", "batches", "expiry", "opened-stock"]);

// Columns whose values are system codes (SALE, COMMERCIAL_INVOICE…) rather than names.
const ENUM_KEYS = new Set(["documentType", "status", "category", "classification", "saleType", "payment", "method", "source", "type", "direction", "paymentStatus", "quality", "taxType", "role", "costBasis", "customerType"]);
const BADGE_KEYS = new Set(["status", "paymentStatus", "direction"]);
const KEEP_UPPER = new Set(["UPI", "GST", "IGST", "CGST", "SGST", "UTGST", "HSN", "B2B", "B2C", "SKU", "OP", "NEFT", "RTGS", "IMPS"]);
const LABELS = {
  CASH: "Cash", UPI: "UPI", CARD: "Card", BANK: "Bank transfer", CREDIT: "Credit", SPLIT: "Split",
  MANUAL: "Manual", PURCHASE: "Purchase-linked", PACKAGE: "Package", LOOSE: "Loose", MIXTURE: "Mixture",
  MIXED: "Mixed invoice", IN: "In", OUT: "Out", WALK_IN: "Walk-in",
};

export function humanize(value) {
  if (typeof value !== "string" || !/^[A-Z][A-Z0-9_]*$/.test(value) || value.length < 2) return value;
  if (LABELS[value]) return LABELS[value];
  return value.split("_").filter(Boolean).map((word, index) => {
    if (KEEP_UPPER.has(word)) return word;
    const lower = word.toLowerCase();
    return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  }).join(" ");
}

const GREEN = /^(completed|finalized|paid|active|in stock|in|received|issued)$/;
const AMBER = /^(low stock|expiring soon|partial|pending|draft|partially paid|on hold)$/;
const RED = /^(out of stock|expired|cancelled|void|voided|unpaid|out|inactive|refunded|disabled)$/;
export function tone(value) {
  const text = String(humanize(value) ?? "").trim().toLowerCase();
  if (GREEN.test(text)) return "green";
  if (AMBER.test(text)) return "amber";
  if (RED.test(text)) return "red";
  return "";
}

export const isBadgeColumn = (column) => BADGE_KEYS.has(column.key);
export function isNumericColumn(column, rows = []) {
  if (column.type?.startsWith("money") || column.unitKey) return true;
  if (column.type === "date") return false;
  return rows.some((row) => typeof row[column.key] === "number");
}

// Returns { text, tone, muted } for one cell; `signed` marks stock quantities
// whose sign carries meaning (stock in vs out).
export function formatCell(row, column, { signed = false } = {}) {
  const value = row[column.key];
  const empty = value === null || value === undefined || value === "";
  if (column.type === "moneyNullable" && empty) return { text: "Cost unavailable", muted: true };
  if (empty) return { text: "—", muted: true };
  if (column.type?.startsWith("money")) {
    if ((column.key === "moneyIn" || column.key === "moneyOut") && Number(value) === 0) return { text: "—", muted: true };
    return { text: money(value), tone: Number(value) < 0 ? "red" : "" };
  }
  if (column.type === "date") return { text: shortDate(value) };
  if (column.key === "daysLeft" && typeof value === "number") {
    if (value < 0) return { text: `Expired ${number(-value)} ${-value === 1 ? "day" : "days"} ago`, tone: "red" };
    if (value === 0) return { text: "Expires today", tone: "red" };
    return { text: `${number(value)} ${value === 1 ? "day" : "days"}`, tone: value <= 30 ? "amber" : "" };
  }
  if (typeof value === "number") {
    const unit = column.unitKey ? ` ${row[column.unitKey] || ""}`.trimEnd() : column.key === "rate" ? "%" : "";
    const sign = signed && value > 0 ? "+" : "";
    // Zero quantities are greyed so the real figures stand out in wide tables.
    return { text: `${sign}${number(value)}${unit}`, tone: signed ? (value < 0 ? "red" : value > 0 ? "green" : "") : "", muted: value === 0 };
  }
  const text = ENUM_KEYS.has(column.key) ? humanize(value) : String(value);
  return { text, tone: isBadgeColumn(column) ? tone(value) : "" };
}

// KPI values arrive as numbers, money, or text such as "23350 ml".
export function formatKpi(item) {
  if (item.type === "money") return money(item.value);
  if (typeof item.value === "number") return number(item.value);
  const match = typeof item.value === "string" && item.value.match(/^(-?\d+(?:\.\d+)?)(\s.*)?$/);
  return match ? `${number(match[1])}${match[2] || ""}` : (item.value ?? "0");
}

// The external-purchase KPIs only matter once external purchases exist.
export function visibleKpis(items = []) {
  const external = items.filter((item) => /^External Purchase/i.test(item.label));
  const unused = external.length > 0 && external.every((item) => !Number(item.value));
  return unused ? items.filter((item) => !external.includes(item)) : items;
}

// How each report's rows read as phone cards: a title, a meta line, the headline
// value and a status badge. Every other column goes in the details list.
const CARDS = {
  "gst-register": { title: "invoice", meta: ["customer", "date", "description"], value: "total", badge: "status", first: ["hsn", "quantity", "rate", "taxable", "tax", "invoiceTotal", "paymentStatus"] },
  "hsn-summary": { title: "hsn", titlePrefix: "HSN ", meta: ["classification", "rate"], value: "total", first: ["quantity", "taxable", "tax", "placeOfSupply"] },
  sales: { title: "invoice", meta: ["customer", "date"], value: "total", badge: "status", first: ["items", "payment", "saleType", "gst"] },
  "wholesale-sales": { title: "invoice", meta: ["customer", "date"], value: "total" },
  "product-sales": { title: "product", meta: ["category"], value: "revenue", first: ["packageSold", "looseSold", "totalSales", "wholesalePaid"] },
  "payment-methods": { title: "method", meta: ["transactions"], value: "amount" },
  "loose-sales": { title: "product", meta: ["category"], value: "revenue" },
  "custom-mix": { title: "mixName", meta: ["customer", "date"], value: "price" },
  "mix-ingredients": { title: "product", meta: ["category"], value: "revenue" },
  "service-fees": { title: "invoice", meta: ["customer", "date"], value: "totalFees" },
  inventory: { title: "product", meta: ["category", "package"], value: "totalBaseStock", badge: "status" },
  "inventory-valuation": { title: "product", meta: ["availableStock"], value: "sellingValue" },
  "low-stock": { title: "product", meta: ["category"], value: "shortage", badge: "status" },
  batches: { title: "product", meta: ["batch", "supplier"], value: "total", badge: "status", first: ["sealed", "open", "expiryDate", "manufacturingDate"] },
  expiry: { title: "product", meta: ["batch", "expiryDate"], value: "daysLeft", badge: "status" },
  "opened-stock": { title: "product", meta: ["batch"], value: "open" },
  "stock-movement": { title: "product", meta: ["type", "date"], value: "quantity", signed: ["quantity"] },
  "stock-adjustments": { title: "product", meta: ["reason", "date"], value: "quantity", badge: "direction", signed: ["quantity"] },
  purchases: { title: "purchase", meta: ["supplier", "date"], value: "total", badge: "status" },
  suppliers: { title: "supplier", meta: ["purchases"], value: "purchaseValue" },
  expenses: { title: "category", meta: ["expense", "date"], value: "amount" },
  "cash-flow": { title: "party", meta: ["reference", "date"], value: "flow" },
  customers: { title: "customer", meta: ["lastPurchase"], value: "totalSpent" },
  staff: { title: "staff", meta: ["role"], value: "salesValue", badge: "status" },
};

export function cardLayout(report, columns = []) {
  const keys = new Set(columns.map((column) => column.key));
  const preset = CARDS[report] || {};
  const firstText = columns.find((column) => !column.type)?.key || columns[0]?.key;
  const lastMoney = [...columns].reverse().find((column) => column.type?.startsWith("money"))?.key;
  const title = keys.has(preset.title) ? preset.title : firstText;
  const value = preset.value === "flow" ? "flow" : keys.has(preset.value) ? preset.value : lastMoney;
  const badge = keys.has(preset.badge) ? preset.badge : keys.has("status") ? "status" : null;
  const meta = (preset.meta || []).filter((key) => keys.has(key) && key !== title);
  const used = new Set([title, value, badge, ...meta, ...(value === "flow" ? ["moneyIn", "moneyOut"] : [])]);
  // The most useful columns lead the details; the rest keep the report's order.
  const rank = (column) => { const index = (preset.first || []).indexOf(column.key); return index < 0 ? Infinity : index; };
  const details = columns.filter((column) => !used.has(column.key)).map((column, index) => ({ column, index })).sort((a, b) => rank(a.column) - rank(b.column) || a.index - b.index).map(({ column }) => column);
  return { title, titlePrefix: preset.titlePrefix || "", meta, value, badge, signed: new Set(preset.signed || []), details };
}

// Cash flow rows carry money in or out; the card shows one signed amount.
export function flowValue(row) {
  const amount = Number(row.moneyIn || 0) - Number(row.moneyOut || 0);
  return { text: `${amount > 0 ? "+" : amount < 0 ? "−" : ""}${money(Math.abs(amount))}`, tone: amount > 0 ? "green" : amount < 0 ? "red" : "" };
}

export function periodLabel(dateFrom, dateTo) {
  if (!dateFrom || !dateTo) return "";
  const from = shortDate(`${dateFrom}T00:00:00`), to = shortDate(`${dateTo}T00:00:00`);
  return from === to ? from : `${from} – ${to}`;
}
