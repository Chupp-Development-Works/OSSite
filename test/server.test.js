import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createServer } from "node:http";
import { assetKey } from "../src/publish.js";
import { createApp } from "../src/server.js";
import { Site } from "../src/store.js";

const listen = (server) => new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));

async function start(t, options = {}) {
  const folder = mkdtempSync(join(tmpdir(), "ossite-"));
  const site = new Site(folder);
  const app = createApp({ site, ...options });
  const port = await listen(app);
  t.after(() => {
    app.close();
    app.closeAllConnections();
    rmSync(folder, { recursive: true, force: true });
  });
  // fetch() doesn't let a test choose the Host header, and it tidies up addresses.
  const ask = (path, { method = "GET", headers = {}, body } = {}) =>
    new Promise((done, failed) => {
      const request = httpRequest({ port, host: "127.0.0.1", path, method, headers: { host: `localhost:${port}`, ...headers } }, async (response) => {
        const parts = [];
        for await (const part of response) parts.push(part);
        const text = Buffer.concat(parts).toString();
        done({ status: response.statusCode, headers: response.headers, text, json: () => JSON.parse(text) });
      });
      request.on("error", failed);
      request.end(typeof body === "string" || Buffer.isBuffer(body) ? body : body && JSON.stringify(body));
    });
  const auth = options.password ? { authorization: `Basic ${Buffer.from(`me:${options.password}`).toString("base64")}` } : {};
  const token = /ossite-page" content="([0-9a-f]{64})"/.exec((await ask("/", { headers: auth })).text)[1];
  const api = (method, path, body) => ask(`/api/${path}`, { method, body, headers: { "x-ossite-page": token, "content-type": "application/json", ...auth } });
  return { folder, site, port, ask, api, token };
}

test("the editor can list, add, rename and delete pages", async (t) => {
  const { api } = await start(t);
  assert.equal((await api("POST", "pages", { title: "Contact", slug: "contact", menu: true })).status, 200);
  assert.equal((await api("PATCH", "pages/contact", { title: "Find us", description: "", slug: "find-us" })).json().slug, "find-us");
  assert.deepEqual((await api("GET", "site")).json().pages.map((page) => page.slug), ["index", "about", "find-us"]);
  assert.match((await api("GET", "pages/index")).json().header, /find-us\.html/);
  assert.equal((await api("DELETE", "pages/find-us")).status, 200);
  assert.equal((await api("GET", "pages/find-us")).status, 404);
});

test("other websites can't use the editor", async (t) => {
  const { ask, token, port } = await start(t);
  const json = { "content-type": "application/json", "x-ossite-page": token };
  assert.equal((await ask("/api/site")).status, 403, "no token");
  assert.equal((await ask("/api/site", { headers: { "x-ossite-page": "0".repeat(64) } })).status, 403, "wrong token");
  assert.equal((await ask("/api/site", { headers: json })).status, 200);
  assert.equal((await ask("/api/site", { headers: { ...json, origin: `http://localhost:${port}` } })).status, 200);
  for (const origin of ["https://example.com", "null", `http://localhost:${port + 1}`]) assert.equal((await ask("/api/site", { headers: { ...json, origin } })).status, 403, origin);
  for (const place of ["cross-site", "same-site", "none"]) assert.equal((await ask("/api/site", { headers: { ...json, "sec-fetch-site": place } })).status, 403, place);
  assert.equal((await ask("/", { headers: { "sec-fetch-dest": "iframe" } })).status, 403);
});

test("a website's name that points at this machine is refused", async (t) => {
  const { ask, token } = await start(t);
  for (const host of ["evil.example", "localhost.evil.example", "127.0.0.1.evil.example", "192.168.1.20:4400", " ", "@localhost:x"]) {
    for (const path of ["/", "/api/site", "/editor/editor.js"]) {
      const answer = await ask(path, { headers: { host, "x-ossite-page": token } });
      assert.ok(answer.status === 403 || answer.status === 400, `${host} ${path} gave ${answer.status}`);
      assert.doesNotMatch(answer.text, new RegExp(token));
    }
  }
});

