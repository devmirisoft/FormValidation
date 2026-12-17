import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonClass } from "@/src/components/ui/Button";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card } from "@/src/components/ui/styles";

export default function CustomerNotFound() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className={card}>
        <EmptyState
          icon={SearchX}
          title="Customer not found"
          description="It may not exist, or it isn't assigned to you or your team."
          action={<Link href="/customers" className={buttonClass("secondary")}>Back to customers</Link>}
        />
      </div>
    </div>
  );
}
