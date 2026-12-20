"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";

/*
 * One branded calendar for every <input type="date"> in the app, without
 * changing the form code. The input stays the source of truth: picking a day
 * writes its value the way typing would (React's onChange fires as usual).
 * Desktop: a popover under the field (you can still type the date).
 * Phones: a bottom sheet with large day buttons.
 * Opt out with <input type="date" data-native>.
 */

const SELECTOR = 'input[type="date"]:not([data-native])';
const SHEET_QUERY = "(max-width: 639px)";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const pad = (value) => String(value).padStart(2, "0");
const iso = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
const todayIso = () => {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth(), now.getDate());
};
function parse(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}
function shift(value, { days = 0, months = 0 }) {
  const parts = parse(value);
  const date = new Date(parts.year, parts.month + months, 1);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(parts.day, lastDay) + days);
  return iso(date.getFullYear(), date.getMonth(), date.getDate());
}
const longDate = (value) => {
  const parts = parse(value);
  if (!parts) return "";
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    .format(new Date(parts.year, parts.month, parts.day));
};
const inRange = (value, min, max) => (!min || value >= min) && (!max || value <= max);

// Visible label text without help/tooltip buttons or the required "*".
function labelText(element) {
  if (!element) return "";
  const copy = element.cloneNode(true);
  copy.querySelectorAll("button, [aria-hidden='true'], svg").forEach((node) => node.remove());
  return copy.textContent.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function fieldLabel(input) {
  const label = input.closest("label");
  return (
    input.getAttribute("aria-label") ||
    labelText(label?.querySelector(".label")) ||
    labelText(label?.querySelector(":scope > span")) ||
    (input.id && labelText(document.querySelector(`label[for="${CSS.escape(input.id)}"]`))) ||
    input.getAttribute("title") ||
    "Pick a date"
  );
}

function setValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function place(input) {
  const rect = input.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top0 = viewport?.offsetTop || 0;
  const left0 = viewport?.offsetLeft || 0;
  const height = viewport?.height || window.innerHeight;
  const width = viewport?.width || window.innerWidth;
  const panelWidth = 304;
  const panelHeight = 372;
  const below = top0 + height - rect.bottom;
  const openUp = below < panelHeight + 12 && rect.top - top0 > below;
  return {
    left: Math.min(Math.max(left0 + 12, rect.left), left0 + width - panelWidth - 12),
    top: openUp ? Math.max(top0 + 8, rect.top - panelHeight - 6) : rect.bottom + 6,
    openUp,
  };
}

export default function DatePickerEnhancer() {
  const [picker, setPicker] = useState(null); // { input, label, sheet, value, min, max, required, geometry }
  const [view, setView] = useState({ year: 2000, month: 0 });
  const [mode, setMode] = useState("day");
  const [focusDate, setFocusDate] = useState("");
  const pickerRef = useRef(null);
  const panelRef = useRef(null);
  const keyboardRef = useRef(false);

  function close({ focus = false } = {}) {
    const current = pickerRef.current;
    pickerRef.current = null;
    setPicker(null);
    if (current?.input) {
      current.input.removeAttribute("data-picker-open");
      current.input.setAttribute("aria-expanded", "false");
      if (focus && current.input.isConnected && !current.sheet) current.input.focus({ preventScroll: true });
    }
  }

  function open(input, { keyboard = false } = {}) {
    if (input.disabled || input.readOnly) return;
    if (pickerRef.current?.input === input) return close({ focus: true });
    if (pickerRef.current) pickerRef.current.input.removeAttribute("data-picker-open");
    const value = parse(input.value) ? input.value : "";
    const min = input.min || "";
    const max = input.max || "";
    let start = value || todayIso();
    if (!inRange(start, min, max)) start = min && start < min ? min : max || start;
    const parts = parse(start);
    const sheet = window.matchMedia(SHEET_QUERY).matches;
    const next = { input, label: fieldLabel(input), sheet, value, min, max, required: input.required, geometry: sheet ? null : place(input) };
    pickerRef.current = next;
    keyboardRef.current = keyboard || sheet;
    input.setAttribute("data-picker-open", "true");
    input.setAttribute("aria-expanded", "true");
    setPicker(next);
    setView({ year: parts.year, month: parts.month });
    setMode("day");
    setFocusDate(start);
  }

  function pick(value) {
    const current = pickerRef.current;
    if (!current) return;
    setValue(current.input, value);
    close({ focus: true });
  }

  useEffect(() => {
    const isDate = (target) => target?.matches?.(SELECTOR);
    const onPointerDown = (event) => {
      if (isDate(event.target)) {
        // Touch: no focus, so no keyboard and no OS date wheel; the sheet opens on click.
        if (event.pointerType !== "mouse" && !event.target.disabled && !event.target.readOnly) event.preventDefault();
        return;
      }
      const current = pickerRef.current;
      if (!current || panelRef.current?.contains(event.target)) return;
      if (current.sheet) return; // closes on the scrim's click instead
      close();
    };
    const onClick = (event) => {
      if (!isDate(event.target)) return;
      if (event.target.disabled || event.target.readOnly) return;
      event.preventDefault(); // stops the browser's own picker
      if (pickerRef.current?.input !== event.target) open(event.target);
    };
    const onKeyDown = (event) => {
      const current = pickerRef.current;
      if (isDate(event.target)) {
        if ((event.altKey && event.key === "ArrowDown") || event.key === "F4") {
          event.preventDefault();
          open(event.target, { keyboard: true });
        } else if (event.key === "Escape" && current?.input === event.target) {
          event.preventDefault();
          event.stopPropagation();
          close({ focus: true });
        } else if (event.key === "Tab" && current?.input === event.target) {
          close();
        }
        return;
      }
      if (event.key === "Escape" && current && panelRef.current?.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        close({ focus: true });
      }
    };
    const onFocusIn = (event) => {
      const current = pickerRef.current;
      if (!current || current.sheet) return;
      if (event.target === current.input || panelRef.current?.contains(event.target)) return;
      close();
    };
    // Typing in the field moves the calendar along with it.
    const onInput = (event) => {
      const current = pickerRef.current;
      if (!current || event.target !== current.input) return;
      const parts = parse(current.input.value);
      const next = { ...current, value: parts ? current.input.value : "" };
      pickerRef.current = next;
      setPicker(next);
      if (parts) {
        setView({ year: parts.year, month: parts.month });
        setFocusDate(current.input.value);
      }
    };
    const reposition = (event) => {
      const current = pickerRef.current;
      if (!current || current.sheet) return;
      if (event?.target && panelRef.current?.contains(event.target)) return;
      if (!current.input.isConnected) return close();
      const next = { ...current, geometry: place(current.input) };
      pickerRef.current = next;
      setPicker(next);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("input", onInput, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("input", onInput, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
    // Handlers read the open picker through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard users: keep focus on the highlighted day.
  useLayoutEffect(() => {
    if (!picker || !keyboardRef.current || mode !== "day") return;
    panelRef.current?.querySelector(`[data-date="${focusDate}"]`)?.focus({ preventScroll: true });
  }, [picker, focusDate, mode, view]);

  if (!picker) return null;
  const { value, min, max, required, sheet, label, geometry } = picker;
  const today = todayIso();

  function moveFocus(next) {
    keyboardRef.current = true;
    const parts = parse(next);
    setFocusDate(next);
    if (parts.year !== view.year || parts.month !== view.month) setView({ year: parts.year, month: parts.month });
  }
  function onGridKey(event) {
    const moves = {
      ArrowLeft: { days: -1 }, ArrowRight: { days: 1 }, ArrowUp: { days: -7 }, ArrowDown: { days: 7 },
      PageUp: event.shiftKey ? { months: -12 } : { months: -1 },
      PageDown: event.shiftKey ? { months: 12 } : { months: 1 },
    };
    if (moves[event.key]) {
      event.preventDefault();
      moveFocus(shift(focusDate, moves[event.key]));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const weekday = new Date(...Object.values(parse(focusDate))).getDay();
      moveFocus(shift(focusDate, { days: event.key === "Home" ? -weekday : 6 - weekday }));
    }
  }
  function step(direction) {
    if (mode === "day") {
      const date = new Date(view.year, view.month + direction, 1);
      setView({ year: date.getFullYear(), month: date.getMonth() });
    } else {
      setView({ ...view, year: view.year + direction * (mode === "year" ? 12 : 1) });
    }
  }

  const first = new Date(view.year, view.month, 1).getDay();
  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(view.year, view.month, index - first + 1);
    return { value: iso(date.getFullYear(), date.getMonth(), date.getDate()), day: date.getDate(), outside: date.getMonth() !== view.month };
  });
  const rows = Array.from({ length: 6 }, (_, index) => days.slice(index * 7, index * 7 + 7))
    .filter((row, index) => index < 5 || !row.every((cell) => cell.outside));
  const yearStart = view.year - (view.year % 12);
  const minParts = parse(min);
  const maxParts = parse(max);
  const monthAllowed = (month) =>
    (!minParts || view.year > minParts.year || (view.year === minParts.year && month >= minParts.month)) &&
    (!maxParts || view.year < maxParts.year || (view.year === maxParts.year && month <= maxParts.month));
  const yearAllowed = (year) => (!minParts || year >= minParts.year) && (!maxParts || year <= maxParts.year);
  const title =
    mode === "day" ? `${MONTHS[view.month]} ${view.year}` : mode === "month" ? String(view.year) : `${yearStart} – ${yearStart + 11}`;

  const body = (
    <>
      <div className="dp-head">
        <button
          type="button"
          className="dp-title"
          aria-live="polite"
          onClick={() => setMode(mode === "day" ? "month" : mode === "month" ? "year" : "day")}
          aria-label={mode === "year" ? "Back to days" : `Choose ${mode === "day" ? "month" : "year"}, ${title}`}
        >
          <span>{title}</span>
          <ChevronDown size={16} className={mode === "day" ? "" : "rotate-180"} aria-hidden="true" />
        </button>
        <div className="dp-steps">
          <button type="button" className="dp-step" onClick={() => step(-1)} aria-label={mode === "day" ? "Previous month" : mode === "month" ? "Previous year" : "Earlier years"}><ChevronLeft size={18} /></button>
          <button type="button" className="dp-step" onClick={() => step(1)} aria-label={mode === "day" ? "Next month" : mode === "month" ? "Next year" : "Later years"}><ChevronRight size={18} /></button>
        </div>
      </div>
      {mode === "day" && (
        <div className="dp-grid" role="grid" aria-label={title} onKeyDown={onGridKey}>
          <div className="dp-row dp-weekdays" role="row">
            {WEEKDAYS.map((day) => <span key={day} role="columnheader" aria-label={day}>{day}</span>)}
          </div>
          {rows.map((row, index) => (
            <div className="dp-row" role="row" key={index}>
              {row.map((cell) => {
                const disabled = !inRange(cell.value, min, max);
                return (
                  <button
                    key={cell.value}
                    type="button"
                    role="gridcell"
                    data-date={cell.value}
                    tabIndex={cell.value === focusDate ? 0 : -1}
                    disabled={disabled}
                    aria-selected={cell.value === value}
                    aria-current={cell.value === today ? "date" : undefined}
                    aria-label={longDate(cell.value)}
                    className={`dp-day${cell.outside ? " is-outside" : ""}`}
                    onClick={() => pick(cell.value)}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {mode === "month" && (
        <div className="dp-picks">
          {MONTHS.map((name, month) => (
            <button
              key={name}
              type="button"
              disabled={!monthAllowed(month)}
              aria-pressed={parse(value)?.year === view.year && parse(value)?.month === month}
              data-current={view.year === new Date().getFullYear() && month === new Date().getMonth()}
              className="dp-pick"
              onClick={() => { setView({ ...view, month }); setMode("day"); }}
            >
              {name.slice(0, 3)}
            </button>
          ))}
        </div>
      )}
      {mode === "year" && (
        <div className="dp-picks">
          {Array.from({ length: 12 }, (_, index) => yearStart + index).map((year) => (
            <button
              key={year}
              type="button"
              disabled={!yearAllowed(year)}
              aria-pressed={parse(value)?.year === year}
              data-current={year === new Date().getFullYear()}
              className="dp-pick"
              onClick={() => { setView({ ...view, year }); setMode("month"); }}
            >
              {year}
            </button>
          ))}
        </div>
      )}
      <div className="dp-foot">
        {!required && value ? (
          <button type="button" className="dp-link is-muted" onClick={() => pick("")}>Clear</button>
        ) : <span />}
        <button type="button" className="dp-link" disabled={!inRange(today, min, max)} onClick={() => pick(today)}>Today</button>
      </div>
    </>
  );

  // Render inside an open modal <dialog> so the calendar is not inert behind it.
  const portalHost = picker.input.closest("dialog[open]") || document.body;

  if (sheet) {
    return createPortal(
      <div className="dp-scrim" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        <div ref={panelRef} className="dp-panel is-sheet" role="dialog" aria-label={label}>
          <div className="dp-sheet-head">
            <span className="dp-grab" aria-hidden="true" />
            <div className="min-w-0">
              <p className="dp-sheet-label">{label}</p>
              <p className="dp-sheet-value">{value ? longDate(value) : "No date chosen"}</p>
            </div>
            <button type="button" className="dp-close" onClick={() => close()} aria-label="Close"><X size={18} /></button>
          </div>
          {body}
        </div>
      </div>,
      portalHost,
    );
  }

  return createPortal(
    <div
      ref={panelRef}
      className={`dp-panel${geometry.openUp ? " is-up" : ""}`}
      role="dialog"
      aria-label={label}
      style={{ left: geometry.left, top: geometry.top }}
    >
      {body}
    </div>,
    portalHost,
  );
}
