import { Suspense, ViewTransition, type ReactNode } from "react";

/**
 * <Suspense> for a page or a tab's content that slides: out to the left, in from the right (globals.css).
 * The content slides in too when it arrives after its fallback. Give tabs a `key`, so a change of tab counts as a new page.
 * Not for the print pages: PDFs are rendered from them.
 */
export function PageTransition({ fallback, children }: { fallback?: ReactNode; children: ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      <Suspense fallback={fallback}>
        <ViewTransition enter="page-in" default="none">{children}</ViewTransition>
      </Suspense>
    </ViewTransition>
  );
}
