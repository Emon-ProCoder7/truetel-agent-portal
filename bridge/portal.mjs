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
//   node portal.mjs sync                         push live counts from Datto RMM and Autotask (read-only)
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
    if (/zoho/.test(cmd)) return { system: "zoho", summary: "Working in Zoho" };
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
      let cursor;
      for (let page = 0; page < 10; page++) {
        const a = await tool("list_alerts", { status: "open", account_wide: true, max: 250, ...(cursor ? { cursor } : {}) });
        alerts += a.count ?? 0;
        cursor = a.nextCursor ?? a.data?.nextCursor;
        if (!cursor) break;
      }
      const sum = (k) => rows.reduce((t, x) => t + (x.devices?.[k] ?? 0), 0);
      resolve({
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

async function autotaskCounts() {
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
  return { total_tickets, open_tickets, new_today };
}

async function sync(cfg) {
  const want = { datto: true, autotask: true, ...(cfg.sync ?? {}) };
  const jobs = [];
  if (want.datto) jobs.push(dattoCounts().then((metrics) => ({ id: "datto", connected: true, metrics }), (e) => ({ id: "datto", connected: false, metrics: {}, err: e.message })));
  if (want.autotask) jobs.push(autotaskCounts().then((metrics) => ({ id: "autotask", connected: true, metrics }), (e) => ({ id: "autotask", connected: false, metrics: {}, err: e.message })));
  const systems = await Promise.all(jobs);
  await post(cfg, { type: "systems", systems: systems.map(({ err, ...s }) => s) }, 10_000);
  return systems;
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
