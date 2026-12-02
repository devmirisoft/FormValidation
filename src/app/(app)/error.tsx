"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/src/components/ui/Button";
import { EmptyState } from "@/src/components/ui/EmptyState";
import { card, iconProps } from "@/src/components/ui/styles";

export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className={card}>
        <EmptyState
          icon={TriangleAlert}
          title="This page couldn't load."
          description="Try again. If it keeps happening, contact your administrator."
          action={
            <Button onClick={() => retry()} icon={<RotateCw {...iconProps} />}>
              Try again
            </Button>
          }
        />
      </div>
    </div>
  );
}
