import type { AgentEvent, AgentLive, SystemLive, WorkRequest } from "./types";

// Sample data used when no database is configured (local preview).

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

export function demoAgents(): AgentLive[] {
  return [
    { slug: "clinic-it", status: "waiting", summary: "New printer queued for a reception PC. Waiting for that PC to be switched on.", client: "Clinic A", updated_at: ago(3) },
    { slug: "telephony", status: "working", summary: "Checking hold and park keys on the counter phones.", client: "Manufacturer", updated_at: ago(1) },
    { slug: "automation", status: "working", summary: "Writing call notes for this morning's recorded calls.", client: "Truetel", updated_at: ago(0.5) },
    { slug: "crm", status: "idle", summary: "Daily call list built: 20 contacts ready for the sales team.", client: "Truetel", updated_at: ago(42) },
    { slug: "web", status: "idle", summary: "Website preview updated with new insight posts.", client: "Truetel", updated_at: ago(130) },
  ];
}

export function demoEvents(): AgentEvent[] {
  const rows: Omit<AgentEvent, "id">[] = [
    { agent: "automation", kind: "step", summary: "Pulled 14 new call recordings from the phone system", client: "Truetel", system: "vodia", request_id: null, at: ago(0.5) },
    { agent: "telephony", kind: "step", summary: "Read the handset layout for the counter phones", client: "Manufacturer", system: "vodia", request_id: null, at: ago(1) },
    { agent: "clinic-it", kind: "waiting", summary: "Printer install is queued. It runs when the reception PC comes online", client: "Clinic A", system: "datto", request_id: null, at: ago(3) },
    { agent: "clinic-it", kind: "done", summary: "Shared printer queue added on the clinic server, other printers untouched", client: "Clinic A", system: "datto", request_id: null, at: ago(9) },
    { agent: "clinic-it", kind: "step", summary: "Confirmed the new Brother printer is on the network and reserved its address", client: "Clinic A", system: "datto", request_id: null, at: ago(12) },
    { agent: "crm", kind: "done", summary: "Daily call list built: 20 contacts", client: "Truetel", system: "ghl", request_id: null, at: ago(42) },
    { agent: "clinic-it", kind: "done", summary: "Matched each consulting room to its Windows login", client: "Clinic B", system: "datto", request_id: null, at: ago(65) },
    { agent: "automation", kind: "done", summary: "Call notes workflow back online after the phone system unblocked it", client: "Truetel", system: "n8n", request_id: null, at: ago(95) },
    { agent: "web", kind: "done", summary: "Three insight posts published to the website preview", client: "Truetel", system: "vercel", request_id: null, at: ago(130) },
    { agent: "telephony", kind: "blocked", summary: "Two desk phones won't take park keys from the server. Needs a handset config fix", client: "Print shop", system: "vodia", request_id: null, at: ago(180) },
  ];
  return rows.map((r, i) => ({ ...r, id: `d${i}` }));
}

export function demoRequests(): WorkRequest[] {
  return [
    { id: "r1", title: "Set up the new printer in Room 4", details: "She bought it this week, plugged in already.", client: "Clinic A", urgency: "today", status: "in_progress", requested_by: "tech@example.com", requested_name: "Tech team", agent: "clinic-it", note: null, created_at: ago(70), updated_at: ago(12) },
    { id: "r2", title: "Weekly patch report for both clinics", details: null, client: "Clinic A, Clinic B", urgency: "this_week", status: "new", requested_by: "manager@example.com", requested_name: "Manager", agent: null, note: null, created_at: ago(25), updated_at: ago(25) },
    { id: "r3", title: "Add an after-hours message to the main IVR", details: "Closed Christmas Day to 2 Jan.", client: "Childcare centre", urgency: "this_week", status: "approved", requested_by: "tech@example.com", requested_name: "Tech team", agent: "telephony", note: null, created_at: ago(300), updated_at: ago(200) },
    { id: "r4", title: "List of contacts who haven't been called in 30 days", details: null, client: "Truetel", urgency: "whenever", status: "done", requested_by: "sales@example.com", requested_name: "Sales", agent: "crm", note: "Sent to the sales team as a sheet.", created_at: ago(1500), updated_at: ago(1300) },
  ];
}

// A scripted stream of plausible events so the preview feels live.
export const DEMO_STREAM: { agent: string; summary: string; client: string; system: string; kind?: "step" | "done" | "waiting" }[] = [
  { agent: "automation", summary: "Summarised a 6 minute support call", client: "Truetel", system: "n8n" },
  { agent: "telephony", summary: "Compared park key settings with a working handset", client: "Manufacturer", system: "vodia" },
  { agent: "clinic-it", summary: "Checked the reception PC: still offline", client: "Clinic A", system: "datto", kind: "waiting" },
  { agent: "automation", summary: "Saved call notes to the contact in GoHighLevel", client: "Truetel", system: "ghl" },
  { agent: "crm", summary: "Merged 3 duplicate contacts", client: "Truetel", system: "zoho" },
  { agent: "telephony", summary: "Park keys confirmed on handset 2", client: "Manufacturer", system: "vodia", kind: "done" },
  { agent: "clinic-it", summary: "Patch status read for 11 clinic PCs", client: "Clinic B", system: "datto" },
  { agent: "clinic-it", summary: "Ticket note drafted for the printer job", client: "Clinic A", system: "autotask" },
];

export function demoSystems(): SystemLive[] {
  return [
    {
      id: "datto",
      connected: true,
      synced_at: ago(2),
      metrics: {
        devices: 61,
        online: 29,
        offline: 32,
        alerts: 21,
        sites: [
          { name: "Medical clinic A", total: 14, online: 10 },
          { name: "Medical clinic B", total: 11, online: 9 },
          { name: "Childcare centre", total: 13, online: 2 },
          { name: "Law firm", total: 10, online: 2 },
          { name: "Manufacturer", total: 6, online: 4 },
        ],
      },
    },
    { id: "autotask", connected: true, synced_at: ago(2), metrics: { open_tickets: 133, total_tickets: 186, new_today: 4 } },
  ];
}
