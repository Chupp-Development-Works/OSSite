import { createHash, createHmac, createPublicKey, randomBytes, scryptSync, timingSafeEqual, verify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SiteError } from "./errors.js";

export const MIN_PASSWORD = 12;
const SESSION = "ossite_session";
const STATE = "ossite_state";
const WEEK = 7 * 24 * 60 * 60 * 1000;
const WINDOW = 15 * 60 * 1000;
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/** Where people are sent to sign in, and where OSSite asks who they are. */
const PROVIDERS = {
  google: {
    label: "Google", scope: "openid email profile",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", user: "https://openidconnect.googleapis.com/v1/userinfo",
    read: (user) => ({ email: user.email_verified && user.email, name: user.name }),
  },
  discord: {
    label: "Discord", scope: "identify email",
    authorize: "https://discord.com/oauth2/authorize", token: "https://discord.com/api/oauth2/token", user: "https://discord.com/api/users/@me",
    read: (user) => ({ email: user.verified && user.email, name: user.global_name || user.username }),
  },
};
export const isProvider = (name) => Object.hasOwn(PROVIDERS, name);
const LABELS = { access: "Cloudflare", google: "Google", discord: "Discord", password: "the password" };

const digest = (value) => createHash("sha256").update(value).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
const cookie = (request, name) => new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(request.headers.cookie ?? "")?.[1] ?? "";
const json = (part) => JSON.parse(Buffer.from(part, "base64url").toString());
const now = () => Date.now();

/** Cloudflare Access sends a signed note with every request it lets through. */
function readNote(note) {
  try {
    const [head, body, signature] = note.split(".");
    return { head: json(head), claims: json(body), signed: Buffer.from(`${head}.${body}`), signature: Buffer.from(signature, "base64url") };
  } catch {
    return null;
  }
}

/**
 * Who may open the editor. The choices are made in the editor, and kept in a file outside the
 * site's folder. OSSITE_PASSWORD is where a server starts from.
 */
export class Auth {
  constructor({ password = "", folder = "", endpoints = {} } = {}) {
    this.startPassword = password;
    this.folder = folder;
    this.file = folder && join(folder, "sign-in.json");
    this.providers = Object.fromEntries(Object.entries(PROVIDERS).map(([name, one]) => [name, { ...one, ...endpoints[name] }]));
    this.certsAt = endpoints.certs ?? ((team) => `https://${team}.cloudflareaccess.com/cdn-cgi/access/certs`);
    this.config = this.file && existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : {};
    this.key = this.sessionKey();
    this.certs = new Map();
    this.attempts = new Map();
  }

  /** Kept in a file, so a restart doesn't sign everyone out. */
  sessionKey() {
    const file = this.folder && join(this.folder, "session.key");
    if (file && existsSync(file)) return readFileSync(file);
    const key = randomBytes(32);
    try {
      if (file) this.keep(file, key);
    } catch {} // It only has to last until the next restart then.
    return key;
  }

  keep(file, content) {
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.new`, content, { mode: 0o600 });
    renameSync(`${file}.new`, file);
  }

  // What's switched on

  methods(config = this.config) {
    const { url, allow = [], google, discord, access } = config;
    const ready = (one) => Boolean(url && allow.length && one?.id && one.secret);
    return {
      access: Boolean(access?.team && access.aud),
      google: ready(google),
      discord: ready(discord),
      password: !config.passwordOff && Boolean(config.password || this.startPassword),
    };
  }

  required(config = this.config) {
    return !config.open && Object.values(this.methods(config)).some(Boolean);
  }

  /** Changes with the password, so an old one's sessions end. */
  passwordMark(config) {
    return digest(config.password?.hash ?? this.startPassword).toString("hex").slice(0, 16);
  }

  valid(person, config = this.config) {
    if (!person || !this.methods(config)[person.method]) return false;
    if (person.method === "password") return person.mark === this.passwordMark(config);
    if (person.method === "access") return person.aud === config.access.aud && person.team === config.access.team;
    return config.allow.includes(person.email);
  }

  // Who's asking

  /** The person behind a request, or null. Without sign-in, that's anyone. */
  async who(request) {
    if (!this.required()) return { method: "none" };
    const { access } = this.config;
    if (access) {
      const person = await this.fromAccess(request, access.team);
      if (this.valid(person)) return person;
    }
    const person = this.fromSession(cookie(request, SESSION));
    return this.valid(person) ? person : null;
  }

  async fromAccess(request, team) {
    const note = readNote(request.headers["cf-access-jwt-assertion"] ?? "");
    if (!note || note.head.alg !== "RS256" || note.claims.iss !== `https://${team}.cloudflareaccess.com`) return null;
    const { exp, nbf = 0, aud, email } = note.claims;
    if (!(exp * 1000 > now()) || nbf * 1000 > now() + 60_000) return null;
    const key = await this.cert(team, note.head.kid);
    if (!key || !verify("RSA-SHA256", note.signed, key, note.signature)) return null;
    return { method: "access", team, aud: [aud].flat().find((one) => one === this.config.access?.aud) ?? [aud].flat()[0], email: String(email ?? "") };
  }

