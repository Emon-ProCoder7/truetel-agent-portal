"use client";

import type { ReactNode } from "react";
import { AGENTS, agentBySlug, systemById } from "@/lib/catalogue";
import { ago } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { SystemLive } from "@/lib/types";
import { useNow } from "./use-now";

export function Panel({ title, meta, children, className = "" }: { title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`hud ${className}`} aria-label={title}>
      <div className="border-rule-2 flex items-center justify-between gap-3 border-b px-4 py-2.5">
        <h2 className="hud-title">{title}</h2>
        {meta ? <div className="text-ink-3 font-mono text-[10.5px] tracking-[0.1em] uppercase">{meta}</div> : null}
      </div>
      {children}
    </section>
  );
}

// Ring gauge, like an instrument dial. value/max fills the arc.
export function Gauge({ value, max, label, tone = "signal", display }: { value: number; max: number; label: string; tone?: "signal" | "wait" | "stop"; display?: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? Math.min(1, value / max) : 0;
  const color = tone === "wait" ? "var(--color-wait)" : tone === "stop" ? "var(--color-stop)" : "var(--color-signal)";
  return (
    <figure className="flex flex-col items-center gap-1.5">
      <svg viewBox="0 0 80 80" className="size-[84px]" role="img" aria-label={`${label}: ${display ?? value}`}>
        {Array.from({ length: 36 }, (_, i) => {
          const a = (i / 36) * Math.PI * 2;
          const r1 = 37;
          const r2 = i % 3 === 0 ? 34 : 35.5;
          return <line key={i} x1={40 + Math.cos(a) * r1} y1={40 + Math.sin(a) * r1} x2={40 + Math.cos(a) * r2} y2={40 + Math.sin(a) * r2} stroke="var(--color-rule)" strokeWidth="0.8" />;
        })}
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--color-rule-2)" strokeWidth="3" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="butt"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          transform="rotate(-90 40 40)"
          style={{ transition: "stroke-dashoffset 700ms var(--ease-out-quart)" }}
        />
        <text x="40" y="44" textAnchor="middle" className="tnum" fill="var(--color-ink)" style={{ font: "500 15px var(--font-mono)" }}>
          {display ?? value}
        </text>
      </svg>
      <figcaption className="text-ink-3 font-mono text-[10px] tracking-[0.14em] uppercase">{label}</figcaption>
    </figure>
  );
}

function LinkBadge({ sys, now }: { sys: SystemLive | undefined; now: number }) {
  if (!sys) return <span className="text-ink-3">Not linked</span>;
  const stale = now && now - +new Date(sys.synced_at) > 15 * 60_000;
  if (!sys.connected) return <span className="text-stop">● Link failed</span>;
  return <span className={stale ? "text-wait" : "text-live"}>● {stale ? "Stale" : "Linked"}</span>;
}

