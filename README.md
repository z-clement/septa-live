# septa-live

Live SEPTA vehicle positions drawn over the detours that
[phldetours.fyi](https://phldetours.fyi/) publishes, to show whether buses
are actually running a detour.

It has two parts:

- **A proxy** (a Cloudflare Worker). SEPTA's GTFS-realtime feed sends no
  CORS headers, so a browser can't read it directly. The Worker fetches the
  feed, caches it for a few seconds, decodes it and serves trimmed JSON
  with CORS.
- **A page** (static MapLibre GL JS, plain ES modules, no build step). It
  reads phldetours.fyi's published data directly (`/data/`, schema version
  11), draws the live vehicles from the proxy on top, and refreshes them
  every 15-30 s.

septa-live is a separate project from the detours site. It reads
phldetours.fyi's published data like any other client does.

Status: early. `PLAN.md` lists the next steps and open questions.