  /** Cloudflare changes its keys every few weeks, so a new one is looked up, but not on every request. */
  async cert(team, id) {
    let known = this.certs.get(team);
    if (!known?.keys.has(id) && !(known && now() - known.at < 60_000)) {
      known = { at: now(), keys: known?.keys ?? new Map() };
      this.certs.set(team, known);
      try {
        const answer = await fetch(this.certsAt(team), { signal: AbortSignal.timeout(10_000) });
        const { keys } = await answer.json();
        known.keys = new Map(keys.map((key) => [key.kid, createPublicKey({ key, format: "jwk" })]));
      } catch {
        known.at = 0;
      }
    }
    return known.keys.get(id);
  }

  /** Cloudflare Access in front of this very request, whether it's set up here or not. */
  async detect(request) {
    const note = readNote(request.headers["cf-access-jwt-assertion"] ?? "");
    const [, team] = /^https:\/\/([a-z0-9-]+)\.cloudflareaccess\.com$/.exec(note?.claims.iss ?? "") ?? [];
    return team ? this.fromAccess(request, team) : null;
  }

  sign(text) {
    return createHmac("sha256", this.key).update(text).digest("base64url");
  }

  fromSession(value) {
    const [body, signature] = value.split(".");
    if (!body || !signature || !same(signature, this.sign(body))) return null;
    const { until, ...person } = json(body);
    return until > now() ? person : null;
  }

  // Cookies

  setCookie(request, name, value, seconds, path = "/") {
    const secure = request.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
  }

  startSession(request, person) {
    const body = Buffer.from(JSON.stringify({ ...person, until: now() + WEEK })).toString("base64url");
    return this.setCookie(request, SESSION, `${body}.${this.sign(body)}`, WEEK / 1000);
  }

  endSession(request) {
    return this.setCookie(request, SESSION, "", 0);
  }

  passwordPerson(config = this.config) {
    return { method: "password", mark: this.passwordMark(config) };
  }

  // Signing in

  /** Counts a try before it's checked, so many at once can't slip past the limit. */
  mayTry(request) {
    const from = request.socket.remoteAddress;
    // Behind a tunnel everyone has the same address. The second name tells people apart, and the
    // first still has a limit, as anyone can make up the second.
    for (const [who, limit] of [[`${from} ${request.headers["cf-connecting-ip"] ?? ""}`, 10], [from, 100]]) {
      const one = this.attempts.get(who);
      const count = one && now() - one.since < WINDOW ? one : { since: now(), tries: 0 };
      if (++count.tries > limit) return false;
      this.attempts.set(who, count);
    }
    if (this.attempts.size > 10_000) this.attempts.clear();
    return true;
  }

  passwordIs(given) {
    if (!this.methods().password) return false;
    const { password } = this.config;
    return password ? same(scryptSync(given, password.salt, 32).toString("hex"), password.hash) : same(given, this.startPassword);
  }

  callback(name, config = this.config) {
    return `${config.url}/sign-in/${name}/callback`;
  }

  /** Where a sign-in with Google or Discord starts. */
  begin(request, name) {
    if (!this.methods()[name]) return { to: "/sign-in?problem=off" };
    // The cookie below has to be set on the address people come back to.
    if (new URL(this.config.url).host !== request.headers.host) return { to: `${this.config.url}/sign-in/${name}` };
    const provider = this.providers[name];
    const state = randomBytes(24).toString("hex");
    const query = new URLSearchParams({ client_id: this.config[name].id, redirect_uri: this.callback(name), response_type: "code", scope: provider.scope, state, ...(name === "google" && { prompt: "select_account" }) });
    return { to: `${provider.authorize}?${query}`, cookie: this.setCookie(request, STATE, `${name}-${state}`, 600, "/sign-in") };
  }

  /** Someone comes back from Google or Discord. */
  async finish(request, name, query) {
    const clear = this.setCookie(request, STATE, "", 0, "/sign-in");
    const problem = (code) => ({ to: `/sign-in?problem=${code}`, cookies: [clear] });
    if (!this.methods()[name]) return problem("off");
    const state = query.get("state") ?? "";
    if (!state || !same(cookie(request, STATE), `${name}-${state}`)) return problem("expired");
    if (!query.get("code")) return problem("cancelled");
    const provider = this.providers[name];
    const { id, secret } = this.config[name];
    let user;
    try {
      const signal = AbortSignal.timeout(15_000);
      const body = new URLSearchParams({ client_id: id, client_secret: secret, code: query.get("code"), grant_type: "authorization_code", redirect_uri: this.callback(name) });
      const answer = await fetch(provider.token, { method: "POST", body, headers: { accept: "application/json" }, signal });
      const { access_token: token } = await answer.json();
      if (!answer.ok || !token) return problem("refused");
      const reply = await fetch(provider.user, { headers: { authorization: `Bearer ${token}` }, signal });
      if (!reply.ok) return problem("refused");
      user = provider.read(await reply.json());
    } catch {
      return problem("unreachable");
    }
    const person = { method: name, email: String(user.email || "").toLowerCase(), name: String(user.name ?? "").slice(0, 80) };
    if (!person.email || !this.valid(person)) return problem("not_allowed");
    return { to: "/", cookies: [clear, this.startSession(request, person)] };
  }

