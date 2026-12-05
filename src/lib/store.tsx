"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AGENTS } from "./catalogue";
import { DEMO_STREAM, demoAgents, demoEvents, demoRequests, demoSystems } from "./demo";
import { DEMO } from "./supabase/config";
import { browserClient } from "./supabase/client";
import type { AgentEvent, AgentLive, BridgeState, Me, RequestStatus, SystemLive, Urgency, WorkRequest } from "./types";

interface NewRequest {
  title: string;
  details: string;
  client: string;
  urgency: Urgency;
}

interface Store {
  demo: boolean;
  ready: boolean;
  me: Me | null;
  agents: Record<string, AgentLive>;
  events: AgentEvent[];
  requests: WorkRequest[];
  bridge: BridgeState;
  systems: Record<string, SystemLive>;
  pulse: AgentEvent | null;
  submitRequest: (r: NewRequest) => Promise<string | null>;
  setRequestStatus: (id: string, status: RequestStatus, agent?: string | null) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore() {
  const s = use(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

const byNewest = (a: AgentEvent, b: AgentEvent) => +new Date(b.at) - +new Date(a.at);
const toMap = (rows: AgentLive[]) => Object.fromEntries(rows.map((r) => [r.slug, r]));
const MAX_EVENTS = 200;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [agents, setAgents] = useState<Record<string, AgentLive>>({});
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [requests, setRequests] = useState<WorkRequest[]>([]);
  const [bridge, setBridge] = useState<BridgeState>({ last_seen: null, label: null });
  const [pulse, setPulse] = useState<AgentEvent | null>(null);
  const [systems, setSystems] = useState<Record<string, SystemLive>>({});
  const seq = useRef(0);

  const pushEvent = useCallback((e: AgentEvent) => {
    setEvents((prev) => (prev.some((p) => p.id === e.id) ? prev : [e, ...prev].slice(0, MAX_EVENTS)));
    setPulse(e);
  }, []);

  // Preview mode: sample data plus a scripted stream.
  useEffect(() => {
    if (!DEMO) return;
    setMe({ email: "preview@truetel.local", name: "Preview", role: "admin" });
    setAgents(toMap(demoAgents()));
    setEvents(demoEvents());
    setRequests(demoRequests());
    setBridge({ last_seen: new Date().toISOString(), label: "Engineer's PC" });
    setSystems(Object.fromEntries(demoSystems().map((s) => [s.id, s])));
    setReady(true);
    const t = setInterval(() => {
      const s = DEMO_STREAM[seq.current++ % DEMO_STREAM.length];
      const at = new Date().toISOString();
      const kind = s.kind ?? "step";
      const e: AgentEvent = { id: `live${seq.current}`, agent: s.agent, kind, summary: s.summary, client: s.client, system: s.system, request_id: null, at };
      pushEvent(e);
      setAgents((prev) => ({
        ...prev,
        [s.agent]: { slug: s.agent, status: kind === "done" ? "idle" : kind === "waiting" ? "waiting" : "working", summary: s.summary, client: s.client, updated_at: at },
      }));
      setBridge((b) => ({ ...b, last_seen: at }));
    }, 5200);
    return () => clearInterval(t);
  }, [pushEvent]);

  // Live mode: load, then subscribe.
  useEffect(() => {
    if (DEMO) return;
    const sb = browserClient();
    let alive = true;

    (async () => {
      const { data: auth } = await sb.auth.getUser();
      const email = auth.user?.email?.toLowerCase() ?? "";
      const [m, a, e, r, b, sy] = await Promise.all([
        sb.from("members").select("email,name,role").ilike("email", email).maybeSingle(),
        sb.from("agent_status").select("*"),
        sb.from("events").select("*").order("at", { ascending: false }).limit(MAX_EVENTS),
        email
          ? sb.from("requests").select("*").order("created_at", { ascending: false }).limit(200)
          : sb.from("requests_public").select("*").order("created_at", { ascending: false }).limit(200),
        sb.from("bridge").select("last_seen,label").eq("id", 1).maybeSingle(),
        sb.from("system_status").select("*"),
      ]);
      if (!alive) return;
      setMe(m.data ? (m.data as Me) : email ? { email, name: email.split("@")[0], role: "member" } : null);
      setAgents(toMap((a.data ?? []) as AgentLive[]));
      setEvents(((e.data ?? []) as AgentEvent[]).sort(byNewest));
      setRequests((r.data ?? []) as WorkRequest[]);
      if (b.data) setBridge(b.data as BridgeState);
      setSystems(Object.fromEntries(((sy.data ?? []) as SystemLive[]).map((s) => [s.id, s])));
      setReady(true);
    })();

    const ch = sb
      .channel("portal")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, (p: { new: unknown }) => pushEvent(p.new as AgentEvent))
      .on("postgres_changes", { event: "*", schema: "public", table: "agent_status" }, (p: { new: unknown }) => {
        const row = p.new as AgentLive;
        if (row?.slug) setAgents((prev) => ({ ...prev, [row.slug]: row }));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "requests" }, (p: { new: unknown }) => {
        const row = p.new as WorkRequest;
        if (!row?.id) return;
        setRequests((prev) => [row, ...prev.filter((x) => x.id !== row.id)]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "system_status" }, (p: { new: unknown }) => {
        const row = p.new as SystemLive;
        if (row?.id) setSystems((prev) => ({ ...prev, [row.id]: row }));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "bridge" }, (p: { new: unknown }) => setBridge(p.new as BridgeState))
      .subscribe();

    return () => {
      alive = false;
      sb.removeChannel(ch);
    };
  }, [pushEvent]);

  const submitRequest = useCallback(
    async (n: NewRequest) => {
      if (!me) return "Not signed in.";
      const now = new Date().toISOString();
      const row = {
        title: n.title.trim(),
        details: n.details.trim() || null,
        client: n.client.trim() || null,
        urgency: n.urgency,
        status: "new" as const,
        requested_by: me.email,
        requested_name: me.name,
      };
      if (DEMO) {
        setRequests((prev) => [{ ...row, id: `p${Date.now()}`, agent: null, note: null, created_at: now, updated_at: now }, ...prev]);
        return null;
      }
      const { data, error } = await browserClient().from("requests").insert(row).select().single();
      if (error) return "Couldn't send that. Check your connection and try again.";
      setRequests((prev) => [data as WorkRequest, ...prev.filter((x) => x.id !== (data as WorkRequest).id)]);
      return null;
    },
    [me],
  );

  const setRequestStatus = useCallback(async (id: string, status: RequestStatus, agent?: string | null) => {
    const patch = { status, updated_at: new Date().toISOString(), ...(agent !== undefined ? { agent } : {}) };
    if (DEMO) {
      setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      return null;
    }
    const { data, error } = await browserClient().from("requests").update(patch).eq("id", id).select().single();
    if (error || !data) return "Only an admin can change a request.";
    setRequests((prev) => prev.map((r) => (r.id === id ? (data as WorkRequest) : r)));
    return null;
  }, []);

  const signOut = useCallback(async () => {
    if (DEMO) return;
    await browserClient().auth.signOut();
    window.location.assign(new URL("/login", window.location.origin));
  }, []);

  // Agents with no live row yet show as idle.
  const merged = useMemo(() => {
    const out: Record<string, AgentLive> = {};
    for (const a of AGENTS) out[a.slug] = agents[a.slug] ?? { slug: a.slug, status: "idle", summary: "No activity yet.", client: null, updated_at: new Date(0).toISOString() };
    return out;
  }, [agents]);

  const value: Store = { demo: DEMO, ready, me, agents: merged, events, requests, bridge, systems, pulse, submitRequest, setRequestStatus, signOut };
  return <Ctx value={value}>{children}</Ctx>;
}
