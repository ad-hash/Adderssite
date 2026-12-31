# Video Store

Single-screen static game at /video/. Browse film shelves or choose a collection and spin for three different films. Optional mood/runtime filters use known metadata only. The catalogue was seeded from Adnaan's 31 December 2026 Letterboxd export: 293 watchlist titles, 530 watched films, 468 ratings, 17 diary entries. Public RSS poster URLs are retained; films without available poster metadata get original typographic VHS sleeves.

Daily GitHub Actions workflow retrieves the official public RSS feed at 05:00 UTC, merges new entries into the diary and watched collection, and commits only when data changes. No new Worker, API route or database. No automatic retry. The optional TMDB_READ_TOKEN repository secret enriches newly logged films; it is not exposed to browsers.

To refresh the full watchlist or backfill ratings locally, run `python3 scripts/import_video_export.py /path/to/export.zip`. The importer reads only watched, ratings, watchlist, diary and reviews CSVs; never commits the ZIP or copies profile, account, comments, likes or tags into the catalogue. Review material included is intended for public display. Inspect catalogue changes before committing. Most films do not yet have runtime, mood or poster metadata.

All interactions run on the visitor's device. The Git integration deploys static asset changes to the existing Cloudflare website.

### Real posters only

The visual shelves and randomiser use only films with real poster URLs. Other titles remain accessible via the title list and search until matched. To backfill artwork, set repository Actions secret `TMDB_READ_TOKEN` to the TMDB API Read Access Token (never commit it). Run the `Video Store poster backfill` workflow once from Actions; it checks each missing film using exact title and year and writes confident matches only. The existing once-daily workflow checks up to 50 unattempted titles after the single RSS pull, and commits at most once if changed. No extra scheduled job or Worker is required. Unmatched titles remain text-only instead of receiving an incorrect image. See the TMDB attribution link in the store when TMDB artwork is present.
