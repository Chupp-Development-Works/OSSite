import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createServer } from "node:http";
import { assetKey } from "../src/publish.js";
import { createApp } from "../src/server.js";
import { Sites } from "../src/sites.js";
import { Site } from "../src/store.js";

const listen = (server) => new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));

const signIn = (ask, password, headers = {}) => ask("/sign-in", { method: "POST", body: new URLSearchParams({ password }).toString(), headers: { "content-type": "application/x-www-form-urlencoded", ...headers } });
const cookieOf = (answer) => (answer.headers["set-cookie"] ?? []).map((one) => one.split(";")[0]).filter((one) => !one.endsWith("=")).join("; ");

/** A folder for what OSSite keeps outside the site. */
function dataFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), "ossite-data-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

async function start(t, options = {}) {
  const all = mkdtempSync(join(tmpdir(), "ossite-"));
  const folder = join(all, "one", "site");
  const site = new Site(folder);
  const sites = new Sites({ folder: join(all, "sites"), first: folder });
  const app = createApp({ sites, ...options });
  const port = await listen(app);
  t.after(() => {
    app.close();
    app.closeAllConnections();
    rmSync(all, { recursive: true, force: true });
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
  const auth = options.password ? { cookie: cookieOf(await signIn(ask, options.password)) } : {};
  const token = /ossite-page" content="([0-9a-f]{64})"/.exec((await ask("/", { headers: auth })).text)[1];
  const shared = (method, path, body) => ask(`/api/${path}`, { method, body, headers: { "x-ossite-page": token, "content-type": "application/json", ...auth } });
  const api = (method, path, body) => shared(method, `sites/site/${path}`, body);
  return { all, folder, site, sites, port, ask, api, shared, token, auth };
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
  assert.equal((await ask("/api/sites/site/site")).status, 403, "no token");
  assert.equal((await ask("/api/sites/site/site", { headers: { "x-ossite-page": "0".repeat(64) } })).status, 403, "wrong token");
  assert.equal((await ask("/api/sites/site/site", { headers: json })).status, 200);
  assert.equal((await ask("/api/sites/site/site", { headers: { ...json, origin: `http://localhost:${port}` } })).status, 200);
  for (const origin of ["https://example.com", "null", `http://localhost:${port + 1}`]) assert.equal((await ask("/api/sites/site/site", { headers: { ...json, origin } })).status, 403, origin);
  for (const place of ["cross-site", "same-site", "none"]) assert.equal((await ask("/api/sites/site/site", { headers: { ...json, "sec-fetch-site": place } })).status, 403, place);
  assert.equal((await ask("/sites/site/", { headers: { "sec-fetch-dest": "iframe" } })).status, 403);
});

test("a website's name that points at this machine is refused", async (t) => {
  const { ask, token } = await start(t);
  for (const host of ["evil.example", "localhost.evil.example", "127.0.0.1.evil.example", "192.168.1.20:4400", " ", "@localhost:x"]) {
    for (const path of ["/", "/api/sites/site/site", "/editor/editor.js"]) {
      const answer = await ask(path, { headers: { host, "x-ossite-page": token } });
      assert.ok(answer.status === 403 || answer.status === 400, `${host} ${path} gave ${answer.status}`);
      assert.doesNotMatch(answer.text, new RegExp(token));
    }
  }
});

test("with a password, only the sign-in page and a preview's secret address open without it", async (t) => {
  const { ask, api, token } = await start(t, { password: "correct horse battery" });
  const { previewBase } = (await api("GET", "site")).json();
  const home = await ask("/");
  assert.deepEqual([home.status, home.headers.location], [303, "/sign-in"]);
  assert.equal((await ask("/api/sites/site/site", { headers: { "x-ossite-page": token } })).json().code, "signed_out");
  for (const path of ["/editor/editor.js", "/sites/site/assets/a.png", "/preview/guess/about.html"]) assert.equal((await ask(path)).status, 401, path);
  assert.equal((await ask(`${previewBase}about.html`, { headers: { host: "edit.example.com" } })).status, 200);
  assert.match((await ask("/sign-in")).text, /<form method="post"/);
  assert.equal((await ask("/api/sites/site/site", { headers: { "x-ossite-page": token, cookie: "ossite_session=eyJ.abc" } })).status, 401, "a made-up session");
  assert.equal((await signIn(ask, "correct horse battery", { "sec-fetch-site": "cross-site" })).status, 403);
  for (let i = 0; i < 9; i++) assert.equal((await signIn(ask, "wrong")).status, 401);
  assert.equal((await signIn(ask, "correct horse battery")).status, 429, "guessing is slowed down");
});

test("paths can't reach files outside the site", async (t) => {
  const { ask, api } = await start(t);
  const { previewBase } = (await api("GET", "site")).json();
  for (const path of ["/sites/site/assets/../site.json", "/sites/site/assets/..%2fsite.json", "/sites/site/assets/..%5csite.json", "/editor/../../package.json", "/sites/site/assets/%00.png", "/sites/site/assets/%", `${previewBase}../../site.json`, `${previewBase}..%2fsite.json`, "/site.json", "/.env"]) {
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
  const svg = await ask("/sites/site/assets/a.svg");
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
async function cloudflare(t, { projects = {}, fail = {}, moves = true } = {}) {
  const calls = [];
  const stored = new Map();
  let accepted = token;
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
    if (request.headers.authorization !== `Bearer ${upload ? "short-lived" : accepted}`) return answer(403, null, [{ code: 10000, message: "Authentication error" }]);
    if (request.url.startsWith("/accounts?")) return answer(403, null, [{ code: 9109, message: "Unauthorized to access requested resource" }]);
    const [, name, more, id] = /^\/accounts\/\w+\/pages\/projects(?:\/([\w-]+)(?:\/([\w-]+)(?:\/([\w-]+)\/rollback)?)?)?(?:\?.*)?$/.exec(request.url) ?? [];
    if (request.url.endsWith("check-missing")) return answer(200, JSON.parse(body).hashes.filter((hash) => !stored.has(hash)));
    if (request.url.endsWith("assets/upload")) return JSON.parse(body).forEach((file) => stored.set(file.key, file)), answer(200, null);
    if (request.url.endsWith("upsert-hashes")) return answer(200, null);
    if (request.method === "POST" && !name) {
      const made = JSON.parse(body);
      return answer(200, (projects[made.name] = { ...made, subdomain: `${made.name}.pages.dev`, domains: [`${made.name}.pages.dev`] }));
    }
    if (!name) return answer(200, Object.values(projects));
    if (!projects[name]) return answer(404, null, [{ code: 8000007, message: "Project not found" }]);
    if (more === "upload-token") return answer(200, { jwt: "short-lived" });
    const made = (projects[name].deployments ??= []);
    if (id) {
      if (moves) projects[name].canonical_deployment = made.find((one) => one.id === id);
      projects[name].shown = id;
      return answer(200, { id });
    }
    if (more === "deployments" && request.method === "GET") return answer(200, made);
    if (more === "deployments") {
      const form = await new Response(body, { headers: { "content-type": request.headers["content-type"] } }).formData();
      projects[name].manifest = JSON.parse(form.get("manifest"));
      projects[name].branch = form.get("branch");
      const deployment = { id: `d${made.length + 1}`, url: `https://${made.length + 1}.${name}.pages.dev`, created_on: "2026-12-28T00:00:00Z", environment: "production", latest_stage: { name: "deploy", status: "success" }, deployment_trigger: { metadata: { commit_message: form.get("commit_message") } } };
      made.unshift(deployment);
      projects[name].canonical_deployment = deployment;
      projects[name].shown = deployment.id;
      return answer(200, deployment);
    }
    answer(200, projects[name]);
  });
  const port = await listen(server);
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return { calls, stored, projects, accept: (value) => void (accepted = value), options: { cloudflare: { accountId, token, api: `http://127.0.0.1:${port}`, pause: 1 } } };
}

const named = async (app, project = "my-site") => app.api("PUT", "settings", { ...app.site.settings(), project });
const publish = (app, replace = false) => app.api("POST", "publish", { replace });

test("publishing makes the project and sends every file", async (t) => {
  const cf = await cloudflare(t);
  const app = await start(t, cf.options);
  assert.equal((await publish(app)).json().code, "no_project");
  await named(app);
  const answer = await publish(app);
  assert.deepEqual(answer.json(), { url: "https://my-site.pages.dev", files: 5, broken: [] });
  const { manifest, branch } = cf.projects["my-site"];
  assert.equal(branch, "main");
  assert.deepEqual(Object.keys(manifest).sort(), ["/404.html", "/about.html", "/index.html", "/menu.js", "/styles.css"]);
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

for (const moves of [true, false]) {
  test(`an earlier version can be put back, when Cloudflare ${moves ? "moves" : "keeps"} its latest deployment`, async (t) => {
    const cf = await cloudflare(t, { moves });
    const app = await start(t, cf.options);
    await named(app);
    const list = async () => (await app.api("GET", "versions")).json().versions.map(({ id, live, offline }) => `${id}${live ? " live" : ""}${offline ? " offline" : ""}`);
    assert.deepEqual(await list(), []);
    assert.equal((await app.api("POST", "publish", { offline: true })).json().code, "not_published");
    await publish(app);
    await publish(app);
    assert.deepEqual(await list(), ["d2 live", "d1"]);
    assert.equal((await app.api("POST", "versions", { id: "d1" })).json().url, "https://my-site.pages.dev");
    assert.equal(cf.projects["my-site"].shown, "d1");
    assert.deepEqual(await list(), ["d2", "d1 live"]);
    assert.equal((await app.api("POST", "versions", { id: "d2" })).status, 200);
    assert.deepEqual(await list(), ["d2 live", "d1"]);
    assert.equal((await app.api("POST", "versions", { id: "../../other" })).json().code, "missing_version");

    assert.equal((await app.api("POST", "publish", { offline: true })).status, 200);
    assert.deepEqual(await list(), ["d3 live offline", "d2", "d1"]);
    const { manifest } = cf.projects["my-site"];
    assert.deepEqual(Object.keys(manifest).sort(), ["/404.html", "/index.html"]);
    assert.match(Buffer.from(cf.stored.get(manifest["/index.html"]).value, "base64").toString(), /offline right now/);
    await publish(app);
    assert.deepEqual(await list(), ["d4 live", "d3 offline", "d2", "d1"]);
  });
}

test("the versions of someone else's project are left alone", async (t) => {
  const old = { name: "my-site", subdomain: "my-site.pages.dev", domains: [], deployments: [{ id: "theirs", created_on: "2026-01-01T00:00:00Z", latest_stage: { name: "deploy", status: "success" } }] };
  const cf = await cloudflare(t, { projects: { "my-site": old } });
  const app = await start(t, cf.options);
  await named(app);
  assert.deepEqual((await app.api("GET", "versions")).json().versions, []);
  assert.equal((await app.api("POST", "versions", { id: "theirs" })).status, 404);
  assert.equal(old.shown, undefined);
});

test("connecting Cloudflare checks the token and keeps it out of the site", async (t) => {
  const cf = await cloudflare(t);
  const { api: address, pause } = cf.options.cloudflare;
  const data = dataFolder(t);
  const app = await start(t, { data, cloudflare: { api: address, pause } });
  assert.equal((await app.api("GET", "site")).json().publishing.ready, false);
  assert.equal((await app.shared("POST", "cloudflare", { token: "short" })).status, 400);
  assert.equal((await app.shared("POST", "cloudflare", { token })).status, 400, "this one is too short to be real");
  const long = "a-token-that-is-long-enough-1";
  cf.accept(long);
  assert.equal((await app.shared("POST", "cloudflare", { token: long })).json().code, "need_account", "this one can't list its accounts");
  const answer = await app.shared("POST", "cloudflare", { token: long, account: `https://dash.cloudflare.com/${accountId}/home` });
  assert.equal(answer.json().publishing.ready, true);
  assert.doesNotMatch(answer.text, new RegExp(`${long}|${accountId}`));
  assert.equal(statSync(join(data, "cloudflare.json")).mode & 0o777, 0o600);
  await named(app);
  assert.equal((await publish(app)).json().url, "https://my-site.pages.dev");
  assert.ok(!readdirSync(app.folder, { recursive: true, withFileTypes: true }).some((file) => file.isFile() && readFileSync(join(file.parentPath, file.name), "utf8").includes(long)));
  assert.equal((await app.shared("DELETE", "cloudflare")).json().publishing.ready, false);
  assert.equal((await publish(app)).json().code, "not_set_up");
});

// Sign-in

const mine = { open: false, url: "https://edit.example.com" };
const on = (more) => ({ ...mine, password: { on: true }, ...more });
const team = "my-team";
const aud = "ab".repeat(32);

async function outside(t) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  const person = { email: "me@example.com", email_verified: true, verified: true, name: "Me" };
  const server = createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.url === "/certs") return response.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "one" }] }));
    response.end(JSON.stringify(request.url === "/token" ? { access_token: "x" } : person));
  });
  const at = `http://127.0.0.1:${await listen(server)}`;
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const note = (claims = {}, { key = privateKey, alg = "RS256" } = {}) => {
    const text = `${part({ alg, kid: "one" })}.${part({ iss: `https://${team}.cloudflareaccess.com`, aud: [aud], email: "me@example.com", exp: Date.now() / 1000 + 60, ...claims })}`;
    return `${text}.${createSign("RSA-SHA256").update(text).sign(key, "base64url")}`;
  };
  const provider = { token: `${at}/token`, user: `${at}/user` };
  return { person, note, other, endpoints: { google: provider, discord: provider, certs: () => `${at}/certs` } };
}

