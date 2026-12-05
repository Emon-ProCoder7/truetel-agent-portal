import { NextResponse } from "next/server";
import { z } from "zod";
import { bridgeAuthorized } from "@/lib/bridge-auth";
import { AGENTS } from "@/lib/catalogue";
import { DEMO } from "@/lib/supabase/config";
import { adminClient } from "@/lib/supabase/server";

// The local bridge on the engineer's PC posts here. Summaries are plain sentences, never raw tool input.
const slugs = AGENTS.map((a) => a.slug) as [string, ...string[]];
const text = (n: number) => z.string().trim().min(1).max(n);
const opt = (n: number) => z.string().trim().max(n).nullish();

const Msg = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("event"),
    agent: z.enum(slugs),
    kind: z.enum(["step", "waiting", "done", "blocked"]).default("step"),
    summary: text(240),
    client: opt(60),
    system: opt(30),
    request_id: z.string().uuid().nullish(),
    status: z.enum(["working", "waiting", "blocked", "idle"]).optional(),
    at: z.string().datetime().nullish(), // when it really happened (e.g. alert time), up to 7 days back
    quiet: z.boolean().optional(), // log it without changing the agent's status line
  }),
  z.object({
    type: z.literal("status"),
    agent: z.enum(slugs),
    status: z.enum(["working", "waiting", "blocked", "idle"]),
    summary: text(240),
    client: opt(60),
  }),
  z.object({ type: z.literal("heartbeat"), label: opt(60) }),
  z.object({
    type: z.literal("systems"),
    systems: z
      .array(
        z.object({
          id: z.enum(["datto", "autotask", "n8n"]),
          connected: z.boolean(),
          metrics: z
            .object({
              devices: z.number().int().nonnegative().optional(),
              online: z.number().int().nonnegative().optional(),
              offline: z.number().int().nonnegative().optional(),
              alerts: z.number().int().nonnegative().optional(),
              open_tickets: z.number().int().nonnegative().optional(),
              total_tickets: z.number().int().nonnegative().optional(),
              new_today: z.number().int().nonnegative().optional(),
              active: z.number().int().nonnegative().optional(),
              total_flows: z.number().int().nonnegative().optional(),
              runs_hour: z.number().int().nonnegative().optional(),
              failed_day: z.number().int().nonnegative().optional(),
              workflows: z
                .array(z.object({ name: text(80), client: text(60), status: z.enum(["ok", "failed"]), last: z.string().datetime() }))
                .max(12)
                .optional(),
              sites: z
                .array(z.object({ name: text(60), total: z.number().int().nonnegative(), online: z.number().int().nonnegative() }))
                .max(50)
                .optional(),
            })
            .strict(),
        }),
      )
      .max(5),
  }),
  z.object({
    type: z.literal("request"),
    id: z.string().uuid(),
    status: z.enum(["in_progress", "done"]),
    agent: z.enum(slugs).nullish(),
    note: opt(1500),
  }),
]);

const SECRETISH = /(password|passwd|pwd|secret|token|api[_-]?key|bearer)\s*[:=]/i;

export async function POST(req: Request) {
  if (DEMO) return NextResponse.json({ ok: false, error: "preview mode" }, { status: 400 });
  if (!bridgeAuthorized(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const parsed = Msg.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message }, { status: 400 });
  const m = parsed.data;
  if ("summary" in m && SECRETISH.test(m.summary)) {
    return NextResponse.json({ ok: false, error: "summary looks like it contains a secret" }, { status: 422 });
  }

  const db = adminClient();
  const now = new Date().toISOString();
  await db.from("bridge").upsert({ id: 1, last_seen: now, ...(m.type === "heartbeat" && m.label ? { label: m.label } : {}) });

  if (m.type === "event") {
    const status = m.status ?? (m.kind === "done" ? "idle" : m.kind === "step" ? "working" : m.kind);
    const t = m.at ? Date.parse(m.at) : NaN;
    const at = Number.isFinite(t) && t <= Date.now() && t > Date.now() - 7 * 864e5 ? new Date(t).toISOString() : now;
    await db.from("events").insert({ agent: m.agent, kind: m.kind, summary: m.summary, client: m.client ?? null, system: m.system ?? null, request_id: m.request_id ?? null, at });
    if (!m.quiet) await db.from("agent_status").upsert({ slug: m.agent, status, summary: m.summary, client: m.client ?? null, updated_at: now });
  } else if (m.type === "status") {
    await db.from("agent_status").upsert({ slug: m.agent, status: m.status, summary: m.summary, client: m.client ?? null, updated_at: now });
  } else if (m.type === "systems") {
    await db.from("system_status").upsert(m.systems.map((s) => ({ ...s, synced_at: now })));
  } else if (m.type === "request") {
    const { data: r } = await db.from("requests").select("status,title").eq("id", m.id).maybeSingle();
    if (!r) return NextResponse.json({ ok: false, error: "no such request" }, { status: 404 });
    if (r.status !== "approved" && r.status !== "in_progress") {
      return NextResponse.json({ ok: false, error: `request is ${r.status}, not approved` }, { status: 409 });
    }
    await db.from("requests").update({ status: m.status, agent: m.agent ?? undefined, note: m.note ?? undefined, updated_at: now }).eq("id", m.id);
    if (m.agent) {
      await db.from("events").insert({
        agent: m.agent,
        kind: m.status === "done" ? "done" : "step",
        summary: m.status === "done" ? `Finished request: ${r.title}` : `Started request: ${r.title}`,
        request_id: m.id,
      });
    }
  }
  return NextResponse.json({ ok: true });
}
