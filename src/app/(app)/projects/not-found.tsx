import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonClass } from "@/src/components/ui/Button";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card } from "@/src/components/ui/styles";

export default function ProjectNotFound() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className={card}>
        <EmptyState
          icon={SearchX}
          title="Request not found"
          description="It may not exist, or it belongs to a customer outside your team."
          action={<Link href="/projects" className={buttonClass("secondary")}>Back to validation requests</Link>}
        />
      </div>
    </div>
  );
}