test("Google and Discord only let in the people on the list", async (t) => {
  const { person, endpoints } = await outside(t);
  const app = await start(t, { password: "correct horse battery", data: dataFolder(t), endpoints });
  const host = { host: "edit.example.com" };
  const google = { on: true, id: "id", secret: "the-secret" };
  assert.equal((await app.shared("PUT", "sign-in", on({ google }))).status, 400, "a list is needed");
  assert.equal((await app.shared("POST", "people", { email: "Me@example.com" })).json().people[0].email, "me@example.com");
  const saved = await app.shared("PUT", "sign-in", on({ google, discord: google }));
  assert.equal(saved.status, 200);
  assert.doesNotMatch(saved.text, /the-secret/);

  const enter = async (way, change = {}) => {
    const begin = await app.ask(`/sign-in/${way}`, { headers: host });
    const state = new URL(begin.headers.location).searchParams.get("state");
    const back = await app.ask(`/sign-in/${way}/callback?code=1&state=${change.state ?? state}`, { headers: { ...host, cookie: change.cookie ?? cookieOf(begin) } });
    return { to: back.headers.location, cookie: cookieOf(back) };
  };
  for (const way of ["google", "discord"]) {
    const { to, cookie } = await enter(way);
    assert.equal(to, "/");
    assert.equal((await app.ask("/", { headers: { cookie } })).status, 200);
    assert.equal((await enter(way, { state: "0".repeat(48) })).to, "/sign-in?problem=expired");
    assert.equal((await enter(way, { cookie: "" })).to, "/sign-in?problem=expired");
  }
  const { cookie } = await enter("google");
  person.email = "someone@example.com";
  assert.equal((await enter("google")).to, "/sign-in?problem=not_allowed");
  Object.assign(person, { email: "me@example.com", email_verified: false });
  assert.equal((await enter("google")).to, "/sign-in?problem=not_allowed", "an unverified address proves nothing");
  assert.equal((await app.ask("/sign-in/google")).headers.location, "https://edit.example.com/sign-in/google", "it starts on the address it ends on");

  await app.shared("DELETE", "people/me%40example.com");
  assert.equal((await app.ask("/", { headers: { cookie } })).status, 303, "taken off the list, so signed out");
});

