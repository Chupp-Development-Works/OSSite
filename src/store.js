import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fromBoxes, toBoxes } from "./code.js";
import { SiteError } from "./errors.js";
import { addMenuLink, escapeHtml, linksTo, removeMenuLinks, renameLinks, unescapeHtml } from "./links.js";
import { templates } from "./templates.js";
import { tidyCss, tidyHtml } from "./tidy.js";

const FONT = { "hanken-grotesk.woff2": "./fonts/sans.woff2", "hanken-grotesk-license.txt": "./fonts/OFL.txt" };
const STARTER = fileURLToPath(new URL("../starter", import.meta.url));

/** Files a site can hold, and what they're served as. */
export const ASSET_TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  svg: "image/svg+xml", ico: "image/x-icon", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg",
  woff: "font/woff", woff2: "font/woff2", pdf: "application/pdf", txt: "text/plain; charset=utf-8",
};
/** Cloudflare Pages takes files up to this size. */
export const MAX_ASSET = 25 * 1024 * 1024;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;
const ASSET = /^[a-z0-9][a-z0-9_-]{0,80}\.([a-z0-9]{2,5})$/;
// Windows can't make files with these names, whatever their extension.
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/;
const PROJECT = /^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/;

const assetStem = (text) => {
  const base = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 60) || "file";
  return RESERVED.test(base) ? `${base}-file` : base;
};
/** Finds where a file is used. Another file's name can begin with the same letters. */
const addressOf = (name, flags = "") => new RegExp(`(?<![\\w-])assets/${name.replaceAll(".", "\\.")}(?![\\w-])`, flags);
export const isAssetName = (name) => typeof name === "string" && Boolean(ASSET_TYPES[ASSET.exec(name)?.[1]]);
export const isSlug = (slug) => typeof slug === "string" && SLUG.test(slug) && !RESERVED.test(slug);

function checkSlug(slug) {
  if (!isSlug(slug)) throw new SiteError("A page's address can only have lowercase letters, numbers and dashes.");
  return slug;
}

function text(value, name, max) {
  if (typeof value !== "string") throw new SiteError(`${name} is missing.`);
  if (value.length > max) throw new SiteError(`${name} is too long. The limit is ${max.toLocaleString("en")} characters.`);
  return value;
}

export function line(value, name, max) {
  const clean = text(value, name, max).replace(/\s+/g, " ").trim();
  return clean;
}

/**
 * One website, as a folder of plain files. It reads the files every time and keeps nothing
 * in memory, so you can edit them by hand or with Git while OSSite is open.
 */
export class Site {
  constructor(folder) {
    if (!existsSync(folder) || readdirSync(folder).every((name) => name === ".git" || name === ".gitkeep")) {
      mkdirSync(folder, { recursive: true });
      cpSync(STARTER, folder, { recursive: true });
      // Under its real name, it would also apply to the starter in OSSite's own repository.
      renameSync(join(folder, "gitignore"), join(folder, ".gitignore"));
    }
    this.root = realpathSync(folder);
    if (!existsSync(join(this.root, "site.json"))) {
      throw new SiteError(`${this.root} has files in it, but no site.json. Choose an empty folder, or one that OSSite made.`);
    }
    this.info();
  }

