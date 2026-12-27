import { createHash } from "node:crypto";
import { blake3 } from "./blake3.js";
import { build, contentType } from "./build.js";
import { SiteError } from "./errors.js";
import { MAX_ASSET } from "./store.js";

/**
 * Publishes to Cloudflare Pages with the steps of its Direct Upload API:
 * https://developers.cloudflare.com/api/resources/pages/subresources/assets/
 * The size of each batch is the one Cloudflare's own Wrangler uses.
 */
const API = "https://api.cloudflare.com/client/v4";
const BATCH_BYTES = 40 * 1024 * 1024;
const BATCH_FILES = 1000;
const MAX_FILES = 20_000;

class CloudflareError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function call(api, path, { token, method = "GET", json, form }) {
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

export async function publish(site, { accountId, token, replace = false, api = API, pause = 1000 }) {
  if (!accountId || !token) throw new SiteError("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first, then restart OSSite.", 400, "not_set_up");
  if (!/^[0-9a-f]{32}$/i.test(accountId)) throw new SiteError("CLOUDFLARE_ACCOUNT_ID isn't an account ID. It has 32 letters and numbers.", 400, "not_set_up");
  const { project } = site.info();
  if (!project) throw new SiteError("Choose a name for the Cloudflare project first.", 400, "no_project");

  const { files, broken } = build(site, { clean: true });
  if (files.size > MAX_FILES) throw new SiteError(`Cloudflare Pages takes up to ${MAX_FILES.toLocaleString("en")} files.`);
  const entries = [];
  for (const [name, content] of files) {
    const bytes = content();
    if (bytes.length > MAX_ASSET) throw new SiteError(`${name} is larger than 25 MB, which is the most Cloudflare Pages takes.`);
    entries.push({ name, key: assetKey(name, bytes), size: bytes.length, content });
  }

  const projects = `/accounts/${accountId}/pages/projects`;
  const here = `${projects}/${project}`;
  // A fork has the same project name in site.json, so what was published is kept for each copy.
  const target = createHash("sha256").update(`${accountId} ${project}`).digest("hex");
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
    const deployment = await call(api, `${here}/deployments`, { token, method: "POST", form });
    site.writeLocal({ published: target });
    const own = (found.domains ?? []).find((domain) => !domain.endsWith(".pages.dev"));
    const host = own ?? found.subdomain;
    return { url: host ? `https://${host}` : deployment.url, files: entries.length, broken };
  } catch (error) {
    if (!(error instanceof CloudflareError)) throw error;
    if (error.status === 401 || error.status === 403 || error.code === 10000) {
      throw new SiteError("Cloudflare refused the token. Check that it has the permission Account > Cloudflare Pages > Edit, and that the account ID is the right one.", 502, "refused");
    }
    throw new SiteError(`Publishing stopped: ${error.message}`, 502, "cloudflare");
  }
}
