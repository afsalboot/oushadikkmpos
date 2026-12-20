"use client";
import LoadingShimmer, { LoadingPlaceholder } from "@/components/LoadingShimmer";
import { resourceFetch } from "@/lib/resource-fetch";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import PasswordInput from "@/components/PasswordInput";
import OushadhiLogo from "@/components/branding/OushadhiLogo";
import { PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy";
export default function LoginForm() {
  const router = useRouter();
  const [bootstrap, setBootstrap] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [setupUsername, setSetupUsername] = useState(false);
  const [pinLogin, setPinLogin] = useState(false);
  const usePin = pinLogin && !bootstrap && !setupUsername;
  useEffect(() => {
    resourceFetch("/api/auth/status")
      .then((r) => r.json())
      .then(({ data }) => setBootstrap(data.needsBootstrap))
      .catch(() => toast.error("Could not connect to the application database"))
      .finally(() => setLoading(false));
  }, []);
  async function submit(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      if (!bootstrap && setupUsername) body.setupUsername = true;
      const response = await resourceFetch(
        bootstrap ? "/api/auth/bootstrap" : usePin ? "/api/auth/pin-login" : "/api/auth/username-login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result = await response.json();
      if (!response.ok) return toast.error(result.error);
      toast.success(bootstrap ? "Admin account created" : "Welcome back");
      router.replace(result.data?.user?.mustChangePassword ? "/change-password" : "/");
    } catch {
      toast.error("Could not sign in. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <main className="grid min-h-dvh bg-[var(--paper)] lg:grid-cols-[minmax(0,1.05fr)_minmax(28rem,.95fr)]">
      <section className="auth-hero relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex xl:p-16">
        <HerbSprig className="auth-sprig pointer-events-none absolute -right-10 bottom-0 h-[78%] w-auto text-[#f1ecd8]/[.14]" />
        <p className="relative text-sm font-semibold text-white/60">Point of sale and inventory</p>
        <div className="relative max-w-xl">
          <OushadhiLogo tone="inverse" showPos={false} className="auth-logo" />
          <h1 className="mt-8 max-w-md text-[1.65rem] font-semibold leading-snug tracking-tight text-white/90">
            Every package, every loose sale, one reliable inventory.
          </h1>
          <p className="mt-4 max-w-md text-base leading-7 text-white/60">
            Built for Ayurvedic retail, with physical package stock that stays
            understandable at the counter.
          </p>
        </div>
        <ul className="relative flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/65">
          {["Secure staff access", "Cash, UPI and split payments", "Complete stock ledger"].map((item) => (
            <li key={item} className="flex items-center gap-2"><Check size={15} className="text-[var(--turmeric)]" />{item}</li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col">
        <div className="auth-hero relative overflow-hidden px-6 pb-14 pt-10 text-white lg:hidden">
          <HerbSprig className="auth-sprig pointer-events-none absolute -right-6 -top-4 h-56 w-auto text-[#f1ecd8]/[.13]" />
          <OushadhiLogo tone="inverse" showPos={false} className="auth-logo relative" />
          <p className="relative mt-3 text-sm text-white/65">Point of sale and inventory</p>
        </div>
        <div className="relative z-10 -mt-8 flex flex-1 items-start justify-center px-4 pb-10 sm:px-6 lg:mt-0 lg:items-center lg:py-12">
        <div className="w-full max-w-[26rem] rounded-[22px] border border-[var(--line)] bg-white p-6 shadow-[var(--shadow-lg)] sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
          {loading ? (
            <div className="grid min-h-80 place-items-center">
              <LoadingPlaceholder label="Loading sign in…" className="w-full" />
            </div>
          ) : (
            <>
              <div className="mb-7">
                <h2 className="text-[1.75rem] font-extrabold leading-tight tracking-tight">
                  {bootstrap ? "Create the first admin" : setupUsername ? "Set up your username" : "Welcome back"}
                </h2>
                <p className="mt-2 text-[var(--muted)]">
                  {bootstrap
                    ? "No account exists yet. Set up the store owner account."
                    : setupUsername
                      ? "Confirm your current details, then choose a username."
                      : "Sign in to open the Oushadhi workspace."}
                </p>
              </div>
              <form onSubmit={submit} className="space-y-4">
                {!bootstrap && !setupUsername && <div className="auth-segment" role="group" aria-label="Sign-in method">
                  <button type="button" disabled={submitting} aria-pressed={!pinLogin} onClick={() => setPinLogin(false)}>Password</button>
                  <button type="button" disabled={submitting} aria-pressed={pinLogin} onClick={() => setPinLogin(true)}>4-digit PIN</button>
                </div>}
                {bootstrap && (
                  <label className="block">
                    <span className="label">Setup token</span>
                    <PasswordInput
                      className="field"
                      name="setupToken"
                      visibilityLabel="setup token"
                      autoComplete="off"
                      maxLength={512}
                    />
                    <span className="field-help block">
                      Use the setup token supplied by your deployment
                      administrator.
                    </span>
                  </label>
                )}
                {bootstrap && (
                  <label className="block">
                    <span className="label">Full name</span>
                    <input
                      className="field"
                      name="name"
                      autoComplete="name"
                      required
                    />
                  </label>
                )}
                <label className="block"><span className="label">Username</span><input className="field" name="username" autoComplete="username" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,31}" minLength={3} maxLength={32} autoCapitalize="none" spellCheck={false} required /></label>
                {(bootstrap || setupUsername) && <label className="block">
                  <span className="label">Email address</span>
                  <input
                    className="field"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                  />
                </label>}
                <label className="block">
                  <span className="label">{usePin ? "4-digit PIN" : setupUsername && !bootstrap ? "Current password" : "Password"}</span>
                  <PasswordInput
                    key={`${setupUsername}:${usePin}`}
                    className={`field${usePin ? " tracking-[.5em]" : ""}`}
                    name={usePin ? "pin" : "password"}
                    visibilityLabel={usePin ? "PIN" : "password"}
                    minLength={usePin ? 4 : bootstrap ? 8 : undefined}
                    maxLength={usePin ? 4 : undefined}
                    inputMode={usePin ? "numeric" : undefined}
                    pattern={usePin ? "[0-9]{4}" : undefined}
                    autoComplete={
                      bootstrap ? "new-password" : "current-password"
                    }
                    required
                  />
                </label>
                {usePin && <p className="rounded-xl bg-[var(--panel-soft)] p-3 text-sm leading-6 text-[var(--muted)] ring-1 ring-[var(--line)]">Set your PIN in Settings → Login PIN after signing in with your password. Five failed PIN attempts require password sign-in to unlock.</p>}
                {setupUsername && !bootstrap && <>
                  <p className="text-sm leading-6 text-[var(--muted)]">For existing accounts without a username: verify your current email and password, then choose a username and new password. After setup, use your username to sign in.</p>
                  <label className="block"><span className="label">New password</span><PasswordInput className="field" name="newPassword" minLength={8} autoComplete="new-password" required /></label>
                  <label className="block"><span className="label">Confirm new password</span><PasswordInput className="field" name="confirmPassword" minLength={8} autoComplete="new-password" required /></label>
                </>}
                {(bootstrap || setupUsername) && <p className="text-sm text-[var(--muted)]">{PASSWORD_POLICY_MESSAGE}</p>}
                <button
                  disabled={submitting}
                  className="btn btn-primary !mt-6 w-full !min-h-12 text-base"
                >
                  {submitting && (
                    <LoadingShimmer size={18} className="loading-shimmer-icon" />
                  )}
                  {bootstrap ? "Create admin account" : setupUsername ? "Save username and sign in" : "Sign in"}
                </button>
              </form>
              {!bootstrap && <button type="button" disabled={submitting} className="mt-5 text-sm font-semibold text-[var(--green)] underline-offset-4 hover:underline" onClick={() => setSetupUsername((value) => !value)}>{setupUsername ? "Back to username sign-in" : "Existing account? Set up your username"}</button>}
              <p className="mt-8 flex items-center gap-2 border-t border-[var(--line)] pt-5 text-xs text-[var(--muted)]">
                <ShieldCheck size={14} className="text-[var(--green)]" />
                {bootstrap ? "Setup is protected by your deployment token." : "Sessions are encrypted and signed out on password change."}
              </p>
            </>
          )}
        </div>
        </div>
      </section>
    </main>
  );
}

function HerbSprig({ className = "" }) {
  // A tulsi-like sprig drawn as a single line, used as the sign-in illustration.
  return (
    <svg className={className} viewBox="0 0 220 420" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M118 418C112 340 104 262 112 190C118 132 134 82 160 22" />
      <path d="M113 340C86 330 60 306 50 276C80 280 104 300 113 340Z" />
      <path d="M115 300C140 288 166 262 176 230C146 236 122 260 115 300Z" />
      <path d="M110 246C82 236 58 210 50 180C80 186 102 208 110 246Z" />
      <path d="M115 196C140 182 162 154 168 122C140 130 118 156 115 196Z" />
      <path d="M118 150C94 138 76 112 72 84C98 92 116 116 118 150Z" />
      <path d="M128 106C150 92 166 66 168 40C144 50 128 76 128 106Z" />
      <path d="M50 276C72 288 92 310 113 340M176 230C152 244 132 268 115 300M50 180C72 194 92 216 110 246M168 122C146 138 128 162 115 196M72 84C92 100 108 122 118 150" opacity=".55" />
    </svg>
  );
}
