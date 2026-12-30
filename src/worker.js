// adders.party: static site from ./public, plus a tiny save API for /travel/ and the /words/ log (words.js).
// Each saved map lives in its own Durable Object, keyed by the map's name.
import { DurableObject } from "cloudflare:workers";
export { Words } from "./words.js";
export { Workouts } from "./workouts.js";
import { workoutAPI } from "./workouts.js";

const NAME = /^[a-z0-9][a-z0-9-]{1,23}$/;
const ID = /^[a-z0-9-]{1,40}$/;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/hub-feedback") {
      if (req.method !== "GET" && req.method !== "POST") return json({error:"Method not allowed."},405);
      if (req.method === "POST" && req.headers.get("origin") !== url.origin) return json({error:"Same-origin requests only."},403);
      return env.MAPS.get(env.MAPS.idFromName("biosecurity-hubs-feedback-v1")).feedback(req);
    }
    if (url.pathname.startsWith("/api/workout/")) return workoutAPI(req, env);
    if (/^\/api\/words(\/|$)/.test(url.pathname)) return env.WORDS.get(env.WORDS.idFromName("log")).fetch(req);
    if (!url.pathname.startsWith("/api/map/")) return env.ASSETS.fetch(req);
    const parts = url.pathname.split("/").filter(Boolean); // api, map, action, [name]
    const action = parts[2];
    try {
      if (req.method === "GET" && action === "view") {
        const name = (parts[3] || "").toLowerCase();
        if (!NAME.test(name)) return json({ error: "No map with that name." }, 404);
        return stub(env, name).view(name);
      }
      if (req.method === "POST" && (action === "save" || action === "load")) {
        if (Number(req.headers.get("content-length") || 0) > 40000) return json({ error: "Too big." }, 413);
        const b = await req.json();
        const name = String(b.name || "").trim().toLowerCase();
        const pass = String(b.password || "");
        if (!NAME.test(name)) return json({ error: "Name: 2 to 24 letters, numbers or dashes." }, 400);
        if (pass.length < 4 || pass.length > 100) return json({ error: "Password: at least 4 characters." }, 400);
        if (action === "load") return stub(env, name).load(name, pass);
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

// Maps set up by hand. Only the salted password hash lives here; the map is written on first visit.
const SEEDS = {
  fatima: {
    salt: "e2b5d2b7364ed7dfd3eb0f82b62784b8",
    hash: "aa065a3011cf65c15cc8ed4ace41b3471b90edee436fb71d3c0e84276ea3c387",
    data: {
      been: ["710", "682", "356", "586", "792", "784", "504", "818", "300", "442", "458", "344", "us-36", "724", "380", "788", "620", "480"],
      want: ["124", "250", "528", "756", "036", "554", "us-15", "us-06"],
      states: true,
    },
  },
};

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
  async feedback(req) {
    // One-time reset of the feedback feed; never expose a public delete endpoint.
    await this.ctx.storage.transaction(async txn=>{if(!(await txn.get("hubFeedbackResetDec30"))){await txn.delete("hubPosts");await txn.put("hubFeedbackResetDec30",true)}});
    if (req.method === "GET") return json({posts:(await this.ctx.storage.get("hubPosts")) || []});
    if (Number(req.headers.get("content-length") || 0) > 5000) return json({error:"Message too long."},413);
    let body;try{const raw=await req.text();if(raw.length>5000)return json({error:"Message too long."},413);body=JSON.parse(raw)}catch{return json({error:"Invalid message."},400)}
    if(!body||typeof body.text!=="string")return json({error:"Write a message first."},400);
    const message=body.text.trim(), name=typeof body.name==="string"?body.name.trim().slice(0,60):"";
    if(!message||message.length>1000)return json({error:"Use 1–1000 characters."},400);
    const ip=req.headers.get("cf-connecting-ip")||"unknown";
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
    const key="hubRate:"+hex(new Uint8Array(digest)).slice(0,24);
    const now=Date.now(), post={id:crypto.randomUUID(),name:name||"Anonymous",text:message,created:now};
    const result=await this.ctx.storage.transaction(async txn=>{
      const last=await txn.get(key)||0;if(now-last<30000)return false;
      const posts=await txn.get("hubPosts")||[];posts.unshift(post);
      await txn.put("hubPosts",posts.slice(0,250));await txn.put(key,now);return true;
    });
    return result?json({post},201):json({error:"Please allow 30 seconds between posts."},429);
  }

  async rec(name) {
    let r = (await this.ctx.storage.get("rec")) || null;
    if (!r && SEEDS[name]) {
      const sd = SEEDS[name];
      r = { name, salt: sd.salt, hash: sd.hash, data: sd.data, created: Date.now(), updated: Date.now() };
      await this.ctx.storage.put("rec", r);
    }
    return r;
  }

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

  async view(name) {
    const r = await this.rec(name);
    return r ? json({ name: r.name, data: r.data, updated: r.updated }) : json({ error: "No map with that name." }, 404);
  }

  async load(name, pass) {
    const r = await this.rec(name);
    if (!r) return json({ error: "No map with that name yet. Save one to claim it." }, 404);
    const err = await this.check(r, pass);
    return err ? json({ error: err }, 403) : json({ name: r.name, data: r.data, updated: r.updated });
  }

  async save(name, pass, data) {
    let r = await this.rec(name);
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
