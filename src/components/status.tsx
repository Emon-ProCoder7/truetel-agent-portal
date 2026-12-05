import type { AgentStatus, EventKind, RequestStatus } from "@/lib/types";

const AGENT: Record<AgentStatus, { label: string; cls: string; mark: string }> = {
  working: { label: "Working", cls: "text-live bg-live/10 ring-live/45", mark: "bg-live" },
  waiting: { label: "Waiting", cls: "text-wait bg-wait/10 ring-wait/45", mark: "bg-wait" },
  blocked: { label: "Blocked", cls: "text-stop bg-stop/10 ring-stop/45", mark: "bg-stop" },
  idle: { label: "Idle", cls: "text-ink-3 ring-rule-2", mark: "bg-ink-3" },
};

export function AgentChip({ status, className = "" }: { status: AgentStatus; className?: string }) {
  const s = AGENT[status];
  return (
    <span className={`inline-flex h-[22px] items-center gap-1.5 rounded-[3px] px-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] ring-1 ring-inset ${s.cls} ${className}`}>
      <span className={`size-1.5 ${s.mark} ${status === "working" ? "beat" : ""}`} aria-hidden />
      {s.label}
    </span>
  );
}

const KIND: Record<EventKind, { label: string; cls: string }> = {
  step: { label: "Step", cls: "text-ink-3" },
  waiting: { label: "Waiting", cls: "text-wait" },
  done: { label: "Done", cls: "text-live" },
  blocked: { label: "Blocked", cls: "text-stop" },
  request: { label: "Request", cls: "text-signal" },
};

export function KindTag({ kind }: { kind: EventKind }) {
  const k = KIND[kind];
  return <span className={`font-mono text-[11px] uppercase tracking-[0.08em] ${k.cls}`}>{kind === "done" ? "✓ " : ""}{k.label}</span>;
}

const REQ: Record<RequestStatus, { label: string; cls: string }> = {
  new: { label: "Needs approval", cls: "text-wait ring-wait/50" },
  approved: { label: "Approved", cls: "text-signal bg-signal/10 ring-signal/40" },
  in_progress: { label: "In progress", cls: "text-live bg-live/10 ring-live/45" },
  done: { label: "Done", cls: "text-ink-2 ring-rule-2" },
  declined: { label: "Declined", cls: "text-stop ring-stop/40" },
};

export function RequestChip({ status }: { status: RequestStatus }) {
  const r = REQ[status];
  return (
    <span className={`inline-flex h-[22px] items-center rounded-[3px] px-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] whitespace-nowrap ring-1 ring-inset ${r.cls}`}>
      {r.label}
    </span>
  );
}
