import { createHash } from "node:crypto";
import { blake3 } from "./blake3.js";
import { build, contentType } from "./build.js";
import { SiteError } from "./errors.js";
import { escapeHtml } from "./links.js";
import { MAX_ASSET } from "./store.js";

/**
 * Publishes to Cloudflare Pages with the steps of its Direct Upload API:
 * https://developers.cloudflare.com/api/resources/pages/subresources/assets/
 * The size of each batch is the one Cloudflare's own Wrangler uses.
 */
export const API = "https://api.cloudflare.com/client/v4";
const BATCH_BYTES = 40 * 1024 * 1024;
const BATCH_FILES = 1000;
const MAX_FILES = 20_000;

export class CloudflareError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function call(api, path, { token, method = "GET", json, form }) {
  let response;
  try {
    response = await fetch(api + path, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(json && { "content-type": "application/json" }) },
      body: json ? JSON.stringify(json) : form,
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new CloudflareError("Cloudflare can't be reached. Check your internet connection.", 0);
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer?.success) {
    const problem = answer?.errors?.[0];
    throw new CloudflareError(problem?.message ?? `Cloudflare answered with an error (${response.status}).`, response.status, problem?.code);
  }
  return answer.result;
}

/** Only for calls that can safely run twice. */
async function retry(task, pause) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const passing = error.status === 0 || error.status === 429 || error.status >= 500;
      if (!passing || attempt === 3) throw error;
      await wait(pause * 2 ** attempt);
    }
  }
}

/** The name Cloudflare knows a file by. Its documentation spells out this recipe. */
export function assetKey(name, bytes) {
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";
  return blake3(Buffer.from(bytes.toString("base64") + extension)).slice(0, 32);
}

/** The project that a site is published to, once it's sure that everything needed is there. */
function place(site, { accountId, token }) {
  if (!accountId || !token) throw new SiteError("Connect your Cloudflare account first.", 400, "not_set_up");
  if (!/^[0-9a-f]{32}$/i.test(accountId)) throw new SiteError("CLOUDFLARE_ACCOUNT_ID isn't an account ID. It has 32 letters and numbers.", 400, "not_set_up");
  const { project } = site.info();
  if (!project) throw new SiteError("Choose an address for your site first.", 400, "no_project");
  const projects = `/accounts/${accountId}/pages/projects`;
  // A fork has the same project name in site.json, so what was published is kept for each copy.
  const target = createHash("sha256").update(`${accountId} ${project}`).digest("hex");
  return { project, projects, here: `${projects}/${project}`, target };
}

/** What went wrong at Cloudflare, in words that help. */
function explain(error, what) {
  if (!(error instanceof CloudflareError)) return error;
  if (error.status === 401 || error.status === 403 || error.code === 10000) {
    return new SiteError("Cloudflare refused the token. Check that it has the permission Account > Cloudflare Pages > Edit, and is for the right account. You can connect it again under Publish.", 502, "refused");
  }
  return new SiteError(`${what}: ${error.message}`, 502, "cloudflare");
}

const addressOf = (found) => {
  const own = (found.domains ?? []).find((domain) => !domain.endsWith(".pages.dev"));
  const host = own ?? found.subdomain;
  return host ? `https://${host}` : "";
};

/** Marks the page that takes the place of a site, so that the list of versions can say so. */
const OFFLINE = "OSSite: offline";
const offlinePage = ({ language, name }) => Buffer.from(`<!doctype html>
<html lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(name)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;padding:32px;text-align:center;font:18px/1.6 system-ui,sans-serif;color:#1b2330;background:#f2f4f8}h1{margin:0 0 8px;font-size:28px}p{margin:0;color:#56617a}</style>
</head>
<body><main><h1>${escapeHtml(name)}</h1><p>This website is offline right now.</p></main></body>
</html>
`);

