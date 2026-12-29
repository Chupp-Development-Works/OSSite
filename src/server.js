import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname } from "node:path";
import { Auth, isProvider } from "./auth.js";
import { build, contentType, exportSite } from "./build.js";
import { fromBoxes, toBoxes } from "./code.js";
import { Connection } from "./connection.js";
import { SiteError } from "./errors.js";
import { githubProjects } from "./github.js";
import { goBack, publish, versions } from "./publish.js";
import { invitePage, signInPage } from "./sign-in.js";
import { MAX_ASSET } from "./store.js";
import { templates } from "./templates.js";
import { tidyHtml } from "./tidy.js";
import { Updates } from "./updates.js";

const file = (path) => readFileSync(new URL(path, import.meta.url));
const { version, repository } = JSON.parse(file("../package.json"));

/** Everything the editor loads. Nothing else on your machine can be asked for. */
const EDITOR_FILES = {
  "/editor/editor.js": "./editor/editor.js",
  "/editor/account.js": "./editor/account.js",
  "/editor/clipboard.js": "./editor/clipboard.js",
  "/editor/common.js": "./editor/common.js",
  "/editor/home.js": "./editor/home.js",
  "/editor/home.css": "./editor/home.css",
  "/editor/blocks.js": "./editor/blocks.js",
  "/editor/brand.js": "./editor/brand.js",
  "/editor/columns.js": "./editor/columns.js",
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
  "font-src 'self' data: https:", "connect-src 'self'", "frame-src 'self' https:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");
const SIGN_IN_POLICY = "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
/** A preview does run the site's scripts, but as if it were on a website of its own. */
const PREVIEW_POLICY = "sandbox allow-scripts allow-forms allow-popups allow-modals; frame-ancestors 'none'";
/**
 * The small picture of a site in the list. It has the editor's own origin, so that its files load
 * behind Cloudflare Access too. That's safe because no script runs in it.
 */
const LOOK_POLICY = "sandbox allow-same-origin; script-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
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
 * @param {{ sites: import("./sites.js").Sites, hosts?: string[], password?: string,
 *   data?: string, endpoints?: object, cloudflare?: { accountId?: string, token?: string, api?: string, pause?: number },
 *   install?: { docker?: boolean, folder?: string } }} options
 */
