// /words/: Adnaan's 500-words-a-day log. Anyone can read; only he can post.
// Everything lives in one Durable Object: posts under "p:YYYY-MM-DD", the password hash under "auth",
// signed-in devices under "s:<token hash>".
import { DurableObject } from "cloudflare:workers";

// Hash of the recovery code. It sets the password the first time, and resets it if forgotten.
const RECOVERY = {
  salt: "1edb74fa41798edf512eda3ffde67d61",
  hash: "6de953f86c193eddfcb4a13b3de9901cf54f68f35fca20a252a93632ab6de314",
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000, SESSION = 180 * DAY, MAX = 60000;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
async function pbkdf2(pass, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations: 100000 }, key, 256));
}
const count = (t) => (t.match(/\S*[\p{L}\p{N}]\S*/gu) || []).length;
const cookie = (v, age) => ({ "set-cookie": `words=${v}; Path=/api/words; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}` });

export class Words extends DurableObject {
  async fetch(req) {
    const path = new URL(req.url).pathname.replace(/^\/api\/words\/?/, "").replace(/\/$/, "");
    const db = this.ctx.storage;
    const token = ((req.headers.get("cookie") || "").match(/(?:^|;\s*)words=([a-f0-9]{64})/) || [])[1];
    const sid = token && "s:" + (await sha(token));
    const session = sid && (await db.get(sid));
    const owner = !!session && session.until > Date.now();

    if (req.method === "GET") {
      if (!path) {
        const posts = [...(await db.list({ prefix: "p:" })).values()];
        return json({ owner, posts: posts.map((p) => ({ date: p.date, words: p.words, start: p.text.trim().replace(/\s+/g, " ").slice(0, 90) })) });
      }
      const p = DATE.test(path) && (await db.get("p:" + path));
      return p ? json({ owner, post: p }) : json({ owner, error: "Nothing posted that day." }, 404);
    }

    // Writes must be JSON, so another website can't trigger them with a plain form.
    if (!(req.headers.get("content-type") || "").startsWith("application/json")) return json({ error: "Bad request." }, 415);
    const raw = await req.text();
    if (raw.length > MAX * 2) return json({ error: "Too long." }, 413);
    let b;
    try { b = JSON.parse(raw) || {}; } catch { return json({ error: "Bad request." }, 400); }

    if (req.method === "POST" && path === "login") return this.login(String(b.password || "").slice(0, 200), String(b.fresh || "").slice(0, 200));
    if (!owner) return json({ error: "Log in first." }, 401);
    if (req.method === "POST" && path === "logout") {
      await db.delete(sid);
      return json({ ok: true }, 200, cookie("", 0));
    }
    if (DATE.test(path)) {
      const key = "p:" + path, old = await db.get(key);
      if (req.method === "DELETE") { await db.delete(key); return json({ ok: true }); }
      if (req.method === "PUT") {
        const text = String(b.text || "").replace(/\r\n/g, "\n").trim();
        if (!text) return json({ error: "Nothing written yet." }, 400);
        if (text.length > MAX) return json({ error: "Too long for one day." }, 413);
        const gap = (Date.now() - Date.parse(path + "T12:00:00Z")) / DAY;
        if (!old && !(Math.abs(gap) < 2)) return json({ error: "You can only post for today." }, 400);
        const post = { date: path, text, words: count(text), posted: old ? old.posted : Date.now(), updated: Date.now() };
        await db.put(key, post);
        return json({ ok: true, post });
      }
    }
    return json({ error: "Not found." }, 404);
  }

  // Eight wrong tries lock logging in for 15 minutes. Devices already logged in are not affected.
  async login(password, fresh) {
    const db = this.ctx.storage, now = Date.now();
    const lock = (await db.get("lock")) || { fails: 0, until: 0 };
    if (lock.until > now) return json({ error: "Too many wrong tries. Wait 15 minutes." }, 429);
    const auth = await db.get("auth");
    const recovery = (await pbkdf2(password.trim().toLowerCase(), RECOVERY.salt)) === RECOVERY.hash;
    if (!recovery && !(auth && (await pbkdf2(password, auth.salt)) === auth.hash)) {
      lock.fails++;
      if (lock.fails >= 8) { lock.fails = 0; lock.until = now + 15 * 60000; }
      await db.put("lock", lock);
      return json({ error: "Wrong password." }, 403);
    }
    if (recovery) {
      if (!fresh) return json({ choose: true });
      if (fresh.length < 8) return json({ choose: true, error: "At least 8 characters." }, 400);
      const salt = random(16);
      await db.put("auth", { salt, hash: await pbkdf2(fresh, salt) });
    }
    // A new password logs every other device out; otherwise just clear expired ones.
    for (const [k, s] of await db.list({ prefix: "s:" })) if (recovery || s.until < now) await db.delete(k);
    await db.delete("lock");
    const token = random(32);
    await db.put("s:" + (await sha(token)), { until: now + SESSION });
    return json({ ok: true }, 200, cookie(token, SESSION / 1000));
  }
}
