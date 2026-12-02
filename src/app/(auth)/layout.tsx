import Image from "next/image";
import type { ReactNode } from "react";
import { card } from "@/src/components/ui/styles";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className={`${card} p-8`}>
          <Image src="/omsons-logo.png" alt="Omsons" width={40} height={40} priority className="mb-6 h-10 w-10 rounded-full" />
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-slate-500">
          Access is provided by Omsons. Contact your account manager if you need access.
        </p>
      </div>
    </main>
  );
}
