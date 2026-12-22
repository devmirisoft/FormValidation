import { CalendarClock, CircleCheck, CircleX, FileSearch, FileSignature, FileX, FlaskConical, KeyRound, MessagesSquare, PackageCheck } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { StatTile } from "@/src/components/ui/StatTile";
import { card, pageTitle } from "@/src/components/ui/styles";
import { availableOnce } from "@/src/modules/reports/types";
import { Section } from "../admin/components/AdminDashboard";

// QC Head dashboard, exactly as Validation_Software.xlsx lists it. No money data, ever.
// Every figure waits on a module that isn't built yet, so each card says which one instead of a fake 0.
// ponytail: static placeholders; wire each card to its module's query (and an href) when that module ships.
const ACTIONS = [
  { label: "Protocols awaiting your acceptance", icon: FileSearch, module: "protocol" },
  { label: "Protocols awaiting QC signature", icon: FileSignature, module: "protocol" },
  { label: "Drug receipts to record", icon: PackageCheck, module: "drugReceipt" },
  { label: "Validation steps in progress", icon: FlaskConical, module: "validationProcess" },
  { label: "Reports rejected by customer", icon: FileX, module: "validationProcess" },
  { label: "Customer remarks awaiting reply", icon: MessagesSquare, module: "validationProcess" },
  { label: "Closures awaiting your OTP signature", icon: KeyRound, module: "finalClosure" },
] as const;

export function QcHeadDashboard() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className={pageTitle}>QC Head dashboard</h1>

      <Section title="Needs your action" scope="As of today">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ACTIONS.map((a) => (
            <StatTile key={a.label} label={a.label} icon={a.icon} value="—" caption={availableOnce([a.module])} />
          ))}
        </div>
      </Section>

      <Section title="Estimated completion" scope="As of today">
        <div className={card}>
          <EmptyState
            icon={CalendarClock}
            title={availableOnce(["protocol", "drugReceipt"])}
            description="Each project is due 6 weeks after the later of drug receipt and protocol approval."
          />
        </div>
      </Section>

      <Section title="Validation results" scope="All time">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Passed" icon={CircleCheck} value="—" caption={availableOnce(["validationProcess"])} />
          <StatTile label="Failed" icon={CircleX} value="—" caption={availableOnce(["validationProcess"])} />
        </div>
      </Section>
    </div>
  );
}