test("Cloudflare Access is only believed with a good signature", async (t) => {
  const { note, other, endpoints } = await outside(t);
  const app = await start(t, { password: "correct horse battery", data: dataFolder(t), endpoints });
  const access = { on: true, team, aud };
  assert.equal((await app.shared("PUT", "sign-in", on({ access }))).status, 200);
  const open = async (value) => (await app.ask("/", { headers: { "cf-access-jwt-assertion": value } })).status;
  assert.equal(await open(note()), 200);
  const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${note().split(".")[1]}.`;
  const bad = { "another key": note({}, { key: other }), "too old": note({ exp: 1 }), "another application": note({ aud: ["cd".repeat(32)] }), "another team": note({ iss: "https://evil.cloudflareaccess.com" }), "no signature": unsigned, "another kind of signature": note({}, { alg: "HS256" }), nonsense: "a.b.c", nothing: "" };
  for (const [name, value] of Object.entries(bad)) assert.equal(await open(value), 303, name);
});

test("nobody can lock themselves out", async (t) => {
  const { note, endpoints } = await outside(t);
  const data = dataFolder(t);
  const app = await start(t, { password: "correct horse battery", data, endpoints });
  const access = { on: true, team, aud };
  const without = { ...mine, access, password: { on: false } };
  assert.equal((await app.shared("PUT", "sign-in", without)).json().code, "lockout");
  assert.equal((await app.shared("PUT", "sign-in", { ...mine, password: { on: false } })).status, 400, "no way in at all");
  const through = { ...app.auth, "x-ossite-page": app.token, "content-type": "application/json", "cf-access-jwt-assertion": note() };
  assert.equal((await app.ask("/api/sign-in", { method: "PUT", body: without, headers: through })).status, 200, "Cloudflare lets them in on this very request");
  assert.equal((await app.ask("/", { headers: app.auth })).status, 303, "the password no longer counts");
  assert.equal((await signIn(app.ask, "correct horse battery")).status, 401);
  assert.equal(statSync(join(data, "sign-in.json")).mode & 0o777, 0o600);
});

test("a new password signs out the others, and switching sign-in off keeps other names out", async (t) => {
  const app = await start(t, { password: "correct horse battery", data: dataFolder(t) });
  assert.equal((await app.shared("PUT", "sign-in", { password: { on: true, value: "too short" } })).status, 400);
  const changed = await app.shared("PUT", "sign-in", { password: { on: true, value: "a brand new password" } });
  assert.equal(changed.status, 200);
  assert.equal((await app.api("GET", "site")).status, 401, "the old session");
  const headers = { cookie: cookieOf(changed), "x-ossite-page": app.token, "content-type": "application/json" };
  assert.equal((await app.ask("/api/sites/site/site", { headers })).status, 200, "whoever changed it stays in");
  assert.equal((await signIn(app.ask, "correct horse battery")).status, 401);
  assert.equal((await app.ask("/api/sign-in", { method: "PUT", headers, body: { open: true } })).status, 200);
  assert.equal((await app.ask("/")).status, 200);
  assert.equal((await app.ask("/", { headers: { host: "evil.example" } })).status, 403);
});

/** Signs in by an invitation, and returns what that person can send. */
async function enterBy(app, invite, password = "a password of my own") {
  const answer = await app.ask(`/invite/${invite}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ password, again: password }).toString() });
  const headers = { cookie: cookieOf(answer), "x-ossite-page": app.token, "content-type": "application/json" };
  return { answer, as: (method, path, body) => app.ask(`/api/${path}`, { method, body, headers }) };
}

