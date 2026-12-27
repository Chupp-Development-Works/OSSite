import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SiteError } from "./errors.js";
import { API, CloudflareError, call } from "./publish.js";

/**
 * The Cloudflare account that sites are published to. It's connected in the editor, or set in
 * .env, which wins. What's connected in the editor is kept in a file outside the site's folder,
 * because that folder can end up on GitHub.
 */
export class Connection {
  constructor({ accountId = "", token = "", folder = "", api = API, pause } = {}) {
    this.fixed = Boolean(accountId && token);
    this.file = folder && join(folder, "cloudflare.json");
    this.folder = folder;
    this.options = { api, pause };
    this.saved = this.fixed ? { accountId, token } : this.load();
  }

  load() {
    if (!this.file || !existsSync(this.file)) return {};
    try {
      const { accountId, token, name } = JSON.parse(readFileSync(this.file, "utf8"));
      return { accountId, token, name };
    } catch {
      return {};
    }
  }

  /** What the editor may know. The token and the account's ID stay here. */
  summary() {
    return { ready: Boolean(this.saved.accountId && this.saved.token), account: this.saved.name ?? "", fixed: this.fixed };
  }

  publishOptions() {
    const { accountId, token } = this.saved;
    return { accountId, token, ...this.options };
  }

  /** Checks a token with Cloudflare, and keeps it when it works. */
  async connect({ token, account = "" }) {
    if (this.fixed) throw new SiteError("The Cloudflare account is set in .env, so change it there.", 409, "fixed");
    const key = String(token ?? "").trim();
    if (!/^[\w-]{20,300}$/.test(key)) throw new SiteError("That isn't a whole Cloudflare token. Copy it again with the button next to it.");
    // The ID on its own, or the address of any page in the dashboard.
    const id = /(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/i.exec(String(account))?.[0].toLowerCase();
    if (String(account).trim() && !id) throw new SiteError("That isn't an account ID. It has 32 letters and numbers.", 400, "need_account");

    const { api } = this.options;
    const accounts = await call(api, "/accounts?per_page=50", { token: key }).catch((error) => {
      if (error.status === 0) throw new SiteError(error.message, 502, "cloudflare");
      return []; // Not every token may list its accounts. The ID does the job then.
    });
    if (!id && accounts.length > 1) return { accounts: accounts.map(({ id: value, name }) => ({ id: value, name })) };
    const accountId = id ?? accounts[0]?.id;
    if (!accountId) throw new SiteError("Cloudflare didn't say which account this token is for. Check that you copied all of it, and add your account ID.", 400, "need_account");
    try {
      await call(api, `/accounts/${accountId}/pages/projects`, { token: key });
    } catch (error) {
      if (!(error instanceof CloudflareError)) throw error;
      if (error.status === 0 || error.status >= 500 || error.status === 429) throw new SiteError(error.message, 502, "cloudflare");
      throw new SiteError("Cloudflare refused this token. It needs the permission Account > Cloudflare Pages > Edit, for the right account.", 400, "refused");
    }
    const saved = { accountId, token: key, name: String(accounts.find((one) => one.id === accountId)?.name ?? "") };
    this.write(saved);
    this.saved = saved;
    return {};
  }

  write(values) {
    if (!this.file) throw new SiteError("This copy of OSSite has no place to keep the token. Use .env.", 500);
    try {
      mkdirSync(this.folder, { recursive: true, mode: 0o700 });
      writeFileSync(`${this.file}.new`, JSON.stringify(values, null, 2) + "\n", { mode: 0o600 });
      renameSync(`${this.file}.new`, this.file);
    } catch (error) {
      if (!["EACCES", "EPERM", "EROFS"].includes(error.code)) throw error;
      throw new SiteError(`OSSite can't write to ${this.folder}. With Docker, run "bash install/docker.sh" again, or give the folder "data" to the user that OSSite runs as.`, 500, "read_only");
    }
  }

  disconnect() {
    if (this.fixed) throw new SiteError("The Cloudflare account is set in .env, so change it there.", 409, "fixed");
    rmSync(this.file, { force: true });
    this.saved = {};
  }
}
