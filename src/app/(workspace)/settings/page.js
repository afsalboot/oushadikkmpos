import SettingsWorkspace from "@/components/SettingsWorkspace";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import DoctorSettings from "@/components/DoctorSettings";

export default async function Page() {
  const session = await requireSession();
  const storeAccess = session.role === "ADMIN" || session.permissions.includes("settings.view");
  return <div className="space-y-6">
    {storeAccess && <SettingsWorkspace />}
    <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"><div><h2 className="text-base font-extrabold">My account security</h2><p className="mt-0.5 text-sm text-[var(--muted)]">Manage your own sign-in credentials.</p></div><div className="grid grid-cols-2 gap-2 sm:flex"><Link className="btn" href="/settings/login-pin">Login PIN</Link><Link className="btn" href="/settings/change-password">Change password</Link></div></section>
    {!storeAccess && session.permissions.includes("doctor.view") && <section className="space-y-4"><h2 className="text-xl font-bold">Consultation · Doctors</h2><DoctorSettings /></section>}
  </div>;
}
