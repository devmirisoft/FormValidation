import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/src/lib/auth";
import { AppShell } from "./AppShell";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login"); // the proxy normally redirects first
  return (
    <AppShell
      user={{ name: user.name ?? user.email ?? "User", email: user.email ?? "", role: user.role, staffLevel: user.staffLevel }}
    >
      {children}
    </AppShell>
  );
}
