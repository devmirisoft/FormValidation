import { LoaderCircle } from "lucide-react";
import { iconProps } from "@/src/components/ui/styles";

/** Loading inside a page (a tab, a section): centred in the space it fills. */
export function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <LoaderCircle {...iconProps} className="animate-spin" /> {label}
    </p>
  );
}

/** Page-level loading: centred in the content area below the 56px top bar. */
export function PageLoading({ label }: { label: string }) {
  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center px-4">
      <Loading label={label} />
    </div>
  );
}
