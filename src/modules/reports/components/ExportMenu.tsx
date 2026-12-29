"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { iconProps, menu, menuItem as item } from "@/src/components/ui/styles";
import { logReportPrint } from "../actions";

type Props = {
  reportId: string;
  /** The report's current URL params: the file holds exactly what is on screen. */
  params: Record<string, string>;
  rowCount: number;
  /** Why downloads are off (too many rows, report not available yet); null = allowed. */
  blocked: string | null;
};

export function ExportMenu({ reportId, params, rowCount, blocked }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const href = (format: "csv" | "xlsx") => `/api/reports/${reportId}/export?${new URLSearchParams({ ...params, format })}`;
  const download = (format: "csv" | "xlsx", label: string, Icon: typeof FileText) =>
    blocked ? (
      <span aria-disabled className={`${item} pointer-events-none opacity-50`}>
        <Icon {...iconProps} /> {label}
      </span>
    ) : (
      <a href={href(format)} onClick={() => setOpen(false)} className={item}>
        <Icon {...iconProps} /> {label}
      </a>
    );

  const print = () => {
    setOpen(false);
    void logReportPrint(reportId, params, rowCount);
    // Let the menu close before the print dialog freezes the page.
    requestAnimationFrame(() => window.print());
  };

  return (
    <div ref={ref} className="relative print:hidden">
      <Button icon={<Download {...iconProps} />} aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((v) => !v)}>
        Export
        <ChevronDown {...iconProps} className={`-mr-1 text-slate-400 transition-[rotate] duration-200 ease-smooth ${open ? "rotate-180" : ""}`} />
      </Button>
      {open && (
        <div id={menuId} className={`${menu} absolute right-0 z-30 mt-2 w-64 p-1`}>
          {blocked && <p className="px-3 py-2 text-xs text-slate-500">{blocked}</p>}
          {download("csv", "Download CSV", FileText)}
          {download("xlsx", "Download Excel", FileSpreadsheet)}
          <div className="my-1 border-t border-slate-100" />
          <button type="button" onClick={print} className={item}>
            <Printer {...iconProps} /> Print
          </button>
        </div>
      )}
    </div>
  );
}
