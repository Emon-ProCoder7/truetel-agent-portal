"use client";

import Link from "next/link";
import { AGENTS } from "@/lib/catalogue";
import { ago } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { AgentStatus } from "@/lib/types";
import { AgentChip } from "./status";
import { useNow } from "./use-now";

const ORDER: Record<AgentStatus, number> = { blocked: 0, waiting: 1, working: 2, idle: 3 };

export function NowBoard() {
  const { agents } = useStore();
  const now = useNow();
  const rows = [...AGENTS].sort((a, b) => ORDER[agents[a.slug].status] - ORDER[agents[b.slug].status] || +new Date(agents[b.slug].updated_at) - +new Date(agents[a.slug].updated_at));

  return (
    <ol className="divide-rule-2 divide-y">
      {rows.map((a) => {
        const live = agents[a.slug];
        return (
          <li key={a.slug}>
            <Link href={`/agents?a=${a.slug}`} className="hover:bg-signal/5 group block px-4 py-3 transition-colors duration-150">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold">{a.name}</span>
                <AgentChip status={live.status} />
              </div>
              <p className={`mt-1 line-clamp-2 max-w-[60ch] text-[13.5px] leading-snug ${live.status === "idle" ? "text-ink-2" : "text-ink"}`}>{live.summary}</p>
              <div className="text-ink-3 mt-1.5 flex gap-2 text-[12px]">
                {live.client ? <span>{live.client}</span> : null}
                {live.client ? <span aria-hidden>·</span> : null}
                <span className="tnum">{ago(live.updated_at, now)}</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
