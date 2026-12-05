# Design

## Theme

Night console in the JARVIS family, made tasteful: a deep teal void, cyan instrument lines, and one warm amber light (the ember core and the activity bars). It reads as live at a glance because the core never stops moving.

## Colour (OKLCH)

| Token | Value | Use |
|---|---|---|
| void | oklch(0.13 0.022 232) | page |
| panel | oklch(0.185 0.028 228) | HUD panels (82% opaque, no blur) |
| rule / rule-2 | oklch(0.38 0.055 215) / oklch(0.27 0.035 222) | hairlines |
| ink / ink-2 / ink-3 | oklch(0.94 0.018 205) / 0.78 / 0.6 | text |
| signal / live | oklch(0.84 0.13 200) / oklch(0.86 0.14 195) | links, working, connected |
| wait (amber) | oklch(0.8 0.15 68) | waiting, needs approval, the warm accent |
| stop | oklch(0.7 0.19 28) | blocked, link failed |

One warm accent only (amber). No gradient text, no glassmorphism, no purple.

## Typography

IBM Plex Sans for sentences, IBM Plex Mono for labels, numbers and times. HUD labels: 10.5 to 11px mono uppercase, 0.1 to 0.18em tracking.

## Components

- HUD panel: 1px hairline, notched corners (clip-path), cyan corner ticks, amber title marker.
- Gauge: ring dial with ticks; value in mono.
- Status chip: tinted fill plus ring plus word. Never colour alone.

## Motion

- Core: globe turns, three tilted rings revolve with agents riding them, platform bars breathe, a sweep circles the platform, stars drift. A beam travels agent to system only on a real event.
- UI: 150 to 420 ms, ease-out-quart. Reduced motion: the core holds still and beams jump straight to their target.