test("with a password, only a preview's secret address opens without it", async (t) => {
  const { ask, api, token } = await start(t, { hosts: ["edit.example.com"], password: "correct horse battery" });
  assert.equal((await ask("/")).status, 401);
  assert.equal((await ask("/api/site", { headers: { "x-ossite-page": token } })).status, 401);
  assert.equal((await ask("/", { headers: { authorization: `Basic ${btoa("me:wrong")}` } })).status, 401);
  const { previewBase } = (await api("GET", "site")).json();
  assert.equal((await ask(`${previewBase}about.html`, { headers: { host: "edit.example.com" } })).status, 200);
  assert.equal((await ask("/preview/guess/about.html")).status, 401);
});

test("paths can't reach files outside the site", async (t) => {
  const { ask, api } = await start(t);
  const { previewBase } = (await api("GET", "site")).json();
  for (const path of ["/assets/../site.json", "/assets/..%2fsite.json", "/assets/..%5csite.json", "/editor/../../package.json", "/assets/%00.png", "/assets/%", `${previewBase}../../site.json`, `${previewBase}..%2fsite.json`, "/site.json", "/.env"]) {
    const answer = await ask(path);
    assert.ok([400, 404].includes(answer.status), `${path} gave ${answer.status}`);
  }
  assert.equal((await api("GET", "pages/..%2f..%2fsite")).status, 404);
  assert.equal((await api("POST", "assets/..%2F..%2Fx.html", "x")).status, 400);
});

test("a preview and an uploaded file are closed off from the editor", async (t) => {
  const { ask, api } = await start(t);
  const { previewBase } = (await api("GET", "site")).json();
  const preview = await ask(previewBase);
  assert.match(preview.text, /Say what you do here/);
  assert.match(preview.headers["content-security-policy"], /^sandbox (?!.*allow-same-origin)/);
  await api("POST", "assets/a.svg", "<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>");
  const svg = await ask("/assets/a.svg");
  assert.equal(svg.headers["content-type"], "image/svg+xml");
  assert.match(svg.headers["content-security-policy"], /default-src 'none'.*sandbox/);
  assert.match((await ask("/")).headers["content-security-policy"], /script-src 'self';/);
});

test("bad requests get an answer, not a crash", async (t) => {
  const { api } = await start(t);
  assert.equal((await api("PUT", "pages/index", "{")).status, 400);
  assert.equal((await api("PUT", "pages/index", {})).status, 400);
  assert.equal((await api("POST", "pages", {})).status, 400);
  assert.equal((await api("GET", "nothing")).status, 404);
  assert.equal((await api("GET", "site")).status, 200);
});

// Cloudflare

const accountId = "0123456789abcdef0123456789abcdef";
const token = "secret-token-value";

/** Answers like Cloudflare's API, as far as its documentation describes it. */
async function cloudflare(t, { projects = {}, fail = {} } = {}) {
  const calls = [];
  const stored = new Map();
  const server = createServer(async (request, response) => {
    const parts = [];
    for await (const part of request) parts.push(part);
    const body = Buffer.concat(parts);
    const call = `${request.method} ${request.url.replace(accountId, "ACCOUNT")}`;
    calls.push(call);
    const answer = (status, result, errors = []) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify({ success: status < 400, result, errors, messages: [] }));
    };
    if (fail[call]?.length) return answer(fail[call].shift(), null, [{ code: 1, message: "Try later" }]);
    const upload = request.url.startsWith("/pages/assets/");
    if (request.headers.authorization !== `Bearer ${upload ? "short-lived" : token}`) return answer(403, null, [{ code: 10000, message: "Authentication error" }]);
    const [, name, more] = /^\/accounts\/\w+\/pages\/projects(?:\/([\w-]+)(?:\/([\w-]+))?)?$/.exec(request.url) ?? [];
    if (request.url.endsWith("check-missing")) return answer(200, JSON.parse(body).hashes.filter((hash) => !stored.has(hash)));
    if (request.url.endsWith("assets/upload")) return JSON.parse(body).forEach((file) => stored.set(file.key, file)), answer(200, null);
    if (request.url.endsWith("upsert-hashes")) return answer(200, null);
    if (request.method === "POST" && !name) {
      const made = JSON.parse(body);
      return answer(200, (projects[made.name] = { ...made, subdomain: `${made.name}.pages.dev`, domains: [`${made.name}.pages.dev`] }));
    }
    if (!projects[name]) return answer(404, null, [{ code: 8000007, message: "Project not found" }]);
    if (more === "upload-token") return answer(200, { jwt: "short-lived" });
    if (more === "deployments") {
      const form = await new Response(body, { headers: { "content-type": request.headers["content-type"] } }).formData();
      projects[name].manifest = JSON.parse(form.get("manifest"));
      projects[name].branch = form.get("branch");
      return answer(200, { id: "1", url: `https://1.${name}.pages.dev` });
    }
    answer(200, projects[name]);
  });
  const port = await listen(server);
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return { calls, stored, projects, options: { cloudflare: { accountId, token, api: `http://127.0.0.1:${port}`, pause: 1 } } };
}

