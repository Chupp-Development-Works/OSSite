import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { blake3 } from "../src/blake3.js";
import { build, exportSite } from "../src/build.js";
import { otherTheme, turn } from "../src/dark.js";
import { fromBoxes, toBoxes } from "../src/code.js";
import { START, complete, contrast, recolor } from "../src/editor/brand.js";
import { designs, looks, sections } from "../src/editor/sections.js";
import { parseLink, renameLinks } from "../src/links.js";
import { isSlug, Site } from "../src/store.js";
import { templates } from "../src/templates.js";
import { tidyCss, tidyHtml } from "../src/tidy.js";

function newSite(t) {
  const folder = mkdtempSync(join(tmpdir(), "ossite-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const site = new Site(folder);
  return { site, folder, read: (...parts) => readFileSync(join(folder, ...parts), "utf8") };
}
const page = (site, name, options) => build(site, options).files.get(name)().toString();
const refused = (code) => (error) => error.name === "Error" && error.code === code;

test("a new site is a folder of plain files", (t) => {
  const { folder, read } = newSite(t);
  assert.deepEqual(readdirSync(folder).sort(), [".gitignore", "blocks", "pages", "site.json", "styles.css"]);
  assert.match(read(".gitignore"), /^\.ossite\/\nexport\/$/m);
  assert.match(read("pages", "index.html"), /^<main>/);
});

test("a folder with other files in it is left alone", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "ossite-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "taxes.txt"), "mine");
  assert.throws(() => new Site(folder), /no site\.json/);
  assert.deepEqual(readdirSync(folder), ["taxes.txt"]);
});

test("editing the header on one page changes every page", (t) => {
  const { site } = newSite(t);
  const open = site.open("index");
  site.save("index", { ...open, header: open.header.replace("My site", "Corner Bakery") });
  for (const name of ["index.html", "about.html"]) assert.match(page(site, name), /Corner Bakery/);
  assert.match(site.open("about").header, /Corner Bakery/);
});

test("the footer is shared too, and a page's own content isn't", (t) => {
  const { site } = newSite(t);
  const open = site.open("about");
  site.save("about", { ...open, footer: "<footer>Open daily</footer>", page: "<main><h1>Only here</h1></main>" });
  assert.match(page(site, "index.html"), /Open daily/);
  assert.match(page(site, "about.html"), /Only here/);
  assert.doesNotMatch(page(site, "index.html"), /Only here/);
});

test("links keep working after a page is renamed", (t) => {
  const { site, folder, read } = newSite(t);
  const open = site.open("about");
  site.save("about", { ...open, page: `<main><a class="x" href="about.html#team">Team</a><a href='https://example.com/about.html'>Else</a></main>` });
  site.updatePage("about", { title: "Our story", description: "", slug: "our-story" });
  assert.ok(!existsSync(join(folder, "pages", "about.html")));
  assert.match(read("blocks", "header.html"), /href="our-story\.html"/);
  assert.match(read("pages", "index.html"), /href="our-story\.html"/);
  assert.match(read("pages", "our-story.html"), /href="our-story\.html#team"/);
  assert.match(read("pages", "our-story.html"), /https:\/\/example\.com\/about\.html/);
  assert.deepEqual(build(site).broken, []);
  assert.throws(() => site.updatePage("our-story", { title: "x", description: "", slug: "index" }), refused("taken"));
  assert.throws(() => site.updatePage("index", { title: "x", description: "", slug: "home" }), /home page/);
});

test("adding a page puts it in the menu, and deleting it takes it out", (t) => {
  const { site, read } = newSite(t);
  site.addPage({ title: "Prices & <hours>", slug: "prices", menu: true });
  assert.match(read("blocks", "header.html"), /<a href="prices\.html">Prices &amp; &lt;hours&gt;<\/a>/);
  assert.match(page(site, "prices.html"), /<h1>Prices &amp; &lt;hours&gt;<\/h1>/);
  assert.throws(() => site.addPage({ title: "Again", slug: "prices" }), refused("taken"));
  const open = site.open("index");
  site.save("index", { ...open, page: '<main><a href="prices.html">See prices</a></main>' });
  assert.deepEqual(site.linkedFrom("prices"), ["Home"]);
  site.deletePage("prices");
  assert.doesNotMatch(read("blocks", "header.html"), /prices/);
  assert.match(read("blocks", "header.html"), /about\.html/);
  assert.deepEqual(build(site).broken, [{ page: "Home", href: "prices.html" }]);
  assert.throws(() => site.deletePage("index"), /home page/);
});

test("a page that changed somewhere else isn't overwritten", (t) => {
  const { site, folder, read } = newSite(t);
  const open = site.open("index");
  writeFileSync(join(folder, "pages", "index.html"), "<main>By hand</main>\n");
  assert.throws(() => site.save("index", open), refused("changed_elsewhere"));
  assert.equal(read("pages", "index.html"), "<main>By hand</main>\n");
  const { revision } = site.save("index", { ...site.open("index"), page: "<main>Then here</main>" });
  site.save("index", { ...site.open("index"), revision });
});

test("names can't lead out of the site's folder", (t) => {
  const { site } = newSite(t);
  for (const slug of ["../secret", "a/b", "A", "", ".", "-a", "a-", "con", "a.b", "a\0", "x".repeat(61), null, {}]) assert.ok(!isSlug(slug), String(slug));
  assert.ok(isSlug("a") && isSlug("our-story-2") && isSlug("404"));
  assert.throws(() => site.addPage({ title: "x", slug: "../../x" }), /address/);
  assert.throws(() => site.open("../blocks/header"), refused("missing_page"));
  for (const name of ["../site.json", "..\\site.json", "/etc/passwd", "a/b.png", ".png", "x.html"]) assert.throws(() => site.assetPath(name), refused("missing_file"));
});

test("links to files outside a site aren't followed", { skip: process.platform === "win32" }, (t) => {
  const { site, folder } = newSite(t);
  const secret = join(mkdtempSync(join(tmpdir(), "ossite-")), "secret.png");
  writeFileSync(secret, "private");
  mkdirSync(join(folder, "assets"));
  symlinkSync(secret, join(folder, "assets", "photo.png"));
  assert.deepEqual(site.assets(), []);
  assert.throws(() => site.assetPath("photo.png"), /link to another place/);
  rmSync(join(folder, "pages", "about.html"));
  symlinkSync(secret, join(folder, "pages", "about.html"));
  assert.throws(() => build(site), /link to another place/);
  assert.throws(() => exportSite(site), /link to another place/);
});

test("export writes a site that works on any host", (t) => {
  const { site, folder, read } = newSite(t);
  site.addAsset("My Photo!.PNG", Buffer.from("png"));
  site.saveSettings({ ...site.settings(), name: 'A "good" site', language: "es", css: "body { color: red; }", head: "<script>count()</script>" });
  site.updatePage("about", { title: "About", description: 'Us & "them"' });
  const result = exportSite(site);
  assert.equal(result.files, 6);
  assert.deepEqual(readdirSync(join(folder, "export")).sort(), [".ossite-export", "about.html", "assets", "custom.css", "index.html", "menu.js", "styles.css"]);
  const about = read("export", "about.html");
  assert.match(about, /^<!doctype html>\n<html lang="es">/);
  assert.match(about, /<title>About - A &quot;good&quot; site<\/title>/);
  assert.match(about, /content="Us &amp; &quot;them&quot;"/);
  assert.match(about, /<script>count\(\)<\/script>\n<\/head>/);
  assert.match(about, /<a aria-current="page" href="about\.html">/);
  assert.equal(read("export", "assets", "my-photo.png"), "png");
  writeFileSync(join(folder, "export", "old.html"), "");
  exportSite(site);
  assert.ok(!existsSync(join(folder, "export", "old.html")));
});

test("export leaves a folder alone that it didn't make", (t) => {
  const { site, folder } = newSite(t);
  mkdirSync(join(folder, "export"));
  writeFileSync(join(folder, "export", "mine.txt"), "");
  assert.throws(() => exportSite(site), refused("export_taken"));
  assert.ok(existsSync(join(folder, "export", "mine.txt")));
});

test("links for Cloudflare Pages skip its redirects", (t) => {
  const { site } = newSite(t);
  const about = page(site, "about.html", { clean: true });
  assert.match(about, /href="\.\/about"/);
  assert.match(about, /href="\.\/"/);
  assert.doesNotMatch(about, /href="[a-z]+\.html"/);
  assert.match(page(site, "404.html", { clean: true }), /Page not found/);
  site.addPage({ title: "Lost", slug: "404" });
  assert.match(page(site, "404.html", { clean: true }), /<base href="\/">[\s\S]*<h1>Lost<\/h1>/);
});

test("files get safe names, and one in use can't be deleted", (t) => {
  const { site } = newSite(t);
  const add = (name, content = "x") => site.addAsset(name, Buffer.from(content));
  assert.equal(add("Ünï côde.jpg"), "uni-code.jpg");
  assert.equal(add("../../etc/passwd.png"), "etc-passwd.png");
  assert.equal(add("a.png", "1"), "a.png");
  assert.equal(add("a.png", "1"), "a.png");
  assert.equal(add("a.png", "2"), "a-2.png");
  assert.equal(add("con.png"), "con-file.png");
  assert.equal(add("日本.png"), "file.png");
  assert.throws(() => add("page.html"), /can't be added/);
  assert.throws(() => add("empty.png", ""), /empty/);
  const open = site.open("index");
  site.save("index", { ...open, page: '<main><img src="assets/a.png"></main>' });
  assert.throws(() => site.deleteAsset("a.png"), refused("in_use"));
  site.deleteAsset("a-2.png");
  assert.ok(!site.assets().includes("a-2.png"));
});

test("scripts stay in the file, and the editor only gets them as text", (t) => {
  const { site, read } = newSite(t);
  const html = '<main><p>Hi</p><script src="x.js" data-a="1>2"></script><!-- code --><div id="w">é</div><style>p{}</style><!-- /code --></main>';
  const boxes = toBoxes(html);
  assert.doesNotMatch(boxes, /<script|<style|id="w"/);
  assert.equal(boxes.match(/data-ossite-code/g).length, 2);
  site.save("index", { ...site.open("index"), page: boxes });
  assert.match(read("pages", "index.html"), /<script src="x\.js" data-a="1>2"><\/script>/);
  assert.match(read("pages", "index.html"), /<!-- code --><div id="w">é<\/div><style>p\{\}<\/style><!-- \/code -->/);
  assert.equal(toBoxes(fromBoxes(boxes)), boxes);
});

test("site.json is checked", (t) => {
  const { site, folder } = newSite(t);
  const set = (value) => writeFileSync(join(folder, "site.json"), value);
  set("{");
  assert.throws(() => site.info(), /valid JSON/);
  for (const pages of [[], [{ slug: "about" }], [{ slug: "index" }, { slug: "index" }], [{ slug: "index" }, { slug: "../x" }], "x"]) {
    set(JSON.stringify({ pages }));
    assert.throws(() => site.info(), /slug/);
  }
});

test("settings are checked", (t) => {
  const { site } = newSite(t);
  const now = site.settings();
  assert.throws(() => site.saveSettings({ ...now, project: "My Site" }), /project/);
  assert.throws(() => site.saveSettings({ ...now, language: '"><script>' }), /language/);
  site.saveSettings({ ...now, project: "my-site" });
  assert.equal(site.info().project, "my-site");
});

test("only links to pages count as links to pages", () => {
  assert.deepEqual(parseLink("about.html#a"), { slug: "about", explicit: true, rest: "#a" });
  assert.deepEqual(parseLink("./"), { slug: "index", explicit: true, rest: "" });
  assert.deepEqual(parseLink("/about?x=1"), { slug: "about", explicit: false, rest: "?x=1" });
  for (const href of ["#top", "?a", "", "mailto:a@example.com", "https://about.html", "//about.html", "assets/about.html", "tel:123"]) assert.equal(parseLink(href), null, href);
  const html = '<a title="a > b" href = about.html>x</a><img alt="href=about.html"><p>href="about.html"</p>';
  assert.equal(renameLinks(html, "about", "us"), '<a title="a > b" href = "us.html">x</a><img alt="href=about.html"><p>href="about.html"</p>');
});

test("tidying changes how files look, not what they mean", () => {
  assert.equal(tidyCss('.a{color:red;background:url("a;b{c}.png")}@media (max-width: 1px){.a{content:"}"}}'),
    '.a {\n  color:red;\n  background:url("a;b{c}.png")\n}\n\n@media (max-width: 1px) {\n  .a {\n    content:"}"\n  }\n}\n');
  const once = tidyCss(".a{b:c;}.d{e:f;}");
  assert.equal(tidyCss(once), once);
  assert.equal(tidyHtml("<main><h1>a</h1><p>b <a>c</a></p></main>"), "<main>\n<h1>a</h1>\n<p>b <a>c</a></p>\n</main>\n");
  assert.equal(tidyHtml("<main><p>a</p><pre>\n</pre></main>"), "<main><p>a</p><pre>\n</pre></main>\n");
});

test("the hash is BLAKE3", () => {
  // Made with the reference program, from bytes that count up to 250 and start again.
  const known = {
    0: "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262", 1: "2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213",
    64: "4eed7141ea4a5cd4b788606bd23f46e212af9cacebacdc7d1f4c6dc7f2511b98", 65: "de1e5fa0be70df6d2be8fffd0e99ceaa8eb6e8c93a63f2d8d1c30ecb6b263dee",
    1024: "42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7", 1025: "d00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444",
    3073: "7124b49501012f81cc7f11ca069ec9226cecb8a2c850cfe644e327d22d3e1cd3", 102400: "bc3e3d41a1146b069abffad3c0d44860cf664390afce4d9661f7902e7943e085",
  };
  for (const [length, hash] of Object.entries(known)) assert.equal(blake3(Uint8Array.from({ length }, (_, i) => i % 251)), hash, length);
});

test("the tab icon is in every page, and can't be deleted while it's used", (t) => {
  const { site } = newSite(t);
  site.addAsset("icon.png", Buffer.from("x"));
  assert.throws(() => site.saveSettings({ icon: "other.png" }));
  site.saveSettings({ icon: "icon.png" });
  assert.equal(site.settings().name, "My site", "settings that aren't given stay");
  assert.match(build(site).files.get("about.html")().toString(), /<link rel="icon" href="assets\/icon\.png">/);
  assert.throws(() => site.deleteAsset("icon.png"), refused("in_use"));
});

test("a page can start from any template", (t) => {
  const { site } = newSite(t);
  for (const template of Object.keys(templates)) {
    site.addPage({ title: "A <b> page", slug: `new-${template}`, menu: false, template });
    assert.match(site.open(`new-${template}`).page, /<h1>A &lt;b&gt; page<\/h1>/);
  }
  assert.throws(() => site.addPage({ title: "x", slug: "x", menu: false, template: "constructor" }));
});

test("a color theme can be changed and changed back", () => {
  const rules = Object.fromEntries([...readFileSync(new URL("../src/editor/sections.css", import.meta.url), "utf8").matchAll(/(\.[\w. -]+) \{ ([^{}]+) \}/g)].map(([, name, body]) => [name, Object.fromEntries(body.split(";").filter((one) => one.trim()).map((one) => one.split(/:(.*)/s).map((part) => part.trim())))]));
  let from = START;
  const move = (now, to) => Object.fromEntries(Object.entries(now).map(([name, style]) => [name, recolor(name, style, from, to)]));
  let now = rules;
  for (const look of [...Object.values(looks), looks.Ink]) {
    const to = complete(look);
    now = move(now, to);
    from = to;
    for (const [a, b] of [[to.text, to.background], [to.soft, to.background], [to.soft, to.tint], [to.text, to.tint]]) assert.ok(contrast(a, b) >= 4.5, `${JSON.stringify(look)}: ${a} on ${b}`);
  }
  assert.deepEqual(now, Object.fromEntries(Object.entries(rules).map(([name, style]) => [name, recolor(name, style, START, from)])));
});

test("every section a design uses is there, with its looks", () => {
  const css = readFileSync(new URL("../src/editor/sections.css", import.meta.url), "utf8") + readFileSync(new URL("../starter/styles.css", import.meta.url), "utf8");
  for (const design of designs) for (const part of design.parts) assert.ok(sections[part] && looks[design.look], part);
  for (const html of Object.values(sections)) for (const [, names] of html.matchAll(/class="([^"]+)"/g)) for (const name of names.split(" ")) assert.ok(css.includes(`.${name}`), name);
});

test("pages in a folder go in a dropdown of the menu", (t) => {
  const { site, read } = newSite(t);
  const header = () => read("blocks", "header.html");
  site.addPage({ title: "Web & more", slug: "web", menu: true, folder: "Services" });
  site.addPage({ title: "Print", slug: "print", menu: true, folder: "Services" });
  site.addPage({ title: "Hidden", slug: "hidden", menu: false, folder: "Services" });
  const folders = header().match(/<details class="menu-folder">[\s\S]*?<\/details>/g);
  assert.equal(folders.length, 1);
  assert.match(folders[0], /<summary>Services<\/summary>[\s\S]*web\.html">Web &amp; more<[\s\S]*print\.html/);
  assert.doesNotMatch(header(), /hidden\.html/);
  assert.equal(site.info().pages.find((one) => one.slug === "print").folder, "Services");

  site.updatePage("print", { title: "Print", description: "", folder: "A & B" });
  assert.match(header(), /<summary>A &amp; B<\/summary><div class="menu-list"><a href="print\.html">/);
  site.updatePage("print", { title: "Print", description: "" });
  assert.equal(site.info().pages.find((one) => one.slug === "print").folder, "A & B", "it stays when it isn't given");
  site.updatePage("print", { title: "Print", description: "", folder: "" });
  assert.doesNotMatch(header(), /A &amp; B/, "an empty dropdown goes away");
  assert.match(header(), /<a href="print\.html">Print<\/a>/);
  site.updatePage("web", { title: "Web", description: "", slug: "websites" });
  assert.match(header(), /websites\.html/);
  site.deletePage("websites");
  assert.doesNotMatch(header(), /menu-folder/);
  site.updatePage("hidden", { title: "Hidden", description: "", folder: "X" });
  assert.doesNotMatch(header(), /hidden\.html/, "a page that isn't in the menu stays out");
});

test("sections can be saved, and stay out of the website", (t) => {
  const { site, folder } = newSite(t);
  const saved = site.keep({ name: "Prices <2027>", html: '<section class="section">Kept</section>' });
  const list = Array.isArray(saved) ? saved : site.saved();
  assert.equal(list[0].name, "Prices <2027>");
  assert.match(list[0].html, /Kept/);
  site.keep({ name: "Prices <2027>", html: "<section>Second</section>" });
  assert.equal(site.saved().length, 2);
  assert.ok(![...build(site).files.keys()].some((name) => name.includes("saved")));
  for (const { id } of site.saved()) site.forget(id);
  assert.deepEqual(site.saved(), []);
  assert.throws(() => site.forget("../site"));
  assert.ok(existsSync(join(folder, "site.json")));
});

test("a page can start as a copy", (t) => {
  const { site } = newSite(t);
  site.addPage({ title: "Copy", slug: "copy", folder: "", menu: true, html: "<main><h1>Copied</h1></main>" });
  assert.match(site.open("copy").page, /Copied/);
});

test("links to a place on the same page scroll there", (t) => {
  const { site } = newSite(t);
  const open = site.open("index");
  site.save("index", { ...open, header: '<header class="site-header"><a href="index.html#prices">Prices</a><a href="about.html#us">Us</a></header>', page: '<main><section id="prices"><h1>Prices</h1></section></main>' });
  assert.match(page(site, "index.html"), /<a href="#prices">Prices<\/a><a href="about\.html#us">/);
  assert.match(page(site, "about.html"), /<a href="index\.html#prices">Prices<\/a><a href="#us">/);
  assert.match(page(site, "index.html", { clean: true }), /<a href="#prices">/);
  assert.match(page(site, "index.html"), /scroll-behavior:smooth[^<]*prefers-reduced-motion/);
  site.saveSettings({ smooth: false });
  assert.doesNotMatch(page(site, "index.html"), /scroll-behavior/);
  assert.equal(site.info().smooth, false);
});

test("a picture that nobody chose yet isn't on the website", (t) => {
  const { site } = newSite(t);
  // This is what GrapesJS puts there.
  const empty = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" viewBox="0 0 24 24" style="fill: rgba(0,0,0,0.15); transform: scale(0.75)">\n        <path d="M8.5 13.5l2.5"></path>\n      </svg>').toString("base64");
  site.save("index", { ...site.open("index"), page: `<main><section><img id="a" src="data:image/svg+xml;base64,${empty}" alt=""/><img src="assets/real.png"/></section></main>` });
  assert.equal(page(site, "index.html").match(/<img/g).length, 1);
  assert.match(page(site, "index.html"), /assets\/real\.png/);
});

// The dark and the light theme

test("a turned color is still easy to read, and comes back", () => {
  const dark = turn("#ffffff", true);
  for (const color of ["#1b2330", "#56617a", "#2456c4"]) assert.ok(contrast(turn(color, true), dark) >= 4.5, color);
  for (const color of ["#ffffff", "#f2f4f8", "#1b2330"]) assert.ok(contrast(turn(turn(color, true), false), color) < 1.05, color);
});

test("the other theme changes colors and nothing else", () => {
  const css = (text) => otherTheme(`.site{background-color:#fff;color:#000}${text}`).css.replace(/^.*?\.site\{.*?\}/, "");
  assert.equal(css(".a{padding:4px;font-size:18px}@font-face{src:url(a.woff2)}@import 'x.css';"), "");
  assert.equal(css(".a{border:1px solid black;color:rgba(0, 0, 0, .5)}"), ".a{border-color:#ffffff;color:#ffffff80}", "the size of a line stays with the rule that sets it");
  assert.equal(css("@media (max-width:600px){.a{color:#000;gap:0}}"), "@media (max-width:600px){.a{color:#ffffff}}");
  assert.equal(css("@media (prefers-color-scheme:dark){.a{color:#000}}"), "");
  assert.equal(css(".a{box-shadow:0 0 9px #000}"), "", "a shadow stays dark");
  assert.equal(css('.a{background-image:linear-gradient(#0d152699,#0d152699),url("assets/white.png");color:#fff}'), '.a{background-image:linear-gradient(#0d152699,#0d152699),url("assets/white.png");color:#fff}', "text on a picture");
  assert.equal(css(".b{background-color:#ff7a00;color:#fff}.b:hover{background-color:#e06a00}"), ".b{background-color:#ff7a00;color:#fff}.b:hover{background-color:#e06a00}", "a strong button");
  assert.equal(css('.a::after{content:"}</style><script>";color:#000}'), '.a::after{color:#ffffff}');
  assert.ok(!otherTheme('.a[title="</style>"]{color:#000}').css.includes("</"));
  assert.equal(css("/* .x{color:#000} */.a{background:none}"), ".a{background-image:none;background-color:transparent}");
});

test("a dark site gets a light theme, and only when it's switched on", (t) => {
  const { site } = newSite(t);
  assert.doesNotMatch(build(site).files.get("index.html")().toString(), /other-theme/);
  site.saveSettings({ themes: "device" });
  assert.match(build(site).files.get("index.html")().toString(), /data-theme="dark" media="\(prefers-color-scheme: dark\)"/);
  assert.ok(!build(site).files.has("theme.js"));
  site.saveSettings({ themes: "button", css: ".site{background-color:#101418}" });
  const { files } = build(site);
  assert.match(files.get("about.html")().toString(), /data-theme="light"[\s\S]*<script src="theme.js"><\/script>/);
  assert.ok(files.has("theme.js"));
});

// Managing images

/** A site that uses photo.png in every place there is, and photo-2.png nowhere. */
function withImages(t) {
  const made = newSite(t);
  const { site } = made;
  for (const name of ["photo.png", "photo.png", "back.jpg"]) site.addAsset(name, Buffer.from(name + Math.random()));
  const { revision, page, header, footer, css } = site.open("index");
  site.save("index", { revision, page: page.replace("</main>", '<section id="ab1"><img src="assets/photo.png"></section></main>'), header: header.replace("</header>", '<img src="assets/photo.png"></header>'), footer, css: `${css}#ab1{background-image:url("assets/back.jpg")}` });
  site.keep({ name: "Team", html: '<p><img src="assets/photo.png"></p>' });
  site.saveSettings({ icon: "photo.png", css: ".x{background:url(assets/photo.png)}" });
  return made;
}

test("the list of images says where each one is used", (t) => {
  const { site } = withImages(t);
  const used = Object.fromEntries(site.assetList().map((file) => [file.name, file.used.map((one) => one.title)]));
  assert.deepEqual(used, { "back.jpg": ["Home"], "photo-2.png": [], "photo.png": ["Home", "Header", "Site settings", "Favicon", "Saved: Team"] });
  assert.throws(() => site.deleteAsset("back.jpg"), /Home/);
  site.deleteAsset("photo-2.png");
});

test("everything follows an image that's renamed or replaced", (t) => {
  const { site, read, folder } = withImages(t);
  const places = [["pages", "index.html"], ["blocks", "header.html"], ["custom.css"], ["saved", "team.html"], ["site.json"]];
  assert.equal(site.renameAsset("photo.png", "Our Te\u0301am.PNG"), "our-team.png");
  for (const place of places) assert.match(read(...place), /our-team\.png/, place.join("/"));
  for (const place of places) assert.doesNotMatch(read(...place), /photo\.png/, place.join("/"));
  assert.throws(() => site.renameAsset("our-team.png", "photo-2"), refused("taken"));
  assert.throws(() => site.renameAsset("our-team.png", " "), /name/);
  assert.throws(() => site.renameAsset("../site.json", "x"), refused("missing_file"));
  const next = site.addAsset("new.webp", Buffer.from("new"));
  site.replaceAsset("our-team.png", next);
  for (const place of places) assert.match(read(...place), /new\.webp/, place.join("/"));
  site.replaceAsset("new.webp", "new.webp");
  assert.throws(() => site.replaceAsset("back.jpg", "not-there.png"), refused("missing_file"));
  assert.deepEqual(readdirSync(join(folder, "assets")), ["back.jpg", "new.webp", "photo-2.png"]);
});