  // Settings

  /** For the editor. Secrets only go in, never out. */
  async settings(request) {
    const { open = false, url = "", allow = [], google, discord, access } = this.config;
    const found = await this.detect(request);
    return {
      open: open || !this.required(), url, allow: allow.join("\n"), methods: this.methods(),
      google: { id: google?.id ?? "", secret: Boolean(google?.secret) }, discord: { id: discord?.id ?? "", secret: Boolean(discord?.secret) },
      access: { team: access?.team ?? "", aud: access?.aud ?? "" }, detected: found && { team: found.team, aud: found.aud },
    };
  }

  /** Returns the cookie to set, if any. It refuses a change that would lock out whoever makes it. */
  async change(request, person, given) {
    const text = (value) => String(value ?? "").trim();
    const next = { ...this.config, open: given.open === true };
    let address;
    if (text(given.url)) {
      const url = /^https?:\/\//i.test(text(given.url)) ? text(given.url) : `https://${text(given.url)}`;
      if (!URL.canParse(url)) throw new SiteError("The address people open isn't a web address, such as https://site.example.com.");
      address = new URL(url);
      if (address.protocol !== "https:" && address.hostname !== "localhost") throw new SiteError("The address people open has to start with https://. Google and Discord ask for that.");
    }
    next.url = address?.origin ?? "";
    next.allow = [...new Set(text(given.allow).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    const odd = next.allow.find((one) => !EMAIL.test(one));
    if (odd) throw new SiteError(`${odd} isn't an email address.`);

    for (const name of Object.keys(PROVIDERS)) {
      const { on, id, secret } = given[name] ?? {};
      if (!on) {
        delete next[name];
        continue;
      }
      next[name] = { id: text(id), secret: text(secret) || this.config[name]?.secret || "" };
      const { label } = PROVIDERS[name];
      if (!next[name].id || !next[name].secret) throw new SiteError(`${label} needs both its client ID and its client secret.`);
      if (!next.url) throw new SiteError(`${label} needs the address people open OSSite at.`);
      if (!next.allow.length) throw new SiteError(`Add the email addresses that may sign in with ${label}. Without them, nobody can.`);
    }

    if (given.access?.on) {
      const team = text(given.access.team).toLowerCase().replace(/^https?:\/\//, "").replace(/\.cloudflareaccess\.com.*$/, "");
      const aud = text(given.access.aud).toLowerCase();
      if (!/^[a-z0-9-]{1,63}$/.test(team)) throw new SiteError("Cloudflare needs your team name, such as my-team.");
      if (!/^[0-9a-f]{64}$/.test(aud)) throw new SiteError("The application's AUD tag has 64 letters and numbers.");
      next.access = { team, aud };
    } else delete next.access;

    const { on: passwordOn, value: password = "" } = given.password ?? {};
    next.passwordOff = !passwordOn;
    if (passwordOn && password) {
      if (password.length < MIN_PASSWORD) throw new SiteError(`The password needs at least ${MIN_PASSWORD} characters.`);
      const salt = randomBytes(16).toString("hex");
      next.password = { salt, hash: scryptSync(password, salt, 32).toString("hex") };
    }
    if (passwordOn && !next.password && !this.startPassword) throw new SiteError("Choose a password.");

    const session = this.passwordPerson(next);
    let start = null;
    if (next.open) {
      // From here on, only the addresses it knows are answered. This one has to be among them.
      next.hosts = [...new Set([...(this.config.hosts ?? []), request.headers.host])];
    } else {
      if (!Object.values(this.methods(next)).some(Boolean)) throw new SiteError('Switch on a way to sign in, or choose "Nobody has to sign in".');
      const still = this.valid(person, next) || this.valid(await this.detect(request), next);
      if (!still) {
        const knows = this.methods(next).password && (person.method === "password" || (person.method === "none" && password));
        if (!knows) {
          throw new SiteError(person.method === "none"
            ? "Set a password first. You can switch it off once you've signed in another way."
            : `Sign out and sign in another way first. Then you can switch off ${LABELS[person.method]} without locking yourself out.`, 409, "lockout");
        }
        start = this.startSession(request, session);
      }
    }
    if (!this.file) throw new SiteError("This copy of OSSite has no place to keep this.", 500);
    try {
      this.keep(this.file, JSON.stringify(next, null, 2) + "\n");
    } catch {
      throw new SiteError(`OSSite can't write to ${this.folder}. With Docker, run "bash install/docker.sh" again.`, 500, "read_only");
    }
    this.config = next;
    return start;
  }
}
