"use client";
import LoadingShimmer from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  KeyRound,
  LockKeyhole,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserCog,
  UserRound,
  UserRoundCheck,
  UserRoundX,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { serializedFilterEntries } from "@/lib/filter-utils";
import MultiSelectFilter from "@/components/MultiSelectFilter";
import { useConfirm } from "@/components/ConfirmDialog";
import ModalSheet, { SheetSection } from "@/components/ModalSheet";
import PasswordInput from "@/components/PasswordInput";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "Never logged in";
const initials = (name) =>
  String(name || "S")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
const modules = {
  consultation: ["view", "create", "cancel", "print", "overrideFee"],
  doctor: ["view", "manage"],
  dashboard: ["view"],
  sales: ["view", "create", "edit", "cancel", "refund", "print"],
  products: [
    "view",
    "create",
    "edit",
    "deactivate",
    "stockAdjust",
    "manageBatches",
    "import",
  ],
  customers: ["view", "create", "edit", "deactivate", "export"],
  purchases: ["view", "create", "edit", "cancel", "print"],
  expenses: ["view", "create", "edit", "void", "manageCategories", "export"],
  accounts: ["view", "export", "adjustment", "viewBalances"],
  reports: [
    "view",
    "sales",
    "inventory",
    "purchases",
    "expenses",
    "customers",
    "accounts",
    "profitability",
    "staff",
    "export",
  ],
  staff: [
    "view",
    "create",
    "edit",
    "deactivate",
    "managePermissions",
    "manageRoles",
    "resetPassword",
  ],
  settings: ["view", "edit"],
};
const moduleLabel = (value) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll(/([A-Z])/g, " $1");
const actionLabel = (module, action) =>
  module === "sales" && action === "edit" ? "Edit sale / Add products" : moduleLabel(action);
const emptyForm = () => ({
  name: "",
  email: "",
  username: "",
  phone: "",
  roleId: "",
  active: true,
  password: "",
  confirmPassword: "",
  customizePermissions: false,
  permissionOverrides: {},
});
async function api(url, options) {
  const response = await resourceFetch(url, options);
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "Something went wrong");
  return json.data;
}

