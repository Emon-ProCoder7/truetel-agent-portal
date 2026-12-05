import { Suspense } from "react";
import { AgentsView } from "@/components/agents-view";

export default function AgentsPage() {
  return (
    <Suspense fallback={null}>
      <AgentsView />
    </Suspense>
  );
}