export async function publish(site, { accountId, token, replace = false, offline = false, api = API, pause = 1000 }) {
  const { project, projects, here, target } = place(site, { accountId, token });
  if (offline && site.local().published !== target) throw new SiteError("Nothing was published from here yet.", 409, "not_published");

  const page = () => offlinePage(site.info());
  const { files, broken } = offline ? { files: new Map([["index.html", page], ["404.html", page]]), broken: [] } : build(site, { clean: true });
  if (files.size > MAX_FILES) throw new SiteError(`Cloudflare Pages takes up to ${MAX_FILES.toLocaleString("en")} files.`);
  const entries = [];
  for (const [name, content] of files) {
    const bytes = content();
    if (bytes.length > MAX_ASSET) throw new SiteError(`${name} is larger than 25 MB, which is the most Cloudflare Pages takes.`);
    entries.push({ name, key: assetKey(name, bytes), size: bytes.length, content });
  }

  try {
    let found = null;
    try {
      found = await retry(() => call(api, here, { token }), pause);
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    if (found?.source) throw new SiteError(`The Cloudflare project "${project}" is built from a Git repository, so files can't be sent to it. Choose another name.`, 409, "git_project");
    if (found && !replace && site.local().published !== target) {
      throw new SiteError(`Your Cloudflare account already has a project named "${project}". Publishing replaces the website that's on it now.`, 409, "project_exists");
    }
    found ??= await call(api, projects, { token, method: "POST", json: { name: project, production_branch: "main" } });

    const { jwt } = await retry(() => call(api, `${here}/upload-token`, { token }), pause);
    const hashes = [...new Set(entries.map((entry) => entry.key))];
    const missing = new Set(await retry(() => call(api, "/pages/assets/check-missing", { token: jwt, method: "POST", json: { hashes } }), pause));
    const waiting = entries.filter((entry) => missing.delete(entry.key));
    while (waiting.length) {
      const batch = [waiting.shift()];
      let size = batch[0].size;
      while (waiting.length && batch.length < BATCH_FILES && size + waiting[0].size <= BATCH_BYTES) {
        size += waiting[0].size;
        batch.push(waiting.shift());
      }
      const json = batch.map((entry) => ({ key: entry.key, value: entry.content().toString("base64"), metadata: { contentType: contentType(entry.name) }, base64: true }));
      await retry(() => call(api, "/pages/assets/upload", { token: jwt, method: "POST", json }), pause);
    }
    // This only saves time on the next publish, so a failure here doesn't stop this one.
    await call(api, "/pages/assets/upsert-hashes", { token: jwt, method: "POST", json: { hashes } }).catch(() => {});

    const form = new FormData();
    form.append("manifest", JSON.stringify(Object.fromEntries(entries.map((entry) => [`/${entry.name}`, entry.key]))));
    form.append("branch", found.production_branch || "main");
    form.append("commit_message", offline ? OFFLINE : "OSSite");
    const deployment = await call(api, `${here}/deployments`, { token, method: "POST", form });
    const url = addressOf(found) || deployment.url;
    site.writeLocal({ published: target, url, offline, wentBack: undefined });
    return { url, files: entries.length, broken };
  } catch (error) {
    throw explain(error, "Publishing stopped");
  }
}

/** What was on the website before, newest first. Cloudflare keeps every version. */
export async function versions(site, { accountId, token, api = API, pause = 1000 }) {
  const { here, target } = place(site, { accountId, token });
  const { published, wentBack } = site.local();
  if (published !== target) return { url: "", versions: [] };
  try {
    const found = await retry(() => call(api, here, { token }), pause);
    const list = await retry(() => call(api, `${here}/deployments?env=production&per_page=25`, { token }), pause);
    const current = found.canonical_deployment?.id;
    // Cloudflare's documentation doesn't say whether this one changes after going back.
    const live = wentBack && wentBack.from === current ? wentBack.to : current;
    return {
      url: addressOf(found),
      versions: (list ?? [])
        .filter((one) => one.environment !== "preview" && !one.is_skipped && one.latest_stage?.name === "deploy" && one.latest_stage.status === "success")
        .map((one) => ({ id: one.id, at: one.created_on, look: /^https:\/\//.test(one.url) ? one.url : "", live: one.id === live, offline: one.deployment_trigger?.metadata?.commit_message === OFFLINE })),
    };
  } catch (error) {
    if (error.status === 404) return { url: "", versions: [] };
    throw explain(error, "The versions can't be shown");
  }
}

/** Puts an earlier version on the website. Nothing is sent, so it only takes a moment. */
export async function goBack(site, { id, ...options }) {
  const { accountId, token, api = API, pause = 1000 } = options;
  const { here } = place(site, { accountId, token });
  const { url, versions: list } = await versions(site, options);
  const to = list.find((one) => one.id === id);
  if (!to) throw new SiteError("That version isn't there any more.", 404, "missing_version");
  try {
    const { canonical_deployment: before } = await retry(() => call(api, here, { token }), pause);
    await retry(() => call(api, `${here}/deployments/${encodeURIComponent(to.id)}/rollback`, { token, method: "POST" }), pause);
    site.writeLocal({ url, offline: to.offline, wentBack: { from: before?.id, to: to.id } });
    return { url };
  } catch (error) {
    throw explain(error, "It couldn't go back");
  }
}
