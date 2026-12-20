"use client";

import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, Search } from "lucide-react";

export default function MultiSelectFilter({
  label,
  placeholder = label,
  clearLabel,
  values = [],
  options = [],
  onChange,
  triggerClassName = "field",
  openTriggerClassName = "",
  searchable = false,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matchingOptions = options.filter(option => !searchable || String(typeof option === "object" ? option.label : option).toLowerCase().includes(search.trim().toLowerCase()));
  const selected = new Set(values.map(String));
  const displayLabel = values.length === 1
    ? String((options.find(option => String(typeof option === "object" ? option.value : option) === String(values[0])) ?? values[0])?.label ?? values[0])
    : values.length ? label : placeholder;

  function toggle(value) {
    const normalized = String(value);
    onChange(
      selected.has(normalized)
        ? values.filter((item) => String(item) !== normalized)
        : [...values, value],
    );
  }

  return (
    <DropdownMenu.Root open={open} onOpenChange={value => { setOpen(value); if (!value) setSearch(""); }}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={`${triggerClassName} flex items-center justify-between gap-3 text-left ${open ? openTriggerClassName : ""}`}
          aria-label={label}
          aria-expanded={open}
        >
          <span className={`min-w-0 flex-1 truncate ${values.length ? "" : "text-[var(--muted)]"}`}>{displayLabel}</span>
          {values.length > 1 && <span className="msf-count">{values.length}</span>}
          <ChevronDown className={`shrink-0 text-[var(--muted)] transition-transform ${open ? "rotate-180 !text-[var(--green)]" : ""}`} size={17} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          avoidCollisions
          className="msf-menu z-[120] max-h-[min(420px,var(--radix-dropdown-menu-content-available-height))] min-w-[max(14rem,var(--radix-dropdown-menu-trigger-width))] max-w-[calc(100vw-1.5rem)] overflow-y-auto"
        >
          {searchable && <div className="msf-search"><Search size={16} aria-hidden="true" /><input aria-label={`Search ${label.toLowerCase()}`} placeholder={`Search ${label.toLowerCase()}`} value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (!["Escape", "Tab"].includes(event.key)) event.stopPropagation(); }} /></div>}
          <DropdownMenu.Item
            className="msf-item is-all"
            data-checked={values.length === 0}
            onSelect={() => {
              onChange([]);
              setOpen(false);
            }}
          >
            <span className="msf-box" aria-hidden="true">{values.length === 0 && <Check size={12} strokeWidth={3} />}</span>
            <span className="min-w-0 flex-1 truncate">{clearLabel || `All ${label.toLowerCase()}`}</span>
          </DropdownMenu.Item>
          {matchingOptions.map((option) => {
            const value = typeof option === "object" ? option.value : option;
            const optionLabel =
              typeof option === "object" ? option.label : option;
            return (
              <DropdownMenu.CheckboxItem
                key={String(value)}
                checked={selected.has(String(value))}
                onCheckedChange={() => toggle(value)}
                onSelect={(event) => event.preventDefault()}
                className="msf-item"
              >
                <span className="msf-box" aria-hidden="true">
                  <DropdownMenu.ItemIndicator><Check size={12} strokeWidth={3} /></DropdownMenu.ItemIndicator>
                </span>
                <span className="min-w-0 flex-1 truncate">{optionLabel}</span>
              </DropdownMenu.CheckboxItem>
            );
          })}
          {searchable && matchingOptions.length === 0 && <p className="px-3 py-4 text-center text-sm text-[var(--muted)]">No match for “{search.trim()}”</p>}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