  /**
   * The path of a file in the site. A site can come from someone else's fork, so a link in it
   * that points out of the folder is refused: it could put your private files on the web.
   */
  path(...parts) {
    let path = this.root;
    for (const part of parts) {
      if (!part || part === "." || part === ".." || /[\\/\0]/.test(part)) throw new SiteError("That isn't a file in this site.");
      path = join(path, part);
      if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new SiteError(`${parts.join("/")} is a link to another place. Replace it with a real file.`);
      }
    }
    return path;
  }

  read(...parts) {
    const path = this.path(...parts);
    if (!existsSync(path)) throw new SiteError(`${parts.join("/")} is missing from the site's folder.`, 404, "missing_file");
    return readFileSync(path, "utf8");
  }

  readOptional(...parts) {
    return existsSync(this.path(...parts)) ? this.read(...parts) : "";
  }

  /** Writes beside the file first, so a crash can't leave half a page. */
  write(parts, content) {
    const path = this.path(...parts);
    mkdirSync(dirname(path), { recursive: true });
    const beside = `${path}.new`;
    writeFileSync(beside, content);
    renameSync(beside, path);
  }

  info() {
    let info;
    try {
      info = JSON.parse(this.read("site.json"));
    } catch (error) {
      if (error instanceof SiteError) throw error;
      throw new SiteError(`site.json isn't valid JSON: ${error.message}`);
    }
    const pages = Array.isArray(info?.pages) ? info.pages : [];
    const slugs = pages.map((page) => page?.slug);
    if (!slugs.every(isSlug) || new Set(slugs).size !== slugs.length || !slugs.includes("index")) {
      throw new SiteError('The pages in site.json need a different "slug" each, and one of them has to be "index".');
    }
    return {
      name: String(info.name ?? "My site"),
      language: String(info.language ?? "en"),
      icon: String(info.icon ?? ""),
      colors: Object.fromEntries(Object.entries(info.colors ?? {}).filter(([, color]) => /^#[0-9a-f]{6}$/.test(color))),
      project: String(info.project ?? ""),
      smooth: info.smooth !== false,
      themes: ["device", "button"].includes(info.themes) ? info.themes : "",
      pages: pages.map((page) => ({ slug: page.slug, title: String(page.title ?? page.slug), description: String(page.description ?? ""), folder: String(page.folder ?? "") })),
    };
  }

  writeInfo(info) {
    this.write(["site.json"], JSON.stringify(info, null, 2) + "\n");
  }

  find(info, slug) {
    const page = info.pages.find((one) => one.slug === slug);
    if (!page) throw new SiteError("That page doesn't exist any more.", 404, "missing_page");
    return page;
  }

  // Pages

  files(slug) {
    this.find(this.info(), slug);
    return {
      page: this.read("pages", `${slug}.html`),
      header: this.read("blocks", "header.html"),
      footer: this.read("blocks", "footer.html"),
      css: this.read("styles.css"),
    };
  }

  /** Changes whenever one of the files does, whoever changed it. */
  revision(files) {
    return createHash("sha256").update(JSON.stringify([files.page, files.header, files.footer, files.css])).digest("hex");
  }

  /** A page as the editor opens it. */
  open(slug) {
    const files = this.files(slug);
    return {
      page: toBoxes(files.page), header: toBoxes(files.header), footer: toBoxes(files.footer), css: files.css,
      revision: this.revision(files),
    };
  }

  save(slug, body) {
    const before = this.files(slug);
    const next = {
      page: tidyHtml(fromBoxes(text(body.page, "The page", 5e6))),
      header: tidyHtml(fromBoxes(text(body.header, "The header", 1e6))),
      footer: tidyHtml(fromBoxes(text(body.footer, "The footer", 1e6))),
      css: tidyCss(text(body.css, "The styles", 5e6)),
    };
    if (body.revision !== this.revision(before)) {
      throw new SiteError("This page was changed somewhere else after you opened it, such as in another tab.", 409, "changed_elsewhere");
    }
    const paths = { page: ["pages", `${slug}.html`], header: ["blocks", "header.html"], footer: ["blocks", "footer.html"], css: ["styles.css"] };
    for (const part of Object.keys(paths)) if (next[part] !== before[part]) this.write(paths[part], next[part]);
    return { revision: this.revision(next) };
  }

  addPage({ title, slug, menu, folder = "", template = "blank", html }) {
    const info = this.info();
    const name = line(title, "The page's name", 120);
    if (!name) throw new SiteError("Give the page a name.");
    if (html === undefined && !Object.hasOwn(templates, template)) throw new SiteError("Choose what the page starts with.");
    checkSlug(slug);
    if (info.pages.some((page) => page.slug === slug)) throw new SiteError("There's already a page with that address.", 409, "taken");
    const heading = name.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    const group = line(folder, "The folder", 60);
    this.write(["pages", `${slug}.html`], html === undefined ? `<main>\n${templates[template](heading)}\n</main>\n` : tidyHtml(fromBoxes(text(html, "The page", 5e6))));
    this.writeInfo({ ...info, pages: [...info.pages, { slug, title: name, description: "", folder: group }] });
    if (menu) this.write(["blocks", "header.html"], addMenuLink(this.read("blocks", "header.html"), slug, name, group));
    return { slug };
  }

  /** Every file that can hold a link. */
  linkFiles(info) {
    return [...info.pages.map((page) => ["pages", `${page.slug}.html`]), ["blocks", "header.html"], ["blocks", "footer.html"]];
  }

  updatePage(slug, { title, description, slug: next = slug, folder }) {
    const info = this.info();
    const page = this.find(info, slug);
    const name = line(title, "The page's name", 120);
    if (!name) throw new SiteError("Give the page a name.");
    page.title = name;
    page.description = line(description, "The description", 400);
    if (folder !== undefined && line(folder, "The folder", 60) !== page.folder) {
      page.folder = line(folder, "The folder", 60);
      // A page that's in the menu moves along, to the dropdown with the folder's name.
      const header = this.read("blocks", "header.html");
      const without = removeMenuLinks(header, slug);
      if (without !== header) this.write(["blocks", "header.html"], addMenuLink(without, slug, name, page.folder));
    }
    if (next !== slug) {
      if (slug === "index") throw new SiteError("The home page keeps its address.");
      checkSlug(next);
      if (info.pages.some((one) => one.slug === next)) throw new SiteError("There's already a page with that address.", 409, "taken");
      for (const file of this.linkFiles(info)) {
        const before = this.read(...file);
        const after = renameLinks(before, slug, next);
        if (after !== before) this.write(file, after);
      }
      renameSync(this.path("pages", `${slug}.html`), this.path("pages", `${next}.html`));
      page.slug = next;
    }
    this.writeInfo(info);
    return { slug: next };
  }

  /** The names of the pages with a link to this one in their own content. */
  linkedFrom(slug) {
    return this.info().pages.filter((page) => page.slug !== slug && linksTo(this.read("pages", `${page.slug}.html`), slug)).map((page) => page.title);
  }

  deletePage(slug) {
    const info = this.info();
    this.find(info, slug);
    if (slug === "index") throw new SiteError("A site needs its home page.");
    for (const file of [["blocks", "header.html"], ["blocks", "footer.html"]]) {
      const before = this.read(...file);
      const after = removeMenuLinks(before, slug);
      if (after !== before) this.write(file, after);
    }
    this.writeInfo({ ...info, pages: info.pages.filter((page) => page.slug !== slug) });
    rmSync(this.path("pages", `${slug}.html`), { force: true });
  }

  // Settings

  settings() {
    const { pages, ...info } = this.info();
    return { ...info, css: this.readOptional("custom.css"), head: this.readOptional("head.html") };
  }

  /** Settings that aren't given stay as they are. */
  saveSettings(given) {
    const info = this.info();
    const body = { ...this.settings(), ...given };
    if (body.icon && !this.assets().includes(body.icon)) throw new SiteError("The tab icon isn't in your site's files.");
    const project = line(body.project, "The Cloudflare project", 58);
    if (project && !PROJECT.test(project)) throw new SiteError("A Cloudflare project's name can only have lowercase letters, numbers and dashes.");
    const language = line(body.language, "The language", 20);
    if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(language)) throw new SiteError('The language has to be a code, such as "en" or "es-MX".');
    this.writeInfo({ ...info, name: line(body.name, "The site's name", 120) || "My site", language, icon: body.icon, colors: body.colors ?? {}, project, smooth: body.smooth !== false, themes: ["device", "button"].includes(body.themes) ? body.themes : "" });
    for (const [file, value, name] of [["custom.css", body.css, "Your CSS"], ["head.html", body.head, "The code for every page"]]) {
      if (text(value, name, 1e6) !== this.readOptional(file)) this.write([file], value);
    }
  }

  // Sections that someone kept to use again. Each is a file, with its name on the first line.

  saved() {
    const folder = this.path("saved");
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter((file) => /^[a-z0-9-]+\.html$/.test(file)).sort().map((file) => {
      const [first, ...rest] = this.read("saved", file).split("\n");
      const id = file.slice(0, -5);
      const name = /^<!-- (.*) -->$/.exec(first)?.[1];
      return { id, name: name ? unescapeHtml(name) : id, html: toBoxes((name ? rest : [first, ...rest]).join("\n")).trim() };
    });
  }

  keep({ name, html }) {
    const label = line(name, "The name", 60);
    if (!label) throw new SiteError("Give it a name.");
    const base = label.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    const stem = isSlug(base) ? base : "section";
    let id = stem;
    for (let i = 2; existsSync(this.path("saved", `${id}.html`)); i++) id = `${stem}-${i}`;
    // Two dashes would end the comment that holds the name.
    this.write(["saved", `${id}.html`], `<!-- ${escapeHtml(label).replace(/--+/g, "-")} -->\n${tidyHtml(fromBoxes(text(html, "The section", 2e6)))}`);
    return this.saved();
  }

  forget(id) {
    if (!isSlug(id)) throw new SiteError("That isn't there any more.", 404, "missing_file");
    rmSync(this.path("saved", `${id}.html`), { force: true });
    return this.saved();
  }

  // Images and other files

  assets() {
    const folder = this.path("assets");
    if (!existsSync(folder)) return [];
    return readdirSync(folder, { withFileTypes: true }).filter((file) => file.isFile() && ASSET_TYPES[ASSET.exec(file.name)?.[1]]).map((file) => file.name).sort();
  }

  assetPath(name) {
    if (!ASSET_TYPES[ASSET.exec(name)?.[1]]) throw new SiteError("That isn't a file in this site.", 404, "missing_file");
    const path = this.path("assets", name);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) throw new SiteError("That file doesn't exist any more.", 404, "missing_file");
    return path;
  }

  addAsset(original, bytes) {
    const dot = original.lastIndexOf(".");
    const extension = original.slice(dot + 1).toLowerCase();
    if (dot < 1 || !ASSET_TYPES[extension]) throw new SiteError(`${original} can't be added. These work: ${Object.keys(ASSET_TYPES).join(", ")}.`);
    if (!bytes.length) throw new SiteError(`${original} is empty.`);
    const stem = assetStem(original.slice(0, dot));
    let name = `${stem}.${extension}`;
    for (let i = 2; existsSync(this.path("assets", name)); i++) {
      if (readFileSync(this.assetPath(name)).equals(bytes)) return name;
      name = `${stem}-${i}.${extension}`;
    }
    this.write(["assets", name], bytes);
    return name;
  }

  /** Puts the font that comes with OSSite in the site, with its license. */
  addFont() {
    for (const [name, from] of Object.entries(FONT)) this.write(["assets", name], readFileSync(new URL(from, import.meta.url)));
  }

  /** Every file of the site that can have the address of another file in it. */
  assetFiles(info = this.info()) {
    const saved = existsSync(this.path("saved")) ? readdirSync(this.path("saved")).filter((name) => /^[a-z0-9-]+\.html$/.test(name)) : [];
    return [...info.pages.map((page) => ["pages", `${page.slug}.html`]), ["blocks", "header.html"], ["blocks", "footer.html"], ["styles.css"], ["custom.css"], ["head.html"], ...saved.map((name) => ["saved", name])];
  }

  /** The files someone added, each with the places that use it. */
  assetList() {
    const info = this.info();
    const texts = new Map(this.assetFiles(info).map((file) => [file.join("/"), this.readOptional(...file)]));
    const saved = new Map(this.saved().map(({ id, name }) => [`saved/${id}.html`, name]));
    const pages = info.pages.map(({ slug, title }) => ({ slug, title, html: texts.get(`pages/${slug}.html`) }));
    const parts = [{ title: "Header", html: texts.get("blocks/header.html") }, { title: "Footer", html: texts.get("blocks/footer.html") }];
    const place = ({ slug, title }) => (slug ? { slug, title } : { title });
    return this.assets().filter((name) => !Object.hasOwn(FONT, name)).map((name) => {
      const address = addressOf(name);
      const used = [...pages, ...parts].filter(({ html }) => address.test(html)).map(place);
      // Backgrounds are in the styles of the whole site. The id in the rule says where it is.
      for (const [, selector, body] of texts.get("styles.css").matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        if (!address.test(body)) continue;
        const ids = [...selector.matchAll(/#([\w-]+)/g)].map(([, id]) => `id="${id}"`);
        const there = [...pages, ...parts].filter(({ html }) => ids.some((id) => html.includes(id)));
        used.push(...(there.length ? there.map(place) : [{ title: "Styles" }]));
      }
      if (address.test(texts.get("custom.css")) || address.test(texts.get("head.html"))) used.push({ title: "Site settings" });
      if (info.icon === name) used.push({ title: "Favicon" });
      for (const [file, title] of saved) if (address.test(texts.get(file))) used.push({ title: `Saved: ${title}` });
      const { size, mtimeMs } = statSync(this.assetPath(name));
      return { name, size, added: mtimeMs, used: used.filter((one, at) => used.findIndex((other) => other.slug === one.slug && other.title === one.title) === at) };
    });
  }

  deleteAsset(name) {
    const path = this.assetPath(name);
    const used = this.assetList().find((one) => one.name === name)?.used ?? [];
    if (used.length) throw new SiteError(`${name} is still used here: ${used.map((one) => one.title).join(", ")}. Take it out there first, or replace it.`, 409, "in_use");
    rmSync(path);
  }

  /** Makes everything that uses one file use another one. */
  pointAt(from, to) {
    const info = this.info();
    for (const file of this.assetFiles(info)) {
      const before = this.readOptional(...file);
      const after = before.replace(addressOf(from, "g"), `assets/${to}`);
      if (after !== before) this.write(file, after);
    }
    if (info.icon === from) this.writeInfo({ ...info, icon: to });
  }

  renameAsset(from, given) {
    const path = this.assetPath(from);
    const extension = from.slice(from.lastIndexOf("."));
    const label = line(given, "The name", 100);
    const typed = label.toLowerCase().endsWith(extension) ? label.slice(0, -extension.length) : label;
    if (!typed.trim()) throw new SiteError("Give it a name.");
    const to = assetStem(typed) + extension;
    if (to === from) return from;
    if (existsSync(this.path("assets", to))) throw new SiteError(`There's already a file called ${to}.`, 409, "taken");
    // First a copy, so that there's no moment in which something has no picture.
    cpSync(path, this.path("assets", to), { preserveTimestamps: true });
    this.pointAt(from, to);
    rmSync(path);
    return to;
  }

  /** Another file that was just added takes the place of this one. */
  replaceAsset(from, to) {
    const path = this.assetPath(from);
    this.assetPath(to);
    if (from === to) return;
    this.pointAt(from, to);
    rmSync(path);
  }

  /** When one of its own files last changed. */
  edited() {
    const files = [["site.json"], ["styles.css"], ["custom.css"], ["head.html"], ...["pages", "blocks"].flatMap((folder) => (existsSync(this.path(folder)) ? readdirSync(this.path(folder)).map((name) => [folder, name]) : []))];
    return Math.max(...files.map((parts) => statSync(join(this.root, ...parts), { throwIfNoEntry: false })?.mtimeMs ?? 0));
  }

  // Things about this copy only. Git ignores them, so a fork starts without them.

  local() {
    try {
      return JSON.parse(this.readOptional(".ossite", "local.json") || "{}");
    } catch {
      return {};
    }
  }

  writeLocal(values) {
    this.write([".ossite", "local.json"], JSON.stringify({ ...this.local(), ...values }, null, 2) + "\n");
  }
}
