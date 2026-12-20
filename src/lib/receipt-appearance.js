import { receiptLayout } from "./receipt-layout.js";

export const RECEIPT_FONTS = [
  ["ARIAL", "Arial (original)", "Arial,sans-serif"],
  ["VERDANA", "Verdana", "Verdana,sans-serif"],
  ["TAHOMA", "Tahoma", "Tahoma,sans-serif"],
  ["COURIER_NEW", "Courier New", "'Courier New',monospace"],
  ["TIMES_NEW_ROMAN", "Times New Roman", "'Times New Roman',serif"],
];

export const RECEIPT_APPEARANCE_DEFAULTS = { font: "ARIAL", intensity: 0 };

export function receiptAppearanceErrors(receipt) {
  const errors = {};
  if (!RECEIPT_FONTS.some(([key]) => key === receipt?.font)) {
    errors["receipt.font"] = "Choose a receipt font from the list.";
  }
  if (!Number.isInteger(receipt?.intensity) || receipt.intensity < 0 || receipt.intensity > 100) {
    errors["receipt.intensity"] = "Print intensity must be a whole number from 0 to 100%.";
  }
  return errors;
}

export function receiptAppearance(receipt = {}) {
  const font = RECEIPT_FONTS.find(([key]) => key === receipt?.font) || RECEIPT_FONTS[0];
  const intensity = Number.isFinite(receipt?.intensity)
    ? Math.max(0, Math.min(100, receipt.intensity)) : 0;
  // Black is already at maximum opacity. Grow ink strokes instead of fading it.
  const spread = Number((intensity * 0.0045).toFixed(4));
  return { fontFamily: font[2], intensity, textStroke: spread };
}

// Shared by the preview, browser printing and Electron's copied print document.
// Only allowlisted font stacks and bounded numbers enter the stylesheet.
export function receiptDocument(html, receipt = {}) {
  const layout = receiptLayout(receipt || {});
  const appearance = receiptAppearance(receipt);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Receipt print</title><style>
    *{box-sizing:border-box}
    html,body{margin:0!important;padding:0!important;width:100%;max-width:${layout.paper}mm;min-height:0!important;background:#fff;color:#000;font-family:${appearance.fontFamily};overflow:visible}
    .thermal-receipt{display:block!important;position:static!important;width:${layout.content}mm;max-width:100%;height:auto!important;min-height:0!important;margin:0;padding:0 2mm;font-size:12px;line-height:1.4;overflow:visible;break-after:avoid;page-break-after:avoid;-webkit-text-stroke:${appearance.textStroke}px #000;font-variant-numeric:tabular-nums}
    /* Thermal heads print only solid black: no greys, opacity, filters or shadows
       (they make Windows halftone the page into faint dots). */
    .thermal-receipt,.thermal-receipt *{color:#000!important;text-shadow:none!important;filter:none!important}
    .thermal-receipt small{display:block;font-size:11px;line-height:1.35}
    .receipt-logo{display:block;width:${layout.logo}mm;max-width:100%;height:auto;max-height:17mm;object-fit:contain;margin:0 auto 1mm}
    /* Exception: an uploaded colour logo is thresholded to pure black, not left grey. */
    .thermal-receipt .receipt-logo-upload{filter:grayscale(1) contrast(20)!important}
    .receipt-center{text-align:center;overflow-wrap:anywhere}
    footer.receipt-center{break-inside:avoid;page-break-inside:avoid}
    .receipt-cut-space{display:flex!important;align-items:flex-end;justify-content:center;height:10mm!important;min-height:10mm!important;flex:none;break-inside:avoid;page-break-inside:avoid}
    .receipt-end-mark{display:block;width:4mm;border-bottom:0.25mm solid #000}
    .receipt-center h1{font-size:18px;line-height:1.1;margin:0}
    .receipt-center p{margin:1px 0}
    .receipt-center small{display:block;margin-top:5px}
    .receipt-rule{border-top:1px dashed #000;margin:8px 0}
    .receipt-meta,.receipt-totals{margin:0}
    .receipt-meta div,.receipt-totals div,.receipt-item div{display:flex;justify-content:space-between;gap:8px}
    .receipt-meta dt,.receipt-totals dt{font-weight:400;flex:0 0 auto}
    .receipt-meta dd,.receipt-totals dd{margin:0;min-width:0;flex:1;text-align:right;font-weight:700;overflow-wrap:anywhere}
    .receipt-item{margin:0 0 7px;break-inside:avoid}
    .receipt-item strong{display:block;margin-bottom:1px;font-weight:700}
    .receipt-item span{min-width:0;flex:1;max-width:50mm;overflow-wrap:anywhere}
    .receipt-item b{flex:0 0 auto;white-space:nowrap;font-weight:700}
    .receipt-grand{font-size:16px;font-weight:700;border-top:1.5px solid #000;margin-top:5px;padding-top:5px}
    .receipt-totals .receipt-grand dt{font-weight:700}
    @page{size:auto;margin:0}
  </style></head><body>${html}</body></html>`;
}
