import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";
import { Assistant } from "./ai.js";
import { Auth, isProvider } from "./auth.js";
import { build, contentType, exportSite } from "./build.js";
import { fromBoxes, toBoxes } from "./code.js";
import { Connection } from "./connection.js";
import { SiteError } from "./errors.js";
import { githubProjects } from "./github.js";
import { publish } from "./publish.js";
import { signInPage } from "./sign-in.js";
import { MAX_ASSET } from "./store.js";
import { templates } from "./templates.js";
import { tidyHtml } from "./tidy.js";
import { Updates } from "./updates.js";

const file = (path) => readFileSync(new URL(path, import.meta.url));
const { version, repository } = JSON.parse(file("../package.json"));

/** Everything the editor loads. Nothing else on your machine can be asked for. */
const EDITOR_FILES = {
  "/editor/editor.js": "./editor/editor.js",
  "/editor/blocks.js": "./editor/blocks.js",
  "/editor/brand.js": "./editor/brand.js",
  "/editor/columns.js": "./editor/columns.js",
  "/editor/ai.js": "./editor/ai.js",
  "/editor/dropdown.js": "./editor/dropdown.js",
  "/editor/outlines.js": "./editor/outlines.js",
  "/editor/grips.js": "./editor/grips.js",
  "/editor/projects.js": "./editor/projects.js",
  "/editor/quick.js": "./editor/quick.js",
  "/editor/timeline.js": "./editor/timeline.js",
  "/editor/sections.js": "./editor/sections.js",
  "/editor/sections.css": "./editor/sections.css",
  "/editor/product.webp": "./editor/designs/product.webp",
  "/editor/developer.webp": "./editor/designs/developer.webp",
  "/editor/launch.webp": "./editor/designs/launch.webp",
  "/editor/studio.webp": "./editor/designs/studio.webp",
  "/editor/editor.css": "./editor/editor.css",
  "/editor/sans.woff2": "./fonts/sans.woff2",
  "/editor/icon.svg": "../docs/icon.svg",
  "/editor/mark.svg": "../docs/mark.svg",
  "/editor/grapes.min.js": "../vendor/grapesjs/grapes.min.js",
  "/editor/grapes.min.css": "../vendor/grapesjs/grapes.min.css",
};
/** All that someone who hasn't signed in can load. */
const SIGN_IN_FILES = {
  "/sign-in/sign-in.css": "./editor/sign-in.css",
  "/sign-in/sans.woff2": "./fonts/sans.woff2",
  "/sign-in/icon.svg": "../docs/icon.svg",
  "/sign-in/google.svg": "./third-party/google.svg",
  "/sign-in/discord.svg": "./third-party/discord.svg",
  "/sign-in/access.png": "./third-party/cloudflare-cloud.png",
};
const EDITOR_TYPES = { ".png": "image/png", ".webp": "image/webp", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/**
 * The page you're editing sits inside the editor, so it falls under this policy too: scripts
 * in your site, also in links and onclick, can't run there and reach the editor.
 */
const EDITOR_POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https:", "img-src * data: blob:", "media-src *",
  "font-src 'self' data: https:", "connect-src 'self'", "frame-src https:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");
const SIGN_IN_POLICY = "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
/** A preview does run the site's scripts, but as if it were on a website of its own. */
const PREVIEW_POLICY = "sandbox allow-scripts allow-forms allow-popups allow-modals; frame-ancestors 'none'";
const ASSET_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostname(host) {
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return "";
  }
}

async function readBody(request, max) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > max) throw new SiteError("That's too large.", 413, "too_large");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function readJson(request) {
  if (!/^application\/json\b/.test(request.headers["content-type"] ?? "")) throw new SiteError("Send this as JSON.", 415);
  const body = await readBody(request, 20e6);
  try {
    const value = JSON.parse(body);
    if (value && typeof value === "object") return value;
  } catch {}
  throw new SiteError("That isn't valid JSON.");
}

/**
 * @param {{ site: import("./store.js").Site, hosts?: string[], password?: string,
 *   data?: string, endpoints?: object, cloudflare?: { accountId?: string, token?: string, api?: string, pause?: number },
 *   install?: { docker?: boolean, folder?: string } }} options
 */
