# Truetel Agent Ops

A private portal where the Truetel team can see what the AI agents are doing, what each one can do, and ask them for work. The agents run on the engineer's PC; a small bridge posts plain one-line updates here.

```
Engineer's PC                         Vercel (this app)                Supabase
Claude Code ──hook──> bridge/portal.mjs ──POST /api/ingest──> Next.js ──> events, agent_status
                       (summaries only)  (BRIDGE_TOKEN)                   requests, members
Teammates (browser) <────────── magic-link sign-in, live updates ──────── realtime
```

## What teammates can do

- **Live**: who is working on what, an ops map that pulses when a real step happens, and today's log.
- **Agents**: what each agent does on its own, what it asks first, and what it never does.
- **Requests**: ask for work. Nothing runs until an admin approves it and picks an agent.

## What is never sent

The bridge only sends a fixed set of plain sentences ("Checking device status", "Working on the phone system"). It never sends tool inputs, commands, file contents, IPs, emails or passwords. Projects not listed in the bridge config send nothing at all. The ingest API also rejects any summary that looks like it holds a secret.

## Run locally

```
npm install
npm run dev
```

With no Supabase settings it runs on sample data (a "Preview" banner shows).

## Go live

1. **Supabase**: create a project, open the SQL editor, run `supabase/schema.sql`, then add the team with the insert at the bottom (first row = the engineer, role `admin`). In Authentication > URL configuration, set the Site URL to the Vercel address and add `https://<your-app>.vercel.app/auth/callback` to the redirect list.
2. **Vercel**: import the GitHub repo, then set the four variables from `.env.example`. Make `BRIDGE_TOKEN` a long random string (48+ characters).
3. **Bridge** on the engineer's PC: copy `bridge/config.example.json` to `%USERPROFILE%\.truetel-portal\config.json`, fill in the URL and the same token, list the project folders to report on, then run `node bridge/portal.mjs test`.
4. **Hooks**: add the contents of `bridge/claude-hooks.json` to `.claude/settings.local.json` in each listed project folder.

Supabase's built-in email sends only a few sign-in emails an hour. For a bigger team, add custom SMTP in Supabase (Authentication > SMTP).

## Live Datto RMM and Autotask counts

`node bridge/portal.mjs sync` pulls counts through the same MCP connections Claude Code uses (read-only: `list_sites`, `list_alerts`, `count_entities`) and posts them to the portal: devices online per site, open alerts, open tickets, new tickets today. No API keys are copied anywhere. `node bridge/portal.mjs watch 5` repeats every 5 minutes.

## Bridge commands

```
node bridge/portal.mjs say clinic-it "Printer installed and test page printed" --client "Clinic A" --kind done --system datto
node bridge/portal.mjs status telephony waiting "Waiting for the client to confirm the new hours"
node bridge/portal.mjs inbox
node bridge/portal.mjs take <requestId> clinic-it
node bridge/portal.mjs done <requestId> clinic-it "Report sent"
```

## Changing agents

Edit `src/lib/catalogue.ts`. Each agent has a slug, the systems it touches, and three lists: does on its own, asks first, never does.
