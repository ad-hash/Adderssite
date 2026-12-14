// adders.party: static site from ./public, plus a tiny save API for /travel/.
// Each saved map lives in its own Durable Object, keyed by the map's name.
import { DurableObject } from "cloudflare:workers";

const NAME = /^[a-z0-9][a-z0-9-]{1,23}$/;
const ID = /^[a-z0-9-]{1,40}$/;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/map/")) return env.ASSETS.fetch(req);
    const parts = url.pathname.split("/").filter(Boolean); // api, map, action, [name]
    const action = parts[2];
    try {
      if (req.method === "GET" && action === "view") {
        const name = (parts[3] || "").toLowerCase();
        if (!NAME.test(name)) return json({ error: "No map with that name." }, 404);
        return stub(env, name).view();
      }
      if (req.method === "POST" && (action === "save" || action === "load")) {
        if (Number(req.headers.get("content-length") || 0) > 40000) return json({ error: "Too big." }, 413);
        const b = await req.json();
        const name = String(b.name || "").trim().toLowerCase();
        const pass = String(b.password || "");
        if (!NAME.test(name)) return json({ error: "Name: 2 to 24 letters, numbers or dashes." }, 400);
        if (pass.length < 4 || pass.length > 100) return json({ error: "Password: at least 4 characters." }, 400);
        if (action === "load") return stub(env, name).load(pass);
        const data = clean(b.data);
        if (!data) return json({ error: "Bad map data." }, 400);
        return stub(env, name).save(name, pass, data);
      }
    } catch (e) {
      return json({ error: "Something went wrong." }, 500);
    }
    return json({ error: "Not found." }, 404);
  },
};

const stub = (env, name) => env.MAPS.get(env.MAPS.idFromName(name));

function clean(d) {
  if (!d || typeof d !== "object") return null;
  const list = (a) => (Array.isArray(a) ? [...new Set(a.map(String).filter((x) => ID.test(x)))].slice(0, 500) : []);
  const been = list(d.been), want = list(d.want).filter((x) => !been.includes(x));
  return { been, want, states: !!d.states };
}

async function hash(pass, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));

export class Maps extends DurableObject {
  async rec() { return (await this.ctx.storage.get("rec")) || null; }

  // Wrong passwords lock the map for 15 minutes after 8 tries.
  async check(r, pass) {
    const now = Date.now();
    if (r.lockUntil && r.lockUntil > now) return "Too many wrong tries. Wait 15 minutes.";
    if ((await hash(pass, unhex(r.salt))) === r.hash) {
      if (r.fails) { r.fails = 0; await this.ctx.storage.put("rec", r); }
      return null;
    }
    r.fails = (r.fails || 0) + 1;
    if (r.fails >= 8) { r.fails = 0; r.lockUntil = now + 15 * 60 * 1000; }
    await this.ctx.storage.put("rec", r);
    return "Wrong password for that name.";
  }

  async view() {
    const r = await this.rec();
    return r ? json({ name: r.name, data: r.data, updated: r.updated }) : json({ error: "No map with that name." }, 404);
  }

  async load(pass) {
    const r = await this.rec();
    if (!r) return json({ error: "No map with that name yet. Save one to claim it." }, 404);
    const err = await this.check(r, pass);
    return err ? json({ error: err }, 403) : json({ name: r.name, data: r.data, updated: r.updated });
  }

  async save(name, pass, data) {
    let r = await this.rec();
    if (r) {
      const err = await this.check(r, pass);
      if (err) return json({ error: err.startsWith("Too many") ? err : "That name is taken, or the password is wrong." }, 403);
    } else {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      r = { name, salt: hex(salt), hash: await hash(pass, salt), created: Date.now() };
    }
    r.data = data;
    r.updated = Date.now();
    await this.ctx.storage.put("rec", r);
    return json({ ok: true, name, updated: r.updated });
  }
}
