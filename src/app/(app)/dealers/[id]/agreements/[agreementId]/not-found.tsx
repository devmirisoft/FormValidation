import { FileX } from "lucide-react";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card } from "@/src/components/ui/styles";

export default function AgreementNotFound() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className={card}>
        <EmptyState icon={FileX} title="Agreement not found" description="It may not exist, or it isn't available to you." />
      </div>
    </div>
  );
}
