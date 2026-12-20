"use client";
import { resourceFetch } from "@/lib/resource-fetch";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { prefetchSales, configureSalesScope, refreshSalesInBackground } from '@/lib/sales-resources';
import { SalesCacheContext } from '@/components/SalesCacheContext';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Users,
  ClipboardList,
  ReceiptText,
  Landmark,
  ChartNoAxesCombined,
  UserCog,
  Settings,
  Stethoscope,
  LogOut,
  ChevronRight,
  BriefcaseMedical,
  LayoutGrid,
  ShieldCheck,
} from "lucide-react";
import ModalSheet from "@/components/ModalSheet";
import NotificationBell, { NotificationTopbarButton } from "@/components/NotificationBell";
import { useConfirm } from "@/components/ConfirmDialog";
import OushadhiLogo from "@/components/branding/OushadhiLogo";
import { workspaceHome } from "@/lib/workspace-access";
import ResponsiveTables from "@/components/ResponsiveTables";

const nav = [
  {
    href: "/dashboard",
    section: "Counter",
    label: "Dashboard",
    short: "Home",
    icon: LayoutDashboard,
    permission: "dashboard.view",
  },
  {
    href: "/sales",
    section: "Counter",
    label: "Sales",
    short: "Sale",
    icon: ShoppingCart,
    permission: "sales.view",
  },
  {
    href: "/products",
    section: "Counter",
    label: "Products",
    icon: Package,
    permission: "products.view",
  },
  {
    label: "Consultation", section: "Counter", icon: Stethoscope,
    children: [
      { href: "/consultations", label: "Consultations", short: "Consults", icon: Stethoscope, permission: "consultation.view", consultationFeature: true },
      { href: "/doctors", label: "Doctors", icon: BriefcaseMedical, permission: "doctor.view" },
    ],
  },
  {
    href: "/customers",
    section: "Counter",
    label: "Customers",
    icon: Users,
    permission: "customers.view",
  },
  {
    href: "/purchases",
    section: "Back office",
    label: "Purchases",
    icon: ClipboardList,
    permission: "purchases.view",
  },
  {
    href: "/expenses",
    section: "Back office",
    label: "Expenses",
    icon: ReceiptText,
    permission: "expenses.view",
  },
  {
    href: "/accounts",
    section: "Back office",
    label: "Accounts",
    icon: Landmark,
    permission: "accounts.view",
  },
  {
    href: "/reports",
    section: "Back office",
    label: "Reports",
    icon: ChartNoAxesCombined,
    permission: "reports.view",
  },
  { href: "/staff",
    section: "Admin", label: "Staff", icon: UserCog, permission: "staff.view" },
  {
    href: "/settings",
    section: "Admin",
    label: "Settings",
    icon: Settings,
    permission: "settings.view",
  },
];

// Phone bottom bar: the first four of these that the user can open (Sale sits in the middle);
// Customers stands in when consultations are off or not allowed. The rest live under "More".
const TAB_PRIORITY = ["/dashboard", "/products", "/sales", "/consultations", "/customers"];
const TAB_COUNT = 4;

