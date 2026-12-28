import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SiteError } from "./errors.js";

const HOUR = 3_600_000;

/** The versions in a CHANGELOG.md, newest first. Each has a heading such as "## 0.5.0" and a list. */
export function readChangelog(text) {
  return String(text).split(/^## /m).slice(1).flatMap((part) => {
    const [heading, ...lines] = part.split(/\r?\n/);
    const version = /^v?(\d+\.\d+\.\d+)(?!\S)/.exec(heading)?.[1];
    if (!version) return [];
    const changes = lines.filter((line) => /^[-*] /.test(line)).map((line) => line.slice(2).replaceAll("**", "").trim().slice(0, 300));
    return [{ version, changes: changes.slice(0, 20) }];
  });
}

export function isNewer(a, b) {
  const [one, two] = [a, b].map((version) => version.split(".").map(Number));
  const at = one.findIndex((number, i) => number !== two[i]);
  return at >= 0 && one[at] > two[at];
}

/**
 * Asks where OSSite comes from whether there's a newer version. It only sends the request itself,
 * and installs nothing: that would take rights on this machine that OSSite doesn't have.
 */
export class Updates {
  constructor({ version, repository, folder = "", source, install = {} }) {
    this.version = version;
    // From package.json, so that a fork asks for its own versions.
    const name = /github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(repository ?? "")?.[1];
    this.source = source ?? (name && `https://raw.githubusercontent.com/${name}/HEAD/CHANGELOG.md`);
    this.install = install;
    this.folder = folder;
    this.file = folder && join(folder, "updates.json");
    this.saved = { auto: true, at: 0, releases: [] };
    this.failedAt = 0;
    try {
      const { auto, at, releases } = JSON.parse(readFileSync(this.file, "utf8"));
      this.saved = { auto: auto !== false, at: Number(at) || 0, releases: Array.isArray(releases) ? releases : [] };
    } catch {} // There's no file before the first check, and one that's broken is made again.
  }

  summary() {
    const releases = this.saved.releases.filter((one) => isNewer(one.version, this.version));
    return { version: this.version, latest: releases[0]?.version ?? this.version, releases, auto: this.saved.auto, checked: this.saved.at > 0, how: this.how() };
  }

  /** What to run for an update, the way this copy was installed. */
  how() {
    const { docker, folder = "" } = this.install;
    if (!docker) return { folder: false, stop: true, commands: "git pull\nnpm start" };
    // install/docker.sh passes on where it is. A name that needs quotes is left to people.
    if (/^\/[\w./-]+$/.test(folder)) return { folder: true, commands: `cd ${folder} && git pull && bash install/docker.sh` };
    return { folder: false, commands: "git pull && mkdir -p sites\ndocker compose up -d --build" };
  }

  /** Once a day at most, unless someone asks for it. After a problem, it waits an hour. */
  async check(asked = false) {
    const now = Date.now();
    const due = this.saved.auto && now - this.saved.at > 24 * HOUR && now - this.failedAt > HOUR;
    if (!asked && !due) return this.summary();
    try {
      await (this.asking ??= this.ask().finally(() => (this.asking = undefined)));
    } catch (error) {
      this.failedAt = now;
      if (asked) throw error;
    }
    return this.summary();
  }

  async ask() {
    if (!this.source) throw new SiteError("This copy of OSSite doesn't say where its new versions are.", 409, "no_source");
    let text;
    try {
      const response = await fetch(this.source, { headers: { "user-agent": "OSSite" }, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new SiteError(`GitHub answered with an error (${response.status}). Try again later.`, 502, "github");
      text = await response.text();
    } catch (error) {
      if (error instanceof SiteError) throw error;
      throw new SiteError("GitHub can't be reached. Check the internet connection of the machine that runs OSSite.", 502, "github");
    }
    const releases = readChangelog(text);
    if (!releases.length) throw new SiteError("GitHub's answer has no versions in it.", 502, "github");
    this.saved = { ...this.saved, at: Date.now(), releases: releases.filter((one) => isNewer(one.version, this.version)) };
    try {
      this.write();
    } catch {} // It's only asked again after a restart then.
  }

  setAuto(auto) {
    this.saved = { ...this.saved, auto };
    try {
      this.write();
    } catch {
      throw new SiteError("OSSite can't write to its data folder, so this only lasts until it restarts.", 500, "read_only");
    }
    return this.summary();
  }

  write() {
    if (!this.file) return;
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    writeFileSync(`${this.file}.new`, JSON.stringify(this.saved, null, 2) + "\n", { mode: 0o600 });
    renameSync(`${this.file}.new`, this.file);
  }
}
