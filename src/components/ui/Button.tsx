import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { focusRing, iconProps } from "./styles";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700",
  secondary: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  ghost: "text-slate-600 hover:bg-slate-100",
  destructive: "border border-slate-300 bg-white text-danger hover:bg-slate-50",
};

/** Button styling, also for links that look like buttons. Max one primary per view. */
export function buttonClass(variant: ButtonVariant = "secondary", className = "") {
  return `inline-flex h-9 items-center justify-center gap-2 rounded-control px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-60 ${focusRing} ${VARIANTS[variant]} ${className}`;
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  /** Shows a spinner in place of the icon and disables the button. */
  pending?: boolean;
  icon?: ReactNode;
};

export function Button({ variant, pending = false, icon, className, children, type = "button", disabled, ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      className={buttonClass(variant, className)}
    >
      {pending ? <LoaderCircle {...iconProps} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}
