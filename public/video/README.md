# Video Store

Static app at /video/. The initial catalogue is a manually captured public watchlist snapshot (293 titles, 31 Dec 2026); 60 selected films have editorial mood/runtime metadata. Film covers fall back to original typographic VHS sleeves when no poster is available. No ratings are fabricated: the personal diary starts empty unless an export is imported.

Daily GitHub Actions workflow makes one request to the official public Letterboxd RSS feed at 05:00 UTC. It merges new diary entries, updates known entries when the feed changes, and commits only on a data change. A failed request leaves existing data intact. There are no retries or public API routes. Watchlist additions and historical corrections need a fresh account export. The optional TMDB_READ_TOKEN repository secret supplies metadata for newly logged films when available; no credential goes in the browser. Without that secret, the public RSS poster is used when provided.

All browsing, searches, filtering, details and random selection run locally in the visitor's browser. Runtime and mood filters exclude entries lacking the corresponding metadata. The live site remains using the existing Cloudflare static asset routing; no new Worker, binding or database is added. Deployment after scheduled commits depends on the existing Cloudflare Git integration.

The catalogue contains information intended for public display. Never commit private watchlist data, account details or the original Letterboxd export ZIP.
