export type TimelineItem = {
  id: string;
  label: string;
  /** Display time ("17 Dec 2026, 12:40 pm"). */
  at: string;
  by?: string | null;
  /** A reason or note, shown under the label. */
  detail?: string | null;
};

/** Vertical list of what happened, oldest first. Dots are decoration; the words carry the meaning. */
export function StatusTimeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span aria-hidden className="absolute top-1.5 -left-[23.5px] h-2 w-2 rounded-full border border-slate-300 bg-white" />
          <p className="text-sm text-slate-900">{item.label}</p>
          <p className="text-xs tabular-nums text-slate-500">
            {item.by ? `${item.by} · ` : ""}
            {item.at}
          </p>
          {item.detail && <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{item.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
