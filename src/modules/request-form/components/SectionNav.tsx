import type { ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { focusRing, iconProps, sectionHeading } from "@/src/components/ui/styles";
import { SECTIONS, sectionAnchor, type SectionKey } from "../options";

export type SectionState = "complete" | "error";

/** Left sticky list of the 7 sections. Check = ready to submit; red dot = has errors. No hooks: works in server and client trees. */
export function SectionNav({ states = {} }: { states?: Partial<Record<SectionKey, SectionState>> }) {
  return (
    <nav aria-label="Form sections" className="hidden lg:block print:hidden">
      <ol className="sticky top-20 space-y-0.5">
        {SECTIONS.map((s, i) => {
          const state = states[s.key];
          return (
            <li key={s.key}>
              <a
                href={`#${sectionAnchor(s.key)}`}
                className={`flex h-9 items-center gap-2.5 rounded-control px-3 text-sm text-slate-600 transition-colors duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 ${focusRing}`}
              >
                <span className="w-3 text-xs tabular-nums text-slate-400">{i + 1}</span>
                <span className="flex-1 truncate">{s.nav}</span>
                {state === "complete" && (
                  <>
                    <CircleCheck {...iconProps} className="shrink-0 text-success" />
                    <span className="sr-only">, complete</span>
                  </>
                )}
                {state === "error" && (
                  <>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-danger" aria-hidden />
                    <span className="sr-only">, has errors</span>
                  </>
                )}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** One numbered form section: heading + one-line description (ui_design.md forms), separated by a top border. */
export function Section({ id, first, children }: { id: SectionKey; first?: boolean; children: ReactNode }) {
  const i = SECTIONS.findIndex((s) => s.key === id);
  const s = SECTIONS[i];
  return (
    <section id={sectionAnchor(id)} aria-labelledby={`${sectionAnchor(id)}-title`} className={`scroll-mt-20 ${first ? "" : "mt-8 border-t border-slate-200 pt-8"}`}>
      <h2 id={`${sectionAnchor(id)}-title`} className={sectionHeading}>
        <span className="mr-1.5 tabular-nums text-slate-400">{i + 1}.</span>
        {s.title}
      </h2>
      <p className="mt-1 text-sm text-slate-500">{s.description}</p>
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}
