# septa-live

A live SEPTA bus map: where the buses are, the stops, and when buses
arrive at a selected stop or at the stops nearby, drawn over the detours
that [phldetours.fyi](https://phldetours.fyi/) publishes. It is planned
to live at `live.phldetours.fyi`.

It has three parts:

- **A Worker** (Cloudflare). SEPTA's GTFS-realtime feeds send no CORS
  headers, so a browser can't read them directly. The Worker fetches the
  vehicle and trip updates feeds, caches them for a few seconds, decodes
  them and serves trimmed JSON with CORS.
- **Static stop data**, built from SEPTA's published GTFS.
- **A page** (static MapLibre GL JS, plain ES modules, no build step). It
  reads phldetours.fyi's published data directly (`/data/`, schema
  version 11) and draws the live data from the Worker on top.

septa-live is a separate project from the detours site. It reads
phldetours.fyi's published data like any other client does.

Status: early. `PLAN.md` lists the features, the next steps and open
questions.