function PermissionMatrix({ value, onChange, disabled = false }) {
  const update = (module, action, enabled) => {
    const next = {
      ...value,
      [module]: { ...(value[module] || {}), [action]: enabled },
    };
    if (action !== "view" && enabled) next[module].view = true;
    if (action === "view" && !enabled) for (const name of modules[module]) next[module][name] = false;
    onChange(next);
  };
  const shortcut = (mode) => {
    const next = {};
    for (const [module, actions] of Object.entries(modules)) {
      next[module] = {};
      for (const action of actions)
        next[module][action] =
          mode === "full" || (mode === "view" && action === "view");
    }
    onChange(next);
  };
  return (
    <div>
      <div className="chip-row mb-3 flex gap-2" role="group" aria-label="Quick set">
        <span className="self-center text-xs font-semibold text-[var(--muted)]">
          Quick set:
        </span>
        {[
          ["full", "Everything"],
          ["view", "View only"],
          ["clear", "Nothing"],
        ].map(([mode, label]) => (
          <button
            type="button"
            className="sales-filter-chip"
            disabled={disabled}
            onClick={() => shortcut(mode)}
            key={mode}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="perm-list">
        {Object.entries(modules).map(([module, actions]) => {
          const on = actions.filter((action) => value?.[module]?.[action]);
          return (
            <div className={`perm-row ${on.length ? "is-on" : ""}`} key={module}>
              <div className="perm-row-head">
                <strong>{moduleLabel(module)}</strong>
                <span>
                  {on.length ? `${on.length} of ${actions.length}` : "No access"}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {actions.map((action) => (
                  <button
                    type="button"
                    className="perm-chip"
                    aria-pressed={Boolean(value?.[module]?.[action])}
                    disabled={disabled}
                    onClick={() =>
                      update(module, action, !value?.[module]?.[action])
                    }
                    key={action}
                  >
                    {actionLabel(module, action)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AccessPreview({ permissions }) {
  const rows = Object.entries(permissions || {}).filter(([, actions]) =>
    Object.values(actions || {}).some(Boolean),
  );
  return rows.length ? (
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map(([module, actions]) => (
        <div className="rounded-xl bg-[#f3f6f1] p-3" key={module}>
          <strong className="text-sm">{moduleLabel(module)}</strong>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {Object.entries(actions)
              .filter(([, enabled]) => enabled)
              .map(([action]) => actionLabel(module, action))
              .join(" · ")}
          </p>
        </div>
      ))}
    </div>
  ) : (
    <p className="text-sm text-[var(--muted)]">No module access.</p>
  );
}

function ActionMenu({ row, capabilities, onView, onEdit, onReset, onStatus }) {
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState({ top: 0, right: 0 });
  const button = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  function toggle(event) {
    event.stopPropagation();
    if (!open) {
      const box = button.current.getBoundingClientRect();
      setPosition({
        top: box.bottom + 6,
        right: window.innerWidth - box.right,
      });
    }
    setOpen(!open);
  }
  const item = (label, Icon, action, danger = false) => (
    <button
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-bold hover:bg-slate-50 ${danger ? "text-[var(--red)]" : ""}`}
      onClick={(event) => {
        event.stopPropagation();
        setOpen(false);
        action();
      }}
    >
      <Icon size={15} />
      {label}
    </button>
  );
  return (
    <>
      <button
        ref={button}
        className="grid size-9 place-items-center rounded-lg hover:bg-slate-100"
        onClick={toggle}
        aria-label={`Actions for ${row.name}`}
      >
        <Ellipsis size={18} />
      </button>
      {open &&
        createPortal(
          <div
            className="fixed z-[100] w-56 overflow-hidden rounded-xl border border-[var(--line)] bg-white py-1 shadow-xl"
            style={position}
          >
            {item("View staff", Eye, onView)}
            {capabilities.edit && item("Edit staff", UserCog, onEdit)}
            {capabilities.resetPassword &&
              item("Reset password", KeyRound, onReset)}
            {capabilities.deactivate && (
              <>
                <div className="my-1 border-t border-[var(--line)]" />
                {item(
                  row.active ? "Deactivate account" : "Reactivate account",
                  row.active ? UserRoundX : UserRoundCheck,
                  onStatus,
                  row.active,
                )}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function StaffForm({ initial, roles, onClose, onSaved }) {
  const [form, setForm] = useState(
      initial
        ? {
            ...emptyForm(),
            name: initial.name,
            email: initial.email,
            username: initial.username || "",
            phone: initial.phone || "",
            roleId: initial.roleId?._id || "",
            active: initial.active,
            customizePermissions:
              Object.keys(initial.permissionOverrides || {}).length > 0,
            permissionOverrides: initial.effectivePermissions || initial.permissionOverrides || {},
          }
        : emptyForm(),
    ),
    [saving, setSaving] = useState(false);
  const selected = roles.find(
    (role) => String(role._id) === String(form.roleId),
  );
  async function submit(event) {
    event.preventDefault();
    if (!initial && form.password !== form.confirmPassword)
      return toast.error("Passwords do not match");
    setSaving(true);
    try {
      await api(initial ? `/api/staff/${initial._id}` : "/api/staff", {
        method: initial ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      toast.success(
        initial
          ? "Staff member updated successfully."
          : "Staff member created successfully.",
      );
      onSaved();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalSheet
      as="form"
      size="lg"
      z={90}
      busy={saving}
      title={initial ? `Edit ${initial.name}` : "Add staff"}
      description={
        initial
          ? "Update their details, role and what they can open."
          : "Create a login and choose what this person can open."
      }
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? (
              <LoadingShimmer className="loading-shimmer-icon" size={17} />
            ) : (
              <UserCheck size={17} />
            )}
            {saving ? "Saving…" : initial ? "Save changes" : "Add staff"}
          </button>
        </>
      }
    >
      <SheetSection title="Details" icon={UserRound}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="label">Full name *</span>
            <input
              className="field"
              value={form.name}
              autoFocus
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              required
            />
          </label>
          <label>
            <span className="label">Phone</span>
            <input
              className="field"
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(event) =>
                setForm({ ...form, phone: event.target.value })
              }
            />
          </label>
          <label>
            <span className="label">Email *</span>
            <input
              className="field"
              type="email"
              autoCapitalize="none"
              value={form.email}
              onChange={(event) =>
                setForm({ ...form, email: event.target.value })
              }
              required
            />
          </label>
          <label>
            <span className="label">Username *</span>
            <input
              className="field"
              value={form.username}
              onChange={(event) =>
                setForm({ ...form, username: event.target.value })
              }
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}"
              title="3–32 letters, numbers, dots, dashes or underscores"
              minLength={3}
              maxLength={32}
              autoCapitalize="none"
              placeholder="Used to sign in"
              required
            />
          </label>
        </div>
        <div className="doctor-status-row mt-4">
          <span className="min-w-0">
            <b className="block font-bold">Can sign in</b>
            <span className="block text-xs text-[var(--muted)]">
              {form.active
                ? "This person can log in to the POS."
                : "Login is turned off. Their history stays."}
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={form.active}
            aria-label="Can sign in"
            className="doctor-switch"
            onClick={() => setForm({ ...form, active: !form.active })}
          >
            <span />
          </button>
        </div>
      </SheetSection>
      {!initial && (
        <SheetSection
          title="Password"
          icon={KeyRound}
          hint="8+ characters with an uppercase letter, a lowercase letter and a number."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Password *</span>
              <PasswordInput
                value={form.password}
                autoComplete="new-password"
                onChange={(event) =>
                  setForm({ ...form, password: event.target.value })
                }
                minLength={8}
                required
              />
            </label>
            <label>
              <span className="label">Type it again *</span>
              <PasswordInput
                value={form.confirmPassword}
                autoComplete="new-password"
                visibilityLabel="confirmed password"
                onChange={(event) =>
                  setForm({ ...form, confirmPassword: event.target.value })
                }
                required
              />
              {form.confirmPassword &&
                form.password !== form.confirmPassword && (
                  <span className="mt-1 block text-xs font-semibold text-[var(--red)]">
                    Passwords don&apos;t match yet.
                  </span>
                )}
            </label>
          </div>
        </SheetSection>
      )}
      <SheetSection title="Role & access" icon={ShieldCheck}>
        <label className="block">
          <span className="label">Role *</span>
          <select
            className="field"
            value={form.roleId}
            onChange={(event) =>
              setForm({ ...form, roleId: event.target.value })
            }
            required
          >
            <option value="">Choose a role</option>
            {roles.map((role) => (
              <option key={role._id} value={role._id}>
                {role.name}
              </option>
            ))}
          </select>
        </label>
        {selected?.description && (
          <p className="mt-2 text-sm text-[var(--muted)]">
            {selected.description}
          </p>
        )}
        <div className="doctor-status-row mt-4">
          <span className="min-w-0">
            <b className="block font-bold">Change access for this person</b>
            <span className="block text-xs text-[var(--muted)]">
              {form.customizePermissions
                ? "Their access no longer follows the role."
                : "Off: they get exactly what the role allows."}
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={form.customizePermissions}
            aria-label="Change access for this person"
            className="doctor-switch"
            onClick={() =>
              setForm({
                ...form,
                customizePermissions: !form.customizePermissions,
                permissionOverrides: !form.customizePermissions
                  ? selected?.permissions || {}
                  : {},
              })
            }
          >
            <span />
          </button>
        </div>
        <div className="mt-4">
          {form.customizePermissions ? (
            <PermissionMatrix
              value={form.permissionOverrides}
              onChange={(permissionOverrides) =>
                setForm({ ...form, permissionOverrides })
              }
            />
          ) : selected ? (
            <AccessPreview permissions={selected.permissions} />
          ) : (
            <p className="text-sm text-[var(--muted)]">
              Choose a role to see what they can open.
            </p>
          )}
        </div>
      </SheetSection>
    </ModalSheet>
  );
}

function ResetPassword({ staff, onClose }) {
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (body.password !== body.confirmPassword)
      return toast.error("Passwords do not match");
    setSaving(true);
    try {
      await api(`/api/staff/${staff._id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      toast.success("Password reset successfully.");
      onClose();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalSheet
      as="form"
      size="sm"
      z={110}
      busy={saving}
      title="Reset password"
      description={`Set a new password for ${staff.name}.`}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            <KeyRound size={16} />
            {saving ? "Saving…" : "Set password"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="label">New password *</span>
          <PasswordInput
            name="password"
            autoComplete="new-password"
            autoFocus
            minLength={8}
            required
          />
        </label>
        <label className="block">
          <span className="label">Type it again *</span>
          <PasswordInput
            name="confirmPassword"
            autoComplete="new-password"
            visibilityLabel="confirmed password"
            required
          />
        </label>
        <p className="text-xs text-[var(--muted)]">
          8+ characters with an uppercase letter, a lowercase letter and a
          number. Tell them the new password in person.
        </p>
      </div>
    </ModalSheet>
  );
}

function StatusModal({ staff, onClose, onSaved }) {
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api(
        `/api/staff/${staff._id}/${staff.active ? "deactivate" : "reactivate"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            Object.fromEntries(new FormData(event.currentTarget)),
          ),
        },
      );
      toast.success(
        staff.active
          ? "Staff account deactivated."
          : "Staff account reactivated.",
      );
      onSaved();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <ModalSheet
      as="form"
      size="sm"
      z={110}
      busy={saving}
      title={staff.active ? `Turn off login for ${staff.name}?` : `Let ${staff.name} sign in again?`}
      description={
        staff.active
          ? "They won't be able to log in. Their sales and history stay."
          : "They'll be able to log in with their current password."
      }
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            className={staff.active ? "btn btn-danger" : "btn btn-primary"}
            disabled={saving}
          >
            {staff.active ? <UserRoundX size={16} /> : <UserRoundCheck size={16} />}
            {saving
              ? "Saving…"
              : staff.active
                ? "Turn off login"
                : "Turn on login"}
          </button>
        </>
      }
    >
      {staff.active ? (
        <label className="block">
          <span className="label">Reason (optional)</span>
          <textarea
            className="field min-h-24"
            name="reason"
            placeholder="For example: left the job"
          />
        </label>
      ) : (
        <p className="text-sm text-[var(--muted)]">
          You can turn their login off again at any time.
        </p>
      )}
    </ModalSheet>
  );
}

function StaffDrawer({
  details,
  capabilities,
  onClose,
  onEdit,
  onReset,
  onStatus,
}) {
  const [tab, setTab] = useState("overview"),
    { staff, summary, activity } = details;
  return (
    <ModalSheet
      variant="drawer"
      size="md"
      z={80}
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--green-soft)] text-base font-extrabold text-[var(--green)]">
            {initials(staff.name)}
          </span>
          <span className="min-w-0">
            <span className="block truncate">{staff.name}</span>
            <span className="block truncate text-sm font-medium text-[var(--muted)]">
              {staff.roleId?.name || "Staff"}
            </span>
          </span>
        </span>
      }
      headerExtra={
        <span
          className={`recent-badge mt-1.5 ${staff.active ? "is-green" : "is-red"}`}
        >
          {staff.active ? "Active" : "Login off"}
        </span>
      }
      footer={
        <>
          {capabilities.deactivate && (
            <button
              type="button"
              className={staff.active ? "btn btn-danger" : "btn"}
              onClick={onStatus}
            >
              {staff.active ? (
                <UserRoundX size={16} />
              ) : (
                <UserRoundCheck size={16} />
              )}
              {staff.active ? "Turn off" : "Turn on"}
            </button>
          )}
          {capabilities.resetPassword && (
            <button type="button" className="btn" onClick={onReset}>
              <KeyRound size={16} />
              Password
            </button>
          )}
          {capabilities.edit && (
            <button type="button" className="btn btn-primary" onClick={onEdit}>
              <UserCog size={16} />
              Edit
            </button>
          )}
        </>
      }
    >
      <div
        className="sales-mode-switch is-3 mb-5"
        role="group"
        aria-label="Staff sections"
      >
        {[
          ["overview", "Overview"],
          ["permissions", "Access"],
          ["activity", "Activity"],
        ].map(([value, label]) => (
          <button
            type="button"
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
            key={value}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "overview" && (
        <>
          <h3 className="mb-2 text-[13px] font-bold text-[var(--muted)]">
            Today
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              ["Sales", summary.sales],
              ["Sales value", money(summary.salesValue)],
              ["Purchases", summary.purchases],
              ["Expenses", summary.expenses],
            ].map(([label, value]) => (
              <div className="cust-stat" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <dl className="purchase-facts mt-5">
            <div className="col-span-2">
              <dt>Email</dt>
              <dd>
                <a className="hover:underline" href={`mailto:${staff.email}`}>
                  {staff.email}
                </a>
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                {staff.phone ? (
                  <a
                    className="text-[var(--green)] hover:underline"
                    href={`tel:${staff.phone}`}
                  >
                    {staff.phone}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt>Username</dt>
              <dd>{staff.username || "—"}</dd>
            </div>
            <div>
              <dt>Last login</dt>
              <dd>{dateTime(staff.lastLoginAt)}</dd>
            </div>
            <div>
              <dt>Added</dt>
              <dd>{dateTime(staff.createdAt)}</dd>
            </div>
          </dl>
        </>
      )}
      {tab === "permissions" && (
        <>
          <p className="mb-4 rounded-xl bg-[var(--panel-soft)] p-3 text-sm">
            <b className="font-bold">{staff.roleId?.name || "Staff"}</b>
            <span className="block text-[var(--muted)]">
              {Object.keys(staff.permissionOverrides || {}).length
                ? "Role access, changed for this person."
                : "Exactly what the role allows."}
            </span>
          </p>
          <AccessPreview permissions={staff.effectivePermissions} />
        </>
      )}
      {tab === "activity" &&
        (activity.length ? (
          <ol className="cust-timeline">
            {activity.map((entry) => (
              <li key={entry.id}>
                <div className="flex items-start justify-between gap-3">
                  <b className="block">{entry.label}</b>
                  {entry.amount !== undefined && (
                    <b className="shrink-0 tabular-nums">
                      {money(entry.amount)}
                    </b>
                  )}
                </div>
                <span className="block text-sm text-[var(--muted)]">
                  {entry.reference ? `${entry.reference} · ` : ""}
                  {dateTime(entry.date)}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-8 text-center text-sm text-[var(--muted)]">
            Nothing recorded yet.
          </p>
        ))}
    </ModalSheet>
  );
}

function RolesManager({ roles, onClose, onChanged }) {
  const confirmAction = useConfirm();
  const [editing, setEditing] = useState(null),
    [creating, setCreating] = useState(false),
    [form, setForm] = useState({ name: "", description: "", permissions: {} }),
    [saving, setSaving] = useState(false);
  function start(role = null) {
    setEditing(role);
    setForm({
      name: role?.name || "",
      description: role?.description || "",
      permissions: role?.permissions || {},
    });
    setCreating(true);
  }
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api(editing ? `/api/roles/${editing._id}` : "/api/roles", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      toast.success(
        editing ? "Role updated successfully." : "Role created successfully.",
      );
      setCreating(false);
      await onChanged();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }
  async function remove(role) {
    if (
      !(await confirmAction({
        title: `Delete role ${role.name}?`,
        description: "This action cannot be undone.",
        confirmText: "Delete",
        cancelText: "Cancel",
        variant: "danger",
      }))
    )
      return;
    try {
      await api(`/api/roles/${role._id}`, { method: "DELETE" });
      toast.success("Role deleted.");
      await onChanged();
    } catch (error) {
      toast.error(error.message);
    }
  }
  return (
    <ModalSheet
      as={creating ? "form" : "div"}
      variant="drawer"
      size="lg"
      z={90}
      busy={saving}
      onSubmit={creating ? save : undefined}
      title={
        creating
          ? editing
            ? `Edit ${editing.name}`
            : "New role"
          : "Roles"
      }
      description={
        creating
          ? "Tap an action to turn it on or off."
          : "A role is a ready-made set of access. The owner always has full access."
      }
      onClose={creating ? () => setCreating(false) : onClose}
      headerExtra={
        creating && (
          <button
            type="button"
            className="checkout-close"
            onClick={() => setCreating(false)}
            aria-label="Back to roles"
            title="Back to roles"
          >
            <ChevronLeft size={18} />
          </button>
        )
      }
      footer={
        creating ? (
          <>
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => setCreating(false)}
            >
              Cancel
            </button>
            <button className="btn btn-primary" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save role" : "Add role"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => start()}
          >
            <Plus size={16} />
            New role
          </button>
        )
      }
    >
      {creating ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Role name *</span>
              <input
                className="field"
                value={form.name}
                autoFocus={!editing}
                disabled={editing?.systemRole}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                required
              />
            </label>
            <label>
              <span className="label">Description</span>
              <input
                className="field"
                value={form.description}
                placeholder="What this role is for"
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
              />
            </label>
          </div>
          <div className="mt-5">
            <PermissionMatrix
              value={form.permissions}
              onChange={(permissions) => setForm({ ...form, permissions })}
            />
          </div>
        </>
      ) : (
        <div className="space-y-2">
          {roles.map((role) => {
            const moduleCount = Object.keys(role.permissions || {}).filter(
              (module) => role.permissions[module]?.view,
            ).length;
            return (
              <article className="expense-cat" key={role._id}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{role.name}</strong>
                    {role.systemRole && (
                      <span className="recent-badge">Built-in</span>
                    )}
                  </div>
                  {role.description && (
                    <p className="mt-0.5 text-sm text-[var(--muted)]">
                      {role.description}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                    {role.staffCount || 0}{" "}
                    {role.staffCount === 1 ? "person" : "people"} ·{" "}
                    {moduleCount} {moduleCount === 1 ? "area" : "areas"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className="recent-icon-btn"
                    onClick={() => start(role)}
                    aria-label={`Edit ${role.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                  {!role.systemRole && (
                    <button
                      type="button"
                      className="recent-icon-btn !text-[var(--red)]"
                      onClick={() => remove(role)}
                      aria-label={`Delete ${role.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </ModalSheet>
  );
}

export default function StaffWorkspace() {
  const [data, setData] = useState(null),
    [roles, setRoles] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [debounced, setDebounced] = useState(""),
    [filters, setFilters] = useState({
      role: [],
      status: "",
      permission: [],
      sort: "active",
      order: "desc",
    }),
    [page, setPage] = useState(1),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [reset, setReset] = useState(null),
    [status, setStatus] = useState(null),
    [manageRoles, setManageRoles] = useState(false),
    [showFilters, setShowFilters] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useMemo(
    () =>
      new URLSearchParams({
        search: debounced,
        page: String(page),
        limit: "20",
        ...Object.fromEntries(serializedFilterEntries(filters)),
      }).toString(),
    [debounced, page, filters],
  );
  async function load() {
    try {
      const result = await api(`/api/staff?${query}`);
      setData(result);
      setRoles(result.roles);
      setError("");
    } catch (failure) {
      setError(failure.message);
      toast.error(failure.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    api(`/api/staff?${query}`)
      .then((result) => {
        if (active) {
          setData(result);
          setRoles(result.roles);
          setError("");
        }
      })
      .catch((failure) => active && setError(failure.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [query]);
  async function openDetail(row) {
    try {
      setDetail(await api(`/api/staff/${row._id}`));
    } catch (failure) {
      toast.error(failure.message);
    }
  }
  function clear() {
    setSearch("");
    setPage(1);
    setFilters({
      role: [],
      status: "",
      permission: [],
      sort: "active",
      order: "desc",
    });
  }
  const capabilities = data?.capabilities || {},
    pagination = data?.pagination || { page: 1, pages: 1, total: 0, limit: 20 },
    hasFilters = Boolean(
      search ||
      filters.role.length ||
      filters.status ||
      filters.permission.length,
    ),
    filterCount = filters.role.length + filters.permission.length;
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight">Staff</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Who can sign in, what their role is and what they can open.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          {capabilities.manageRoles && (
            <button
              className="btn max-sm:!flex-[1_1_0%]"
              onClick={() => setManageRoles(true)}
            >
              <ShieldCheck size={17} />
              Roles
            </button>
          )}
          {capabilities.create && (
            <button
              className="btn btn-primary max-sm:!flex-[2_1_0%]"
              onClick={() => setForm(emptyForm())}
            >
              <Plus size={17} />
              Add staff
            </button>
          )}
        </div>
      </header>
      <section className="stat-grid grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total staff", data?.kpis.total, "All employee accounts", Users],
          ["Active staff", data?.kpis.active, "Can log in", UserRoundCheck],
          ["Roles", roles.length, "Set up for this shop", ShieldCheck],
          ["Inactive staff", data?.kpis.inactive, "Login disabled", UserRoundX],
        ].map(([label, value, note, Icon]) => (
          <article className="card p-4" key={label}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--muted)]">
                  {label}
                </p>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">
                  {loading ? "—" : value || 0}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">{note}</p>
              </div>
              <span className="consult-kpi-icon">
                <Icon size={19} />
              </span>
            </div>
          </article>
        ))}
      </section>
      <section className="card mt-5 p-4">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              size={18}
            />
            <input
              className="field !pl-10 !pr-10"
              type="search"
              value={search}
              aria-label="Search staff"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search staff…"
            />
            {search && (
              <button
                type="button"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--muted)] hover:bg-slate-100"
                aria-label="Clear search"
                onClick={() => setSearch("")}
              >
                <X size={16} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn relative !px-3 sm:!hidden"
            aria-expanded={showFilters}
            aria-controls="staff-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {filterCount > 0 && (
              <span className="recent-filter-count">{filterCount}</span>
            )}
          </button>
        </div>
        <div className="chip-row mt-3 flex gap-2">
          {[
            ["", "Everyone"],
            ["ACTIVE", "Active"],
            ["INACTIVE", "Inactive"],
          ].map(([value, label]) => (
            <button
              type="button"
              className="sales-filter-chip"
              aria-pressed={filters.status === value}
              onClick={() => {
                setPage(1);
                setFilters({ ...filters, status: value });
              }}
              key={label}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          id="staff-filters"
          className={`filter-grid mt-3 gap-2 sm:grid sm:grid-cols-2 lg:grid-cols-4 ${showFilters ? "grid" : "hidden"}`}
        >
          <MultiSelectFilter
            label="Roles"
            placeholder="All roles"
            clearLabel="All roles"
            values={filters.role}
            options={roles.map((role) => ({
              value: role._id,
              label: role.name,
            }))}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, role: values });
            }}
          />
          <MultiSelectFilter
            label="Permissions"
            placeholder="All permissions"
            clearLabel="All permissions"
            values={filters.permission}
            options={Object.keys(modules).map((module) => ({
              value: module,
              label: `${moduleLabel(module)} access`,
            }))}
            onChange={(values) => {
              setPage(1);
              setFilters({ ...filters, permission: values });
            }}
          />
          <select
            className="field"
            aria-label="Sort staff"
            value={`${filters.sort}:${filters.order}`}
            onChange={(event) => {
              const [sort, order] = event.target.value.split(":");
              setFilters({ ...filters, sort, order });
            }}
          >
            <option value="active:desc">Active first</option>
            <option value="name:asc">Name A–Z</option>
            <option value="lastActive:desc">Last active</option>
            <option value="created:desc">Newest created</option>
          </select>
          {hasFilters && (
            <button type="button" className="btn" onClick={clear}>
              <RotateCcw size={16} />
              Clear filters
            </button>
          )}
        </div>
      </section>
      {error ? (
        <section className="card mt-5 grid min-h-64 place-items-center text-center">
          <div>
            <LockKeyhole className="mx-auto text-[var(--red)]" />
            <h2 className="mt-3 font-extrabold">Unable to load staff</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            <button className="btn mt-4" onClick={load}>
              Retry
            </button>
          </div>
        </section>
      ) : loading ? (
        <section className="card mt-5 space-y-4 p-5">
          {Array.from({ length: 5 }, (_, index) => (
            <div
              className="h-16 loading-shimmer rounded-xl bg-slate-100"
              key={index}
            />
          ))}
        </section>
      ) : data?.rows.length ? (
        <>
          <section className="card table-wrap mt-5 hidden lg:block">
            <table>
              <thead>
                <tr>
                  <th>Staff member</th>
                  <th>Role</th>
                  <th>Access</th>
                  <th>Status</th>
                  <th>Last active</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr
                    className="cursor-pointer hover:bg-[#f8faf7]"
                    key={row._id}
                    onClick={() => openDetail(row)}
                  >
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="grid size-10 place-items-center rounded-full bg-[var(--green-soft)] font-extrabold text-[var(--green)]">
                          {initials(row.name)}
                        </span>
                        <div>
                          <strong>{row.name}</strong>
                          <p className="text-xs text-[var(--muted)]">
                            {row.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong>{row.roleId?.name || "Staff"}</strong>
                    </td>
                    <td>
                      <p className="max-w-56 text-sm">{row.accessLabel}</p>
                      {Object.keys(row.permissionOverrides || {}).length >
                        0 && (
                        <span className="text-xs font-bold text-amber-700">
                          Custom override
                        </span>
                      )}
                    </td>
                    <td>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-extrabold ${row.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                      >
                        {row.active ? "● Active" : "Inactive"}
                      </span>
                    </td>
                    <td>{dateTime(row.lastActiveAt || row.lastLoginAt)}</td>
                    <td>
                      <ActionMenu
                        row={row}
                        capabilities={capabilities}
                        onView={() => openDetail(row)}
                        onEdit={() => setForm(row)}
                        onReset={() => setReset(row)}
                        onStatus={() => setStatus(row)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="mt-5 space-y-3 lg:hidden">
            {data.rows.map((row) => (
              <article
                className="card p-4"
                key={row._id}
                onClick={() => openDetail(row)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex gap-3">
                    <span className="grid size-10 place-items-center rounded-full bg-[var(--green-soft)] font-extrabold text-[var(--green)]">
                      {initials(row.name)}
                    </span>
                    <div>
                      <strong>{row.name}</strong>
                      <p className="text-xs text-[var(--muted)]">{row.email}</p>
                      <p className="mt-2 text-sm font-bold">
                        {row.roleId?.name}
                      </p>
                    </div>
                  </div>
                  <ActionMenu
                    row={row}
                    capabilities={capabilities}
                    onView={() => openDetail(row)}
                    onEdit={() => setForm(row)}
                    onReset={() => setReset(row)}
                    onStatus={() => setStatus(row)}
                  />
                </div>
                <div className="mt-4 flex justify-between text-xs text-[var(--muted)]">
                  <span>{row.active ? "● Active" : "Inactive"}</span>
                  <span>{dateTime(row.lastActiveAt || row.lastLoginAt)}</span>
                </div>
              </article>
            ))}
          </section>
          <div className="mt-5 flex flex-col items-center justify-between gap-3 text-sm sm:flex-row">
            <p className="text-[var(--muted)]">
              Showing {(pagination.page - 1) * pagination.limit + 1}–
              {Math.min(pagination.page * pagination.limit, pagination.total)}{" "}
              of {pagination.total} staff
            </p>
            <div className="flex gap-2">
              <button
                className="btn !min-h-9"
                disabled={page <= 1}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <span className="px-2 py-2 font-bold">
                {page} / {pagination.pages}
              </span>
              <button
                className="btn !min-h-9"
                disabled={page >= pagination.pages}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      ) : (
        <section className="card mt-5 grid min-h-64 place-items-center p-8 text-center">
          <div>
            <UserCog className="mx-auto text-[var(--green)]" size={34} />
            <h2 className="mt-4 font-extrabold">
              {hasFilters ? "No staff found" : "No additional staff yet"}
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {hasFilters
                ? "No employee matches the current search or filters."
                : "Create employee accounts and configure their access to Oushadi POS."}
            </p>
            {hasFilters ? (
              <button className="btn mt-4" onClick={clear}>
                Clear filters
              </button>
            ) : (
              capabilities.create && (
                <button
                  className="btn btn-primary mt-4"
                  onClick={() => setForm(emptyForm())}
                >
                  <Plus size={16} />
                  Add staff
                </button>
              )
            )}
          </div>
        </section>
      )}
      {form && (
        <StaffForm
          initial={form._id ? form : null}
          roles={roles}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            load();
          }}
        />
      )}
      {detail && (
        <StaffDrawer
          details={detail}
          capabilities={capabilities}
          onClose={() => setDetail(null)}
          onEdit={() => {
            setForm(detail.staff);
            setDetail(null);
          }}
          onReset={() => setReset(detail.staff)}
          onStatus={() => setStatus(detail.staff)}
        />
      )}{" "}
      {reset && <ResetPassword staff={reset} onClose={() => setReset(null)} />}{" "}
      {status && (
        <StatusModal
          staff={status}
          onClose={() => setStatus(null)}
          onSaved={() => {
            setStatus(null);
            setDetail(null);
            load();
          }}
        />
      )}
      {manageRoles && (
        <RolesManager
          roles={roles}
          onClose={() => setManageRoles(false)}
          onChanged={async () => {
            const next = await api("/api/roles");
            setRoles(next);
            load();
          }}
        />
      )}
    </>
  );
}
