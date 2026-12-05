"use client";

import Link from "next/link";

import { useId, useState, type FormEvent } from "react";
import { AGENTS, agentBySlug } from "@/lib/catalogue";
import { ago } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Urgency, WorkRequest } from "@/lib/types";
import { RequestChip } from "./status";
import { useNow } from "./use-now";

const URGENCY: { value: Urgency; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "this_week", label: "This week" },
  { value: "whenever", label: "Whenever" },
];

function Composer() {
  const { submitRequest } = useStore();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [client, setClient] = useState("");
  const [urgency, setUrgency] = useState<Urgency>("this_week");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ids = { title: useId(), details: useId(), client: useId() };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (title.trim().length < 3) {
      setMsg({ ok: false, text: "Say what you need in a few words." });
      return;
    }
    setBusy(true);
    const err = await submitRequest({ title, details, client, urgency });
    setBusy(false);
    if (err) return setMsg({ ok: false, text: err });
    setTitle("");
    setDetails("");
    setClient("");
    setUrgency("this_week");
    setOpen(false);
    setMsg({ ok: true, text: "Sent. It shows below and starts once it's approved." });
  }

  return (
    <form onSubmit={onSubmit} className="border-rule bg-panel rounded-[6px] border" aria-label="New request">
      <div className="px-5 pt-4 pb-3">
        <label htmlFor={ids.title} className="label">Ask the agents</label>
        <input
          id={ids.title}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setOpen(true)}
          maxLength={140}
          placeholder="e.g. Check if all clinic PCs are patched"
          className="placeholder:text-ink-3 mt-1 w-full bg-transparent text-[18px] font-medium outline-none"
          autoComplete="off"
        />
      </div>

      {open ? (
        <div className="border-rule-2 grid gap-4 border-t px-5 py-4 md:grid-cols-[1fr_220px]">
          <div>
            <label htmlFor={ids.details} className="text-ink-2 text-[12.5px] font-medium">Details (optional)</label>
            <textarea
              id={ids.details}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Anything that helps: which room, who asked, deadline. No passwords."
              className="border-rule placeholder:text-ink-3 focus:border-signal mt-1 w-full resize-y rounded-[6px] border bg-transparent px-3 py-2 text-[14px] outline-none transition-colors duration-150"
            />
          </div>
          <div className="space-y-4">
            <div>
              <label htmlFor={ids.client} className="text-ink-2 text-[12.5px] font-medium">Client</label>
              <input
                id={ids.client}
                value={client}
                onChange={(e) => setClient(e.target.value)}
                maxLength={60}
                placeholder="Client name"
                className="border-rule placeholder:text-ink-3 focus:border-signal mt-1 h-9 w-full rounded-[6px] border bg-transparent px-3 text-[14px] outline-none transition-colors duration-150"
              />
            </div>
            <fieldset>
              <legend className="text-ink-2 text-[12.5px] font-medium">Needed by</legend>
              <div className="bg-rail ring-rule mt-1 grid grid-cols-3 gap-0.5 rounded-[6px] p-0.5 ring-1">
                {URGENCY.map((u) => (
                  <label
                    key={u.value}
                    className={`flex h-8 cursor-pointer items-center justify-center rounded-[4px] text-[12.5px] transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-signal ${
                      urgency === u.value ? "bg-panel ring-rule font-medium ring-1" : "text-ink-2 hover:text-ink"
                    }`}
                  >
                    <input type="radio" name="urgency" value={u.value} checked={urgency === u.value} onChange={() => setUrgency(u.value)} className="sr-only" />
                    {u.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="bg-signal text-void hover:bg-signal-hover h-8 rounded-[6px] px-3.5 text-[13.5px] font-medium transition-colors duration-150 disabled:opacity-60"
            >
              {busy ? "Sending…" : "Send request"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-ink-2 hover:text-ink h-8 px-2 text-[13.5px]">
              Cancel
            </button>
            <span className="text-ink-3 text-[12.5px]">Nothing runs until it&apos;s approved.</span>
          </div>
        </div>
      ) : null}
      {msg ? (
        <p role="status" className={`border-rule-2 border-t px-5 py-2.5 text-[13px] ${msg.ok ? "text-ink-2" : "text-stop"}`}>{msg.text}</p>
      ) : null}
    </form>
  );
}

function Row({ r, admin }: { r: WorkRequest; admin: boolean }) {
  const { setRequestStatus } = useStore();
  const now = useNow();
  const [agent, setAgent] = useState(r.agent ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setErr(await fn());
    setBusy(false);
  };
  const urg = URGENCY.find((u) => u.value === r.urgency)?.label;

  return (
    <li className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <RequestChip status={r.status} />
          <h3 className="text-[15px] font-semibold">{r.title}</h3>
        </div>
        {r.details ? <p className="text-ink-2 mt-1 max-w-[70ch] text-[13.5px] leading-snug">{r.details}</p> : null}
        <div className="text-ink-3 mt-1.5 flex flex-wrap gap-x-2 text-[12px]">
          {r.client ? <span>{r.client}</span> : null}
          {r.client ? <span aria-hidden>·</span> : null}
          <span>{urg}</span>
          <span aria-hidden>·</span>
          <span>from {r.requested_name ?? r.requested_by}</span>
          <span aria-hidden>·</span>
          <span className="tnum">{ago(r.created_at, now)}</span>
          {r.agent ? (
            <>
              <span aria-hidden>·</span>
              <span>{agentBySlug(r.agent)?.name}</span>
            </>
          ) : null}
        </div>
        {r.note ? <p className="text-ink mt-1.5 text-[13px] whitespace-pre-line">{r.note}</p> : null}
        {err ? <p role="alert" className="text-stop mt-1.5 text-[12.5px]">{err}</p> : null}
      </div>

      {admin && r.status === "new" ? (
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          <label className="sr-only" htmlFor={`ag-${r.id}`}>Assign to</label>
          <select
            id={`ag-${r.id}`}
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            className="border-rule bg-panel focus:border-signal h-8 rounded-[6px] border px-2 text-[13px] outline-none"
          >
            <option value="">Pick an agent</option>
            {AGENTS.filter((a) => a.asks.length > 0).map((a) => (
              <option key={a.slug} value={a.slug}>{a.name}</option>
            ))}
          </select>
          <button
            disabled={busy || !agent}
            onClick={() => run(() => setRequestStatus(r.id, "approved", agent))}
            className="bg-signal text-void hover:bg-signal-hover h-8 rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-150 disabled:opacity-50"
          >
            Approve
          </button>
          <button
            disabled={busy}
            onClick={() => run(() => setRequestStatus(r.id, "declined"))}
            className="text-ink-2 ring-rule hover:text-stop h-8 rounded-[6px] px-3 text-[13px] ring-1 transition-colors duration-150 disabled:opacity-50"
          >
            Decline
          </button>
        </div>
      ) : admin && (r.status === "approved" || r.status === "in_progress") ? (
        <div className="flex items-center md:justify-end">
          <button
            disabled={busy}
            onClick={() => run(() => setRequestStatus(r.id, "done"))}
            className="text-ink ring-rule hover:bg-rail h-8 rounded-[6px] px-3 text-[13px] ring-1 transition-colors duration-150 disabled:opacity-50"
          >
            Mark done
          </button>
        </div>
      ) : null}
    </li>
  );
}

function Group({ title, rows, admin, empty }: { title: string; rows: WorkRequest[]; admin: boolean; empty: string }) {
  return (
    <section>
      <h2 className="mb-2 flex items-baseline gap-2 text-[14px] font-semibold">
        {title}
        <span className="text-ink-3 tnum font-mono text-[12px] font-normal">{rows.length}</span>
      </h2>
      <div className="border-rule bg-panel rounded-[6px] border">
        {rows.length ? (
          <ul className="divide-rule-2 divide-y">{rows.map((r) => <Row key={r.id} r={r} admin={admin} />)}</ul>
        ) : (
          <p className="text-ink-3 px-5 py-4 text-[13px]">{empty}</p>
        )}
      </div>
    </section>
  );
}

export function RequestsView() {
  const { requests, me } = useStore();
  const admin = me?.role === "admin";
  const sorted = [...requests].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));

  return (
    <div className="max-w-[1040px] space-y-8">
      <header>
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.015em]">Requests</h1>
        <p className="text-ink-2 mt-1.5 max-w-[65ch] text-[15px]">
          Ask for a check, a report or a fix. {admin ? "You approve each one and pick the agent." : "It starts once it's approved, and you can follow it here and on the Live page."}
        </p>
      </header>
      {me ? (
        <Composer />
      ) : (
        <p className="border-rule bg-panel text-ink-2 rounded-[6px] border px-5 py-4 text-[14px]">
          <Link href="/login" className="text-signal hover:underline">Sign in</Link> to ask the agents for work.
        </p>
      )}
      <Group title="Needs approval" rows={sorted.filter((r) => r.status === "new")} admin={admin} empty="Nothing waiting." />
      <Group title="In the works" rows={sorted.filter((r) => r.status === "approved" || r.status === "in_progress")} admin={admin} empty="No approved requests right now." />
      <Group title="Finished" rows={sorted.filter((r) => r.status === "done" || r.status === "declined").slice(0, 20)} admin={admin} empty="Finished requests show up here." />
    </div>
  );
}
