import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";
import { build, contentType, exportSite } from "./build.js";
import { SiteError } from "./errors.js";
import { publish } from "./publish.js";
import { MAX_ASSET } from "./store.js";

const file = (path) => readFileSync(new URL(path, import.meta.url));
const { version } = JSON.parse(file("../package.json"));

/** Everything the editor loads. Nothing else on your machine can be asked for. */
const EDITOR_FILES = {
  "/editor/editor.js": "./editor/editor.js",
  "/editor/blocks.js": "./editor/blocks.js",
  "/editor/editor.css": "./editor/editor.css",
  "/editor/sans.woff2": "./fonts/sans.woff2",
  "/editor/icon.svg": "../docs/icon.svg",
  "/editor/mark.svg": "../docs/mark.svg",
  "/editor/grapes.min.js": "../vendor/grapesjs/grapes.min.js",
  "/editor/grapes.min.css": "../vendor/grapesjs/grapes.min.css",
};
const EDITOR_TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/**
 * The page you're editing sits inside the editor, so it falls under this policy too: scripts
 * in your site, also in links and onclick, can't run there and reach the editor.
 */
const EDITOR_POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https:", "img-src * data: blob:", "media-src *",
  "font-src 'self' data: https:", "connect-src 'self'", "frame-src https:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");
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
 *   cloudflare?: { accountId?: string, token?: string, api?: string, pause?: number } }} options
 */
export function createApp({ site, hosts = [], password = "", cloudflare = {} }) {
  const allowed = new Set([...LOOPBACK, ...hosts.map(hostname).filter(Boolean)]);
  // Only the editor's own page gets this token, and every call it makes has to carry it.
  const pageToken = randomBytes(32).toString("hex");
  // The preview's address is a secret too, as its files can be loaded without a sign-in.
  const previewToken = randomBytes(24).toString("hex");
  const previewBase = `/preview/${previewToken}/`;
  let publishing = false;

  const digest = (value) => createHash("sha256").update(value).digest();
  const same = (a, b) => timingSafeEqual(digest(a), digest(b));

  function signedIn(request) {
    if (!password) return true;
    const [, encoded] = /^Basic (\S+)$/i.exec(request.headers.authorization ?? "") ?? [];
    if (!encoded) return false;
    const given = Buffer.from(encoded, "base64").toString();
    return same(given.slice(given.indexOf(":") + 1), password);
  }

  /** Another website, or a script in your own, can't use the editor through your browser. */
  function fromEditor(request) {
    const { origin, host } = request.headers;
    const place = request.headers["sec-fetch-site"];
    if (place && place !== "same-origin") return false;
    if (origin && !(URL.canParse(origin) && new URL(origin).host === host)) return false;
    return same(String(request.headers["x-ossite-page"] ?? ""), pageToken);
  }

  const summary = () => {
    const { pages, name, project } = site.info();
    return {
      name, project, pages, version, previewBase, folder: site.root,
      assets: site.assets(),
      publishing: { ready: Boolean(cloudflare.accountId && cloudflare.token) },
    };
  };

  async function api(request, url) {
    const [, , area, name, ...rest] = url.pathname.split("/").map(decodeURIComponent);
    const route = `${request.method} ${area}${name ? "/:name" : ""}${rest.length ? "/more" : ""}`;
    switch (route) {
      case "GET site": return summary();
      case "GET settings": return site.settings();
      case "PUT settings": return site.saveSettings(await readJson(request)), summary();
      case "GET pages/:name": return site.open(name);
      case "PUT pages/:name": return site.save(name, await readJson(request));
      case "POST pages": return site.addPage(await readJson(request));
      case "PATCH pages/:name": return site.updatePage(name, await readJson(request));
      case "DELETE pages/:name": return site.deletePage(name), {};
      case "GET links/:name": return { pages: site.linkedFrom(name) };
      case "POST assets/:name": return { name: site.addAsset(name, await readBody(request, MAX_ASSET)) };
      case "DELETE assets/:name": return site.deleteAsset(name), {};
      case "POST export": return exportSite(site);
      case "POST publish": {
        const { replace } = await readJson(request);
        if (publishing) throw new SiteError("It's being published already.", 409, "busy");
        publishing = true;
        try {
          return await publish(site, { ...cloudflare, replace: replace === true });
        } finally {
          publishing = false;
        }
      }
      default: throw new SiteError("There's nothing at this address.", 404, "not_found");
    }
  }

  async function handle(request, response) {
    const send = (status, body, headers = {}) => {
      response.writeHead(status, { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store", ...headers });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    const plain = (status, message, headers) => send(status, `${message}\n`, { "content-type": "text/plain; charset=utf-8", ...headers });
    const json = (status, value) => send(status, JSON.stringify(value), { "content-type": "application/json" });

    // A website can point its own name at your machine. This check is what stops that.
    if (!allowed.has(hostname(request.headers.host ?? ""))) {
      return plain(403, "OSSite doesn't answer to this address. Add it to OSSITE_HOSTS if it's yours.");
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

    if (!signedIn(request)) {
      if (request.headers.authorization) await new Promise((done) => setTimeout(done, 1000));
      return plain(401, "Sign in to open OSSite.", { "www-authenticate": 'Basic realm="OSSite", charset="UTF-8"' });
    }

    if (path.startsWith("/api/")) {
      if (!fromEditor(request)) return json(403, { error: "Open OSSite again in a normal browser tab.", code: "not_the_editor" });
      return json(200, (await api(request, url)) ?? {});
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
