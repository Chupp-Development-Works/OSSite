import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { SiteError } from "./errors.js";
import { escapeHtml, unescapeHtml } from "./links.js";
import { isAssetName, isSlug, line, Site } from "./store.js";

/** A folder's name is the site's address in the editor. Names that need escaping there aren't used. */
const FOLDER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const DELETED = ".deleted";
const BRANDS = ".brands";
/** Those that belong to one copy only, so a copy of a site starts without them. */
const OWN = new Set([".ossite", ".git", "export"]);

const COLOR = /^#[0-9a-f]{6}$/i;
const COLORS = ["background", "text", "button", "link", "second"];
const SIZE = /^(?:none|\d{1,4}(?:\.\d{1,3})?(?:px|rem|em|%))$/;
const FONT = /^[\w\s"',.-]{0,300}$/;

const folderName = (name, other) => {
  const base = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return isSlug(base) ? base : other;
};

/** The first name in a row such as site, site-2, site-3 that isn't taken. */
const free = (stem, taken) => {
  let name = stem;
  for (let i = 2; taken(name); i++) name = `${stem}-${i}`;
  return name;
};

/** The name at the top of every page follows the site's name, unless it says something else on purpose. */
function renameHeader(site, names, next) {
  const header = site.readOptional("blocks", "header.html");
  const changed = header.replace(/(class="site-name"[^>]*>(?:\s*<img[^>]*>)?(?:\s*<span[^>]*>)?\s*)([^<]+?)(\s*<)/, (all, before, name, after) => (names.includes(unescapeHtml(name)) ? before + escapeHtml(next) + after : all));
  if (changed !== header) site.write(["blocks", "header.html"], changed);
}

/** Every site on this machine: the folders in one folder, and one that can be anywhere else. */
export class Sites {
  /** @param {{ folder: string, first?: string }} options */
  constructor({ folder, first = "" }) {
    this.folder = resolve(folder);
    this.first = first && resolve(first);
  }

  names(...inside) {
    const folder = join(this.folder, ...inside);
    if (!existsSync(folder)) return [];
    return readdirSync(folder, { withFileTypes: true }).filter((one) => one.isDirectory() && FOLDER.test(one.name) && existsSync(join(folder, one.name, inside[0] === BRANDS ? "brand.json" : "site.json"))).map((one) => one.name).sort();
  }

  /** The address of each site, and its folder. */
  folders() {
    const found = new Map(this.names().map((name) => [name, join(this.folder, name)]));
    if (this.first && existsSync(join(this.first, "site.json")) && ![...found.values()].includes(this.first)) {
      const name = basename(this.first);
      found.set(free(FOLDER.test(name) ? name : "site", (one) => found.has(one)), this.first);
    }
    return found;
  }

  get(id) {
    const folder = this.folders().get(id);
    if (!folder) throw new SiteError("That site isn't here any more.", 404, "missing_site");
    return new Site(folder);
  }

  list() {
    return [...this.folders()].map(([id, folder]) => {
      try {
        const site = new Site(folder);
        const { name, pages, project } = site.info();
        const { published, url = "", offline = false, group = "" } = site.local();
        return { id, name, group: String(group), pages: pages.length, project, url: /^https:\/\//.test(url) ? url : "", published: Boolean(published), offline: offline === true, edited: site.edited() };
      } catch (error) {
        // One broken site can't be a reason not to show the others.
        if (!(error instanceof SiteError)) throw error;
        return { id, name: id, group: "", pages: 0, project: "", url: "", published: false, offline: false, edited: 0, problem: error.message };
      }
    }).sort((a, b) => b.edited - a.edited);
  }

  /** Says what's wrong when the folder belongs to someone else, which happens with Docker. */
  writing(task) {
    try {
      mkdirSync(this.folder, { recursive: true });
      return task();
    } catch (error) {
      if (["EACCES", "EPERM", "EROFS"].includes(error.code)) {
        throw new SiteError(`OSSite can't write to the folder ${this.folder}. With Docker on a server, run "bash install/docker.sh" again. Otherwise, make the folder "sites" yours.`, 500, "no_access");
      }
      throw error;
    }
  }

  nextId(name) {
    const taken = this.folders();
    return free(folderName(name, "site"), (one) => taken.has(one) || existsSync(join(this.folder, one)));
  }

  create({ name, group = "" }) {
    const label = line(name, "The name", 120);
    if (!label) throw new SiteError("Give the site a name.");
    const theirs = line(group, "The group", 60);
    return this.writing(() => {
      const id = this.nextId(label);
      const site = new Site(join(this.folder, id));
      site.saveSettings({ name: label });
      renameHeader(site, ["My site"], label);
      if (theirs) site.writeLocal({ group: theirs });
      return id;
    });
  }

  copy(id) {
    const from = this.get(id);
    return this.writing(() => {
      const name = `${from.info().name.slice(0, 110)} copy`;
      const next = this.nextId(name);
      const folder = join(this.folder, next);
      cpSync(from.root, folder, { recursive: true, verbatimSymlinks: true, filter: (path) => !OWN.has(path.slice(from.root.length + 1)) });
      const site = new Site(folder);
      // With the same project, publishing the copy would replace the first one's website.
      site.saveSettings({ name, project: "" });
      const { group } = from.local();
      if (group) site.writeLocal({ group });
      return next;
    });
  }

  change(id, { name, group }) {
    const site = this.get(id);
    if (name !== undefined) {
      const label = line(name, "The name", 120);
      if (!label) throw new SiteError("Give the site a name.");
      const old = site.info().name;
      if (label !== old) {
        site.saveSettings({ name: label });
        renameHeader(site, [old, old.replace(/ copy$/, "")], label);
      }
    }
    if (group !== undefined) {
      const theirs = line(group, "The group", 60);
      if (theirs !== (site.local().group ?? "")) site.writeLocal({ group: theirs });
    }
  }

  // Deleted sites are kept until someone deletes them for good

  /** A folder that Docker shares can't be moved itself, so then what's in it goes. */
  move(from, to) {
    mkdirSync(join(to, ".."), { recursive: true });
    try {
      return renameSync(from, to);
    } catch (error) {
      if (!["EXDEV", "EBUSY", "EPERM", "EACCES"].includes(error.code)) throw error;
    }
    try {
      cpSync(from, to, { recursive: true, verbatimSymlinks: true });
    } catch (error) {
      rmSync(to, { recursive: true, force: true });
      throw error;
    }
    for (const name of readdirSync(from)) rmSync(join(from, name), { recursive: true, force: true });
  }

  delete(id) {
    const folder = this.folders().get(id);
    if (!folder) throw new SiteError("That site isn't here any more.", 404, "missing_site");
    this.writing(() => this.move(folder, join(this.folder, DELETED, free(id, (one) => existsSync(join(this.folder, DELETED, one))))));
  }

  deleted() {
    return this.names(DELETED).map((id) => {
      try {
        return { id, name: new Site(join(this.folder, DELETED, id)).info().name };
      } catch {
        return { id, name: id };
      }
    });
  }

  deletedFolder(id) {
    if (!this.names(DELETED).includes(id)) throw new SiteError("That site isn't here any more.", 404, "missing_site");
    return join(this.folder, DELETED, id);
  }

  putBack(id) {
    const folder = this.deletedFolder(id);
    const taken = this.folders();
    const to = free(id, (one) => taken.has(one) || existsSync(join(this.folder, one)));
    this.writing(() => this.move(folder, join(this.folder, to)));
    return to;
  }

  deleteForGood(id) {
    const folder = this.deletedFolder(id);
    this.writing(() => rmSync(folder, { recursive: true, force: true }));
  }

  // Brands: a look with its logo, to use on more than one site

  brands() {
    return this.names(BRANDS).flatMap((id) => {
      try {
        return [{ id, ...this.brand(id) }];
      } catch {
        return []; // Changed by hand, and not readable any more.
      }
    });
  }

  brand(id) {
    if (!this.names(BRANDS).includes(id)) throw new SiteError("That brand isn't here any more.", 404, "missing_brand");
    return checkBrand(JSON.parse(readFileSync(join(this.folder, BRANDS, id, "brand.json"), "utf8")));
  }

  brandFile(id, name) {
    const { logo, icon } = this.brand(id);
    if (!name || ![logo, icon].includes(name)) throw new SiteError("There's nothing at this address.", 404, "not_found");
    const path = join(this.folder, BRANDS, id, name);
    if (!existsSync(path)) throw new SiteError("That file isn't there any more.", 404, "missing_file");
    return path;
  }

  /** Keeps a look. One with the same name is replaced. The logo comes from the site it's made on. */
  keepBrand(site, given) {
    const brand = checkBrand(given);
    const files = [...new Set([brand.logo, brand.icon].filter(Boolean))].map((name) => [name, readFileSync(site.assetPath(name))]);
    return this.writing(() => {
      const all = this.brands();
      const same = all.find((one) => one.name.toLowerCase() === brand.name.toLowerCase());
      const id = same?.id ?? free(folderName(brand.name, "brand"), (one) => existsSync(join(this.folder, BRANDS, one)));
      const folder = join(this.folder, BRANDS, id);
      const beside = `${folder}.new`;
      rmSync(beside, { recursive: true, force: true });
      mkdirSync(beside, { recursive: true });
      for (const [name, bytes] of files) writeFileSync(join(beside, name), bytes);
      writeFileSync(join(beside, "brand.json"), JSON.stringify(brand, null, 2) + "\n");
      rmSync(folder, { recursive: true, force: true });
      renameSync(beside, folder);
      return id;
    });
  }

  /** Puts a brand's logo and icon in a site, and says what they're called there. */
  bringBrand(site, id) {
    const brand = this.brand(id);
    const bring = (name) => name && site.addAsset(name, readFileSync(this.brandFile(id, name)));
    return { ...brand, logo: bring(brand.logo), icon: bring(brand.icon) };
  }

  deleteBrand(id) {
    this.brand(id);
    this.writing(() => rmSync(join(this.folder, BRANDS, id), { recursive: true, force: true }));
  }
}

function checkBrand(given) {
  const name = line(given.name, "The brand's name", 60);
  if (!name) throw new SiteError("Give the brand a name.");
  const brand = { name, colors: {}, showName: given.showName !== false };
  for (const role of COLORS) {
    if (!COLOR.test(given.colors?.[role])) throw new SiteError("A color of the brand is missing.");
    brand.colors[role] = given.colors[role].toLowerCase();
  }
  for (const key of ["font", "headings"]) {
    if (!FONT.test(given[key] ?? "")) throw new SiteError("That font's name can't be used in a brand.");
    brand[key] = given[key] ?? "";
  }
  for (const key of ["textSize", "width", "corners"]) {
    if (!SIZE.test(given[key])) throw new SiteError("A size of the brand is missing.");
    brand[key] = given[key];
  }
  for (const key of ["logo", "icon"]) {
    if (given[key] && !isAssetName(given[key])) throw new SiteError("The logo or favicon isn't a picture that can be used.");
    brand[key] = given[key] || "";
  }
  return brand;
}