export default function AppShell({ user, children }) {
  const path = usePathname();
  const router = useRouter();
  const confirmAction = useConfirm();
  const [moreOpen, setMoreOpen] = useState(false);
  const [salesRouteWarm, setSalesRouteWarm] = useState(false);
  const allowed = (permission) =>
    user.role === "ADMIN" || user.permissions?.includes(permission);
  const visibleNav = nav.map(item => item.children
    ? { ...item, children: item.children.filter(child => allowed(child.permission) && (!child.consultationFeature || user.consultationEnabled)) }
    : item).filter(item => item.children ? item.children.length > 0 : allowed(item.permission));
  const home = workspaceHome(user);
  const canPrefetchSales = allowed('sales.view') && !user.mustChangePassword;
  useEffect(() => {
    if (!canPrefetchSales) return;
    const start = () => { setSalesRouteWarm(true); void prefetchSales({ scope: user.cacheScope }).catch(() => {}); };
    // Run after the shell paints; never await this on the login/dashboard path.
    if (window.requestIdleCallback) {
      const task = window.requestIdleCallback(start, { timeout: 2000 });
      return () => window.cancelIdleCallback(task);
    }
    const timer = setTimeout(start, 1000);
    return () => clearTimeout(timer);
  }, [canPrefetchSales, user.cacheScope]);
  useLayoutEffect(() => {
    void configureSalesScope(user.cacheScope).catch(() => {});
  }, [user.cacheScope]);
  useEffect(() => {
    const changed = () => router.refresh();
    const refresh = () => { if (canPrefetchSales && !document.hidden) void refreshSalesInBackground({ scope: user.cacheScope }).catch(() => {}); };
    const timer = setInterval(refresh, 120000);
    window.addEventListener('focus', refresh);
    window.addEventListener('oushadi-session-changed', changed);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('oushadi-session-changed', changed); };
  }, [canPrefetchSales, user.cacheScope, router]);

  async function logout() {
    if (
      !(await confirmAction({
        title: "Log out?",
        description: "Are you sure you want to log out of your account?",
        confirmText: "Log out",
        cancelText: "Cancel",
        variant: "default",
      }))
    )
      return;
    await resourceFetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const isActive = (href) => path === href || path.startsWith(href + "/");
  const currentLabel = visibleNav.flatMap(item => item.children || [item]).find(item => isActive(item.href))?.label;
  const flatNav = visibleNav.flatMap(item => item.children
    ? item.children.map(child => ({ ...child, section: item.section, group: item.label }))
    : [item]);
  const tabs = TAB_PRIORITY.map(href => flatNav.find(item => item.href === href)).filter(Boolean).slice(0, TAB_COUNT);
  for (const item of flatNav) {
    if (tabs.length >= TAB_COUNT) break;
    if (!tabs.includes(item)) tabs.push(item);
  }
  const saleIndex = tabs.findIndex(item => item.href === "/sales");
  if (saleIndex >= 0) tabs.splice(Math.floor(tabs.length / 2), 0, ...tabs.splice(saleIndex, 1));
  const moreItems = flatNav.filter(item => !tabs.includes(item));
  const moreSections = moreItems.reduce((groups, item) => {
    const last = groups.at(-1);
    if (last?.section === item.section) last.items.push(item);
    else groups.push({ section: item.section, items: [item] });
    return groups;
  }, []);
  const moreActive = moreItems.some(item => isActive(item.href)) || isActive("/notifications");
  const closeMore = () => setMoreOpen(false);
  const salesPrefetch = canPrefetchSales ? () => void prefetchSales({ scope: user.cacheScope }).catch(() => {}) : undefined;

  const sidebar = () => (
    <>
      <div className="flex h-[4.5rem] shrink-0 items-center justify-between px-5">
        <Link
          href={home}
          aria-label="Oushadhi POS home"
          className="rounded-lg"
        >
          <OushadhiLogo tone="inverse" />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-3" aria-label="Main">
        {visibleNav.map(({ href, label, icon: Icon, section, children: links }, index) => {
          const heading = section && section !== visibleNav[index - 1]?.section ? <p className="app-nav-section">{section}</p> : null;
          if (links) {
            const groupActive = links.some(link => isActive(link.href));
            return <div key={label}>{heading}<details open={groupActive} className="group">
              <summary data-active={groupActive} className="app-nav-link cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <Icon size={18} /><span className="flex-1">{label}</span><ChevronRight size={15} className="opacity-60 transition-transform group-open:rotate-90" />
              </summary>
              <div className="app-nav-sub">
                {links.map(link => {
                  const active = isActive(link.href);
                  return <Link key={link.href} href={link.href} aria-current={active ? "page" : undefined} className="app-nav-link">{link.label}</Link>;
                })}
              </div>
            </details></div>;
          }
          const active = isActive(href);
          return (
            <div key={href}>
              {heading}
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                prefetch={href === '/sales' ? canPrefetchSales && salesRouteWarm : undefined}
                onMouseEnter={href === '/sales' ? salesPrefetch : undefined}
                onFocus={href === '/sales' ? salesPrefetch : undefined}
                className="app-nav-link"
              >
                <Icon size={18} />
                <span className="flex-1">{label}</span>
              </Link>
            </div>
          );
        })}
      </nav>
      <div className="shrink-0 border-t border-white/[.07] p-3">
        {/* Stays mounted on phones too (hidden): it polls and feeds the top-bar bell. */}
        <NotificationBell enabled={allowed("products.view")} />
        <div className="flex items-center gap-3 rounded-xl bg-white/[.05] p-2.5 ring-1 ring-white/[.06]">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f1ecd8] text-sm font-extrabold text-[var(--neem)]">
            {String(user.name || "U").charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <Link href="/settings" aria-label="My account security" className="block truncate text-sm font-semibold text-white hover:underline">{user.name}</Link>
            <p className="truncate text-xs text-white/50">
              {user.roleName || user.role}
            </p>
          </div>
          <button
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <SalesCacheContext.Provider key={user.cacheScope} value={user.cacheScope}><div className="min-h-screen lg:grid lg:grid-cols-[244px_1fr]">
      <aside className="app-sidebar fixed inset-y-0 z-20 hidden w-[244px] flex-col lg:flex">
        {sidebar()}
      </aside>
      <div className="min-w-0 lg:col-start-2">
        <header className="app-topbar lg:hidden">
          <Link href={home} aria-label="Oushadhi POS home" className="min-w-0">
            <OushadhiLogo />
          </Link>
          {currentLabel && <span className="hidden min-w-0 truncate border-l border-[var(--line-strong)] pl-3 text-sm font-semibold text-[var(--muted)] min-[420px]:block">{currentLabel}</span>}
          <span className="flex-1" />
          {allowed("products.view") && (
            <NotificationTopbarButton active={isActive("/notifications")} />
          )}
        </header>
        <main className="app-main p-4 sm:p-6 lg:p-8">{children}<ResponsiveTables /></main>
      </div>
      <nav className="app-bottombar lg:hidden" aria-label="Quick navigation">
        {tabs.map(item => {
          const Icon = item.icon;
          const active = isActive(item.href);
          const isSale = item.href === "/sales";
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              prefetch={isSale ? canPrefetchSales && salesRouteWarm : undefined}
              onFocus={isSale ? salesPrefetch : undefined}
              onTouchStart={isSale ? salesPrefetch : undefined}
              className={`app-tab${isSale ? " is-sale" : ""}`}
            >
              <span className="app-tab-icon"><Icon size={isSale ? 24 : 21} strokeWidth={isSale ? 2.25 : 2} /></span>
              <span className="app-tab-label">{item.short || item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className="app-tab"
          data-active={moreActive}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <span className="app-tab-icon"><LayoutGrid size={21} /></span>
          <span className="app-tab-label">More</span>
        </button>
      </nav>
      {moreOpen && (
        <ModalSheet title="Menu" onClose={closeMore} size="sm" z={60} className="app-more" bodyClassName="app-more-body">
          <div className="app-more-user">
            <span className="app-more-avatar" aria-hidden="true">{String(user.name || "U").charAt(0).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.9375rem] font-bold text-[var(--ink)]">{user.name}</p>
              <p className="truncate text-xs text-[var(--muted)]">{user.roleName || user.role}</p>
            </div>
            <Link href="/settings" onClick={closeMore} className="app-more-account">
              <ShieldCheck size={16} /> Account
            </Link>
          </div>
          {moreSections.map(({ section, items }) => (
            <section key={section} className="app-more-section" aria-label={section}>
              <h3>{section}</h3>
              <div className="app-more-grid">
                {items.map(item => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link key={item.href} href={item.href} onClick={closeMore} aria-current={active ? "page" : undefined} className="app-more-tile">
                      <span className="app-more-tile-icon"><Icon size={20} /></span>
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
          <button type="button" className="app-more-logout" onClick={logout}>
            <LogOut size={17} /> <span className="font-semibold">Sign out</span>
          </button>
        </ModalSheet>
      )}
    </div></SalesCacheContext.Provider>
  );
}