test("an invitation works once, and gives someone a password of their own", async (t) => {
  const data = dataFolder(t);
  const app = await start(t, { password: "correct horse battery", data });
  const { invite, email } = (await app.shared("POST", "people", { email: " Friend@Example.com " })).json();
  assert.equal(email, "friend@example.com");
  assert.ok(!readFileSync(join(data, "sign-in.json"), "utf8").includes(invite), "the file can't let anyone in");
  const page = await app.ask(`/invite/${invite}`);
  assert.match(page.text, /friend@example\.com/);
  const post = (body, headers = {}) => app.ask(`/invite/${invite}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(body).toString() });
  assert.equal((await post({ password: "short", again: "short" })).status, 400);
  assert.equal((await post({ password: "a password of my own", again: "another one, longer" })).status, 400);
  assert.equal((await post({ password: "a password of my own", again: "a password of my own" }, { "sec-fetch-site": "cross-site" })).status, 403);
  const { answer, as } = await enterBy(app, invite);
  assert.equal(answer.headers.location, "/");
  assert.equal((await as("GET", "me")).json().person.name, "friend@example.com");
  assert.equal((await enterBy(app, invite)).answer.status, 404, "a second time");
  assert.equal((await app.ask(`/invite/${"0".repeat(64)}`)).status, 404);

  const enter = (body) => app.ask("/sign-in", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
  assert.equal((await enter({ email: "FRIEND@example.com", password: "a password of my own" })).status, 303);
  for (const wrong of [{ email: "friend@example.com", password: "correct horse battery" }, { email: "", password: "a password of my own" }, { email: "nobody@example.com", password: "a password of my own" }]) assert.equal((await enter(wrong)).status, 401, JSON.stringify(wrong));
  assert.equal((await enter({ email: "", password: "correct horse battery" })).status, 303, "the main one still works");

  const again = (await app.shared("POST", "invites/friend%40example.com")).json().invite;
  await enterBy(app, again, "yet another password");
  assert.equal((await as("GET", "me")).status, 401, "a new password ends the old session");
});

test("someone who only edits sites can't let others in", async (t) => {
  const app = await start(t, { password: "correct horse battery", data: dataFolder(t) });
  const { invite } = (await app.shared("POST", "people", { email: "friend@example.com" })).json();
  const { as } = await enterBy(app, invite);
  assert.equal((await as("GET", "sites/site/pages/index")).status, 200);
  for (const [method, path, body] of [["GET", "people"], ["POST", "people", { email: "x@example.com" }], ["PATCH", "people/friend%40example.com", { manages: true }], ["DELETE", "people/friend%40example.com"], ["POST", "invites/friend%40example.com"], ["GET", "sign-in"], ["PUT", "sign-in", { open: true }], ["POST", "cloudflare", {}], ["DELETE", "cloudflare"]]) {
    assert.equal((await as(method, path, body)).json().code, "not_yours", `${method} ${path}`);
  }
  assert.equal((await app.shared("PATCH", "people/friend%40example.com", { manages: true })).status, 200);
  assert.equal((await as("GET", "people")).status, 200);
  assert.equal((await as("DELETE", "people/friend%40example.com")).json().code, "yourself");
  assert.equal((await as("PATCH", "people/friend%40example.com", { manages: false })).json().code, "yourself");
  await app.shared("DELETE", "people/friend%40example.com");
  assert.equal((await as("GET", "me")).status, 401, "taken off the list, so signed out");
});

test("the list decides what someone from Cloudflare may do", async (t) => {
  const { note, endpoints } = await outside(t);
  const app = await start(t, { password: "correct horse battery", data: dataFolder(t), endpoints });
  await app.shared("PUT", "sign-in", on({ access: { on: true, team, aud } }));
  const as = (method, path) => app.ask(`/api/${path}`, { method, headers: { "x-ossite-page": app.token, "cf-access-jwt-assertion": note({ email: "Me@example.com" }) } });
  assert.equal((await as("GET", "people")).status, 200, "as before, when they're not on it");
  await app.shared("POST", "people", { email: "me@example.com" });
  assert.equal((await as("GET", "people")).status, 403);
  assert.equal((await as("GET", "home")).status, 200);
});

test("nobody is invited while nobody has to sign in", async (t) => {
  const app = await start(t, { data: dataFolder(t) });
  const { invite, required } = (await app.shared("POST", "people", { email: "friend@example.com" })).json();
  assert.deepEqual([invite, required], ["", false]);
  assert.equal((await app.shared("POST", "invites/friend%40example.com")).json().code, "no_invites");
  assert.equal((await app.ask("/")).status, 200, "the owner still gets in");
});

test("the list of addresses from before keeps what it could do", async (t) => {
  const data = dataFolder(t);
  writeFileSync(join(data, "sign-in.json"), JSON.stringify({ url: "https://edit.example.com", allow: ["me@example.com"], google: { id: "a", secret: "b" } }));
  const app = await start(t, { password: "correct horse battery", data });
  assert.deepEqual((await app.shared("GET", "people")).json().people, [{ email: "me@example.com", manages: true, password: false, invited: 0, you: false }]);
  assert.equal((await app.shared("GET", "sign-in")).json().methods.google, true);
});

test("projects come from GitHub, without forks and private ones", async (t) => {
  let asked;
  let status = 200;
  const github = createServer((request, response) => {
    asked = request.url;
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify([
      { name: "Lamp", description: "Lights up.", html_url: "https://github.com/me/Lamp", homepage: "javascript:alert(1)", language: "C", topics: ["light", "C"] },
      { name: "Fork", html_url: "https://github.com/me/Fork", fork: true },
      { name: "Secret", html_url: "https://github.com/me/Secret", private: true },
    ]));
  });
  const port = await listen(github);
  t.after(() => github.close());
  const { shared } = await start(t, { endpoints: { github: `http://127.0.0.1:${port}` } });
  const { projects } = (await shared("POST", "github", { name: "https://github.com/me/Lamp" })).json();
  assert.match(asked, /^\/users\/me\/repos\?/);
  assert.deepEqual(projects, [{ name: "Lamp", text: "Lights up.", link: "", code: "https://github.com/me/Lamp", picture: "", tags: ["C", "light"], status: "" }]);
  assert.equal((await shared("POST", "github", { name: "../../orgs" })).status, 400);
  status = 404;
  assert.equal((await shared("POST", "github", { name: "nobody" })).status, 404);
});

// Several sites

test("each site has its own pages, and the one from before is still there", async (t) => {
  const { api, shared, ask, folder, all } = await start(t);
  const { id } = (await shared("POST", "sites", { name: "Grandma's <Quilts>", group: "Grandma" })).json();
  assert.equal(id, "grandma-s-quilts");
  assert.equal((await shared("POST", "sites", { name: " " })).status, 400);
  const theirs = (method, path, body) => shared(method, `sites/${id}/${path}`, body);
  assert.match((await theirs("GET", "pages/index")).json().header, /Grandma's &lt;Quilts&gt;/);
  await theirs("POST", "pages", { title: "Prices", slug: "prices", menu: true });
  assert.deepEqual((await theirs("GET", "site")).json().pages.map((page) => page.slug), ["index", "about", "prices"]);
  assert.deepEqual((await api("GET", "site")).json().pages.map((page) => page.slug), ["index", "about"]);
  const home = (await shared("GET", "home")).json();
  assert.deepEqual(home.sites.map((site) => [site.id, site.group]).sort(), [[id, "Grandma"], ["site", ""]]);
  assert.ok(!JSON.stringify(home).includes(folder), "folders stay on the server");
  assert.equal((await ask(`/sites/${id}/look/prices.html`)).status, 200);
  assert.equal((await ask("/sites/site/look/prices.html")).status, 404);
  assert.deepEqual([(await ask(`/sites/${id}`)).headers.location, (await ask("/sites/nothing/")).headers.location], [`/sites/${id}/`, "/"]);
  assert.ok(readdirSync(join(all, "sites", id)).includes("site.json"));
});

test("the picture of a site runs no scripts, and other websites can't show it", async (t) => {
  const { ask } = await start(t);
  const policy = (await ask("/sites/site/look/")).headers["content-security-policy"];
  assert.match(policy, /^sandbox allow-same-origin;/);
  assert.match(policy, /script-src 'none'/);
  assert.match(policy, /frame-ancestors 'self'/);
});

test("sign-in covers every site", async (t) => {
  const { ask, token } = await start(t, { password: "correct horse battery" });
  assert.equal((await ask("/sites/site/")).headers.location, "/sign-in");
  assert.equal((await ask("/sites/site/look/")).status, 401);
  for (const path of ["home", "sites/site/pages/index"]) assert.equal((await ask(`/api/${path}`, { headers: { "x-ossite-page": token } })).status, 401, path);
  assert.equal((await ask("/brands/a/logo.png")).status, 401);
});

test("names can't lead out of the folder with sites", async (t) => {
  const { shared, ask } = await start(t);
  for (const id of ["..%2fone%2fsite", "..", ".deleted", ".brands", "%00", "constructor"]) {
    assert.ok([400, 404].includes((await shared("GET", `sites/${id}/site`)).status), id);
    assert.ok([400, 404].includes((await shared("DELETE", `sites/${id}`)).status), id);
    assert.ok([400, 404].includes((await shared("DELETE", `deleted/${id}`)).status), id);
  }
  for (const path of ["/sites/..%2fone%2fsite/look/", "/sites/site/look/..%2f..%2fsite.json", "/brands/..%2f/site.json", "/brands/x/brand.json"]) assert.ok([303, 400, 404].includes((await ask(path)).status), path);
});

test("a deleted site can be put back, or deleted for good", async (t) => {
  const { shared, all, folder } = await start(t);
  const ids = (list) => list.map((site) => site.id);
  let home = (await shared("DELETE", "sites/site")).json();
  assert.deepEqual([ids(home.sites), ids(home.deleted)], [[], ["site"]]);
  assert.ok(!existsSync(join(folder, "site.json")));
  const { id: other } = (await shared("POST", "sites", { name: "Site" })).json();
  home = (await shared("POST", "deleted/site")).json();
  assert.equal(home.id, "site-2", "another one has its name now");
  assert.deepEqual([ids(home.sites).sort(), home.deleted], [[other, "site-2"].sort(), []]);
  await shared("DELETE", "sites/site-2");
  assert.deepEqual((await shared("DELETE", "deleted/site-2")).json().deleted, []);
  assert.deepEqual(readdirSync(join(all, "sites", ".deleted")), []);
});

test("a copy starts without the first one's website and history", async (t) => {
  const cf = await cloudflare(t);
  const app = await start(t, cf.options);
  await named(app);
  await publish(app);
  const { id, sites } = (await app.shared("POST", "copies/site")).json();
  assert.equal(id, "my-site-copy");
  const copy = sites.find((site) => site.id === id);
  assert.deepEqual([copy.published, copy.project, copy.url], [false, "", ""]);
  const first = sites.find((site) => site.id === "site");
  assert.deepEqual([first.published, first.url, first.offline], [true, "https://my-site.pages.dev", false]);
  const taken = await app.shared("PUT", `sites/${id}/settings`, { project: "my-site" });
  assert.deepEqual([taken.status, taken.json().code], [409, "project_taken"]);
  await app.shared("PATCH", `sites/${id}`, { name: "Second" });
  assert.match((await app.shared("GET", `sites/${id}/pages/index`)).json().header, />Second</);
});

test("one broken site doesn't hide the others", async (t) => {
  const { shared, all } = await start(t);
  mkdirSync(join(all, "sites", "broken"), { recursive: true });
  writeFileSync(join(all, "sites", "broken", "site.json"), "{");
  const { sites } = (await shared("GET", "home")).json();
  assert.match(sites.find((site) => site.id === "broken").problem, /site\.json/);
  assert.equal(sites.find((site) => site.id === "site").problem, undefined);
});

test("a brand takes its logo from one site to another", async (t) => {
  const { api, shared, ask } = await start(t);
  const look = { colors: { background: "#ffffff", text: "#111111", button: "#aa3377", link: "#117733", second: "#12a594" }, font: "system-ui, sans-serif", headings: "", textSize: "18px", width: "1080px", corners: "8px", icon: "" };
  await api("POST", "assets/logo.png", "picture");
  const kept = (await api("POST", "brands", { ...look, name: "Grandma", logo: "logo.png" })).json();
  assert.equal(kept.id, "grandma");
  const { id } = (await shared("POST", "sites", { name: "Second" })).json();
  await shared("POST", `sites/${id}/assets/logo.png`, "another picture");
  assert.equal((await shared("POST", `sites/${id}/brands/grandma`)).json().logo, "logo-2.png", "its own logo.png stays");
  assert.equal((await ask(`/sites/${id}/assets/logo-2.png`)).text, "picture");
  assert.equal((await ask("/brands/grandma/logo.png")).text, "picture");
  assert.equal((await ask("/brands/grandma/brand.json")).status, 404);
  assert.equal((await api("POST", "brands", { ...look, name: "grandma", logo: "" })).json().brands.length, 1, "the same name is replaced");
  for (const wrong of [{ name: "" }, { font: "x;}</style>" }, { textSize: "18px;color:red" }, { colors: {} }, { logo: "../site.json" }]) assert.equal((await api("POST", "brands", { ...look, name: "Wrong", logo: "", ...wrong })).status, 400, JSON.stringify(wrong));
  assert.deepEqual((await shared("DELETE", "brands/grandma")).json().brands, []);
});
