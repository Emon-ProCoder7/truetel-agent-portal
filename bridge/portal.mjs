#!/usr/bin/env node
// Truetel Agent Portal bridge. Runs on the engineer's PC. No dependencies.
//
// It sends plain one-line summaries to the portal. It never sends tool inputs, file contents,
// commands, IPs, emails or passwords. Projects not listed in the config are ignored completely.
//
//   node portal.mjs test                         check config and connection
//   node portal.mjs say <agent> "<text>" [--client X] [--kind step|waiting|done|blocked] [--system id]
//   node portal.mjs status <agent> <working|waiting|blocked|idle> "<text>" [--client X]
//   node portal.mjs inbox                        approved requests waiting to be picked up
//   node portal.mjs take <requestId> <agent>     mark a request in progress
//   node portal.mjs done <requestId> <agent> ["note"]
//   node portal.mjs hook                         Claude Code hook (reads hook JSON on stdin)
//   node portal.mjs sync                         push live counts and real changes from Datto RMM, Autotask and n8n (read-only)
//   node portal.mjs watch [minutes]              sync every few minutes (default 5) until stopped

import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const HOME = process.env.TRUETEL_PORTAL_HOME || join(homedir(), ".truetel-portal");
const CONFIG = join(HOME, "config.json");
const STATE = join(HOME, "state");

function loadConfig() {
  if (!existsSync(CONFIG)) throw new Error(`No config at ${CONFIG}. Copy bridge/config.example.json there and fill it in.`);
  const c = JSON.parse(readFileSync(CONFIG, "utf8"));
  if (!c.url || !c.token) throw new Error("config.json needs url and token");
  return { label: "Engineer's PC", projects: [], ...c, url: c.url.replace(/\/$/, "") };
}

