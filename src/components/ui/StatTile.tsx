import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { card, iconProps, tile, tileIcon, tileText } from "./styles";

type Props = {
  label: string;
  value: ReactNode;
  /** Full value on hover, e.g. ₹25,35,000 behind ₹25.35 L. */
  valueTitle?: string;
  caption?: ReactNode;
  /** The records behind the figure. Leave out only when there are none to show (e.g. not available yet). */
  href?: string;
  icon?: LucideIcon;
  /** Only for overdue / failed / rejected figures; pair with an icon + word in the caption. */
  tone?: "danger";
};

export function StatTile({ label, value, valueTitle, caption, href, icon: Icon, tone }: Props) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className={`text-sm font-medium ${tileText}`}>{label}</p>
        {Icon && <Icon {...iconProps} className={tileIcon} />}
      </div>
      <p
        title={valueTitle}
        className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${tone === "danger" ? "text-danger" : "text-slate-900"}`}
      >
        {value}
      </p>
      {caption && <div className={`mt-1 text-xs ${tileText}`}>{caption}</div>}
    </>
  );
  if (!href) return <div className={`${card} h-full p-5`}>{body}</div>;
  return (
    <Link href={href} className={`${tile} block`}>
      {body}
    </Link>
  );
}