export function createApp({ site, hosts = [], password = "", data = "", endpoints = {}, cloudflare = {}, install = {} }) {
  const allowed = new Set([...LOOPBACK, ...hosts.map(hostname).filter(Boolean)]);
  // Only the editor's own page gets this token, and every call it makes has to carry it.
  const pageToken = randomBytes(32).toString("hex");
  // The preview's address is a secret too, as its files can be loaded without a sign-in.
  const previewToken = randomBytes(24).toString("hex");
  const previewBase = `/preview/${previewToken}/`;
  const connection = new Connection({ ...cloudflare, folder: data });
  const auth = new Auth({ password, folder: data, endpoints });
  const updates = new Updates({ version, repository: repository.url, folder: data, source: endpoints.updates, install });
  const assistant = new Assistant({ folder: data, addresses: endpoints.ai });
  let publishing = false;

  const digest = (value) => createHash("sha256").update(value).digest();
  const same = (a, b) => timingSafeEqual(digest(a), digest(b));

  /**
   * A website can point its own name at your machine, and would then count as the editor's own
   * page. Sign-in stops that, as its cookie only goes to the address it was made on. Without
   * sign-in, only the addresses that are known to be yours are answered.
   */
  function known(host) {
    if (auth.required()) return true;
    const { url, hosts: added = [] } = auth.config;
    return allowed.has(hostname(host)) || added.some((one) => hostname(one) === hostname(host)) || (url && new URL(url).hostname === hostname(host));
  }

  /** Another website, or a script in your own, can't use the editor through your browser. */
  function fromEditor(request) {
    const { origin, host } = request.headers;
    const place = request.headers["sec-fetch-site"];
    if (place && place !== "same-origin") return false;
    if (origin && !(URL.canParse(origin) && new URL(origin).host === host)) return false;
    return same(String(request.headers["x-ossite-page"] ?? ""), pageToken);
  }

  const summary = (person) => {
    const { pages, name, icon, colors, project } = site.info();
    return {
      name, icon, colors, project, pages, version, templates: Object.keys(templates), previewBase, folder: site.root,
      assets: site.assets(),
      saved: site.saved(),
      publishing: connection.summary(),
      ai: assistant.summary(),
      person: { method: person.method, name: person.email || person.name || "" },
    };
  };

  async function api(request, url, person, setCookie) {
    const [, , area, name, ...rest] = url.pathname.split("/").map(decodeURIComponent);
    const route = `${request.method} ${area}${name ? "/:name" : ""}${rest.length ? "/more" : ""}`;
    switch (route) {
      case "GET site": return summary(person);
      case "GET settings": return site.settings();
      case "PUT settings": return site.saveSettings(await readJson(request)), summary(person);
      case "GET pages/:name": return site.open(name);
      case "PUT pages/:name": return site.save(name, await readJson(request));
      case "POST pages": return site.addPage(await readJson(request));
      case "PATCH pages/:name": return site.updatePage(name, await readJson(request));
      case "DELETE pages/:name": return site.deletePage(name), {};
      case "GET links/:name": return { pages: site.linkedFrom(name) };
      case "POST assets/:name": return { name: site.addAsset(name, await readBody(request, MAX_ASSET)) };
      case "DELETE assets/:name": return site.deleteAsset(name), {};
      // Shows a script as text in the box where someone edits HTML, and turns it back after.
      case "POST github": return { projects: await githubProjects((await readJson(request)).name, endpoints.github) };
      case "POST saved": return { saved: site.keep(await readJson(request)) };
      case "DELETE saved/:name": return { saved: site.forget(name) };
      case "POST font": return site.addFont(), {};
      case "POST html/:name": {
        const { html } = await readJson(request);
        if (typeof html !== "string") throw new SiteError("The HTML is missing.");
        return { html: name === "text" ? tidyHtml(fromBoxes(html)) : toBoxes(html) };
      }
      case "POST ai": return assistant.connect(await readJson(request));
      case "PUT ai": return assistant.choose((await readJson(request)).model);
      case "DELETE ai": return assistant.disconnect();
      case "GET ai/:name": {
        if (name !== "models") throw new SiteError("There's nothing at this address.", 404, "not_found");
        return { models: await assistant.models() };
      }
      case "GET updates": return updates.check();
      case "POST updates": return updates.check(true);
      case "PUT updates": return updates.setAuto((await readJson(request)).auto === true);
      case "GET sign-in": return auth.settings(request);
      case "PUT sign-in": {
        setCookie(await auth.change(request, person, await readJson(request)));
        return auth.settings(request);
      }
      case "DELETE session": {
        setCookie(auth.endSession(request));
        return { to: person.method === "access" ? "/cdn-cgi/access/logout" : "/sign-in" };
      }
      case "POST cloudflare": {
        const { accounts } = await connection.connect(await readJson(request));
        return { accounts, publishing: connection.summary() };
      }
      case "DELETE cloudflare": return connection.disconnect(), { publishing: connection.summary() };
      case "POST export": return exportSite(site);
      case "POST publish": {
        const { replace } = await readJson(request);
        if (publishing) throw new SiteError("It's being published already.", 409, "busy");
        publishing = true;
        try {
          return await publish(site, { ...connection.publishOptions(), replace: replace === true });
        } finally {
          publishing = false;
        }
      }
      default: throw new SiteError("There's nothing at this address.", 404, "not_found");
    }
  }

  /**
   * Passes on what the AI writes while it's writing, one piece on each line. An empty line now and
   * then keeps the connection open, since Cloudflare for one ends those that are quiet for long.
   */
  async function buildWithAi(request, response) {
    const given = await readJson(request);
    const stopped = new AbortController();
    response.on("close", () => stopped.abort());
    const pieces = assistant.build({ ...given, name: site.info().name, pages: site.info().pages, images: site.assets().filter((one) => /\.(?:png|jpe?g|gif|webp|avif|svg)$/.test(one)).map((one) => `assets/${one}`) }, stopped.signal);
    // What's wrong before it starts, such as a refused key, is an ordinary answer.
    let quiet;
    const write = (line) => response.write(`${line}\n`);
    const start = () => {
      response.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-accel-buffering": "no" });
      quiet = setInterval(write, 10_000, "");
    };
    try {
      const waiting = setTimeout(start, 5000);
      let first;
      try {
        first = await pieces.next();
      } finally {
        clearTimeout(waiting);
      }
      if (!response.headersSent) start();
      if (!first.done) write(JSON.stringify({ t: first.value }));
      for await (const t of pieces) write(JSON.stringify({ t }));
      response.end(`${JSON.stringify({ end: true })}\n`);
    } catch (error) {
      if (stopped.signal.aborted) return;
      if (!response.headersSent) throw error;
      if (!(error instanceof SiteError)) console.error(error);
      response.end(`${JSON.stringify({ error: error instanceof SiteError ? error.message : "The connection to the AI broke off, so it isn't finished. Try again." })}\n`);
    } finally {
      clearInterval(quiet);
    }
  }

  async function handle(request, response) {
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", ...headers });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    const plain = (status, message, headers) => send(status, `${message}\n`, { "content-type": "text/plain; charset=utf-8", ...headers });
    const json = (status, value, headers) => send(status, JSON.stringify(value), { "content-type": "application/json", ...headers });
    const move = (to, cookies = []) => send(303, "", { location: to, ...(cookies.length && { "set-cookie": cookies }) });

    if (!known(request.headers.host ?? "")) {
      return plain(403, "OSSite doesn't answer to this address. Add it to OSSITE_HOSTS if it's yours, or switch on sign-in.");
    }
    let url;
    let path;
    try {
      url = new URL(request.url, "http://localhost");
      path = decodeURIComponent(url.pathname);
    } catch {
      return plain(400, "That isn't a valid address.");
    }
    const reading = request.method === "GET" || request.method === "HEAD";

    if (reading && path.startsWith(previewBase)) {
      const wanted = path.slice(previewBase.length) || "index.html";
      const { files } = build(site);
      const content = files.get(wanted) ?? files.get(`${wanted}.html`);
      if (!content) return plain(404, "This page isn't in your site.");
      const name = files.has(wanted) ? wanted : `${wanted}.html`;
      // The sandbox gives a preview no origin, so its fonts and modules need this to load.
      return send(200, content(), { "content-type": contentType(name), "content-security-policy": PREVIEW_POLICY, "access-control-allow-origin": "*" });
    }

    if (reading && Object.hasOwn(SIGN_IN_FILES, path)) return send(200, file(SIGN_IN_FILES[path]), { "content-type": EDITOR_TYPES[extname(path)] });
    const person = await auth.who(request);
    if (path === "/sign-in") {
      if (person) return move("/");
      const page = (status, problem) => send(status, signInPage({ name: site.info().name, methods: auth.methods(), url: auth.config.url, problem }), { "content-type": "text/html; charset=utf-8", "content-security-policy": SIGN_IN_POLICY });
      if (reading) return page(200, url.searchParams.get("problem"));
      if (request.method !== "POST") return plain(405, "This address can only be opened.");
      const place = request.headers["sec-fetch-site"];
      if (place && place !== "same-origin") return plain(403, "Open the sign-in page itself.");
      const given = new URLSearchParams((await readBody(request, 10_000)).toString()).get("password") ?? "";
      if (!auth.mayTry(request)) return page(429, "too_many");
      if (!auth.passwordIs(given)) return page(401, "password");
      return move("/", [auth.startSession(request, auth.passwordPerson())]);
    }
    const [, provider, back] = /^\/sign-in\/(\w+)(\/callback)?$/.exec(path) ?? [];
    if (reading && isProvider(provider)) {
      if (back) {
        const { to, cookies } = await auth.finish(request, provider, url.searchParams);
        return move(to, cookies);
      }
      const { to, cookie } = auth.begin(request, provider);
      return move(to, cookie ? [cookie] : []);
    }

    if (!person) {
      if (path === "/") return move("/sign-in");
      return path.startsWith("/api/") ? json(401, { error: "You're signed out.", code: "signed_out" }) : plain(401, "Sign in to open OSSite.");
    }

    if (path.startsWith("/api/")) {
      if (!fromEditor(request)) return json(403, { error: "Open OSSite again in a normal browser tab.", code: "not_the_editor" });
      if (path === "/api/ai/build" && request.method === "POST") return buildWithAi(request, response);
      const cookies = [];
      const answer = await api(request, url, person, (cookie) => cookie && cookies.push(cookie));
      return json(200, answer ?? {}, cookies.length && { "set-cookie": cookies });
    }
    if (!reading) return plain(405, "This address can only be opened.");
    if (path === "/") {
      const dest = request.headers["sec-fetch-dest"];
      if (dest && dest !== "document") return plain(403, "Open OSSite in a browser tab.");
      const html = file("./editor/index.html").toString().replace("__TOKEN__", pageToken);
      return send(200, html, { "content-type": "text/html; charset=utf-8", "content-security-policy": EDITOR_POLICY });
    }
    if (Object.hasOwn(EDITOR_FILES, path)) return send(200, file(EDITOR_FILES[path]), { "content-type": EDITOR_TYPES[extname(path)] });
    if (path === "/custom.css") return send(200, site.readOptional("custom.css"), { "content-type": "text/css; charset=utf-8" });
    if (path.startsWith("/assets/")) {
      const name = path.slice("/assets/".length);
      return send(200, readFileSync(site.assetPath(name)), { "content-type": contentType(name), "content-security-policy": ASSET_POLICY });
    }
    return plain(404, "There's nothing at this address.");
  }

  return createServer((request, response) => {
    handle(request, response).catch((error) => {
      const known = error instanceof SiteError;
      if (!known) console.error(error);
      if (response.headersSent) return response.destroy();
      response.writeHead(known ? error.status : 500, { "content-type": "application/json", "x-content-type-options": "nosniff", "cache-control": "no-store" });
      response.end(JSON.stringify({ error: known ? error.message : "Something went wrong. The terminal that runs OSSite says more.", code: known ? error.code : "internal" }));
    });
  });
}