async function post(cfg, body, timeoutMs = 4000) {
  const res = await fetch(`${cfg.url}/api/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`portal said ${res.status}${j.error ? `: ${j.error}` : ""}`);
  return j;
}

function flags(args) {
  const out = { _: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) out[args[i].slice(2)] = args[++i];
    else out._.push(args[i]);
  }
  return out;
}

// ---------- hook: turn Claude Code activity into plain summaries ----------

const DATTO = [
  [/create_job$/, "Running an approved job on a managed PC"],
  [/get_job_status$/, "Checking the result of a job"],
  [/(list_devices|get_device|get_device_audit|list_device_software)$/, "Checking device status"],
  [/(list_alerts|get_alert|resolve_alert)$/, "Reviewing monitoring alerts"],
  [/list_patches$/, "Checking patch status"],
  [/.*/, "Working in Datto RMM"],
];

function describe(tool, input) {
  if (tool.startsWith("mcp__datto-rmm__")) return { system: "datto", summary: DATTO.find(([re]) => re.test(tool))[1] };
  if (tool.startsWith("mcp__autotask__")) return { system: "autotask", summary: "Working on tickets in Autotask" };
  if (/Microsoft_365/i.test(tool)) return { system: "m365", summary: "Working in Microsoft 365" };
  if (/^(Bash|PowerShell)$/.test(tool)) {
    // The command is inspected locally only to pick a category. It is never sent.
    const cmd = String(input?.command ?? "").toLowerCase();
    if (/vodia|\/rest\/system|\/rest\/domain/.test(cmd)) return { system: "vodia", summary: "Working on the phone system" };
    if (/n8n|rcld\.app/.test(cmd)) return { system: "n8n", summary: "Working on an automation workflow" };
    if (/leadconnectorhq|gohighlevel|\bghl\b/.test(cmd)) return { system: "ghl", summary: "Working in GoHighLevel" };
    if (/\bvercel\b/.test(cmd)) return { system: "vercel", summary: "Deploying a preview" };
    if (/\bgit\b/.test(cmd)) return { system: "github", summary: "Saving work to GitHub" };
    if (/\b(npm|npx|next|tsc)\b/.test(cmd)) return { system: null, summary: "Building and testing" };
    return { system: null, summary: "Running local checks" };
  }
  if (/^(Edit|Write|NotebookEdit)$/.test(tool)) return { system: null, summary: "Updating notes and scripts" };
  if (/^(Read|Grep|Glob)$/.test(tool)) return { system: null, summary: "Reading notes and files" };
  if (/^(WebSearch|WebFetch)$/.test(tool)) return { system: null, summary: "Researching online" };
  return null; // anything else is not reported
}

function readState(id) {
  try {
    return JSON.parse(readFileSync(join(STATE, `${id}.json`), "utf8"));
  } catch {
    return {};
  }
}
function writeState(id, s) {
  mkdirSync(STATE, { recursive: true });
  writeFileSync(join(STATE, `${id}.json`), JSON.stringify(s));
}

async function hook(cfg) {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const h = JSON.parse(raw || "{}");
  const cwd = String(h.cwd ?? "").toLowerCase().replace(/\\/g, "/");
  const project = cfg.projects.find((p) => cwd.includes(String(p.match).toLowerCase().replace(/\\/g, "/")));
  if (!project) return; // not a Truetel project: send nothing
  const sid = String(h.session_id ?? "default").replace(/[^a-z0-9-]/gi, "").slice(0, 64) || "default";
  const st = readState(sid);
  const now = Date.now();
  const base = { agent: project.agent, client: project.client ?? null };

  switch (h.hook_event_name) {
    case "SessionStart":
      await post(cfg, { type: "heartbeat", label: cfg.label });
      return;
    case "PreToolUse": {
      const d = describe(String(h.tool_name ?? ""), h.tool_input);
      if (!d) return;
      // One update per change of activity, or once a minute while it continues.
      if (st.last === d.summary && now - (st.at ?? 0) < 60_000) return;
      writeState(sid, { ...st, last: d.summary, at: now });
      await post(cfg, { type: "event", kind: "step", ...base, ...d });
      return;
    }
    case "Notification":
      if (now - (st.waitAt ?? 0) < 60_000) return;
      writeState(sid, { ...st, waitAt: now });
      await post(cfg, { type: "status", ...base, status: "waiting", summary: "Waiting for a person to approve the next step" });
      return;
    case "Stop":
      writeState(sid, { ...st, last: null });
      const said = readState("said");
      await post(cfg, { type: "status", ...base, status: "idle", summary: said.agent === project.agent && said.summary ? said.summary : "Between tasks" });
      return;
  }
}

// ---------- sync: live counts through the same MCP connections Claude Code uses ----------
// Read-only calls only (list_sites, list_alerts, count_entities). Keys never leave their helpers.

function dattoCounts() {
  return new Promise((resolve, reject) => {
    const p = spawn("node", [join(homedir(), ".drmm-mcpb-client", "dist", "bundle.cjs")], { stdio: ["pipe", "pipe", "ignore"] });
    const wait = new Map();
    let buf = "";
    let id = 0;
    const kill = setTimeout(() => {
      p.kill();
      reject(new Error("Datto timed out"));
    }, 45_000);
    p.on("error", reject);
    p.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          const m = JSON.parse(line);
          wait.get(m.id)?.(m);
        } catch {}
      }
    });
    const rpc = (method, params) =>
      new Promise((r) => {
        const n = ++id;
        wait.set(n, r);
        p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
      });
    const tool = async (name, args) => {
      const r = await rpc("tools/call", { name, arguments: args });
      const j = JSON.parse(r.result?.content?.[0]?.text ?? "{}");
      if (!j.ok) throw new Error(`Datto ${name} failed`);
      return j;
    };
    (async () => {
      await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "truetel-portal-bridge", version: "1" } });
      p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
      const sites = (await tool("list_sites", { max: 250 })).data;
      const rows = (Array.isArray(sites) ? sites : sites.sites ?? []).filter((x) => x.devices?.total > 0);
      let alerts = 0;
      const alertList = [];
      let cursor;
      for (let page = 0; page < 10; page++) {
        const a = await tool("list_alerts", { status: "open", account_wide: true, max: 250, ...(cursor ? { cursor } : {}) });
        alerts += a.count ?? 0;
        for (const x of Array.isArray(a.data) ? a.data : []) {
          if (x.muted) continue;
          // Only the device, site and alert type leave this PC. Diagnostics text is never read out.
          alertList.push({ uid: x.alertUid, device: x.source?.device_name, site: String(x.source?.site_name ?? "").trim(), type: x.monitor_type, priority: x.priority, ts: x.timestamp });
        }
        cursor = a.nextCursor ?? a.data?.nextCursor;
        if (!cursor) break;
      }
      // Servers only: workstations go on and off all day.
      const servers = [];
      for (const site of rows) {
        const uid = site.uid ?? site.siteUid ?? site.site_uid;
        if (!uid) continue;
        const d = await tool("list_devices", { site_uid: uid, max: 250 }).catch(() => null);
        for (const x of Array.isArray(d?.data) ? d.data : []) {
          if (/server/i.test(x.operatingSystem ?? "")) servers.push({ uid: x.device_uid, name: x.hostname, site: String(site.name).trim(), online: !!x.online });
        }
      }
      const sum = (k) => rows.reduce((t, x) => t + (x.devices?.[k] ?? 0), 0);
      resolve({
        alertList,
        servers,
        devices: sum("total"),
        online: sum("online"),
        offline: sum("offline"),
        alerts,
        sites: rows
          .map((x) => ({ name: String(x.name).trim().slice(0, 60), total: x.devices.total, online: x.devices.online }))
          .sort((a, b) => b.total - a.total)
          .slice(0, 12),
      });
    })()
      .catch(reject)
      .finally(() => {
        clearTimeout(kill);
        p.kill();
      });
  });
}

async function autotaskCounts(since) {
  const helper = join(homedir(), ".agents", "tools", "kaseya-mcp", "AUTOTASK", "autotask-auth-0.1.0.ps1");
  const raw = await new Promise((res, rej) =>
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", helper, "headers", "-Profile", "default"], { timeout: 30_000 }, (e, out) =>
      e ? rej(new Error("Autotask sign-in helper failed")) : res(out),
    ),
  );
  const auth = JSON.parse(raw);
  const url = "https://mcp29.autotask.net/mcp";
  let sid = null;
  let id = 0;
  const rpc = async (method, params, notify = false) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json", accept: "application/json, text/event-stream", ...(sid ? { "mcp-session-id": sid } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", ...(notify ? {} : { id: ++id }), method, params }),
      signal: AbortSignal.timeout(30_000),
    });
    sid = res.headers.get("mcp-session-id") ?? sid;
    const t = await res.text();
    if (notify) return null;
    const line = t.includes("data:") ? t.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).pop() : t;
    return JSON.parse(line);
  };
  const count = async (filters) => {
    const r = await rpc("tools/call", { name: "count_entities", arguments: { entity: "Tickets", ...(filters ? { filters } : {}) } });
    const m = /has (\d+) matching/.exec(r.result?.content?.[0]?.text ?? "");
    if (!m) throw new Error("Autotask count failed");
    return Number(m[1]);
  };
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "truetel-portal-bridge", version: "1" } });
  await rpc("notifications/initialized", {}, true);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  // Status 5 is Autotask's built-in "Complete".
  const [total_tickets, open_tickets, new_today] = await Promise.all([
    count(),
    count([{ field: "status", operator: "ne", value: "5" }]),
    count([{ field: "createDate", operator: "gte", value: start.toISOString() }]),
  ]);
  const query = async (field) => {
    const r = await rpc("tools/call", {
      name: "query_entity",
      arguments: { entity: "Tickets", filters: [{ field, operator: "gte", value: since.toISOString() }], fields: ["id", "ticketNumber", "title", "companyID", "priority", "createDate", "completedDate"], limit: 50 },
    });
    try {
      return JSON.parse(r.result?.content?.[0]?.text ?? "{}").items ?? [];
    } catch {
      return [];
    }
  };
  const opened = await query("createDate");
  const closed = await query("completedDate");
  return { total_tickets, open_tickets, new_today, opened, closed };
}

// ---------- n8n: read-only, Truetel and Truetel-client workflows only ----------

// The n8n address and which workflows to include live in the local config.json (never in this repo):
//   "n8n": { "url": "https://your-n8n", "include": [["^Client A", "Client A"], ["^Truetel", "Truetel"]] }
// Each rule is a workflow-name pattern and the client it belongs to. Anything else is ignored.
const N8N_DEFAULT = { url: "", include: [] };

function n8nKey(url) {
  const j = JSON.parse(readFileSync(join(homedir(), ".agents", "credentials", "n8n-instances.json"), "utf8"));
  const v = (j.instances ?? j)[url];
  const key = v?.apiKey ?? v?.key ?? v?.api_key;
  if (!key) throw new Error("no n8n key saved for " + url);
  return key;
}

async function n8nRead(cfg) {
  const conf = { ...N8N_DEFAULT, ...(cfg.n8n ?? {}) };
  if (!conf.url || !conf.include.length) throw new Error("n8n not set up in config.json");
  const key = n8nKey(conf.url);
  const get = async (path) => {
    const r = await fetch(conf.url + "/api/v1/" + path, { headers: { "X-N8N-API-KEY": key }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error("n8n said " + r.status);
    return r.json();
  };
  const rules = conf.include.map(([re, client]) => [new RegExp(re, "i"), client]);
  const clientOf = (name) => rules.find(([re]) => re.test(name))?.[1] ?? null;
  const flows = {};
  for (const w of (await get("workflows?limit=250")).data ?? []) {
    const client = clientOf(w.name);
    if (client) flows[w.id] = { name: String(w.name).replace(/^[^-·—:|]{2,30}\s[-·—:|]\s*/, "").slice(0, 80), client, active: !!w.active };
  }
  const now = Date.now();
  const runs = [];
  let cursor = "";
  for (let page = 0; page < 6; page++) {
    const r = await get("executions?limit=250" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    for (const x of r.data ?? []) if (flows[x.workflowId]) runs.push({ id: String(x.id), wf: x.workflowId, status: x.status, at: x.startedAt });
    cursor = r.nextCursor;
    const last = r.data?.[r.data.length - 1];
    if (!cursor || !last || now - Date.parse(last.startedAt) > 3600_000) break;
  }
  const errors = [];
  cursor = "";
  for (let page = 0; page < 4; page++) {
    const r = await get("executions?status=error&limit=250" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    for (const x of r.data ?? []) if (flows[x.workflowId] && now - Date.parse(x.startedAt) < 864e5) errors.push({ id: String(x.id), wf: x.workflowId, at: x.startedAt });
    cursor = r.nextCursor;
    const last = r.data?.[r.data.length - 1];
    if (!cursor || !last || now - Date.parse(last.startedAt) > 864e5) break;
  }
  const latest = new Map();
  for (const x of [...runs, ...errors.map((e) => ({ ...e, status: "error" }))]) {
    const p = latest.get(x.wf);
    if (!p || Date.parse(x.at) > Date.parse(p.at)) latest.set(x.wf, x);
  }
  const ids = Object.keys(flows);
  return {
    flows,
    errors,
    metrics: {
      active: ids.filter((i) => flows[i].active).length,
      total_flows: ids.length,
      runs_hour: runs.filter((x) => now - Date.parse(x.at) < 3600_000).length,
      failed_day: errors.length,
      workflows: [...latest.entries()]
        .sort((a, b) => Date.parse(b[1].at) - Date.parse(a[1].at))
        .slice(0, 8)
        .map(([wf, x]) => ({ name: flows[wf].name, client: flows[wf].client, status: x.status === "error" ? "failed" : "ok", last: new Date(x.at).toISOString() })),
    },
  };
}

// ---------- sync: counts for the panels, plus a feed line for every real change ----------

const ALERT_WORDS = {
  eventlog_ctx: "Windows logged an error",
  online_status_ctx: "went offline",
  perf_disk_usage_ctx: "disk is nearly full",
  comp_script_ctx: "a health check failed",
  antivirus_ctx: "antivirus problem",
  patch_ctx: "updates failed to install",
  service_status_ctx: "a Windows service stopped",
  perf_resource_usage_ctx: "running slow (high CPU or memory)",
  process_status_ctx: "a program stopped running",
  ransomware_ctx: "possible ransomware activity",
  backup_management_ctx: "backup problem",
};
const alertWords = (t) => ALERT_WORDS[t] ?? `${String(t ?? "monitor").replace(/_ctx$/, "").replace(/_/g, " ")} alert`;
const clean = (t) =>
  String(t ?? "")
    .replace(/^((re|fw|fwd)\s*:\s*)+/i, "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/\+?\d[\d ]{7,}\d/g, "[number]")
    .trim()
    .slice(0, 150);
const companyName = (c) => {
  const n = String(c?.name ?? "").trim();
  return /^truetel/i.test(n) ? "Truetel" : n.slice(0, 60) || null;
};

async function sync(cfg) {
  const want = { datto: true, autotask: true, n8n: true, ...(cfg.sync ?? {}) };
  const st = readState("monitor");
  const first = !st.seeded;
  const now = Date.now();
  const since = new Date(first ? now - 6 * 3600_000 : (st.at ?? now - 10 * 60_000) - 60_000);
  const events = [];
  const ev = (e) => events.push({ type: "event", agent: "monitor", quiet: true, ...e });

  const [d, a, n] = await Promise.all([
    want.datto ? dattoCounts().then((v) => ({ ok: true, v }), (e) => ({ ok: false, err: e.message })) : null,
    want.autotask ? autotaskCounts(since).then((v) => ({ ok: true, v }), (e) => ({ ok: false, err: e.message })) : null,
    want.n8n ? n8nRead(cfg).then((v) => ({ ok: true, v }), (e) => ({ ok: false, err: e.message })) : null,
  ]);
  const systems = [];
  const next = { seeded: true, at: now, alerts: st.alerts ?? [], servers: st.servers ?? {}, tickets: st.tickets ?? [], errs: st.errs ?? [], active: st.active ?? {} };

  if (d) {
    systems.push({ id: "datto", connected: d.ok, metrics: d.ok ? (({ alertList, servers, ...m }) => m)(d.v) : {}, err: d.err });
    if (d.ok) {
      const prev = new Set(st.alerts ?? []);
      const nowIds = new Set(d.v.alertList.map((x) => x.uid));
      const fresh = d.v.alertList.filter((x) => !prev.has(x.uid) && (!first || now - x.ts < 48 * 3600_000)).sort((x, y) => x.ts - y.ts);
      // One line per device and alert type, so a noisy server reads as one problem, not ten.
      const groups = new Map();
      for (const x of fresh) {
        const k = x.device + "|" + x.type;
        const g = groups.get(k) ?? { ...x, n: 0, high: false };
        g.n++;
        g.high ||= /high|critical/i.test(x.priority);
        g.ts = Math.max(g.ts, x.ts);
        groups.set(k, g);
      }
      for (const g of [...groups.values()].slice(-10))
        ev({ kind: g.high ? "blocked" : "waiting", summary: `${g.device}: ${alertWords(g.type)}${g.n > 1 ? ` (${g.n} new alerts)` : ""}`, client: g.site, system: "datto", at: new Date(g.ts).toISOString() });
      if (!first) {
        const gone = (st.alertInfo ?? []).filter((x) => !nowIds.has(x.uid));
        for (const x of gone.slice(0, 10)) ev({ kind: "done", summary: `${x.device}: alert cleared (${alertWords(x.type)})`, client: x.site, system: "datto" });
        for (const s of d.v.servers) {
          const was = st.servers?.[s.uid];
          if (was === true && !s.online) ev({ kind: "blocked", summary: `Server ${s.name} went offline`, client: s.site, system: "datto" });
          if (was === false && s.online) ev({ kind: "done", summary: `Server ${s.name} is back online`, client: s.site, system: "datto" });
        }
      }
      next.alerts = [...nowIds];
      next.alertInfo = d.v.alertList.map(({ uid, device, site, type }) => ({ uid, device, site, type }));
      next.servers = Object.fromEntries(d.v.servers.map((s) => [s.uid, s.online]));
    }
  }

  if (a) {
    systems.push({ id: "autotask", connected: a.ok, metrics: a.ok ? (({ opened, closed, ...m }) => m)(a.v) : {}, err: a.err });
    if (a.ok) {
      const seen = new Set(st.tickets ?? []);
      for (const t of a.v.opened.filter((t) => !seen.has("o" + t.id)).slice(-10))
        ev({ kind: "waiting", summary: `New ticket: ${clean(t.title)}`, client: companyName(t.companyID), system: "autotask", at: t.createDate });
      for (const t of a.v.closed.filter((t) => !seen.has("c" + t.id)).slice(-10))
        ev({ kind: "done", summary: `Ticket closed: ${clean(t.title)}`, client: companyName(t.companyID), system: "autotask", at: t.completedDate });
      next.tickets = [...seen, ...a.v.opened.map((t) => "o" + t.id), ...a.v.closed.map((t) => "c" + t.id)].slice(-400);
    }
  }

  if (n) {
    systems.push({ id: "n8n", connected: n.ok, metrics: n.ok ? n.v.metrics : {}, err: n.err });
    if (n.ok) {
      const seen = new Set(st.errs ?? []);
      const byFlow = new Map();
      for (const e of n.v.errors.filter((e) => !seen.has(e.id) && (!first || now - Date.parse(e.at) < 6 * 3600_000))) {
        const p = byFlow.get(e.wf);
        byFlow.set(e.wf, { n: (p?.n ?? 0) + 1, at: p && Date.parse(p.at) > Date.parse(e.at) ? p.at : e.at });
      }
      for (const [wf, x] of byFlow) {
        const f = n.v.flows[wf];
        ev({ kind: "blocked", summary: `Automation failed${x.n > 1 ? ` ${x.n} times` : ""}: ${f.name}`, client: f.client, system: "n8n", at: new Date(x.at).toISOString() });
      }
      if (!first)
        for (const [id, f] of Object.entries(n.v.flows)) {
          const was = st.active?.[id];
          if (was === true && !f.active) ev({ kind: "waiting", summary: `Automation switched off: ${f.name}`, client: f.client, system: "n8n" });
          if (was === false && f.active) ev({ kind: "done", summary: `Automation switched on: ${f.name}`, client: f.client, system: "n8n" });
        }
      next.errs = [...seen, ...n.v.errors.map((e) => e.id)].slice(-500);
      next.active = Object.fromEntries(Object.entries(n.v.flows).map(([id, f]) => [id, f.active]));
    }
  }

  await post(cfg, { type: "systems", systems: systems.map(({ err, ...s }) => s) }, 10_000);
  events.sort((x, y) => Date.parse(x.at ?? 0) - Date.parse(y.at ?? 0));
  for (const e of events) await post(cfg, e).catch(() => {});
  const dm = d?.ok ? d.v : {};
  const parts = [dm.devices != null && `${dm.devices} devices`, dm.alerts != null && `${dm.alerts} alerts`, a?.ok && `${a.v.open_tickets} open tickets`, n?.ok && `${n.v.metrics.active} automations`].filter(Boolean);
  await post(cfg, { type: "status", agent: "monitor", status: "working", summary: `Watching ${parts.join(", ")}. ${events.length ? `${events.length} change${events.length > 1 ? "s" : ""} this check.` : "No changes this check."}` });
  writeState("monitor", next);
  return systems.map((s) => ({ ...s, events: events.length }));
}

// ---------- commands ----------

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const a = flags(rest);
  const cfg = loadConfig();

  if (cmd === "hook") {
    try {
      await hook(cfg);
    } catch (e) {
      // Never block or slow Claude Code because the portal is unreachable.
      if (process.env.TRUETEL_PORTAL_DEBUG) console.error(e);
    }
    return;
  }
  if (cmd === "test") {
    await post(cfg, { type: "heartbeat", label: cfg.label });
    console.log(`Connected to ${cfg.url}. ${cfg.projects.length} project(s) mapped.`);
    return;
  }
  if (cmd === "sync" || cmd === "watch") {
    const every = Math.max(2, Number(a._[0] ?? 5)) * 60_000;
    for (;;) {
      const out = await sync(cfg).catch((e) => [{ id: "portal", connected: false, err: e.message }]);
      const stamp = new Date().toLocaleTimeString("en-AU");
      console.log(`${stamp}  ` + out.map((s) => `${s.id}: ${s.connected ? "ok" : `failed (${s.err})`}`).join("  "));
      if (cmd === "sync") return;
      await new Promise((r) => setTimeout(r, every));
    }
  }
  if (cmd === "say") {
    const [agent, ...words] = a._;
    const summary = words.join(" ");
    await post(cfg, { type: "event", agent, summary, kind: a.kind ?? "step", client: a.client ?? null, system: a.system ?? null });
    writeState("said", { agent, summary });
    console.log("Posted.");
    return;
  }
  if (cmd === "status") {
    const [agent, status, ...words] = a._;
    await post(cfg, { type: "status", agent, status, summary: words.join(" "), client: a.client ?? null });
    console.log("Posted.");
    return;
  }
  if (cmd === "link") {
    // One-time sign-in link made with the service key; no email is sent.
    // Key comes from the credentials file (cfg.supabase = its project name). Opens in the browser, never printed.
    const email = (rest[0] || "").trim().toLowerCase();
    if (!email.includes("@")) return console.log("Usage: link <email>");
    const creds = JSON.parse(readFileSync(join(homedir(), ".agents", "credentials", "supabase-projects.json"), "utf8")).projects[cfg.supabase || ""];
    if (!creds) return console.log("Set \"supabase\" in config.json to the project name in supabase-projects.json.");
    const h = { apikey: creds.serviceRoleKey, authorization: `Bearer ${creds.serviceRoleKey}`, "content-type": "application/json" };
    const m = await fetch(`${creds.url}/rest/v1/members?select=email&email=ilike.${encodeURIComponent(email)}`, { headers: h }).then((r) => r.json());
    if (!Array.isArray(m) || !m.length) return console.log("That email is not on the team list.");
    const r = await fetch(`${creds.url}/auth/v1/admin/generate_link`, { method: "POST", headers: h, body: JSON.stringify({ type: "magiclink", email }) });
    const j = await r.json();
    const hash = j.hashed_token || j.properties?.hashed_token;
    if (!hash) return console.log("Couldn't make a link:", j.msg || j.error_description || r.status);
    const link = `${cfg.url}/auth/callback?token_hash=${hash}&type=magiclink`;
    if (rest.includes("--file")) {
      const out = join(HOME, "sign-in-link.txt");
      writeFileSync(out, `${link}\n`);
      return console.log(`Saved to ${out} (one use, expires in 1 hour).`);
    }
    spawn("cmd", ["/c", "start", "", link], { detached: true, stdio: "ignore" }).unref();
    return console.log("Opened a one-time sign-in link in your browser.");
  }
  if (cmd === "inbox") {
    const res = await fetch(`${cfg.url}/api/bridge/inbox`, { headers: { authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(8000) });
    const j = await res.json();
    if (!res.ok) throw new Error(`portal said ${res.status}`);
    if (!j.requests.length) return console.log("No approved requests waiting.");
    for (const r of j.requests) {
      console.log(`${r.id}  [${r.status}] ${r.title}`);
      console.log(`    agent: ${r.agent ?? "-"}  client: ${r.client ?? "-"}  needed: ${r.urgency}  from: ${r.requested_name ?? "-"}`);
      if (r.details) console.log(`    ${r.details}`);
    }
    return;
  }
  if (cmd === "take" || cmd === "done") {
    const [id, agent, ...note] = a._;
    await post(cfg, { type: "request", id, agent, status: cmd === "take" ? "in_progress" : "done", note: note.join(" ") || null });
    console.log(cmd === "take" ? "Marked in progress." : "Marked done.");
    return;
  }
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 15).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