export function createApp({ sites, hosts = [], password = "", data = "", endpoints = {}, cloudflare = {}, install = {} }) {
  const allowed = new Set([...LOOPBACK, ...hosts.map(hostname).filter(Boolean)]);
  // Only the editor's own page gets this token, and every call it makes has to carry it.
  const pageToken = randomBytes(32).toString("hex");
  // The preview's address is a secret too, as its files can be loaded without a sign-in.
  const previewToken = randomBytes(24).toString("hex");
  const previews = `/preview/${previewToken}/`;
  const connection = new Connection({ ...cloudflare, folder: data });
  const auth = new Auth({ password, folder: data, endpoints });
  const updates = new Updates({ version, repository: repository.url, folder: data, source: endpoints.updates, install });
  const publishing = new Set();
  /** Two changes to a website at the same moment could end up in any order. */
  async function oneAtATime(id, task) {
    if (publishing.has(id)) throw new SiteError("It's being published already.", 409, "busy");
    publishing.add(id);
    try {
      return await task();
    } finally {
      publishing.delete(id);
    }
  }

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

  const home = () => ({ sites: sites.list(), deleted: sites.deleted(), brands: sites.brands(), version });

  const summary = (id, site) => {
    const { pages, name, icon, colors, project, themes } = site.info();
    return {
      id, themes, name, icon, colors, project, pages, version, templates: Object.keys(templates), previewBase: `${previews}${id}/`, folder: site.root,
      assets: site.assets(),
      saved: site.saved(),
      publishing: connection.summary(),
    };
  };

  /** What someone can do with one site. */
  async function siteApi(request, id, [area, name, ...rest]) {
    const site = sites.get(id);
    const route = `${request.method} ${area}${name ? "/:name" : ""}${rest.length ? "/more" : ""}`;
    switch (route) {
      case "GET site": return summary(id, site);
      case "GET settings": return site.settings();
      case "PUT settings": {
        const given = await readJson(request);
        if (given.project && given.project !== site.info().project) {
          const other = sites.list().find((one) => one.id !== id && one.project === given.project);
          if (other) throw new SiteError(`${other.name} already uses that address. Choose another one.`, 409, "project_taken");
        }
        site.saveSettings(given);
        return summary(id, site);
      }
      case "GET pages/:name": return site.open(name);
      case "PUT pages/:name": return site.save(name, await readJson(request));
      case "POST pages": return site.addPage(await readJson(request));
      case "PATCH pages/:name": return site.updatePage(name, await readJson(request));
      case "DELETE pages/:name": return site.deletePage(name), {};
      case "GET links/:name": return { pages: site.linkedFrom(name) };
      case "POST assets/:name": return { name: site.addAsset(name, await readBody(request, MAX_ASSET)) };
      case "GET assets": return { files: site.assetList() };
      case "PATCH assets/:name": {
        const { name: next, to } = await readJson(request);
        if (typeof to === "string") return site.replaceAsset(name, to), { name: to };
        return { name: site.renameAsset(name, next) };
      }
      case "DELETE assets/:name": return site.deleteAsset(name), {};
      case "POST saved": return { saved: site.keep(await readJson(request)) };
      case "DELETE saved/:name": return { saved: site.forget(name) };
      case "POST font": return site.addFont(), {};
      case "GET brands": return { brands: sites.brands() };
      case "POST brands": return { id: sites.keepBrand(site, await readJson(request)), brands: sites.brands() };
      case "POST brands/:name": return sites.bringBrand(site, name);
      case "POST export": return exportSite(site);
      case "POST publish": {
        const { replace, offline } = await readJson(request);
        return oneAtATime(id, () => publish(site, { ...connection.publishOptions(), replace: replace === true, offline: offline === true }));
      }
      case "GET versions": return versions(site, connection.publishOptions());
      case "POST versions": {
        const { id: version } = await readJson(request);
        return oneAtATime(id, () => goBack(site, { ...connection.publishOptions(), id: version }));
      }
      default: throw new SiteError("There's nothing at this address.", 404, "not_found");
    }
  }

  async function api(request, url, person, setCookie) {
    const [, , area, name, ...rest] = url.pathname.split("/").map(decodeURIComponent);
    // Someone who only edits sites can't let others in, or change where the websites go.
    if (["sign-in", "people", "invites", "cloudflare"].includes(area) && !auth.manages(person)) {
      throw new SiteError(area === "cloudflare" ? "Ask someone who manages this OSSite to connect or disconnect Cloudflare." : "Only people who manage this OSSite can do that.", 403, "not_yours");
    }
    if (area === "sites" && rest.length) return siteApi(request, name, rest);
    const route = `${request.method} ${area}${name ? "/:name" : ""}${rest.length ? "/more" : ""}`;
    switch (route) {
      case "GET home": return home();
      case "GET me": return { version, manages: auth.manages(person), person: { method: person.method, name: person.email || person.name || "" } };
      case "POST sites": return { id: sites.create(await readJson(request)) };
      case "PATCH sites/:name": return sites.change(name, await readJson(request)), home();
      case "DELETE sites/:name": {
        if (publishing.has(name)) throw new SiteError("It's being published right now. Try again in a moment.", 409, "busy");
        return sites.delete(name), home();
      }
      case "POST copies/:name": return { id: sites.copy(name), ...home() };
      case "POST deleted/:name": return { id: sites.putBack(name), ...home() };
      case "DELETE deleted/:name": return sites.deleteForGood(name), home();
      case "DELETE brands/:name": return sites.deleteBrand(name), home();
      case "POST github": return { projects: await githubProjects((await readJson(request)).name, endpoints.github) };
      // Shows a script as text in the box where someone edits HTML, and turns it back after.
      case "POST html/:name": {
        const { html } = await readJson(request);
        if (typeof html !== "string") throw new SiteError("The HTML is missing.");
        return { html: name === "text" ? tidyHtml(fromBoxes(html)) : toBoxes(html) };
      }
      case "GET updates": return updates.check();
      case "POST updates": return updates.check(true);
      case "PUT updates": return updates.setAuto((await readJson(request)).auto === true);
      case "GET sign-in": return auth.settings(request);
      case "PUT sign-in": {
        setCookie(await auth.change(request, person, await readJson(request)));
        return auth.settings(request);
      }
      case "GET people": return auth.people(person);
      case "POST people": {
        const email = auth.addPerson(await readJson(request));
        return { invite: auth.invites() ? auth.invite(email) : "", email, ...auth.people(person) };
      }
      case "PATCH people/:name": return auth.setManages(person, name, (await readJson(request)).manages), auth.people(person);
      case "DELETE people/:name": return auth.removePerson(person, name), auth.people(person);
      case "POST invites/:name": return { invite: auth.invite(name), email: name, ...auth.people(person) };
      case "DELETE session": {
        setCookie(auth.endSession(request));
        return { to: person.method === "access" ? "/cdn-cgi/access/logout" : "/sign-in" };
      }
      case "POST cloudflare": {
        const { accounts } = await connection.connect(await readJson(request));
        return { accounts, publishing: connection.summary() };
      }
      case "DELETE cloudflare": return connection.disconnect(), { publishing: connection.summary() };
      default: throw new SiteError("There's nothing at this address.", 404, "not_found");
    }
  }

  /** One of the files of the finished site. */
  function finished(site, wanted) {
    const { files } = build(site);
    const name = files.has(wanted) ? wanted : `${wanted}.html`;
    return { name, content: files.get(name) };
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

    if (reading && path.startsWith(previews)) {
      const [id, ...rest] = path.slice(previews.length).split("/");
      const { name, content } = finished(sites.get(id), rest.join("/") || "index.html");
      if (!content) return plain(404, "This page isn't in your site.");
      // The sandbox gives a preview no origin, so its fonts and modules need this to load.
      return send(200, content(), { "content-type": contentType(name), "content-security-policy": PREVIEW_POLICY, "access-control-allow-origin": "*" });
    }

    if (reading && Object.hasOwn(SIGN_IN_FILES, path)) return send(200, file(SIGN_IN_FILES[path]), { "content-type": EDITOR_TYPES[extname(path)] });
    const person = await auth.who(request);
    if (path === "/sign-in") {
      if (person) return move("/");
      const page = (status, problem, email) => send(status, signInPage({ methods: auth.methods(), people: auth.config.people.some((one) => one.password), url: auth.config.url, problem, email }), { "content-type": "text/html; charset=utf-8", "content-security-policy": SIGN_IN_POLICY });
      if (reading) return page(200, url.searchParams.get("problem"));
      if (request.method !== "POST") return plain(405, "This address can only be opened.");
      const place = request.headers["sec-fetch-site"];
      if (place && place !== "same-origin") return plain(403, "Open the sign-in page itself.");
      const given = new URLSearchParams((await readBody(request, 10_000)).toString());
      const email = (given.get("email") ?? "").trim();
      if (!auth.mayTry(request)) return page(429, "too_many", email);
      const found = auth.withPassword(email, given.get("password") ?? "");
      if (!found) return page(401, email ? "password" : "main_password", email);
      return move("/", [auth.startSession(request, found)]);
    }
    const [, invite] = /^\/invite\/([0-9a-f]{64})$/.exec(path) ?? [];
    if (invite) {
      const page = (status, problem) => {
        const invited = auth.invited(invite);
        return send(invited ? status : 404, invitePage({ person: invited, methods: auth.methods(), password: !auth.config.passwordOff, problem }), { "content-type": "text/html; charset=utf-8", "content-security-policy": SIGN_IN_POLICY });
      };
      if (reading) return page(200);
      if (request.method !== "POST") return plain(405, "This address can only be opened.");
      const place = request.headers["sec-fetch-site"];
      if (place && place !== "same-origin") return plain(403, "Open the invitation itself.");
      const given = new URLSearchParams((await readBody(request, 10_000)).toString());
      if (given.get("password") !== given.get("again")) return page(400, "not_same");
      let invited;
      try {
        invited = auth.accept(invite, given.get("password"));
      } catch (error) {
        if (error.code === "short") return page(400, "short");
        throw error;
      }
      return invited ? move("/", [auth.startSession(request, invited)]) : page(404);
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
      if (path === "/" || /^\/sites\/[^/]*\/?$/.test(path)) return move("/sign-in");
      return path.startsWith("/api/") ? json(401, { error: "You're signed out.", code: "signed_out" }) : plain(401, "Sign in to open OSSite.");
    }

    if (path.startsWith("/api/")) {
      if (!fromEditor(request)) return json(403, { error: "Open OSSite again in a normal browser tab.", code: "not_the_editor" });
      const cookies = [];
      const answer = await api(request, url, person, (cookie) => cookie && cookies.push(cookie));
      return json(200, answer ?? {}, cookies.length && { "set-cookie": cookies });
    }
    if (!reading) return plain(405, "This address can only be opened.");
    const page = (name) => {
      const dest = request.headers["sec-fetch-dest"];
      if (dest && dest !== "document") return plain(403, "Open OSSite in a browser tab.");
      const html = file(name).toString().replace("__TOKEN__", pageToken).replace(/<!-- (account-\w+) -->/g, (_, part) => file(`./editor/${part}.html`).toString());
      return send(200, html, { "content-type": "text/html; charset=utf-8", "content-security-policy": EDITOR_POLICY });
    };
    if (path === "/") return page("./editor/home.html");
    if (Object.hasOwn(EDITOR_FILES, path)) return send(200, file(EDITOR_FILES[path]), { "content-type": EDITOR_TYPES[extname(path)] });
    const asset = (from, name) => send(200, readFileSync(from), { "content-type": contentType(name), "content-security-policy": ASSET_POLICY });

    const [, area, id, inside, ...rest] = path.split("/");
    if (area === "brands" && inside && !rest.length) return asset(sites.brandFile(id, inside), inside);
    if (area === "sites" && id) {
      if (!sites.folders().has(id)) return inside ? plain(404, "That site isn't here any more.") : move("/");
      if (inside === undefined) return move(`/sites/${id}/${url.search}`);
      const site = sites.get(id);
      if (inside === "") return page("./editor/index.html");
      if (inside === "custom.css" && !rest.length) return send(200, site.readOptional("custom.css"), { "content-type": "text/css; charset=utf-8" });
      if (inside === "assets") return asset(site.assetPath(rest.join("/")), rest.join("/"));
      if (inside === "look") {
        const { name, content } = finished(site, rest.join("/") || "index.html");
        if (!content) return plain(404, "This page isn't in your site.");
        return send(200, content(), { "content-type": contentType(name), "content-security-policy": LOOK_POLICY });
      }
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
