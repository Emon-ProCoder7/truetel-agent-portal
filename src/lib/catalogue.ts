import type { AgentDef, SystemDef } from "./types";

// What each agent is, what it can do on its own, what it asks first, and what it never does.
// Edit this file to change the catalogue. Live status lives in the database, keyed by slug.

export const SYSTEMS: SystemDef[] = [
  { id: "datto", name: "Datto RMM" },
  { id: "autotask", name: "Autotask" },
  { id: "m365", name: "Microsoft 365" },
  { id: "vodia", name: "Vodia PBX" },
  { id: "n8n", name: "n8n" },
  { id: "ghl", name: "GoHighLevel" }, // Truetel's own sub-account only, never client sub-accounts
  { id: "github", name: "GitHub" },
  { id: "vercel", name: "Vercel" },
];

export const AGENTS: AgentDef[] = [
  {
    slug: "monitor",
    name: "Monitoring",
    short: "MON",
    role: "Watches Datto RMM, Autotask and n8n every 5 minutes and reports what changed. Plain code, no AI, no token cost.",
    systems: ["datto", "autotask", "n8n"],
    can: [
      "Report new and cleared Datto alerts, with the client and device",
      "Report servers going offline and coming back",
      "Report new and closed Autotask tickets",
      "Report automations that fail, or are switched on or off",
    ],
    asks: [],
    never: ["Changes anything in any system", "Uses Claude or OpenAI", "Sends alert details, logs or usernames"],
  },
  {
    slug: "clinic-it",
    name: "Clinic IT",
    short: "IT",
    role: "PCs, printers, servers and patching for the medical clinics.",
    systems: ["datto", "autotask", "m365"],
    can: [
      "Check whether a PC, server or printer is online and patched",
      "Find which PC a staff member uses",
      "Run read-only scans and health checks",
      "Prepare printer and software installs",
      "Draft ticket notes and plain-English client emails",
    ],
    asks: [
      "Any script that changes a PC or server",
      "Network, DHCP or server role changes",
      "Closing a ticket",
    ],
    never: [
      "Types or stores passwords",
      "Deletes patient or practice data",
      "Sends client emails by itself",
    ],
  },
  {
    slug: "telephony",
    name: "Telephony",
    short: "PBX",
    role: "Cloud phone systems: extensions, ring groups, IVRs and handsets.",
    systems: ["vodia"],
    can: [
      "Read call flows, extensions and ring groups",
      "Build IVRs, paging and park keys on a test tenant",
      "Pull call records and recordings for a ticket",
      "Check number porting status",
    ],
    asks: ["Changing live call routing", "Adding or removing extensions on a live tenant"],
    never: ["Ports numbers away", "Deletes call recordings"],
  },
  {
    slug: "automation",
    name: "Automation",
    short: "AUT",
    role: "n8n workflows: call notes AI, call data sync, health checks.",
    systems: ["n8n", "vodia", "ghl"],
    can: [
      "Build and test workflows with sample data",
      "Check workflow runs and fix failures",
      "Write call summaries from recordings",
    ],
    asks: ["Switching a workflow on in production", "Anything that writes to a client's CRM"],
    never: ["Sends bulk messages without sign-off", "Stores API keys in workflows"],
  },
  {
    slug: "crm",
    name: "CRM and outreach",
    short: "CRM",
    role: "Contacts, pipelines and outreach drafts in Truetel's own GoHighLevel.",
    systems: ["ghl"],
    can: [
      "Clean and merge contacts",
      "Build the daily call list",
      "Draft outreach messages and follow-ups",
      "Report on pipeline movement",
    ],
    asks: ["Sending any message to a contact", "Bulk imports and deletes"],
    never: ["Messages people who opted out", "Buys contact lists"],
  },
  {
    slug: "web",
    name: "Web and content",
    short: "WEB",
    role: "Website pages, videos and ad creative.",
    systems: ["github", "vercel"],
    can: [
      "Build and preview website pages",
      "Edit videos and motion graphics",
      "Draft ad copy and creative",
    ],
    asks: ["Publishing to the live site", "Launching or changing ads"],
    never: ["Spends ad budget", "Uses someone's likeness without consent"],
  },
];

export const agentBySlug = (slug: string) => AGENTS.find((a) => a.slug === slug);
export const systemById = (id: string | null | undefined) => SYSTEMS.find((s) => s.id === id);
