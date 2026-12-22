import Link from "next/link";
import { CircleCheck, Clock, FilePen, FileSignature, MessagesSquare, PackageX, PenLine, UserPlus, Wallet } from "lucide-react";
import { card, focusRing, iconProps } from "@/src/components/ui/styles";
import type { ActionItem } from "../types";

const ICONS = {
  edits: FilePen,
  payments: Wallet,
  stuck: Clock,
  drugRejected: PackageX,
  invited: UserPlus,
  agreementsAwaiting: FileSignature,
  agreementChanges: MessagesSquare,
  agreementsToSign: PenLine,
} satisfies Record<ActionItem["key"], unknown>;

export function ActionQueue({ items }: { items: ActionItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {items.map((item) => {
        const Icon = ICONS[item.key];
        const pending = item.count > 0;
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              className={`${card} block h-full p-5 transition-colors duration-150 ease-out hover:border-slate-300 ${focusRing}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
                  {pending && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" aria-hidden />}
                  {item.label}
                </p>
                <Icon {...iconProps} className="shrink-0 text-slate-400" />
              </div>
              {pending ? (
                <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-slate-900">{item.count}</p>
              ) : (
                <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-400">
                  <CircleCheck {...iconProps} /> None
                </p>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