const named = async (app, project = "my-site") => app.api("PUT", "settings", { ...app.site.settings(), project });
const publish = (app, replace = false) => app.api("POST", "publish", { replace });

test("publishing makes the project and sends every file", async (t) => {
  const cf = await cloudflare(t);
  const app = await start(t, cf.options);
  assert.equal((await publish(app)).json().code, "no_project");
  await named(app);
  const answer = await publish(app);
  assert.deepEqual(answer.json(), { url: "https://my-site.pages.dev", files: 4, broken: [] });
  const { manifest, branch } = cf.projects["my-site"];
  assert.equal(branch, "main");
  assert.deepEqual(Object.keys(manifest).sort(), ["/404.html", "/about.html", "/index.html", "/styles.css"]);
  const file = cf.stored.get(manifest["/about.html"]);
  assert.equal(file.metadata.contentType, "text/html; charset=utf-8");
  assert.match(Buffer.from(file.value, "base64").toString(), /<h1>About<\/h1>/);
  assert.equal(manifest["/about.html"], assetKey("about.html", Buffer.from(file.value, "base64")));

  cf.calls.length = 0;
  assert.equal((await publish(app)).status, 200, "a second time needs no question");
  assert.ok(!cf.calls.includes("POST /pages/assets/upload"), "and sends nothing that's there already");
});

test("the token never reaches the browser or the site's folder", async (t) => {
  const cf = await cloudflare(t);
  const app = await start(t, cf.options);
  await named(app);
  const seen = [await publish(app), await app.api("GET", "site"), await app.api("GET", "settings"), await app.ask("/")].map((answer) => answer.text).join();
  const files = readdirSync(app.folder, { recursive: true, withFileTypes: true }).filter((file) => file.isFile()).map((file) => readFileSync(join(file.parentPath, file.name), "utf8")).join();
  for (const secret of [token, accountId, "short-lived"]) assert.ok(!seen.includes(secret) && !files.includes(secret));
});

test("a website that's there already is only replaced when you say so", async (t) => {
  const old = { name: "my-site", production_branch: "live", subdomain: "my-site.pages.dev", domains: ["my-site.pages.dev", "example.com"] };
  const cf = await cloudflare(t, { projects: { "my-site": old } });
  const app = await start(t, cf.options);
  await named(app);
  assert.equal((await publish(app)).json().code, "project_exists");
  assert.deepEqual(cf.calls, ["GET /accounts/ACCOUNT/pages/projects/my-site"]);
  assert.equal((await publish(app, true)).json().url, "https://example.com");
  assert.equal(old.branch, "live");
});

test("problems at Cloudflare are explained", async (t) => {
  const upload = "POST /pages/assets/upload";
  const cf = await cloudflare(t, { projects: { "from-git": { name: "from-git", source: { type: "github" } } }, fail: { [upload]: [503, 429] } });
  const app = await start(t, cf.options);
  await named(app);
  assert.equal((await publish(app)).status, 200, "passing trouble is tried again");
  assert.equal(cf.calls.filter((call) => call === upload).length, 3);
  await named(app, "from-git");
  assert.equal((await publish(app, true)).json().code, "git_project");

  const wrong = await start(t, { cloudflare: { ...cf.options.cloudflare, token: "other" } });
  await named(wrong);
  const refused = await publish(wrong);
  assert.equal(refused.json().code, "refused");
  assert.doesNotMatch(refused.text, /other/);
  const off = await start(t, { cloudflare: { ...cf.options.cloudflare, api: "http://127.0.0.1:1" } });
  await named(off);
  assert.match((await publish(off)).json().error, /can't be reached/);
  const unset = await start(t);
  assert.equal((await publish(unset)).json().code, "not_set_up");
});
