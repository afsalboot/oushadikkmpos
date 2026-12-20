"use client";
import LoadingShimmer from "@/components/LoadingShimmer";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Search, X } from "lucide-react";

/*
 * Replaces every native <select> on the page with a branded trigger + list,
 * without touching the form code: the real <select> stays in the DOM (hidden),
 * keeps its value, and receives the usual input/change events.
 * Desktop: a menu anchored to the field. Phones: a bottom sheet.
 * Opt out with <select data-native>, or any listbox select (size > 1).
 */

const MENU_ID = "premium-select-menu";
const SEARCH_THRESHOLD = 8;
const SHEET_QUERY = "(max-width: 639px)";
const ENHANCE_SELECTOR = "select:not([data-native]):not([size]), select[size='1']:not([data-native]), select[size='0']:not([data-native])";

// React must have hydrated a <select> before we add a sibling next to it,
// or the server HTML would no longer match. Plain DOM selects get enhanced after a few tries.
const isHydrated = (node) => Object.keys(node).some((key) => key.startsWith("__reactFiber$"));

function readOptions(select) {
  const hidePlaceholder = select?.required && !select.multiple;
  return Array.from(select?.options || []).map((option, index) => ({
    index,
    value: option.value,
    label: option.textContent?.trim() || option.label || option.value,
    group: option.parentElement?.tagName === "OPTGROUP" ? option.parentElement.label : "",
    selected: option.selected,
    disabled: option.disabled || option.parentElement?.disabled === true,
    action:
      option.value.startsWith("__") ||
      /^\+\s/.test(option.textContent?.trim() || ""),
  })).filter((option) => !(hidePlaceholder && option.value === ""));
}

function selectedLabel(select) {
  if (!select.multiple) {
    return (
      select.options[select.selectedIndex]?.textContent?.trim() ||
      select.dataset.placeholder ||
      "Select an option"
    );
  }
  const selected = Array.from(select.selectedOptions)
    .filter((option) => option.value !== "")
    .map((option) => option.textContent?.trim())
    .filter(Boolean);
  if (!selected.length)
    return (
      select.dataset.placeholder ||
      Array.from(select.options)
        .find((option) => option.value === "")
        ?.textContent?.trim() ||
      "Select options"
    );
  if (selected.length <= 2) return selected.join(", ");
  return `${selected[0]} +${selected.length - 1}`;
}

