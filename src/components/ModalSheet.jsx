"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

// Open sheets, newest last, so Escape only closes the one on top.
const openSheets = [];

/**
 * Shared modal surface: centred dialog (or right-hand drawer) on desktop,
 * bottom sheet on phones. Header and footer stay put; only the body scrolls.
 */
export default function ModalSheet({
  title,
  description,
  onClose,
  busy = false,
  size = "md",
  variant = "dialog",
  as: Tag = "div",
  onSubmit,
  footer,
  headerExtra,
  bodyClassName = "",
  className = "",
  z = 100,
  children,
}) {
  const titleId = useId();
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    closeRef.current = onClose;
    busyRef.current = busy;
  });
  useEffect(() => {
    const token = {};
    openSheets.push(token);
    const previous = document.activeElement;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const first = panel.querySelector(
        "[autofocus], .msheet-body input:not([type=hidden]):not([disabled]), .msheet-body select, .msheet-body textarea",
      );
      (first || panel).focus({ preventScroll: true });
    }
    function onKey(event) {
      if (event.key !== "Escape" || openSheets.at(-1) !== token) return;
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (!busyRef.current) closeRef.current?.();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      openSheets.splice(openSheets.indexOf(token), 1);
      if (previous instanceof HTMLElement && document.contains(previous))
        previous.focus({ preventScroll: true });
    };
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className={`msheet-overlay ${variant === "drawer" ? "is-drawer" : ""}`}
      style={{ zIndex: z }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose?.();
      }}
    >
      <Tag
        ref={panelRef}
        className={`msheet is-${size} ${variant === "drawer" ? "is-drawer" : ""} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onSubmit={onSubmit}
      >
        <header className="msheet-head">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="msheet-title">
              {title}
            </h2>
            {description && <p className="msheet-desc">{description}</p>}
          </div>
          {headerExtra}
          <button
            type="button"
            className="checkout-close"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>
        <div className={`msheet-body ${bodyClassName}`}>{children}</div>
        {footer && <footer className="msheet-foot">{footer}</footer>}
      </Tag>
    </div>,
    document.body,
  );
}

/** Small titled group inside a sheet body. */
export function SheetSection({ title, hint, icon: Icon, action, children, className = "" }) {
  return (
    <section className={`msheet-section ${className}`}>
      {(title || action) && (
        <div className="msheet-section-head">
          {Icon && (
            <span className="msheet-section-icon">
              <Icon size={16} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            {title && <h3 className="msheet-section-title">{title}</h3>}
            {hint && <p className="msheet-section-hint">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
