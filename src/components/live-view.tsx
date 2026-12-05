"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { AGENTS, agentBySlug } from "@/lib/catalogue";
import { clock, dayLabel } from "@/lib/format";
import { useStore } from "@/lib/store";
import { ActivityLog } from "./activity-log";
import { ActivityTrace, Caption, Panel, StatusPanel, SystemsPanel } from "./hud";
import { NowBoard } from "./now-board";
import { KindTag } from "./status";
import { useNow } from "./use-now";

const JarvisCore = dynamic(() => import("./jarvis-core").then((m) => m.JarvisCore), {
  ssr: false,
  loading: () => <div className="h-full w-full" />,
});

function Feed() {
  const { events } = useStore();
  return (
    <Panel title="Feed" meta="live">
      <ol className="divide-rule-2 max-h-[300px] divide-y overflow-hidden">
        {events.slice(0, 7).map((e, i) => (
          <li key={e.id} className={`grid grid-cols-[42px_1fr] gap-2 px-4 py-2 ${i === 0 ? "strip-new" : ""}`}>
            <time dateTime={e.at} className="text-ink-3 tnum pt-px font-mono text-[11px]">{clock(e.at)}</time>
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-2 truncate font-mono text-[10.5px] tracking-[0.1em] uppercase">{agentBySlug(e.agent)?.name}</span>
                <KindTag kind={e.kind} />
              </div>
              <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug">{e.summary}</p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function LiveView() {
  const { agents, requests, me } = useStore();
  const now = useNow(30_000);
  const count = (s: string) => AGENTS.filter((a) => agents[a.slug].status === s).length;
  const working = count("working");
  const waiting = count("waiting");
  const blocked = count("blocked");
  const pending = requests.filter((r) => r.status === "new").length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <div className="text-ink-3 min-h-[16px] font-mono text-[11px] tracking-[0.16em] uppercase">{now ? dayLabel(new Date(now)) : ""}</div>
          <h1 className="mt-1 text-[24px] leading-tight font-semibold tracking-[-0.01em]">
            <span className={working ? "text-live" : "text-ink-2"}>{working ? `${working} working` : "None working"}</span>
            {waiting ? <span className="text-wait">{`, ${waiting} waiting`}</span> : null}
            {blocked ? <span className="text-stop">{`, ${blocked} blocked`}</span> : null}
            <span className="text-ink-3">{` of ${AGENTS.length} agents`}</span>
          </h1>
        </div>
        {pending > 0 ? (
          <Link href="/requests" className="text-wait hover:text-ink font-mono text-[12px] tracking-[0.12em] uppercase">
            {pending} {pending === 1 ? "request" : "requests"} {me?.role === "admin" ? "to approve" : "awaiting approval"} →
          </Link>
        ) : null}
      </header>

      <div className="grid gap-5 lg:grid-cols-[300px_1fr] 2xl:grid-cols-[310px_1fr_360px]">
        <div className="space-y-5 lg:row-span-2 2xl:row-span-1">
          <SystemsPanel />
          <ActivityTrace />
          <StatusPanel />
        </div>

        <section className="hud order-first flex flex-col lg:order-none" aria-label="Agent core">
          <div className="border-rule-2 flex items-center justify-between gap-3 border-b px-4 py-2.5">
            <h2 className="hud-title">Agent core</h2>
            <div className="text-ink-3 hidden font-mono text-[10.5px] tracking-[0.1em] uppercase sm:block">
              Rings: agents · Outer ring: systems · Beam: a real step
            </div>
          </div>
          <JarvisCore className="h-[440px] sm:h-[580px] 2xl:h-[640px]" />
          <div className="border-rule-2 min-h-[84px] border-t px-5 py-4">
            <Caption />
          </div>
        </section>

        <div className="grid gap-5 lg:col-start-2 lg:grid-cols-2 2xl:col-start-auto 2xl:grid-cols-1 2xl:content-start">
          <Panel title="Right now" meta={<Link href="/agents" className="hover:text-ink">Capabilities →</Link>}>
            <NowBoard />
          </Panel>
          <Feed />
        </div>
      </div>

      <ActivityLog title="Today's log" />
    </div>
  );
}
