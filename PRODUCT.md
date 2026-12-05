# Product

## Register

product

## Users

Truetel's techs and CEO, in the Ravenhall office during the day, on a laptop or phone between call-outs. They want to know in a few seconds which AI agents are working, on what, for which client, and whether anything is waiting on a human. The person who runs the agents (the automation engineer) uses it to approve requests and to show the team the work is real.

## Product Purpose

The agents run on one engineer's PC (Claude Code plus MCP connections to Datto RMM, Autotask, Vodia, n8n, GoHighLevel and others). Nobody else can see them working. This portal makes that work visible to the team: what each agent can do, what it is doing right now, what it did today, and a queue where teammates can ask for work. Nothing a teammate submits runs until the engineer approves it.

Success: a tech opens the portal, sees "Clinic IT agent: setting up the new printer at a client clinic, waiting for the PC to come online", and doesn't need to ask anyone.

## Brand Personality

Calm under load, exact, local. A JARVIS-style ops console (direction changed 5 Dec at the owner's request): a living core that is always moving, so anyone glancing at it can tell the agents and the Datto/Autotask links are live. Plain English summaries, Melbourne time, no jargon in status lines.

## Anti-references

- Matrix / hacker look: green-on-black text rain, purple neon, fake code scrolling.
- Generic SaaS template: purple gradients, big stat cards, rows of identical icon cards.
- Corporate grey admin panels.

## Design Principles

1. Status first: every screen answers "who is working on what, and does anyone need me".
2. Clean summaries only: never show raw logs, IPs, emails, passwords or tool inputs.
3. Motion means something happened: a pulse is a real event, not decoration.
4. Requests are safe by design: submit, then a human approves.

## Accessibility

WCAG 2.2 AA. Status never by colour alone (always a word). Respect reduced motion: the 3D map holds still and pulses become a static mark.
