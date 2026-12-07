# Sensor Dashboard

**Stack:** Vanilla HTML/CSS/JS + Chart.js (CDN), no build. Installable PWA (manifest + service worker).
**Purpose:** Environmental sensor data dashboard for the "Stonehedge" property. Mostly used on a phone; check layout at ~390px wide.

## Files

```
sensor/
  index.html              ← main dashboard (~5,000 lines)
  hub-client.js           ← all data access: SensorHub.batch / history / LiveStream (SSE)
  sw.js                   ← service worker: shell network-first, CDN cache-first, hub data network-first w/ offline fallback
  manifest.webmanifest    ← PWA manifest (scope /sensor/); icons/ holds the app icons
  plant/index.html        ← plant-specific view (~22,872 lines)
  heat-timeline-utils.js  ← shared utility: data normalization for flexible sensor schema
  latest.json             ← current sensor data (served/updated externally)
  tests/                  ← tests for heat-timeline-utils.js
```

## Dependencies

All via CDN — no `npm install` needed:
- **Chart.js v4.4.1**
- **chartjs-adapter-date-fns**

## Data Source

Everything comes from the self-hosted sensor hub on Rodney (`~/sensor-hub/hub.py` on the server), public and read-only via Tailscale Funnel at `https://stonehedge.tail2c6181.ts.net/sensors/api/v2/sblackt` (Adafruit IO is no longer used, since 2026-12-07):
- `/batch?feeds=id:limit,...` gives every card's latest-N in one request
- `/history?feed=&start=&end=&bucket=` gives one request per history series, averaged server-side when `bucket` is set
- `/stream` is Server-Sent Events, one message per stored reading. `handleLiveReading` → `renderAll`. The full refresh drops to every 5 min while the stream is live.

`latest.json` is legacy (not updated). `heat-timeline-utils.js` still normalizes the history arrays for the heat timeline.

## Gotchas

- **`plant/index.html` is ~22,872 lines.** Make surgical, targeted edits only — load the relevant section with an offset, do not read the whole file.
- If chart data looks wrong, check `heat-timeline-utils.js` first — it handles schema normalization and is the most likely source of data issues.
- Do not add npm dependencies; keep everything CDN-based.
- Bump `VERSION` in `sw.js` when the list of shell files changes. index.html itself is network-first, so normal edits show up without a bump.
- Headless testing: `--virtual-time-budget` never finishes while the SSE stream is open; drive the browser over CDP in real time instead.
