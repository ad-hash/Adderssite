# Adderssite

Landing page for [adders.party](https://adders.party). Plain HTML, no build step.

- `public/index.html` is the home page; each app lives in its own folder (`/retro/`, `/rings/`, `/rush/`, `/travel/`).
- `/travel/` is a travel map: people colour in countries (been / want to go, US by state optional) and save it with a name and password. Saves go through `src/worker.js` to a Durable Object (`Maps`), one per name. Share links look like `/travel/?u=name`. Country shapes are in `public/travel/world.json` (Natural Earth 50m, French Guiana split from France) and `states.json`.
- `/words/` is a 500-words-a-day log: anyone reads, only the owner posts. `src/words.js` keeps the posts, password hash and logins in one Durable Object (`Words`). The recovery code sets or resets the password; only its hash is in the repo.
- Put a photo at `public/me.jpg` and the ME.EXE window dithers it automatically.
- Replace `YOUR-LINKEDIN-HANDLE` in `public/index.html` with your LinkedIn profile URL.

## Deploy

Cloudflare dashboard: Workers & Pages → Create → Import a repository → pick this repo.
Leave the build command empty; the deploy command is `npx wrangler deploy`.
Then add `adders.party` under the Worker's Settings → Domains & Routes.
Every push to `main` redeploys.
