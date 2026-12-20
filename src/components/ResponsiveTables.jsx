"use client";
import { useEffect } from "react";

// On phones, data tables inside the workspace are shown as one card per row
// (see `table[data-rt]` in globals.css). This labels each cell with its column
// heading so the card can show "Heading  value" pairs. Tables that hold form
// inputs, or that opt out with data-keep-table, stay as tables.
function labelTables(root) {
  for (const table of root.querySelectorAll("table:not([data-keep-table])")) {
    if (table.closest(".fixed, [role='dialog'], [data-keep-table]")) continue;
    const body = table.tBodies[0];
    if (!body || body.querySelector("input:not([type='checkbox']), select, textarea")) {
      table.removeAttribute("data-rt");
      continue;
    }
    const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
    if (!headRow) continue;
    const labels = [];
    for (const cell of headRow.cells) {
      const text = cell.textContent.replace(/\s+/g, " ").trim();
      for (let span = 0; span < (cell.colSpan || 1); span += 1) labels.push(text);
    }
    table.setAttribute("data-rt", "cards");
    for (const tbody of table.tBodies) {
      for (const row of tbody.rows) {
        let index = 0;
        for (const cell of row.cells) {
          const label = cell.colSpan > 1 && cell.colSpan >= labels.length - 1 ? "" : labels[index] || "";
          if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
          index += cell.colSpan || 1;
        }
      }
    }
  }
}

export default function ResponsiveTables() {
  useEffect(() => {
    const root = document.querySelector("main");
    if (!root) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        labelTables(root);
      });
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
