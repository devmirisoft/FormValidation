import { LoaderCircle } from "lucide-react";
import { iconProps } from "@/src/components/ui/styles";

export function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2 py-8 text-sm text-slate-500">
      <LoaderCircle {...iconProps} className="animate-spin" /> {label}
    </p>
  );
}

/** Page-level loading inside the standard page container. */
export function PageLoading({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <Loading label={label} />
    </div>
  );
}