// Visible label text without help/tooltip buttons or the required "*".
function labelText(element) {
  if (!element) return "";
  const copy = element.cloneNode(true);
  copy.querySelectorAll("button, [aria-hidden='true'], svg").forEach((node) => node.remove());
  return copy.textContent.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function fieldLabel(select) {
  const label = select.closest("label");
  const fromLabel =
    labelText(label?.querySelector(".label")) ||
    labelText(label?.querySelector(":scope > span")) ||
    (select.id && labelText(document.querySelector(`label[for="${CSS.escape(select.id)}"]`)));
  return (
    select.getAttribute("aria-label") ||
    fromLabel ||
    select.name ||
    "Select an option"
  );
}

function positionMenu(trigger, options) {
  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewportTop = viewport?.offsetTop || 0;
  const viewportLeft = viewport?.offsetLeft || 0;
  const viewportHeight = viewport?.height || window.innerHeight;
  const viewportWidth = viewport?.width || window.innerWidth;
  const viewportBottom = viewportTop + viewportHeight;
  const viewportRight = viewportLeft + viewportWidth;
  const searchable = options.length >= SEARCH_THRESHOLD;
  const groups = new Set(options.map((option) => option.group).filter(Boolean)).size;
  const estimatedHeight = Math.min(
    380,
    options.length * 42 + groups * 30 + (searchable ? 58 : 0) + 14,
  );
  const below = viewportBottom - rect.bottom - 10;
  const above = rect.top - viewportTop - 10;
  const openUp = below < Math.min(estimatedHeight, 240) && above > below;
  const maxHeight = Math.min(
    estimatedHeight,
    Math.max(150, openUp ? above : below),
  );
  const longest = Math.max(0, ...options.map((option) => option.label.length));
  const width = Math.min(
    viewportWidth - 24,
    Math.max(rect.width, Math.min(400, longest * 7.6 + 64), 180),
  );
  const left = Math.min(
    Math.max(viewportLeft + 12, rect.left),
    viewportRight - width - 12,
  );
  const top = openUp
    ? Math.max(viewportTop + 8, rect.top - maxHeight - 6)
    : rect.bottom + 6;
  return { left, top, width, maxHeight, openUp };
}

export default function PremiumSelects() {
  const [activeSelect, setActiveSelect] = useState(null);
  const [options, setOptions] = useState([]);
  const [geometry, setGeometry] = useState(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuLabel, setMenuLabel] = useState("Select an option");
  const [sheet, setSheet] = useState(false);
  const activeSelectRef = useRef(null);
  const activeIndexRef = useRef(0);
  const filteredRef = useRef([]);
  const menuRef = useRef(null);
  const triggersRef = useRef(new Map());
  const selectsRef = useRef(new WeakMap());

  const searchable = options.length >= SEARCH_THRESHOLD;
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized
      ? options.filter(
          (option) =>
            option.label.toLowerCase().includes(normalized) ||
            option.group.toLowerCase().includes(normalized),
        )
      : options;
  }, [options, query]);

  function triggerFor(select) {
    return triggersRef.current.get(select);
  }

  function syncTrigger(select) {
    const trigger = triggerFor(select);
    if (!trigger) return;
    const label = selectedLabel(select);
    const className = `${select.className} premium-select-trigger`.trim();
    const placeholder = select.multiple
      ? Array.from(select.selectedOptions).some((option) => option.value !== "")
        ? "false"
        : "true"
      : select.value === ""
        ? "true"
        : "false";
    const invalid = select.getAttribute("aria-invalid") || "false";
    const text = trigger.firstChild;
    if (text?.textContent !== label) text.textContent = label;
    if (trigger.className !== className) trigger.className = className;
    if (trigger.disabled !== select.disabled)
      trigger.disabled = select.disabled;
    if (trigger.dataset.placeholder !== placeholder)
      trigger.dataset.placeholder = placeholder;
    if (trigger.dataset.multiple !== String(select.multiple))
      trigger.dataset.multiple = String(select.multiple);
    if (trigger.getAttribute("aria-invalid") !== invalid)
      trigger.setAttribute("aria-invalid", invalid);
    if (select.required) trigger.setAttribute("aria-required", "true");
    else trigger.removeAttribute("aria-required");
    const style = select.getAttribute("style") || "";
    if ((trigger.getAttribute("style") || "") !== style) {
      if (style) trigger.setAttribute("style", style);
      else trigger.removeAttribute("style");
    }
  }

  function close({ focus = false } = {}) {
    const select = activeSelectRef.current;
    const trigger = select && triggerFor(select);
    if (trigger) {
      delete trigger.dataset.selectOpen;
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-controls");
      trigger.removeAttribute("aria-activedescendant");
      if (focus && trigger.isConnected) trigger.focus({ preventScroll: true });
    }
    activeSelectRef.current = null;
    setActiveSelect(null);
    setGeometry(null);
    setQuery("");
  }

  function updatePosition(select = activeSelectRef.current) {
    const trigger = select && triggerFor(select);
    if (!select?.isConnected || !trigger?.isConnected) return close();
    if (window.matchMedia(SHEET_QUERY).matches) return;
    const nextOptions = readOptions(select);
    setGeometry(positionMenu(trigger, nextOptions));
  }

  function open(select) {
    const trigger = triggerFor(select);
    if (!select || select.disabled || !trigger) return;
    if (activeSelectRef.current === select) return close({ focus: true });
    const previousTrigger =
      activeSelectRef.current && triggerFor(activeSelectRef.current);
    if (previousTrigger) {
      delete previousTrigger.dataset.selectOpen;
      previousTrigger.setAttribute("aria-expanded", "false");
    }
    const nextOptions = readOptions(select);
    const selectedIndex = Math.max(
      0,
      nextOptions.findIndex((option) => option.index === select.selectedIndex),
    );
    const asSheet = window.matchMedia(SHEET_QUERY).matches;
    activeSelectRef.current = select;
    activeIndexRef.current = selectedIndex;
    filteredRef.current = nextOptions;
    trigger.dataset.selectOpen = "true";
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", MENU_ID);
    setActiveSelect(select);
    setSheet(asSheet);
    setMenuLabel(trigger.getAttribute("aria-label") || "Select an option");
    setOptions(nextOptions);
    setActiveIndex(selectedIndex);
    setQuery("");
    setGeometry(asSheet ? { sheet: true } : positionMenu(trigger, nextOptions));
    if (!asSheet) trigger.focus({ preventScroll: true });
  }

  function choose(option) {
    const select = activeSelectRef.current;
    if (!select || option.disabled) return;
    if (select.multiple && !option.action) {
      const nativeOption = select.options[option.index];
      if (option.value === "") {
        Array.from(select.options).forEach((entry) => {
          entry.selected = false;
        });
      } else {
        const emptyOption = Array.from(select.options).find(
          (entry) => entry.value === "",
        );
        if (emptyOption) emptyOption.selected = false;
        nativeOption.selected = !nativeOption.selected;
      }
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      const nextOptions = readOptions(select);
      setOptions(nextOptions);
      filteredRef.current = query.trim()
        ? nextOptions.filter((item) =>
            item.label.toLowerCase().includes(query.trim().toLowerCase()),
          )
        : nextOptions;
      requestAnimationFrame(() => syncTrigger(select));
      return;
    }
    select.value = option.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    requestAnimationFrame(() => syncTrigger(select));
    close({ focus: !sheet });
  }

  function moveActive(direction) {
    const list = filteredRef.current;
    if (!list.length) return;
    let next = activeIndexRef.current;
    for (let count = 0; count < list.length; count += 1) {
      next =
        direction === "first"
          ? 0
          : direction === "last"
            ? list.length - 1
            : (next + direction + list.length) % list.length;
      if (!list[next]?.disabled) {
        activeIndexRef.current = next;
        setActiveIndex(next);
        return;
      }
    }
  }

  function chooseActive() {
    const option = filteredRef.current[activeIndexRef.current];
    if (option) choose(option);
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveActive("first");
    } else if (event.key === "End") {
      event.preventDefault();
      moveActive("last");
    } else if (event.key === "Enter" || (event.key === " " && event.target.tagName !== "INPUT")) {
      event.preventDefault();
      chooseActive();
    } else if (event.key === "Escape") {
      // Stop here so a surrounding sheet/dialog does not close as well.
      event.preventDefault();
      event.stopPropagation();
      close({ focus: true });
    }
  }

  useEffect(() => {
    const waits = new WeakMap();
    let retry = 0;
    const enhance = () => {
      let pending = false;
      document.querySelectorAll(ENHANCE_SELECTOR).forEach((select) => {
        const existing = triggersRef.current.get(select);
        if (existing?.isConnected) return syncTrigger(select);
        if (existing) triggersRef.current.delete(select);
        if (!isHydrated(select)) {
          const tries = (waits.get(select) || 0) + 1;
          waits.set(select, tries);
          if (tries < 20) {
            pending = true;
            return;
          }
        }
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.dataset.premiumSelectTrigger = "true";
        trigger.setAttribute("role", "combobox");
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");
        trigger.append(document.createElement("span"));
        trigger.firstChild.className = "premium-select-value";
        trigger.setAttribute("aria-label", fieldLabel(select));
        select.dataset.premiumSelect = "true";
        select.dataset.originalTabIndex = String(select.tabIndex);
        select.tabIndex = -1;
        select.setAttribute("aria-hidden", "true");
        select.before(trigger);
        triggersRef.current.set(select, trigger);
        selectsRef.current.set(trigger, select);
        syncTrigger(select);
        if (document.activeElement === select) trigger.focus({ preventScroll: true });
      });
      clearTimeout(retry);
      if (pending) retry = setTimeout(enhance, 150);
    };
    const cleanupDisconnected = () => {
      triggersRef.current.forEach((trigger, select) => {
        if (select.isConnected && trigger.isConnected) {
          // React may re-order nodes; keep the trigger right before its select.
          if (trigger.nextElementSibling !== select) select.before(trigger);
          return syncTrigger(select);
        }
        trigger.remove();
        triggersRef.current.delete(select);
      });
    };
    enhance();
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        enhance();
        cleanupDisconnected();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const selectFromTarget = (target) => {
      const trigger = target.closest?.("button[data-premium-select-trigger]");
      return trigger ? selectsRef.current.get(trigger) : null;
    };
    let pointerType = "mouse";
    const onPointerDown = (event) => {
      pointerType = event.pointerType || "mouse";
      const select = selectFromTarget(event.target);
      if (select) {
        event.preventDefault();
        // Mouse: open right away. Touch/pen: open on click, so the same tap
        // can't land on the sheet's backdrop and close it again.
        if (pointerType === "mouse") open(select);
        return;
      }
      if (activeSelectRef.current && !menuRef.current?.contains(event.target)) {
        // The phone sheet closes on the scrim's click, so the tap can't fall through.
        if (event.target.closest?.(".premium-select-scrim")) return;
        close();
      }
    };
    const onClick = (event) => {
      const select = selectFromTarget(event.target);
      if (!select) return;
      event.preventDefault();
      // Touch taps, plus clicks without a pointerdown (keyboard / label activation)
      if (activeSelectRef.current === select) {
        if (pointerType !== "mouse" && event.detail !== 0) close();
        return;
      }
      if (event.detail === 0 || pointerType !== "mouse") open(select);
    };
    const onKeyDown = (event) => {
      const select = selectFromTarget(event.target);
      if (!select) {
        if (event.key === "Escape" && activeSelectRef.current && !menuRef.current?.contains(event.target)) {
          event.preventDefault();
          event.stopPropagation();
          close({ focus: true });
        }
        return;
      }
      if (event.key === "Tab") return close();
      if (activeSelectRef.current !== select) {
        if (
          ["Enter", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes(
            event.key,
          )
        ) {
          event.preventDefault();
          open(select);
        }
        return;
      }
      handleKeyDown(event);
    };
    const onChange = (event) => {
      if (!event.target.matches?.("select[data-premium-select]")) return;
      if (activeSelectRef.current === event.target)
        setOptions(readOptions(event.target));
      requestAnimationFrame(() => syncTrigger(event.target));
    };
    const onInvalid = (event) => {
      if (!event.target.matches?.("select[data-premium-select]")) return;
      const trigger = triggerFor(event.target);
      trigger?.setAttribute("aria-invalid", "true");
      trigger?.scrollIntoView({ block: "center", behavior: "smooth" });
      trigger?.focus({ preventScroll: true });
    };
    // Something focused the hidden <select> (autofocus, a dialog's first field): hand it to the trigger.
    const onFocusIn = (event) => {
      if (!event.target.matches?.("select[data-premium-select]")) return;
      triggerFor(event.target)?.focus({ preventScroll: true });
    };
    const onReset = () =>
      requestAnimationFrame(() =>
        triggersRef.current.forEach((_, select) => syncTrigger(select)),
      );
    const reposition = (event) => {
      if (!activeSelectRef.current) return;
      if (event?.target && menuRef.current?.contains(event.target)) return;
      updatePosition();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("change", onChange, true);
    document.addEventListener("invalid", onInvalid, true);
    document.addEventListener("reset", onReset, true);
    document.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    const enhancedTriggers = triggersRef.current;
    return () => {
      clearTimeout(retry);
      observer.disconnect();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("change", onChange, true);
      document.removeEventListener("invalid", onInvalid, true);
      document.removeEventListener("reset", onReset, true);
      document.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition);
      enhancedTriggers.forEach((trigger, select) => {
        trigger.remove();
        delete select.dataset.premiumSelect;
        select.tabIndex = Number(select.dataset.originalTabIndex || 0);
        delete select.dataset.originalTabIndex;
        select.removeAttribute("aria-hidden");
      });
      enhancedTriggers.clear();
    };
    // Global event handlers read the current select through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    filteredRef.current = filtered;
  }, [filtered]);
  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    if (!activeSelect) return undefined;
    const observer = new MutationObserver(() => {
      const next = readOptions(activeSelect);
      setOptions(next);
      syncTrigger(activeSelect);
      updatePosition(activeSelect);
    });
    observer.observe(activeSelect, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSelect]);

  useEffect(() => {
    if (!activeSelect || !filtered.length) return;
    const safeIndex = Math.min(activeIndex, filtered.length - 1);
    const id = `${MENU_ID}-option-${filtered[safeIndex]?.index}`;
    triggerFor(activeSelect)?.setAttribute("aria-activedescendant", id);
    document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, activeSelect, filtered]);

  if (!activeSelect || !geometry) return null;
  const multiple = activeSelect.multiple;
  const loading = activeSelect.dataset.selectLoading === "true";
  const list = (
    <div className="premium-select-options">
      {loading ? (
        <div className="premium-select-empty">
          <LoadingShimmer className="loading-shimmer-icon" size={17} /> Loading
          options...
        </div>
      ) : filtered.length ? (
        filtered.map((option, index) => {
          const selected = multiple
            ? option.value === ""
              ? !Array.from(activeSelect.selectedOptions).some((entry) => entry.value !== "")
              : option.selected
            : option.value === activeSelect.value;
          const heading =
            option.group && option.group !== filtered[index - 1]?.group ? (
              <div className="premium-select-group" role="presentation">
                {option.group}
              </div>
            ) : null;
          return (
            <div key={`${option.value}-${option.index}`} role="presentation">
              {heading}
              <button
                type="button"
                id={`${MENU_ID}-option-${option.index}`}
                role="option"
                aria-selected={selected}
                disabled={option.disabled}
                tabIndex={-1}
                className={`premium-select-option ${selected ? "premium-select-option-selected" : ""} ${index === activeIndex ? "premium-select-option-active" : ""} ${option.action ? "premium-select-option-action" : ""} ${multiple ? "is-multi" : ""}`}
                onMouseMove={() => {
                  if (activeIndexRef.current === index) return;
                  activeIndexRef.current = index;
                  setActiveIndex(index);
                }}
                onClick={() => choose(option)}
              >
                {multiple && !option.action && (
                  <span className="premium-select-box" aria-hidden="true">
                    {selected && <Check size={13} strokeWidth={3} />}
                  </span>
                )}
                <span className="premium-select-option-label">{option.label}</span>
                {!multiple && selected && (
                  <Check className="premium-select-tick" size={17} strokeWidth={2.5} aria-hidden="true" />
                )}
              </button>
            </div>
          );
        })
      ) : (
        <div className="premium-select-empty">
          No match for “{query.trim()}”
        </div>
      )}
    </div>
  );
  const search = searchable && (
    <div className="premium-select-search-wrap">
      <Search size={16} aria-hidden="true" />
      <input
        autoFocus={!sheet}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          activeIndexRef.current = 0;
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
        placeholder={`Search ${menuLabel.toLowerCase()}`}
        aria-label="Search options"
        enterKeyHint="done"
      />
      {query && (
        <button
          type="button"
          className="premium-select-search-clear"
          aria-label="Clear search"
          onClick={() => setQuery("")}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );

  // A modal <dialog> makes everything outside it inert, so a menu opened from
  // a field inside one must render inside that dialog to stay clickable.
  const portalHost = activeSelect.closest("dialog[open]") || document.body;

  if (sheet) {
    return createPortal(
      <div className="premium-select-scrim" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        <div
          ref={menuRef}
          id={MENU_ID}
          role="listbox"
          aria-label={menuLabel}
          aria-multiselectable={multiple || undefined}
          className="premium-select-menu is-sheet"
          onKeyDown={handleKeyDown}
        >
          <div className="premium-select-sheet-head">
            <span className="premium-select-grab" aria-hidden="true" />
            <p>{menuLabel}</p>
            <button
              type="button"
              className="premium-select-sheet-close"
              onClick={() => close()}
            >
              {multiple ? "Done" : <X size={18} aria-label="Close" />}
            </button>
          </div>
          {search}
          {list}
        </div>
      </div>,
      portalHost,
    );
  }

  return createPortal(
    <div
      ref={menuRef}
      id={MENU_ID}
      role="listbox"
      aria-label={menuLabel}
      aria-multiselectable={multiple || undefined}
      className={`premium-select-menu ${geometry.openUp ? "premium-select-menu-up" : ""}`}
      style={{
        left: geometry.left,
        top: geometry.top,
        width: geometry.width,
        maxHeight: geometry.maxHeight,
      }}
      onKeyDown={handleKeyDown}
    >
      {search}
      {list}
    </div>,
    portalHost,
  );
}