export function SystemsPanel() {
  const { systems } = useStore();
  const now = useNow(10_000);
  const d = systems.datto;
  const a = systems.autotask;
  const dm = d?.metrics ?? {};
  const am = a?.metrics ?? {};
  const n = systems.n8n;
  const nm = n?.metrics ?? {};

  return (
    <Panel title="Connected systems" meta="read-only">
      <div className="divide-rule-2 divide-y">
        <div className="px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[14px] font-semibold">Datto RMM</h3>
            <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase"><LinkBadge sys={d} now={now} /></span>
          </div>
          <p className="text-ink-3 mt-0.5 text-[12px]">Synced {d ? ago(d.synced_at, now) : "never"}</p>
          <div className="mt-3 flex justify-around">
            <Gauge value={dm.online ?? 0} max={dm.devices ?? 0} label="Online" display={`${dm.online ?? 0}/${dm.devices ?? 0}`} />
            <Gauge value={dm.alerts ?? 0} max={Math.max(dm.alerts ?? 0, 30)} label="Open alerts" tone={(dm.alerts ?? 0) > 0 ? "wait" : "signal"} />
          </div>
          {dm.sites?.length ? (
            <ul className="mt-3 space-y-1.5" aria-label="Devices online by site">
              {dm.sites.slice(0, 5).map((s) => (
                <li key={s.name} className="grid grid-cols-[1fr_64px_44px] items-center gap-2 text-[12px]">
                  <span className="text-ink-2 truncate">{s.name}</span>
                  <span className="bg-rule-2 relative h-1">
                    <span className="bg-signal absolute inset-y-0 left-0" style={{ width: `${s.total ? (s.online / s.total) * 100 : 0}%`, transition: "width 700ms var(--ease-out-quart)" }} />
                  </span>
                  <span className="tnum text-ink-3 text-right font-mono text-[11px]">{s.online}/{s.total}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[14px] font-semibold">Autotask</h3>
            <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase"><LinkBadge sys={a} now={now} /></span>
          </div>
          <p className="text-ink-3 mt-0.5 text-[12px]">Synced {a ? ago(a.synced_at, now) : "never"}</p>
          <div className="mt-3 flex justify-around">
            <Gauge value={am.open_tickets ?? 0} max={am.total_tickets ?? 0} label="Open tickets" />
            <Gauge value={am.new_today ?? 0} max={Math.max(am.new_today ?? 0, 10)} label="New today" tone="wait" />
          </div>
        </div>

        <div className="px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[14px] font-semibold">n8n automations</h3>
            <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase"><LinkBadge sys={n} now={now} /></span>
          </div>
          <p className="text-ink-3 mt-0.5 text-[12px]">Synced {n ? ago(n.synced_at, now) : "never"}</p>
          <div className="mt-3 flex justify-around">
            <Gauge value={nm.active ?? 0} max={nm.total_flows ?? 0} label="Switched on" display={`${nm.active ?? 0}/${nm.total_flows ?? 0}`} />
            <Gauge value={nm.failed_day ?? 0} max={Math.max(nm.failed_day ?? 0, 10)} label="Failed 24h" tone={(nm.failed_day ?? 0) > 0 ? "stop" : "signal"} />
          </div>
          {nm.workflows?.length ? (
            <ul className="mt-3 space-y-1.5" aria-label="Recent automation runs">
              {nm.workflows.slice(0, 6).map((w) => (
                <li key={w.name} className="grid grid-cols-[10px_1fr_auto] items-center gap-2 text-[12px]">
                  <span className={`size-1.5 ${w.status === "failed" ? "bg-stop" : "bg-live"}`} aria-hidden />
                  <span className="text-ink-2 truncate" title={`${w.client}: ${w.name}`}>{w.name}</span>
                  <span className={`tnum font-mono text-[11px] ${w.status === "failed" ? "text-stop" : "text-ink-3"}`}>
                    {w.status === "failed" ? "failed " : ""}{ago(w.last, now)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {nm.runs_hour !== undefined ? <p className="text-ink-3 mt-2 font-mono text-[10.5px] tracking-[0.1em] uppercase">{nm.runs_hour} runs in the last hour</p> : null}
        </div>
      </div>
    </Panel>
  );
}

// Steps per 10 minutes over the last 3 hours, drawn like a signal trace.
export function ActivityTrace() {
  const { events } = useStore();
  const now = useNow(30_000);
  const BUCKETS = 18;
  const SPAN = 10 * 60_000;
  const counts = new Array(BUCKETS).fill(0);
  if (now) {
    for (const e of events) {
      const age = now - +new Date(e.at);
      const i = BUCKETS - 1 - Math.floor(age / SPAN);
      if (i >= 0 && i < BUCKETS) counts[i]++;
    }
  }
  const max = Math.max(3, ...counts);
  const W = 300;
  const H = 70;
  const pts = counts.map((c, i) => [(i / (BUCKETS - 1)) * W, H - 6 - (c / max) * (H - 14)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const total = counts.reduce((t, c) => t + c, 0);
  const last = pts[pts.length - 1];

  return (
    <Panel title="Activity" meta={`${total} steps · 3 h`}>
      <div className="relative overflow-hidden px-4 py-3">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[78px] w-full" preserveAspectRatio="none" role="img" aria-label={`${total} agent steps in the last 3 hours`}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--color-rule-2)" strokeWidth="0.6" strokeDasharray="2 4" />
          ))}
          <path d={`${line} L${W},${H} L0,${H} Z`} fill="var(--color-signal)" opacity="0.08" />
          <path d={line} fill="none" stroke="var(--color-signal)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
          <circle cx={last[0]} cy={last[1]} r="2.6" fill="var(--color-wait)" className="beat" />
        </svg>
        <div className="scan pointer-events-none absolute inset-y-3 left-0 w-full" aria-hidden />
        <div className="text-ink-3 mt-1 flex justify-between font-mono text-[10px] tracking-[0.1em]">
          <span>-3H</span>
          <span>-90M</span>
          <span>NOW</span>
        </div>
      </div>
    </Panel>
  );
}

export function StatusPanel() {
  const { agents, requests, bridge } = useStore();
  const now = useNow(5_000);
  const working = AGENTS.filter((a) => agents[a.slug].status === "working").length;
  const waiting = AGENTS.filter((a) => agents[a.slug].status === "waiting").length;
  const pending = requests.filter((r) => r.status === "new").length;
  const inWorks = requests.filter((r) => r.status === "approved" || r.status === "in_progress").length;
  const rows: [string, ReactNode, string?][] = [
    ["Bridge", bridge.label ?? "Engineer's PC"],
    ["Last signal", ago(bridge.last_seen, now) || "-"],
    ["Agents working", `${working} of ${AGENTS.length}`, working ? "text-live" : undefined],
    ["Waiting", String(waiting), waiting ? "text-wait" : undefined],
    ["Requests to approve", String(pending), pending ? "text-wait" : undefined],
    ["Requests in the works", String(inWorks)],
  ];
  return (
    <Panel title="Status">
      <dl className="space-y-2 px-4 py-3.5">
        {rows.map(([k, v, cls]) => (
          <div key={k} className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-3 font-mono text-[10.5px] tracking-[0.12em] uppercase">{k}</dt>
            <dd className={`tnum font-mono text-[12.5px] ${cls ?? "text-ink"}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

// The line under the core: what the most recent step was, in plain words.
export function Caption() {
  const { events } = useStore();
  const e = events[0];
  if (!e) return <p className="text-ink-3 font-mono text-[12px] tracking-[0.14em] uppercase">Standing by</p>;
  const sys = systemById(e.system)?.name;
  return (
    <p key={e.id} className="caption-in text-center" aria-live="polite">
      <span className="text-ink-3 font-mono text-[11px] tracking-[0.18em] uppercase">
        {agentBySlug(e.agent)?.name}
        {e.client ? ` · ${e.client}` : ""}
        {sys ? (
          <>
            {" · "}
            <span className="text-signal">{sys}</span>
          </>
        ) : null}
      </span>
      <span className="mt-1 block text-[17px] font-medium tracking-[-0.005em] sm:text-[19px]">{e.summary}</span>
    </p>
  );
}
