import type { ReactNode } from "react";
import { CircleCheck, TriangleAlert } from "lucide-react";

const TONES = {
  danger: { className: "text-danger", Icon: TriangleAlert },
  warning: { className: "text-warning", Icon: TriangleAlert },
  success: { className: "text-success", Icon: CircleCheck },
} as const;

/** Status text with its icon (never colour alone). Errors get role="alert". */
export function InlineMessage({
  tone,
  id,
  size = "sm",
  children,
}: {
  tone: keyof typeof TONES;
  id?: string;
  size?: "sm" | "xs";
  children: ReactNode;
}) {
  const { className, Icon } = TONES[tone];
  return (
    <p
      id={id}
      role={tone === "danger" ? "alert" : undefined}
      className={`flex items-start gap-1.5 ${size === "xs" ? "text-xs" : "text-sm"} ${className}`}
    >
      <Icon size={size === "xs" ? 14 : 16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
