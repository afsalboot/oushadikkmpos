"use client";
import LoadingShimmer from "@/components/LoadingShimmer";

import Link from "next/link";
import { resourceFetch } from "@/lib/resource-fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  Clock3,
  PackageSearch,
  ReceiptText,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";

// What each alert type looks like and what tapping it leads to.
const TYPES = {
  EXPIRED: { label: "Expired", icon: CircleAlert, tone: "is-red", action: "Remove from shelf" },
  EXPIRY: { label: "Expiring soon", icon: Clock3, tone: "is-amber", action: "Check batch" },
  LOW_STOCK: { label: "Low stock", icon: PackageSearch, tone: "", action: "Reorder" },
  PURCHASE_DUE: { label: "Supplier dues", icon: ReceiptText, tone: "is-blue", action: "Pay supplier" },
};
const fallbackType = { label: "Other", icon: Bell, tone: "", action: "Open" };

const fullDate = (value) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
function relative(value, now) {
  if (!value) return "Now";
  const minutes = Math.round((now - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
    new Date(value),
  );
}

export default function NotificationsWorkspace() {
  const confirmAction = useConfirm();
  const [data, setData] = useState({ count: 0, unreadCount: 0, items: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("all");
  const [now, setNow] = useState(() => Date.now());
  const requestVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const response = await resourceFetch("/api/notifications", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to load notifications");
      if (version === requestVersion.current) {
        setData(result.data);
        setNow(Date.now());
      }
    } catch (error) {
      if (version === requestVersion.current) toast.error(error.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const firstLoad = window.setTimeout(load, 0);
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, 30_000);
    const refresh = () => document.visibilityState === "visible" && load();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(firstLoad);
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  async function change(method, body, key, success) {
    requestVersion.current += 1;
    setBusy(key);
    try {
      const response = await resourceFetch("/api/notifications", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Unable to update notifications");
      requestVersion.current += 1;
      setData(result.data);
      window.dispatchEvent(new Event("oushadi-notifications-changed"));
      if (success) toast.success(success);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy("");
    }
  }

  // Opening an alert counts as reading it; the request finishes in the background.
  function markReadOnOpen(item) {
    if (item.read) return;
    resourceFetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id }),
      keepalive: true,
    })
      .then(() => window.dispatchEvent(new Event("oushadi-notifications-changed")))
      .catch(() => {});
  }

  const markAllRead = () =>
    change("PATCH", { all: true }, "read-all", "All caught up.");
  const clearAll = async () => {
    if (
      await confirmAction({
        title: "Dismiss all notifications?",
        description:
          "They disappear from this list. If the problem is still there later, for example stock is still low, the alert comes back.",
        confirmText: "Dismiss all",
        cancelText: "Cancel",
        variant: "warning",
      })
    )
      change("DELETE", { all: true }, "clear-all", "Notifications dismissed.");
  };

  const typeCounts = data.items.reduce((counts, item) => {
    counts[item.type] = (counts[item.type] || 0) + 1;
    return counts;
  }, {});
  const filters = [
    ["all", "All", data.count],
    ["unread", "Unread", data.unreadCount],
    ...Object.keys(TYPES)
      .filter((type) => typeCounts[type])
      .map((type) => [type, TYPES[type].label, typeCounts[type]]),
  ];
  const activeFilter = filters.some(([value]) => value === filter) ? filter : "all";
  const visible = data.items.filter((item) =>
    activeFilter === "all"
      ? true
      : activeFilter === "unread"
        ? !item.read
        : item.type === activeFilter,
  );

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight">Notifications</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            {loading
              ? "Checking stock, expiry and supplier dues\u2026"
              : data.unreadCount
                ? `${data.unreadCount} new ${data.unreadCount === 1 ? "alert needs" : "alerts need"} your attention.`
                : "Nothing new. Alerts appear here on their own."}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button
            className="btn max-sm:!flex-[1_1_0%]"
            disabled={!data.count || Boolean(busy)}
            onClick={clearAll}
          >
            {busy === "clear-all" ? (
              <LoadingShimmer className="loading-shimmer-icon" size={16} />
            ) : (
              <Trash2 size={16} />
            )}
            Dismiss all
          </button>
          <button
            className="btn btn-primary max-sm:!flex-[1_1_0%]"
            disabled={!data.unreadCount || Boolean(busy)}
            onClick={markAllRead}
          >
            {busy === "read-all" ? (
              <LoadingShimmer className="loading-shimmer-icon" size={16} />
            ) : (
              <CheckCheck size={16} />
            )}
            Mark all read
          </button>
        </div>
      </header>

      {!loading && data.count > 0 && (
        <div className="chip-row mb-4 flex gap-2" role="group" aria-label="Show">
          {filters.map(([value, label, count]) => (
            <button
              type="button"
              className="sales-filter-chip"
              aria-pressed={activeFilter === value}
              onClick={() => setFilter(value)}
              key={value}
            >
              {label}
              <span className="notif-chip-count">{count}</span>
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <section className="space-y-2.5">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="h-20 loading-shimmer rounded-2xl bg-slate-100" key={index} />
          ))}
        </section>
      ) : visible.length ? (
        <ul className="space-y-2.5">
          {visible.map((item) => {
            const type = TYPES[item.type] || fallbackType;
            const Icon = type.icon;
            return (
              <li
                className={`notif-card ${item.read ? "" : "is-unread"}`}
                key={item.id}
              >
                <span className={`consult-kpi-icon ${type.tone}`}>
                  <Icon size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={item.href || "/dashboard"}
                      className="notif-link"
                      onClick={() => markReadOnOpen(item)}
                    >
                      {!item.read && <span className="sr-only">New: </span>}
                      {item.title}
                    </Link>
                    <time
                      className="shrink-0 pt-0.5 text-xs text-[var(--muted)]"
                      dateTime={item.createdAt || undefined}
                      title={item.createdAt ? fullDate(item.createdAt) : undefined}
                    >
                      {relative(item.createdAt, now)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-sm text-[var(--muted)]">{item.detail}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--green)]">
                      {type.action}
                      <ChevronRight size={15} />
                    </span>
                    <span className="notif-actions">
                      {!item.read && (
                        <button
                          type="button"
                          className="recent-icon-btn"
                          disabled={Boolean(busy)}
                          title="Mark as read"
                          aria-label={`Mark read: ${item.title}`}
                          onClick={() => change("PATCH", { id: item.id }, `read-${item.id}`)}
                        >
                          {busy === `read-${item.id}` ? (
                            <LoadingShimmer className="loading-shimmer-icon" size={15} />
                          ) : (
                            <Check size={16} />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        className="recent-icon-btn"
                        disabled={Boolean(busy)}
                        title="Dismiss"
                        aria-label={`Dismiss: ${item.title}`}
                        onClick={() => change("DELETE", { id: item.id }, `clear-${item.id}`)}
                      >
                        {busy === `clear-${item.id}` ? (
                          <LoadingShimmer className="loading-shimmer-icon" size={15} />
                        ) : (
                          <X size={16} />
                        )}
                      </button>
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="card grid min-h-72 place-items-center p-8 text-center">
          <div>
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--green-soft)] text-[var(--green)]">
              {data.count ? <CheckCheck size={25} /> : <BellOff size={25} />}
            </span>
            <h2 className="mt-4 text-lg font-extrabold">
              {data.count ? "Nothing here" : "You\u2019re all caught up"}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--muted)]">
              {data.count
                ? "No alerts match this filter."
                : "Low stock, expiring batches and unpaid supplier bills will show up here."}
            </p>
            {data.count > 0 && (
              <button type="button" className="btn mt-4" onClick={() => setFilter("all")}>
                Show all alerts
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
