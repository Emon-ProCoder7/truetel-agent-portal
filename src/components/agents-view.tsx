"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AGENTS, systemById } from "@/lib/catalogue";
import { ago } from "@/lib/format";
import { useStore } from "@/lib/store";
import { ActivityLog } from "./activity-log";
import { AgentChip } from "./status";
import { useNow } from "./use-now";

const GROUPS = [
  { key: "can", title: "Does on its own", mark: "✓", markCls: "text-live-ink" },
  { key: "asks", title: "Asks first", mark: "?", markCls: "text-signal" },
  { key: "never", title: "Never does", mark: "✕", markCls: "text-stop" },
] as const;

export function AgentsView() {
  const params = useSearchParams();
  const { agents } = useStore();
  const now = useNow();
  const current = AGENTS.find((a) => a.slug === params.get("a")) ?? AGENTS[0];
  const live = agents[current.slug];

  return (
    <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
      <nav aria-label="Agents" className="lg:sticky lg:top-8 lg:self-start">
        <div className="label mb-2 px-2">{AGENTS.length} agents</div>
        <ul className="space-y-0.5">
          {AGENTS.map((a) => {
            const on = a.slug === current.slug;
            return (
              <li key={a.slug}>
                <Link
                  href={`/agents?a=${a.slug}`}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={`flex items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 transition-colors duration-150 ${
                    on ? "bg-panel ring-rule ring-1" : "hover:bg-panel/60"
                  }`}
                >
                  <span className={`text-[14px] ${on ? "font-semibold" : "text-ink-2"}`}>{a.name}</span>
                  <AgentChip status={agents[a.slug].status} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="min-w-0 space-y-10">
        <header>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.015em]">{current.name}</h1>
            <AgentChip status={live.status} />
          </div>
          <p className="text-ink-2 mt-1.5 max-w-[65ch] text-[15px]">{current.role}</p>
          <div className="border-rule bg-panel mt-5 max-w-[80ch] rounded-[6px] border px-5 py-4">
            <div className="label mb-1">Now</div>
            <p className="text-[15px] leading-snug">{live.summary}</p>
            <div className="text-ink-3 mt-1.5 text-[12px]">
              {live.client ? `${live.client} · ` : ""}
              <span className="tnum">{ago(live.updated_at, now)}</span>
            </div>
          </div>
        </header>

        <section aria-label="What this agent does" className="grid gap-x-10 gap-y-8 md:grid-cols-3">
          {GROUPS.map((g) => (
            <div key={g.key}>
              <h2 className="border-ink mb-3 border-b pb-2 text-[13px] font-semibold">{g.title}</h2>
              <ul className="space-y-2.5">
                {current[g.key].map((item) => (
                  <li key={item} className="grid grid-cols-[16px_1fr] gap-2 text-[13.5px] leading-snug">
                    <span className={`font-mono text-[12px] leading-[19px] ${g.markCls}`} aria-hidden>{g.mark}</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section aria-labelledby="sys-title">
          <h2 id="sys-title" className="label mb-2">Connected to</h2>
          <ul className="flex flex-wrap gap-2">
            {current.systems.map((s) => (
              <li key={s} className="ring-rule bg-panel rounded-[4px] px-2.5 py-1 font-mono text-[12px] tracking-[0.02em] ring-1">
                {systemById(s)?.name ?? s}
              </li>
            ))}
          </ul>
          <p className="text-ink-3 mt-3 max-w-[70ch] text-[12.5px]">
            Anything in &quot;Asks first&quot; waits for a person to say yes. Passwords and payments are always done by a person.
          </p>
        </section>

        <ActivityLog agent={current.slug} title="Recent work" limit={30} />
      </div>
    </div>
  );
}
