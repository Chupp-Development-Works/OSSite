import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isNewer, readChangelog, Updates } from "../src/updates.js";

const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const LOG = "# Changes\n\n## 1.10.0\n\n- **Newest** thing\n\n## 1.9.0\n\n- Older thing\n\n## 1.2.0\n\n- This one\n";

/** Answers in place of GitHub, and counts how often it's asked. */
async function github(t, answer = { status: 200, text: LOG }) {
  const server = createServer((request, response) => {
    answer.asked = (answer.asked ?? 0) + 1;
    response.writeHead(answer.status);
    response.end(answer.text);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  const folder = mkdtempSync(join(tmpdir(), "ossite-data-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return { answer, options: { version: "1.2.0", folder, source: `http://127.0.0.1:${server.address().port}` } };
}

test("the changelog starts with the version in package.json", () => {
  const [newest] = readChangelog(file("CHANGELOG.md"));
  assert.equal(newest.version, JSON.parse(file("package.json")).version);
  assert.ok(newest.changes.length);
});

test("versions are compared as numbers", () => {
  assert.ok(isNewer("0.10.0", "0.9.9"));
  assert.ok(isNewer("1.0.0", "0.99.0"));
  assert.ok(!isNewer("0.5.0", "0.5.0"));
  assert.ok(!isNewer("0.4.9", "0.5.0"));
  assert.deepEqual(readChangelog("## Unreleased\n- x\n## v2.0.0 (May)\n- y\n## 2.0.0-beta\n- z"), [{ version: "2.0.0", changes: ["y"] }]);
});

test("a new version is found once a day, with everything since yours", async (t) => {
  const { answer, options } = await github(t);
  const updates = new Updates(options);
  const [found] = await Promise.all([updates.check(), updates.check()]);
  assert.equal(found.latest, "1.10.0");
  assert.deepEqual(found.releases, [{ version: "1.10.0", changes: ["Newest thing"] }, { version: "1.9.0", changes: ["Older thing"] }]);
  // Also after a restart.
  assert.equal((await new Updates(options).check()).latest, "1.10.0");
  assert.equal(answer.asked, 1);
  await updates.check(true);
  assert.equal(answer.asked, 2);
  // Nothing is left to tell after the update.
  assert.deepEqual((await new Updates({ ...options, version: "1.10.0" }).check()).releases, []);
});

test("switched off, it only looks when someone asks", async (t) => {
  const { answer, options } = await github(t);
  new Updates(options).setAuto(false);
  const updates = new Updates(options);
  assert.equal((await updates.check()).auto, false);
  assert.equal(answer.asked, undefined);
  assert.equal((await updates.check(true)).latest, "1.10.0");
});

test("a problem at GitHub is only shown to someone who asked", async (t) => {
  const { answer, options } = await github(t, { status: 503, text: "" });
  const updates = new Updates(options);
  assert.equal((await updates.check()).latest, "1.2.0");
  await updates.check();
  assert.equal(answer.asked, 1);
  await assert.rejects(updates.check(true), /503/);
  Object.assign(answer, { status: 200, text: "<html>Hello</html>" });
  await assert.rejects(updates.check(true), /no versions/);
});

test("the command fits how OSSite was installed", () => {
  const how = (install) => new Updates({ version: "1.0.0", install }).how().commands;
  assert.match(how({}), /npm start/);
  assert.equal(how({ docker: true, folder: "/root/OSSite" }), "cd /root/OSSite && git pull && bash install/docker.sh");
  for (const folder of ["", "/a b", "/x;reboot", "/$(id)"]) assert.equal(how({ docker: true, folder }), "git pull && mkdir -p sites\ndocker compose up -d --build");
  const fork = new Updates({ version: "1.0.0", repository: "git+https://github.com/me/my-site.git" });
  assert.equal(fork.source, "https://raw.githubusercontent.com/me/my-site/HEAD/CHANGELOG.md");
});
