"use client";
/* eslint-disable react-hooks/refs -- the seen-ids ref only decides which rows flash; it never drives data. */

import { useEffect, useRef, useState } from "react";
import { AGENTS, agentBySlug, systemById } from "@/lib/catalogue";
import { clock } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { AgentEvent } from "@/lib/types";
import { KindTag } from "./status";

export function ActivityLog({ agent: fixed, limit = 60, title = "Log" }: { agent?: string; limit?: number; title?: string }) {
  const { events, ready } = useStore();
  const [filter, setFilter] = useState<string>("all");
  const seen = useRef<Set<AgentEvent["id"]> | null>(null);

  const active = fixed ?? filter;
  const cols = fixed ? "md:grid-cols-[64px_120px_1fr_92px_110px]" : "md:grid-cols-[64px_150px_120px_1fr_92px_110px]";
  const rows = events.filter((e) => active === "all" || e.agent === active).slice(0, limit);

  // Remember which rows were already on screen so only new ones flash.
  const fresh = new Set<AgentEvent["id"]>();
  if (seen.current) for (const r of rows) if (!seen.current.has(r.id)) fresh.add(r.id);
  useEffect(() => {
    if (!ready) return;
    seen.current = new Set(events.map((e) => e.id));
  }, [events, ready]);

  return (
    <section aria-labelledby="log-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 id="log-title" className="text-[16px] font-semibold">{title}</h2>
        {!fixed ? (
          <div role="tablist" aria-label="Filter by agent" className="bg-rail ring-rule flex flex-wrap gap-0.5 rounded-[6px] p-0.5 ring-1">
            {[{ slug: "all", name: "All" }, ...AGENTS].map((a) => (
              <button
                key={a.slug}
                role="tab"
                aria-selected={filter === a.slug}
                onClick={() => setFilter(a.slug)}
                className={`h-7 rounded-[4px] px-2.5 text-[12.5px] transition-colors duration-150 ${
                  filter === a.slug ? "bg-panel text-ink ring-rule font-medium shadow-[0_1px_0_var(--color-rule)] ring-1" : "text-ink-2 hover:text-ink"
                }`}
              >
                {a.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="hud overflow-hidden">
        <div className={`label border-rule-2 hidden gap-4 border-b px-5 py-2 md:grid ${cols}`}>
          <span>Time</span>
          {fixed ? null : <span>Agent</span>}
          <span>Client</span>
          <span>What happened</span>
          <span>Type</span>
          <span>System</span>
        </div>
        {!ready ? (
          <div className="space-y-3 p-5" aria-busy>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="bg-rule-2 h-4 rounded" style={{ width: `${90 - i * 12}%` }} />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="text-ink-2 px-5 py-8 text-[13.5px]">
            Nothing logged yet. Steps appear here as soon as an agent starts work.
          </p>
        ) : (
          <ol className="divide-rule-2 divide-y">
            {rows.map((e) => (
              <li
                key={e.id}
                className={`grid grid-cols-[52px_1fr] gap-x-3 gap-y-0.5 px-5 py-2.5 md:items-baseline md:gap-4 ${cols} ${fresh.has(e.id) ? "strip-new" : ""}`}
              >
                <time dateTime={e.at} className="text-ink-3 tnum font-mono text-[12px] md:row-auto">{clock(e.at)}</time>
                {fixed ? null : <span className="text-[13px] font-medium">{agentBySlug(e.agent)?.name ?? e.agent}</span>}
                <span className={`text-ink-2 text-[12.5px] md:col-start-auto ${fixed ? "" : "col-start-2"}`}>{e.client ?? ""}</span>
                <span className="col-start-2 text-[13.5px] leading-snug md:col-start-auto">{e.summary}</span>
                <span className="col-start-2 flex gap-3 md:contents">
                  <KindTag kind={e.kind} />
                  <span className="text-ink-3 font-mono text-[11px] uppercase tracking-[0.04em]">{systemById(e.system)?.name ?? ""}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
