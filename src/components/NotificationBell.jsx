"use client";

import Link from "next/link";
import { resourceFetch } from "@/lib/resource-fetch";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronRight } from "lucide-react";
import {
  playNotificationSound,
  unlockNotificationSound,
} from "@/lib/notification-sound";

const SOUND_SEEN_KEY = "oushadi-notification-sound-seen-v2";
const COUNT_EVENT = "oushadi-notification-count";
// Last unread count, shared with the phone top-bar bell so only one bell polls.
let lastCount = 0;
function publishCount(count) {
  lastCount = count;
  window.dispatchEvent(new CustomEvent(COUNT_EVENT, { detail: count }));
}
const badgeText = (count) => (count > 99 ? "99+" : String(count));

function getSeenNotificationIds() {
  try {
    const value = JSON.parse(
      window.localStorage.getItem(SOUND_SEEN_KEY) || "[]",
    );
    return new Set(
      Array.isArray(value) ? value.filter((id) => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}

function saveSeenNotificationIds(ids) {
  try {
    window.localStorage.setItem(
      SOUND_SEEN_KEY,
      JSON.stringify([...ids].slice(-500)),
    );
  } catch {}
}

export default function NotificationBell({ enabled = true, onNavigate }) {
  const [count, setCount] = useState(0);
  const requestVersion = useRef(0);
  const soundUnlocked = useRef(false);
  const seenSoundIds = useRef(null);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!enabled) {
      setCount(0);
      return;
    }
    try {
      const response = await resourceFetch("/api/notifications", { cache: "no-store" });
      const result = await response.json();
      if (response.ok && version === requestVersion.current) {
        const unreadIds = new Set(
          (result.data?.items || [])
            .filter((item) => !item.read)
            .map((item) => item.id),
        );
        seenSoundIds.current ||= getSeenNotificationIds();
        const newUnreadIds = [...unreadIds].filter(
          (id) => !seenSoundIds.current.has(id),
        );
        const nextCount = Number(result.data?.unreadCount || 0);
        setCount((current) => (current === nextCount ? current : nextCount));
        publishCount(nextCount);
        if (newUnreadIds.length) {
          if (
            !soundUnlocked.current &&
            window.navigator.userActivation?.hasBeenActive
          )
            soundUnlocked.current = await unlockNotificationSound();
          if (soundUnlocked.current) await playNotificationSound();
          for (const id of newUnreadIds) seenSoundIds.current.add(id);
          saveSeenNotificationIds(seenSoundIds.current);
        }
      }
    } catch {}
  }, [enabled]);

  useEffect(() => {
    const unlockSound = async () => {
      soundUnlocked.current = await unlockNotificationSound();
    };
    const firstLoad = window.setTimeout(load, 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 30_000);
    const refresh = () => document.visibilityState === "visible" && load();
    window.addEventListener("pointerdown", unlockSound, { once: true });
    window.addEventListener("keydown", unlockSound, { once: true });
    window.addEventListener("focus", refresh);
    window.addEventListener("oushadi-notifications-changed", load);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(firstLoad);
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("oushadi-notifications-changed", load);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  if (!enabled) return null;
  return (
    <Link
      href="/notifications"
      onClick={onNavigate}
      className="app-nav-link mb-2"
    >
      <span className="relative grid shrink-0 place-items-center">
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold leading-none text-white ring-2 ring-[var(--neem)]">
            {badgeText(count)}
          </span>
        )}
      </span>
      <span className="flex-1 text-left">Notifications</span>
      {count > 0 ? (
        <span className="text-xs font-semibold text-white/60">{count} new</span>
      ) : (
        <ChevronRight size={15} className="opacity-50" />
      )}
    </Link>
  );
}

/** Bell for the phone top bar. Shows the count the sidebar bell already fetched. */
export function NotificationTopbarButton({ active = false }) {
  const [count, setCount] = useState(lastCount);
  useEffect(() => {
    const update = (event) => setCount(Number(event.detail) || 0);
    window.addEventListener(COUNT_EVENT, update);
    return () => window.removeEventListener(COUNT_EVENT, update);
  }, []);
  return (
    <Link
      href="/notifications"
      className={`app-icon-btn relative ${active ? "is-active" : ""}`}
      aria-label={count ? `Notifications, ${count} new` : "Notifications"}
      aria-current={active ? "page" : undefined}
    >
      <Bell size={19} />
      {count > 0 && <span className="notif-badge">{badgeText(count)}</span>}
    </Link>
  );
}
