import { setupAccount } from "./account.js";
import { blocks } from "./blocks.js";
import { START, WHERE, complete, contrast, firstColor, fonts, recolor } from "./brand.js";
import { setupClipboard } from "./clipboard.js";
import { setupColumns, spanOf, STEPS } from "./columns.js";
import { $, api as shared, ApiError, ask, button, closeMenus, element, leave, leaving, list, menuOf, notice, openForm } from "./common.js";
import { setupDropdowns } from "./dropdown.js";
import { setupGrips, TEXTS } from "./grips.js";
import { setupOutlines } from "./outlines.js";
import { projectHtml, readProject, SHAPES } from "./projects.js";
import { fillName, fills, pictureFill, quick } from "./quick.js";
import { designs, looks, sections } from "./sections.js";
import { Timeline } from "./timeline.js";

// The site's own address is /sites/its-folder/, and what's asked of the server starts with that too.
const base = location.pathname;
const api = (method, path, body) => shared(method, `${base.slice(1)}${path}`, body);
let slug = new URLSearchParams(location.search).get("page") || "index";

// The editor

let site = await api("GET", "site").catch((error) => void notice(error.message));
if (!site) throw new Error("OSSite didn't start.");
if (!site.pages.some((page) => page.slug === slug)) {
  slug = "index";
  history.replaceState(null, "", base);
}
let here = site.pages.find((page) => page.slug === slug);

const { grapesjs } = window;
const asset = (name) => ({ src: `assets/${name}`, name, type: "image" });
const isImage = (name) => /\.(?:png|jpe?g|gif|webp|avif|svg|ico)$/.test(name);

/**
 * Photos from a phone are far larger than any screen, which makes a site slow. They get smaller
 * here, before they're sent. That also leaves out where they were taken.
 */
async function shrink(file) {
  const jpeg = file.type === "image/jpeg";
  if (!jpeg && file.type !== "image/png") return file;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(picture.width, picture.height));
    if (scale === 1 && !(jpeg && file.size > 700_000)) return file;
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
    const pen = canvas.getContext("2d");
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const smaller = await new Promise((done) => canvas.toBlob(done, file.type, 0.86));
    return smaller && smaller.size < file.size ? new File([smaller], file.name, { type: file.type }) : file;
  } catch {
    return file; // The browser can't read it, so it goes along as it is.
  }
}

async function upload(files) {
  const added = [];
  for (const file of files) {
    try {
      const { name } = await api("POST", `assets/${encodeURIComponent(file.name)}`, new Blob([await shrink(file)]));
      if (isImage(name)) added.push(asset(name));
    } catch (error) {
      notice(error.code === "too_large" ? `${file.name} is larger than 25 MB.` : error.message);
    }
  }
  editor.AssetManager.add(added);
  return added;
}

const editor = grapesjs.init({
  container: "#canvas",
  height: "100%",
  width: "auto",
  storageManager: false,
  // GrapesJS reports its use to its makers and loads icons from the web unless it's told not to.
  telemetry: false,
  cssIcons: "",
  noticeOnUnload: false,
  // styles.css is shared, so it has styles that this page doesn't use.
  keepUnusedStyles: true,
  protectedCss: "",
  avoidInlineStyle: true,
  panels: { defaults: [] },
  canvas: { styles: [`${base}custom.css`] },
  canvasCss: `
    .gjs-selected { outline-color: #a85800 !important; }
    [data-outlines] :is(main > section, body > header, body > footer) { outline: 2px solid #a8580073; outline-offset: -2px; }
    [data-outlines] .columns > * { outline: 2px dashed #3d74e0a6; outline-offset: 5px; }
    [data-outlines] main :is(h1, h2, h3, h4, h5, h6, p, ul, ol, blockquote, img, iframe, a.button, a.button-plain, a.button-white, hr, .spacer, [data-ossite-code], .card:not(.columns > *), .project) { outline: 1px solid #7d8aa066; outline-offset: 2px; }
    [data-outlines] .spacer { background: repeating-linear-gradient(135deg, #7d8aa026 0 8px, #7d8aa000 8px 16px); }
    .column:empty, .wrap:empty, .columns:empty, .tile:empty { min-height: 160px; display: grid; place-items: center; outline: 2px dashed #a85800a6; outline-offset: -4px; border-radius: 12px; background: #a858000d; }
    .column:empty::before, .wrap:empty::before, .columns:empty::before, .tile:empty::before { content: "Empty"; font: 600 16px/1.4 system-ui, sans-serif; color: #a85800; }
    .project-link::after { display: none !important; }
    [data-empty] { min-height: 96px; display: grid !important; place-content: center; margin: 24px; border: 3px dashed #a85800 !important; border-radius: 20px; background: #a858000d; text-align: center; cursor: pointer; }
    [data-empty]::before { content: attr(data-empty); font: 600 18px/1.4 system-ui, sans-serif; color: #a85800; }
    main:not(:has(> *)) { min-height: 65vh; display: grid; place-content: center; margin: 24px; padding: 40px; border: 3px dashed #a85800; border-radius: 20px; background: #a858000d; text-align: center; }
    main:not(:has(> *))::before { content: "Drop a block here"; font: 700 28px/1.4 system-ui, sans-serif; color: #a85800; }
    main:not(:has(> *))::after { content: "Or click one on the Add tab. A layout is a good start."; font: 400 18px/1.6 system-ui, sans-serif; opacity: .75; }
  `,
  // The editor's own policy keeps these from running. Dropping them would lose part of the site.
  parser: { optionsHtml: { allowUnsafeAttr: true, allowUnsafeAttrValue: true } },
  deviceManager: {
    default: "desktop",
    devices: [
      { id: "desktop", name: "Desktop", width: "" },
      { id: "tablet", name: "Tablet", width: "820px", widthMedia: "900px" },
      { id: "phone", name: "Phone", width: "390px", widthMedia: "600px" },
    ],
  },
  selectorManager: { componentFirst: true },
  blockManager: { appendTo: "#block-list", appendOnClick: (block) => addBlock(block) },
  layerManager: { appendTo: "#layers" },
  traitManager: { appendTo: "#traits" },
  styleManager: {
    appendTo: "#styles",
    sectors: [
      { name: "Text", open: true, properties: [{ extend: "font-family", options: Object.entries(fonts).map(([label, id]) => ({ id, label })) }, "font-size", "font-weight", "color", "line-height", "letter-spacing", "text-align", "text-decoration", "text-transform"] },
      { name: "Background and border", open: false, properties: ["background-color", "background", "border", "border-radius", "box-shadow", "opacity"] },
      { name: "Size and space", open: false, properties: ["width", "max-width", "height", "min-height", "margin", "padding"] },
      { name: "Layout", open: false, properties: ["display", "flex-direction", "justify-content", "align-items", "flex-wrap", "gap", "flex-grow", "position", "top", "right", "bottom", "left", "z-index", "overflow"] },
    ],
  },
  i18n: { messages: { en: { assetManager: { addButton: "Use this address", inputPlh: "Or paste the address of an image", modalTitle: "Choose a picture", uploadTitle: "Drop pictures here, or click to choose them" }, traitManager: { traits: { attributes: { alt: { placeholder: "For people who can't see it" } } } } } } },
  assetManager: {
    assets: site.assets.filter(isImage).map(asset),
    upload: "assets",
    uploadFile: (event) => upload([...(event.dataTransfer?.files ?? event.target.files)]),
  },
});

// Styles made for one element are tied to its id, and all pages share one stylesheet. GrapesJS
// only makes sure that ids differ on the page that's open, so these are long enough not to clash.
editor.Components.Component.getNewId = () => "i" + Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => (n % 36).toString(36)).join("");

setupDropdowns();

const pageNames = document.body.appendChild(element("datalist", "", { id: "page-names" }));

/** The ids that GrapesJS gives, which mean nothing to anyone. */
const AUTOMATIC = /^i(?=\w*\d)[a-z\d]{3,}$/;

/** A name for a section, so that links can lead to it. */
editor.TraitManager.addType("place-name", {
  createInput: () => element("input", "", { type: "text", placeholder: "Such as prices", maxLength: 40 }),
  onEvent({ elInput, component }) {
    let name = elInput.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[\d-]+|-+$/g, "");
    if (AUTOMATIC.test(name)) name = `at-${name}`;
    const taken = new Set([...editor.Canvas.getDocument().querySelectorAll("[id]")].filter((one) => one !== component.getEl()).map((one) => one.id));
    for (let i = 2, first = name; taken.has(name); i++) name = `${first}-${i}`;
    elInput.value = name;
    // Styles for this one are tied to its id, and move along with it.
    component.setId(name || editor.Components.Component.getNewId());
    drawNames();
  },
  onUpdate({ elInput, component }) {
    const id = component.getAttributes().id ?? "";
    elInput.value = AUTOMATIC.test(id) ? "" : id;
  },
});

/** An address field that offers the pages of the site. */
editor.TraitManager.addType("page-link", {
  createInput() {
    const input = element("input", "", { type: "text", placeholder: "Choose a page, or type an address" });
    input.setAttribute("list", "page-names");
    return input;
  },
  onEvent({ elInput, component }) {
    component.addAttributes({ href: elInput.value.trim() });
  },
  onUpdate({ elInput, component }) {
    elInput.value = component.getAttributes().href ?? "";
  },
});

editor.TraitManager.addType("choose-picture", {
  noLabel: true,
  createInput: ({ component }) => element("button", "Choose a picture", { type: "button", className: "choose-picture", onclick: () => editor.runCommand("open-assets", { target: component, types: ["image"], accept: "image/*" }) }),
});

/** The link around a picture, if there's one with nothing else in it. */
const linkAround = (picture) => {
  const around = columns.unitOf(picture);
  return around === picture ? null : around;
};

/** Makes a picture lead somewhere, without having to know that a link goes around it. */
editor.TraitManager.addType("picture-link", {
  createInput() {
    const input = element("input", "", { type: "text", placeholder: "Nowhere" });
    input.setAttribute("list", "page-names");
    return input;
  },
  onEvent({ elInput, component }) {
    const href = elInput.value.trim();
    const around = linkAround(component);
    if (href && around) return void around.addAttributes({ href });
    if (!href && !around) return;
    if (href) {
      const [link] = component.parent().append(`<a href="${escapeHtml(href)}"></a>`, { at: component.index() });
      component.move(link, { at: 0 });
    } else {
      component.move(around.parent(), { at: around.index() });
      around.remove();
    }
    editor.select(component);
  },
  onUpdate({ elInput, component }) {
    elInput.value = linkAround(component)?.getAttributes().href ?? "";
  },
});

// "Div" says nothing to most people.
const NAMES = [[".projects", "Projects"], [".project", "Project"], [".columns", "Columns"], [".column.card, .card", "Box"], [".column", "Column"], [".wrap", "Content"], ["h1, h2, h3, h4, h5, h6", "Heading"], ["p", "Text"], ["a.button, a.button-plain, a.button-white", "Button"], ["a", "Link"], ["img", "Image"], ["ul, ol", "List"], ["li", "List item"], ["blockquote", "Quote"], ["hr", "Line"], [".spacer", "Space"], ["nav", "Menu"], ["div", "Box"], ["span, strong, em, b, i, small", "Words"]];
const { prototype } = editor.Components.Component;
const ownName = prototype.getName;
prototype.getName = function getName(...given) {
  const element = this.getEl?.();
  if (this.get("custom-name") || element?.nodeType !== 1) return ownName.apply(this, given);
  if (element.matches("section")) {
    const words = element.querySelector("h1, h2, h3")?.textContent.replace(/\s+/g, " ").trim();
    return words ? `Section: ${words.length > 26 ? `${words.slice(0, 24).trim()}...` : words}` : "Section";
  }
  return NAMES.find(([selector]) => element.matches(selector))?.[1] ?? ownName.apply(this, given);
};

editor.Components.addType("link", {
  model: {
    defaults: {
      traits: [
        { type: "page-link", name: "href", label: "Goes to" },
        { type: "select", name: "target", label: "Opens in", options: [{ id: "", label: "The same tab" }, { id: "_blank", label: "A new tab" }] },
      ],
    },
  },
});

// A section only goes between other sections. Wherever it's let go, it lands in the nearest gap.
editor.Components.addType("page-section", {
  isComponent: (el) => el.tagName === "SECTION" && { type: "page-section" },
  model: { defaults: { tagName: "section", name: "Section", badgable: false, traits: [{ type: "place-name", name: "place", label: "Name, for links to it" }], draggable: (_, target) => target === parts.page } },
});

editor.Components.addType("image", {
  model: { defaults: { traits: [
    { type: "choose-picture", name: "picture", label: false },
    { type: "text", name: "alt", label: "Describe it", placeholder: "For people who can't see it" },
    { type: "picture-link", name: "opens", label: "Goes to when clicked" },
  ] } },
});

const YOUTUBE = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/;
editor.Components.addType("embed", {
  isComponent: (el) => el.tagName === "IFRAME" && { type: "embed" },
  model: {
    defaults: {
      tagName: "iframe", name: "Video", droppable: false,
      attributes: { class: "video", title: "Video", allowfullscreen: true, loading: "lazy" },
      traits: [{ type: "video-address", name: "src", label: "Video" }, { type: "text", name: "title", label: "Describe it" }],
    },
  },
  view: {
    // A running video would take the clicks that are meant to select it.
    onRender: ({ el }) => void (el.style.pointerEvents = "none"),
  },
});
editor.TraitManager.addType("video-address", {
  createInput: () => element("input", "", { type: "text", placeholder: "Paste a YouTube link" }),
  onEvent({ elInput, component }) {
    const given = elInput.value.trim();
    const [, id] = YOUTUBE.exec(given) ?? [];
    component.addAttributes({ src: id ? `https://www.youtube-nocookie.com/embed/${id}` : /^https:\/\//.test(given) ? given : "" });
  },
  onUpdate({ elInput, component }) {
    elInput.value = component.getAttributes().src ?? "";
  },
});

const decode = (encoded) => new TextDecoder().decode(Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)));
const encode = (code) => btoa(Array.from(new TextEncoder().encode(code), (byte) => String.fromCharCode(byte)).join(""));

/** Code is only ever text in here. The server puts it into the file. */
editor.Components.addType("code", {
  isComponent: (el) => el.hasAttribute?.("data-ossite-code") && { type: "code" },
  model: {
    defaults: {
      name: "Custom code", droppable: false, attributes: { "data-ossite-code": "" },
      traits: [{ type: "button", label: false, text: "Edit the code", full: true, command: (it) => it.runCommand("edit-code") }],
    },
  },
  view: {
    events: { dblclick: "edit" },
    edit() {
      editor.runCommand("edit-code");
    },
    init() {
      this.listenTo(this.model, "change:attributes", this.show);
    },
    onRender() {
      this.show();
    },
    show() {
      const code = decode(this.model.getAttributes()["data-ossite-code"] ?? "").trim();
      const first = code.replace(/\s+/g, " ").slice(0, 60);
      this.el.style.cssText = "padding:16px;border:2px dashed #a85800;border-radius:8px;background:#fff8ec;color:#1b2330;font:14px/1.5 ui-monospace,monospace;overflow-wrap:anywhere";
      this.el.textContent = code ? `Custom code: ${first}${code.length > 60 ? "..." : ""}` : "Custom code. Double-click to write it.";
    },
  },
});
editor.Commands.add("edit-code", () => {
  const selected = editor.getSelected();
  if (selected?.get("type") !== "code") return;
  openForm("#dialog-code", { code: decode(selected.getAttributes()["data-ossite-code"] ?? "") }, ({ code }) => selected.addAttributes({ "data-ossite-code": encode(code) }));
});

/** The header, the page and the footer that are on screen. */
const parts = {};
const columns = setupColumns({ editor, frame: $("#canvas"), parts });
const isSectionBlock = (block) => String(block?.get("content")).startsWith("<section");

const SAVED = { id: "Saved", label: "Saved", open: true, order: 3 };
for (const [category, items] of blocks) {
  for (const [id, label, media, content] of items) {
    // Dropping an image opens the list to choose it from.
    editor.Blocks.add(id, { label, media, content, category: { id: category, label: category, open: category !== "Ready-made", order: { Layout: 1, Elements: 2 }[category] ?? 4 }, select: true, activate: id === "image" });
  }
}

/**
 * The looks of a finished section are only copied to the site once it's used, in the site's own
 * colors. After that they belong to the site, and can be changed like any other.
 */
const chunks = new Map((await (await fetch("/editor/sections.css")).text()).split(/\/\* @/).slice(1).map((part) => {
  const [name, css] = part.split(/ \*\/\n/);
  return [name, css];
}));
const rules = () => [...editor.Css.getAll().models];
const nameOf = (rule) => rule.selectorsToString({ skipState: true }) || rule.get("selectorsAdd") || "";

function bringLooks(html) {
  const used = new Set([...html.matchAll(/\sclass="([^"]*)"/g)].flatMap(([, names]) => names.split(/\s+/)));
  const known = rules().map((rule) => rule.selectorsToString()).join("\n");
  for (const [name, css] of chunks) {
    if (!used.has(name) || new RegExp(`\\.${name}(?![\\w-])`).test(known)) continue;
    for (const rule of editor.Css.addRules(css)) rule.setStyle(recolor(nameOf(rule), rule.getStyle(), START, colors()));
  }
}

/**
 * Styles for one thing are tied to its id. A copy gets ids and styles of its own, so changing it
 * later leaves the first one alone.
 *
 * @param {object} [options]
 * @param {Record<string, { style: object, media: string, state: string }[]>} [options.styles] For something that isn't on this page: its styles.
 * @param {boolean} [options.keep] It was taken away from where it was, so it can have the same id.
 * @param {(from: string, to: string) => void} [options.was] Hears which id became which.
 */
function freshCopy(html, { styles, keep = false, was: tell } = {}) {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const one of body.querySelectorAll("[id]")) {
    const was = one.id;
    const own = styles ? styles[was] ?? [] : rules().filter((rule) => rule.selectorsToString({ skipState: true }) === `#${was}`).map((rule) => ({ style: rule.getStyle(), media: rule.get("mediaText") || "", state: rule.get("state") || "" }));
    const taken = styles && editor.Canvas.getDocument().getElementById(was);
    // An id that someone typed is a place that links lead to, so it stays, but only once on a page.
    if (!taken && (keep || (!own.length && !AUTOMATIC.test(was)))) {
      for (const { style, media, state } of own) editor.Css.setIdRule(was, { ...style }, { mediaText: media, state });
      tell?.(was, was);
      continue;
    }
    one.id = editor.Components.Component.getNewId();
    tell?.(was, one.id);
    for (const link of body.querySelectorAll(`a[href="#${CSS.escape(was)}"]`)) link.setAttribute("href", `#${one.id}`);
    for (const { style, media, state } of own) editor.Css.setIdRule(one.id, { ...style }, { mediaText: media, state });
  }
  return body.innerHTML.trim();
}

/** What's right under the page. Loose text between sections has no size, so it's left out. */
const pieces = () => parts.page.components().models.filter((one) => one.getEl()?.nodeType === 1);

/** The part of the page that's right under it, such as a section, that holds this. */
function partOfPage(component) {
  let it = component;
  while (it && it.parent() !== parts.page) it = it.parent();
  return it;
}

/** Gives something that sits straight on the page a section around it, so it has room and lines up. */
function giveSection(component) {
  if (component.parent() !== parts.page || component.get("tagName") === "section") return;
  const [section] = parts.page.append('<section class="section"><div class="wrap"></div></section>', { at: component.index() });
  component.move(section.components().at(0), { at: 0 });
  editor.select(component);
}

/** The first empty column in what's selected. Elsewhere, a block goes after what's selected. */
function nextColumn(from) {
  if (!from?.getEl()?.matches("section, .wrap, .columns, .column")) return null;
  return [from, ...from.find(".column")].find((one) => one.getClasses().includes("column") && !one.components().length) ?? null;
}

/** A click on a block puts it after what's selected, or at the end of the page. */
function addBlock(block, { at: given } = {}) {
  const content = block.get("kept") ? freshCopy(block.get("content")) : block.get("content");
  const html = typeof content === "string" ? content : "";
  bringLooks(html);
  const selected = editor.getSelected();
  let place = parts.page;
  let at;
  if (html.startsWith("<section")) {
    const near = selected && partOfPage(selected);
    if (near) at = near.index() + 1;
    at = given ?? at;
  } else {
    const boxes = "section, main, div, header, footer";
    const free = nextColumn(selected && selected !== editor.getWrapper() ? selected : pieces().at(-1));
    if (free) place = free;
    else if (selected && selected !== editor.getWrapper()) {
      place = selected;
      while (!place.getEl()?.matches(boxes)) {
        at = place.index() + 1;
        place = place.parent();
      }
    } else place = pieces().findLast((one) => one.get("tagName") === "section") ?? parts.page;
    // Only columns go in a row, so other things go under it.
    const inside = place.components().models.find((one) => one.getClasses?.().includes("wrap"));
    const row = [place, at === undefined && inside].find((one) => one && ["wrap", "columns"].every((name) => one.getClasses().includes(name)));
    if (row) {
      const [added] = parts.page.append(content);
      columns.place(added, { kind: "row", wrap: row, before: null, place: { start: 1, span: STEPS } });
      return finish(block, added);
    }
    if (place.getClasses().includes("columns") && place.parent()) {
      at = place.index() + 1;
      place = place.parent();
    }
    // A section keeps its content in one centered box.
    const box = at === undefined && place.components().models.length === 1 && place.components().at(0);
    if (box && box.getClasses().includes("wrap")) place = box;
  }
  const [added] = place.append(content, at === undefined ? {} : { at });
  giveSection(added);
  finish(block, added);
}

/** Shows what was just added, and asks for what it needs. */
function finish(block, added) {
  roomBetweenButtons();
  editor.select(added);
  editor.Canvas.scrollTo(added, { behavior: "smooth", block: "nearest" });
  if (block.get("activate")) editor.runCommand("open-assets", { target: added, types: ["image"], accept: "image/*" });
  if (block.getId() === "projects") openProjects(added);
}
// Where a block is held, inside the page. GrapesJS drops nothing near an edge or between two
// things, so then it goes to the nearest place that can hold it.
let held = null;
const hold = ({ clientX, clientY }) => (held = { x: clientX, y: clientY });
const letGo = (event) => {
  if (!event.relatedTarget) held = null;
};
editor.on("block:drag:start", (block) => {
  if (!isSectionBlock(block)) columns.start({ span: spanOf(block) });
  held = null;
  const page = editor.Canvas.getDocument();
  // Adding the same function twice does nothing, so this can run on every drag.
  page.addEventListener("dragover", hold, true);
  page.addEventListener("dragleave", letGo, true);
});
editor.on("block:drag:stop", (component, block) => {
  const landed = component && [component].flat().filter(Boolean);
  const spot = columns.stop();
  if (spot) {
    const [it] = landed?.length ? landed : parts.page.append(block.get("content"));
    bringLooks(it.toHTML());
    columns.place(it, spot);
    if (!landed?.length && block.get("activate")) editor.runCommand("open-assets", { target: it, types: ["image"], accept: "image/*" });
    return;
  }
  if (landed?.length && block.get("kept")) return void editor.select(landed[0].replaceWith(freshCopy(block.get("content")))[0]);
  if (landed?.length && block.getId() === "projects") setTimeout(openProjects, 0, landed[0]);
  if (landed?.length) {
    bringLooks(landed.map((one) => one.toHTML()).join(""));
    return landed.forEach(giveSection);
  }
  if (!held || !block) return;
  const list = pieces();
  const middle = (one) => {
    const { top, height } = one.getEl().getBoundingClientRect();
    return top + height / 2;
  };
  if (isSectionBlock(block)) return addBlock(block, { at: list.find((one) => held.y < middle(one))?.index() ?? parts.page.components().length });
  const near = list.toSorted((a, b) => Math.abs(middle(a) - held.y) - Math.abs(middle(b) - held.y))[0];
  editor.select(near ?? null);
  addBlock(block);
});

// The same for what's on the page already.
let old = null;
let dragged = null;
editor.on("component:drag:start", ({ target }) => {
  const it = [target].flat()[0];
  // A picture takes the link around it along.
  dragged = it && columns.unitOf(it);
  old = it && columns.remember(dragged);
  if (it?.getEl()?.matches?.("main *:not(section, .wrap, .columns)")) columns.start({ source: dragged });
});
editor.on("component:drag:end", ({ target }) => {
  const it = [target].flat()[0];
  const spot = columns.stop();
  if (it && dragged && dragged !== it) it.move(dragged, { at: 0 });
  if (spot && it) columns.place(dragged ?? it, spot, old);
  else if (it?.parent()) giveSection(it);
  old = null;
});

// Moving a section takes a button here, since dragging one as tall as the screen is hard.
for (const [name, step] of [["section-up", -1], ["section-down", 1]]) {
  editor.Commands.add(name, () => {
    const it = editor.getSelected();
    const to = it.index() + step;
    if (it.parent() !== parts.page || to < 0 || to >= parts.page.components().length) return;
    it.move(parts.page, { at: step > 0 ? to + 1 : to });
    editor.select(it);
    editor.Canvas.scrollTo(it, { behavior: "smooth", block: "nearest" });
  });
}
editor.Commands.add("section-below", () => {
  const [added] = parts.page.append('<section class="section"><div class="wrap"><div class="columns"><div class="column"></div></div></div></section>', { at: editor.getSelected().index() + 1 });
  editor.select(added.find(".column")[0]);
  editor.Canvas.scrollTo(added, { behavior: "smooth", block: "nearest" });
  openTab("blocks");
});
editor.Commands.add("add-beside", () => {
  editor.select(columns.addBeside(editor.getSelected()));
  openTab("blocks");
});
const arrow = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
/** Tools that are about one thing have a mark, so that they can hide while several are selected. */
const FOR_ALL = ["duplicate", "tlb-delete", "text-smaller", "text-bigger"];
const several = () => editor.getSelectedAll().length > 1;
const TOOLS = { "tlb-move": "Drag", "tlb-clone": "Duplicate", "tlb-delete": "Delete" };
const tool = (command, title, label) => ({ command, label, named: true, attributes: { title } });
editor.on("component:selected", (component) => {
  const tools = component.get("toolbar");
  const element = component.getEl();
  if (!tools?.length || !element?.matches || tools.some((one) => one.named)) return;
  const inPage = component.parent() === parts.page;
  // The header, the page and the footer stay, so tools for moving or deleting them do nothing.
  const fixed = Object.values(parts).includes(component);
  const own = fixed ? [] : tools.filter((one) => typeof one.command === "string" || !inPage).map((one) => ({ ...one, command: one.command === "tlb-clone" ? "duplicate" : one.command, named: true, attributes: { ...one.attributes, title: TOOLS[one.command] ?? "Select what it's in" } }));
  const more = [];
  if (component === parts.header) {
    const locked = isLocked();
    more.push(tool("lock-header", locked ? "Unlock it, so it scrolls away" : "Lock it at the top while scrolling", arrow(locked ? "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3" : "M6 11h12v9H6zM8.500 11V7a3.500 3.500 0 0 1 6.800-1.200")), tool("edit-menu", "Edit the menu", arrow("M5 7h14M5 12h14M5 17h8")));
  }
  if (inPage) {
    more.push(tool("section-up", "Move up", arrow("M12 19V5M6 11l6-6 6 6")), tool("section-down", "Move down", arrow("M12 5v14M6 13l6 6 6-6")),
      tool("section-below", "Add a section below", arrow("M12 5v14M5 12h14")), tool("section-keep", "Save to use again", arrow("M7 4h10v16l-5-4-5 4z")));
  }
  if (projectsIn(component)) more.push(tool("edit-projects", "Edit the projects", arrow("M5 7h14M5 12h14M5 17h8")));
  if (columns.canHaveBeside(component)) more.push(tool("add-beside", "Put something beside it", arrow("M4 5h7v14H4zM18 8v8M14 12h8")));
  if (element.matches(TEXTS)) more.push(tool("text-smaller", "Smaller text", '<b class="less">A</b>'), tool("text-bigger", "Bigger text", "<b>A</b>"));
  component.set("toolbar", [...more, ...own].map((one) => (FOR_ALL.includes(one.command) ? one : { ...one, attributes: { ...one.attributes, "data-one": "" } })));
});

editor.Commands.add("edit-menu", () => $("#open-menu").click());
editor.Commands.add("lock-header", () => {
  lockHeader(!isLocked());
  headerChanged();
});
/** Shows the lock the way it is now, in the toolbar and on the Style tab. */
function headerChanged() {
  editor.select();
  parts.header.unset("toolbar");
  parts.header.initToolbar();
  editor.select(parts.header);
}

// Sizes, right on the page

const { resizeText } = setupGrips({ editor, frame: $("#canvas"), columns, changed: () => {
  changed();
  drawQuick();
} });
const resizeAll = (step) => {
  for (const one of editor.getSelectedAll()) if (one.getEl()?.matches?.(TEXTS)) resizeText(one, step);
};
editor.Commands.add("text-smaller", () => resizeAll(-1));
editor.Commands.add("text-bigger", () => resizeAll(1));

// Sections to use again

function drawSaved() {
  for (const block of [...editor.Blocks.getAll().models]) if (block.get("kept")) editor.Blocks.remove(block);
  for (const { id, name, html } of site.saved) {
    const label = `<span>${escapeHtml(name)}</span><button type="button" class="forget" data-forget="${id}" title="Remove from here" aria-label="Remove ${escapeHtml(name)} from here">\u00d7</button>`;
    editor.Blocks.add(`saved-${id}`, { label, media: arrow("M7 4h10v16l-5-4-5 4z"), content: html, category: SAVED, select: true, kept: true, attributes: { title: name } });
  }
}
$("#block-list").addEventListener("click", async (event) => {
  const id = event.target.closest("[data-forget]")?.dataset.forget;
  if (!id) return;
  event.stopPropagation(); // A click on the block itself would add it.
  const { name } = site.saved.find((one) => one.id === id);
  if (!(await ask({ title: `Remove ${name}?`, message: ["It goes away from the Add tab. Pages that use it stay the way they are."], yes: "Remove", cancel: true, danger: true }))) return;
  try {
    ({ saved: site.saved } = await api("DELETE", `saved/${id}`));
    drawSaved();
  } catch (error) {
    notice(error.message);
  }
}, true);
editor.Commands.add("section-keep", () => {
  const section = editor.getSelected();
  openForm("#dialog-keep", { name: section.getEl().querySelector("h1, h2, h3")?.textContent.trim().slice(0, 60) ?? "" }, async ({ name }) => {
    ({ saved: site.saved } = await api("POST", "saved", { name, html: section.toHTML() }));
    drawSaved();
    openTab("blocks");
  });
});

// The list of projects

/** The list that this is, is in, or holds. */
const projectsIn = (component) => {
  for (let it = component; it?.getEl(); it = it.parent()) if (it.getEl().matches?.(".projects")) return it;
  return component.getEl()?.matches?.("section, .wrap") ? component.find(".projects")[0] ?? null : null;
};

const EXAMPLE = /^Your (?:first|second|third) project$/;

function openProjects(from) {
  const listed = projectsIn(from);
  if (!listed) return;
  const dialog = $("#dialog-projects");
  const box = $("#project-items");
  const advice = dialog.querySelector(".advice");
  const cards = listed.components().models.filter((one) => one.getEl()?.matches?.(".project"));
  // A card that isn't changed in here keeps its own HTML, with any looks it was given.
  const items = cards.map((card) => {
    const item = readProject(card.getEl());
    return { ...item, before: JSON.stringify(item), html: card.toHTML() };
  });
  const hadPictures = !cards.length || cards.some((card) => card.getEl().querySelector(".project-picture, .project-cover"));
  let open = null;
  advice.textContent = "";
  const field = (item, name, label, options = {}) => {
    const wrap = element("label", label);
    const input = element(options.tag ?? "input", "", { value: Array.isArray(item[name]) ? item[name].join(", ") : item[name], placeholder: options.placeholder ?? "", maxLength: options.max ?? 300, autocomplete: "off" });
    input.oninput = () => {
      item[name] = name === "tags" ? input.value.split(",").map((one) => one.trim()).filter(Boolean) : input.value;
      options.after?.();
    };
    if (options.list) input.setAttribute("list", options.list);
    wrap.append(input);
    return wrap;
  };
  const row = (item, i) => {
    const li = element("li");
    const head = element("div", "", { className: "head" });
    const name = element("button", item.name || "New project", { type: "button", className: "open", onclick: () => {
      open = open === item ? null : item;
      draw();
    } });
    name.setAttribute("aria-expanded", String(open === item));
    const button = (label, path, run, disabled) => {
      const it = element("button", "", { type: "button", className: "quiet", title: label, onclick: run, disabled: Boolean(disabled) });
      it.setAttribute("aria-label", label);
      it.innerHTML = arrow(path);
      return it;
    };
    const move = (to) => {
      items.splice(to, 0, ...items.splice(i, 1));
      draw();
    };
    const tools = element("span", "", { className: "menu-tools" });
    tools.append(button("Move up", "M12 19V5M6 11l6-6 6 6", () => move(i - 1), i === 0), button("Move down", "M12 5v14M6 13l6 6 6-6", () => move(i + 1), i === items.length - 1), button("Remove", "M6 6l12 12M18 6 6 18", () => {
      items.splice(i, 1);
      draw();
    }));
    head.append(name, tools);
    li.append(head);
    if (open === item) {
      const fields = element("div", "", { className: "fields" });
      const pair = (...both) => {
        const it = element("div", "", { className: "pair even" });
        it.append(...both);
        return it;
      };
      const choose = element("div", "", { className: "choose" });
      const thumb = element("img", "", { className: "thumb", src: item.picture, alt: "", hidden: !item.picture });
      const pick = element("label", item.picture ? "Change the picture" : "Choose a picture", { className: "button" });
      const file = element("input", "", { type: "file", accept: "image/*", onchange: async () => {
        const [added] = await upload([...file.files]);
        if (added) item.picture = added.src;
        draw();
      } });
      pick.append(file);
      choose.append(thumb, pick);
      if (item.picture) choose.append(element("button", "Remove it", { type: "button", className: "quiet", onclick: () => {
        item.picture = "";
        draw();
      } }));
      fields.append(pair(field(item, "name", "Name", { max: 120, after: () => (name.textContent = item.name || "New project") }), field(item, "status", "Label", { max: 40, placeholder: "Live, In progress, or nothing" })),
        field(item, "text", "What it is", { tag: "textarea", max: 600 }), field(item, "tags", "Made with", { placeholder: "Godot, Next.js" }),
        pair(field(item, "link", "Opens", { placeholder: "A page, or an address", list: "page-names" }), field(item, "code", "Its code", { placeholder: "https://github.com/..." })), choose);
      li.append(fields);
    }
    return li;
  };
  const draw = (focus) => {
    box.replaceChildren(...items.map(row));
    if (focus) box.querySelector(".fields input")?.focus();
  };
  $("#add-project").onclick = () => {
    open = { name: "", text: "", link: "", code: "", picture: "", tags: [], status: "" };
    items.push(open);
    draw(true);
  };
  const get = $("#github-get");
  get.onclick = async () => {
    get.disabled = true;
    advice.textContent = "Asking GitHub...";
    try {
      const { projects } = await shared("POST", "github", { name: $("#github-name").value });
      const added = projects.filter((one) => !items.some((item) => [item.code, item.link].filter(Boolean).some((address) => [one.code, one.link].includes(address))));
      // The examples have done their job once there's something real.
      if (added.length) items.splice(0, items.length, ...items.filter((item) => !EXAMPLE.test(item.name)));
      items.push(...added);
      open = null;
      advice.textContent = added.length ? `Added ${added.length}. Take out the ones you don't want to show.` : projects.length ? "They're all in the list already." : "There are no public projects there.";
      draw();
    } catch (error) {
      advice.textContent = error.message;
    } finally {
      get.disabled = false;
    }
  };
  $("#github-name").onkeydown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault(); // It would save the form.
    get.click();
  };
  draw();
  const classes = listed.getClasses();
  openForm("#dialog-projects", { shape: classes.includes("projects-list") ? "list" : classes.includes("projects-wide") ? "wide" : "cards", pictures: hadPictures }, async ({ shape, pictures }) => {
    const unnamed = items.find((item) => !item.name.trim());
    if (unnamed) {
      open = unnamed;
      draw(true);
      throw new Error("Give every project a name.");
    }
    const html = items.map(({ before, html: old, ...item }) => (old && pictures === hadPictures && JSON.stringify(item) === before ? old : projectHtml(item, pictures))).join("");
    bringLooks(`<div class="${SHAPES[shape]}">${html}</div>`);
    editor.select();
    listed.setClass([...classes.filter((one) => !one.startsWith("projects")), ...SHAPES[shape].split(" ")]);
    listed.components(html);
    editor.select(listed);
  });
}
editor.Commands.add("edit-projects", () => openProjects(editor.getSelected()));

// Changes to the look are for one thing, or for everything with the same name.

/** How strong a selector is, counted the way browsers do it. */
const strength = (selector) => {
  const count = (pattern) => (selector.match(pattern) ?? []).length;
  return count(/#[\w-]+/g) * 1e4 + count(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) * 100 + count(/(?:^|[\s>+~])[a-z][\w-]*|::[\w-]+/gi);
};
// GrapesJS puts styles for a tag, such as h1, before the ones for a name, such as .display, and
// leaves out ones such as ".feature h3". The Style tab would then show a size that isn't the one
// on the page.
editor.StyleManager.getParentRules = (target, { state = "" } = {}) => {
  const it = editor.getSelected()?.getEl();
  if (!it) return [];
  const width = (text) => parseInt(/\d+/.exec(text ?? "")?.[0] ?? 1e6, 10);
  const screen = width(editor.Devices.getSelected()?.getWidthMedia());
  const power = (rule) => Math.max(-1, ...rule.selectorsToString({ skipState: true }).split(",").map((one) => one.trim()).filter((one) => {
    try {
      return it.matches(one);
    } catch {
      return false;
    }
  }).map(strength));
  return rules().map((rule, i) => ({ rule, i, power: power(rule), width: width(rule.get("mediaText")) }))
    .filter((one) => one.rule !== target && one.power >= 0 && one.width >= screen && (one.rule.get("state") || "") === state && !["font-face", "keyframes"].includes(one.rule.get("atRuleType")))
    .sort((a, b) => b.power - a.power || a.width - b.width || b.i - a.i).map((one) => one.rule);
};

/** Puts styles on what's selected, for this one or all like it, and for the screen that's shown. */
function giveStyle(given) {
  const all = editor.getSelectedAll();
  for (const one of all) {
    editor.StyleManager.select(one);
    styleOne(given);
  }
  editor.StyleManager.select(all);
  drawQuick();
  if (given["background-color"] !== undefined || "background-image" in given) setTimeout(() => all.forEach(readable));
}

function styleOne(given) {
  let style = given;
  const fill = given["background-color"];
  if (fill !== undefined) {
    // Text that can't be read on the new background changes with it, unless its color was chosen.
    const own = editor.StyleManager.getSelected()?.getStyle().color;
    const { text, background, deep } = colors();
    const automatic = [text, background, deep, "#ffffff"];
    if (!own || automatic.includes(firstColor(own))) {
      const best = automatic.toSorted((a, b) => contrast(b, fill || background) - contrast(a, fill || background))[0];
      style = { ...given, color: fill && contrast(text, fill) < 4.5 ? best : "" };
    }
  }
  editor.StyleManager.addStyleTargets(style);
}

/** Quieter text has a color of its own. Where that can't be read on a new background, it follows the text around it. */
function readable(component) {
  const box = component?.getEl();
  if (!box?.isConnected || component === editor.getWrapper()) return;
  const inside = component.find(TEXTS).filter((one) => one.getEl() && !one.getEl().matches(".button, .button-plain, .button-white"));
  const own = (one) => editor.Css.getIdRule(one.getId());
  for (const one of inside) if (own(one)?.getStyle().color === "inherit") own(one).setStyle(Object.fromEntries(Object.entries(own(one).getStyle()).filter(([name]) => name !== "color")));
  const page = editor.Canvas.getWindow();
  const filled = (el) => {
    const { backgroundColor: color } = page.getComputedStyle(el);
    return color.endsWith(", 0)") ? null : firstColor(color);
  };
  // The words on a picture are white, on a darkened picture.
  const behind = fillName(page.getComputedStyle(box).backgroundImage) === "Picture" ? "#333333" : filled(box);
  if (!behind) return;
  for (const one of inside) {
    let el = one.getEl();
    while (el !== box && !filled(el)) el = el.parentElement;
    const color = firstColor(page.getComputedStyle(one.getEl()).color);
    if (el === box && color && contrast(color, behind) < 4) editor.Css.setIdRule(one.getId(), { ...own(one)?.getStyle(), color: "inherit" });
  }
}
const plain = (value) => String(value ?? "").replace(/\s+/g, "").toLowerCase();

/** The simple choices that make sense for everything that's selected. The one in use is marked. */
function drawQuick() {
  const selected = editor.getSelected();
  const it = selected?.getEl();
  const box = $("#quick");
  const focused = document.activeElement?.dataset.key;
  if (!it?.matches) return box.replaceChildren();
  const target = editor.StyleManager.getSelected();
  const from = [target, ...editor.StyleManager.getParentRules(target)].filter(Boolean).map((rule) => rule.getStyle());
  const now = (name) => from.find((style) => style[name] !== undefined && style[name] !== "")?.[name];
  const shown = now;
  const theme = colors();
  const all = editor.getSelectedAll();
  box.replaceChildren(...quick.filter((one) => all.every((each) => each.getEl()?.matches?.(one.for))).map((one) => {
    const choice = element("div", "", { className: "choice" });
    const label = element("span", one.label, { className: "label", id: `quick-${one.label.replace(/\W+/g, "-")}` });
    const row = element("div", "", { className: one.colors ? "swatches" : "group" });
    row.setAttribute("role", "group");
    row.setAttribute("aria-labelledby", label.id);
    const add = (text, active, style, options = {}) => {
      const button = element("button", options.color === undefined ? text : "", { type: "button", onclick: () => giveStyle(style) });
      button.dataset.key = `${one.label} ${text}`;
      button.setAttribute("aria-pressed", String(active));
      if (options.color !== undefined) {
        button.title = text;
        button.setAttribute("aria-label", text);
        if (options.color) button.style.setProperty("--shown", options.color);
        else button.className = "none";
      }
      row.append(button);
    };
    if (one.fills) {
      const now = fillName(shown("background-image"));
      // White words were for the picture, so they go with it.
      const without = now === "Picture" ? { color: "" } : {};
      for (const [name, make] of Object.entries(fills)) add(name, now === name, { ...make(theme), ...without });
      add("Picture", now === "Picture", {});
      row.lastElementChild.onclick = () => editor.AssetManager.open({ types: ["image"], accept: "image/*", select(asset, done) {
        giveStyle(pictureFill(asset.getSrc()));
        if (done) editor.AssetManager.close();
      } });
    } else if (one.colors) {
      const used = firstColor(now(one.colors));
      add("None", !used, { [one.colors]: "" }, { color: "" });
      const offered = { Background: theme.background, Tint: theme.tint, Text: theme.text, Soft: theme.soft, Main: theme.link, Accent: theme.second, Dark: theme.deep, White: "#ffffff" };
      const seen = new Set();
      for (const [name, color] of Object.entries(offered)) {
        if (seen.has(color)) continue;
        seen.add(color);
        add(name, used === color, { [one.colors]: color }, { color });
      }
      const own = element("label", "", { title: "Another color" });
      const input = element("input", "", { type: "color", value: used ?? "#ffffff", onchange: () => giveStyle({ [one.colors]: input.value }) });
      input.setAttribute("aria-label", "Another color");
      own.append(input);
      row.append(own);
    } else if (one.lock) {
      if (selected !== parts.header || several()) return "";
      for (const [name, on] of [["Scrolls away", false], ["Locked at the top", true]]) {
        add(name, isLocked() === on, {});
        row.lastElementChild.onclick = () => {
          lockHeader(on);
          headerChanged();
        };
      }
    } else if (one.inside) {
      const inners = all.map((each) => each.components().models.find((part) => part.getEl()?.matches?.(one.inside)));
      const inner = inners.at(-1);
      if (!inners.every(Boolean)) return "";
      const rule = editor.Css.getIdRule(inner.getId());
      const used = rule?.getStyle()["max-width"] ?? "";
      for (const [name, style] of one.steps) {
        add(name, plain(used) === plain(style["max-width"]), style);
        row.lastElementChild.onclick = () => {
          for (const each of inners) editor.Css.setIdRule(each.getId(), { ...editor.Css.getIdRule(each.getId())?.getStyle(), ...style }, { mediaText: "" });
          drawQuick();
        };
      }
    } else {
      // Each step can set several styles, but the first is enough to tell them apart.
      for (const [name, style] of one.steps) {
        const [[first, value]] = Object.entries(style).slice(one.label === "Width" ? 1 : 0);
        add(name, value === "" ? now(first) === undefined : plain(now(first)) === plain(value), style);
      }
    }
    choice.append(label, row);
    return choice;
  }));
  if (focused) box.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}

let scope = "one";
function setScope(next = scope) {
  scope = next;
  const selected = editor.getSelected();
  // The body isn't saved with a page, so its looks have to go to its name.
  const whole = selected === editor.getWrapper();
  editor.SelectorManager.setComponentFirst(scope === "one" && !whole);
  $("#scope").hidden = !selected || whole;
  $("#selectors").hidden = !selected || whole || scope === "one";
  $("#style-hint").textContent = !selected ? "Select something on the page to change its look." : whole ? "This changes the whole site. Branding has its colors and fonts." : several() ? (scope === "one" ? `Changes the ${editor.getSelectedAll().length} things you selected.` : "Changes everything like the things you selected, on your whole site.") : scope === "one" ? "Changes only the one you selected." : "Changes everything on your site with the names below.";
  for (const button of document.querySelectorAll("[data-scope]")) button.setAttribute("aria-pressed", String(button.dataset.scope === scope));
  if (selected) editor.StyleManager.select(editor.getSelectedAll());
  $("#canvas").classList.toggle("several", several());
  $("#exact").hidden = !selected;
  drawQuick();
}
editor.on("device:select", () => setTimeout(drawQuick));
for (const button of document.querySelectorAll("[data-scope]")) button.onclick = () => setScope(button.dataset.scope);
editor.on("component:selected component:deselected", () => setScope());

/**
 * Shift and a click adds something to what's selected, or takes it off again. GrapesJS only takes
 * what's between two things in the same box then, and nothing when they're in different ones.
 */
function selectMore(event) {
  if (event.button || !(event.shiftKey || event.ctrlKey || event.metaKey) || event.target.closest?.("[contenteditable=true]")) return;
  let el = event.target;
  while (el && !el.__gjsv) el = el.parentElement;
  let it = el?.__gjsv.model;
  while (it && !it.get("selectable")) it = it.parent();
  event.preventDefault();
  // Without this, the browser marks all the words in between.
  if (event.type === "mousedown") return;
  event.stopImmediatePropagation();
  toggle(it);
}

function toggle(it) {
  const wrapper = editor.getWrapper();
  if (!it || it === wrapper || Object.values(parts).includes(it)) return;
  // One thing inside another can't both be selected. The last click counts.
  const around = [wrapper, ...it.parents()];
  for (const one of editor.getSelectedAll()) if (around.includes(one)) editor.selectRemove(one);
  editor.selectToggle(it);
}

// The page

const PARTS = { header: "Header, on every page", page: "This page", footer: "Footer, on every page" };
let revision;
let last;

/** A file that was edited by hand can have more than one element at its top level. */
function single(html, tag) {
  const holder = new DOMParser().parseFromString(html, "text/html").body;
  return holder.children.length === 1 && holder.childElementCount === [...holder.childNodes].filter((node) => node.nodeType !== 3 || node.data.trim()).length ? html : `<${tag}>${html}</${tag}>`;
}

function show(files) {
  revision = files.revision;
  // With only a line break in it, GrapesJS would take an empty page for a piece of text, and
  // nothing can be dropped in one.
  const page = files.page.replace(/^(\s*<main\b[^>]*>)\s+(<\/main>\s*)$/, "$1$2");
  editor.setComponents(single(files.header, "header") + single(page, "main") + single(files.footer, "footer"));
  // This comes second, because GrapesJS also throws away the styles of everything it replaces.
  editor.setStyle(files.css);
  Object.keys(PARTS).forEach((part, i) => {
    parts[part] = editor.getWrapper().components().at(i);
    parts[part].set({ removable: false, draggable: false, copyable: false, name: PARTS[part], "custom-name": PARTS[part] });
  });
  // Only the three parts are saved, so nothing can go between them. The body itself is
  // styled through its one class, which every page has.
  const body = editor.getWrapper();
  body.set({ droppable: false, name: "Whole site", "custom-name": "Whole site" });
  body.setClass("site");
}

const current = () => ({
  header: parts.header.toHTML(), page: parts.page.toHTML(), footer: parts.footer.toHTML(),
  css: editor.getCss({ avoidProtected: true, keepUnusedStyles: true }),
});

const status = (text) => void ($("#saved").textContent = text);
let timer;
let saving = Promise.resolve();

function changed() {
  if (!last) return;
  status("Saving");
  clearTimeout(timer);
  timer = setTimeout(() => save().catch(() => {}), 800); // save() shows what went wrong.
  clearTimeout(noting);
  noting = setTimeout(note, 350);
}

// Undo and redo. GrapesJS has its own, but that forgets everything when another page opens.

const timeline = new Timeline();
let noting;
let seen;
const state = () => ({ ...current(), colors: site.colors });
const alike = (a, b) => ["header", "page", "footer", "css"].every((part) => a[part] === b[part]) && JSON.stringify(a.colors) === JSON.stringify(b.colors);

/** Two buttons side by side would touch. Sites from before 0.8.0 don't have this style yet. */
function roomBetweenButtons() {
  const name = ".button + .button";
  if (!parts.page.getEl()?.querySelector(name) || rules().some((rule) => rule.selectorsToString().replace(/\s*\+\s*/, " + ") === name)) return;
  editor.Css.addRules(`${name} { margin-left: 12px; }`);
}

/** Puts what changed since the last time on the timeline. */
function note() {
  clearTimeout(noting);
  if (!last) return;
  roomBetweenButtons();
  const now = state();
  if (!alike(seen, now)) {
    timeline.add(slug, seen, now);
    seen = now;
  }
  for (const way of ["undo", "redo"]) {
    const next = timeline.next(way);
    const button = $(`#${way}`);
    button.disabled = !next;
    const page = next && next.slug !== slug && site.pages.find((one) => one.slug === next.slug);
    const name = way === "undo" ? "Undo" : "Redo";
    button.title = page ? `${name}, on ${page.title}` : name;
  }
}

let stepping = false;
async function step(way) {
  if (stepping) return;
  stepping = true;
  try {
    note();
    const next = timeline.next(way);
    if (!next) return;
    // Going to the page first shows what's undone, and saves what's open.
    if (next.slug !== slug) await openPage(next.slug);
    const { state: to } = timeline.go(way);
    const page = editor.Canvas.getWindow();
    const { scrollY } = page;
    editor.select();
    show({ ...to, revision });
    showHeader();
    page.scrollTo(0, scrollY);
    if (JSON.stringify(to.colors) !== JSON.stringify(site.colors)) {
      site.colors = to.colors;
      await api("PUT", "settings", { colors: to.colors });
    }
    seen = state();
    note();
    await save();
  } catch (error) {
    notice(error.message);
  } finally {
    stepping = false;
  }
}

/** Saves what's there now. One save waits for the one before it. */
function save() {
  clearTimeout(timer);
  saving = saving.catch(() => {}).then(async () => {
    note();
    const files = current();
    const now = JSON.stringify(files);
    if (now === last) return status("Saved");
    status("Saving");
    try {
      ({ revision } = await api("PUT", `pages/${slug}`, { ...files, revision }));
      last = now;
      notice();
      status(JSON.stringify(current()) === now ? "Saved" : "Saving");
    } catch (error) {
      status("Not saved");
      if (error.code === "changed_elsewhere") {
        notice(`${error.message} Loading it again drops what you changed here since your last save.`, { label: "Load it again", run: () => openPage(slug, { drop: true }).then(() => notice(), (problem) => notice(problem.message)) });
      } else {
        notice(error.message, { label: "Try again", run: () => save().catch(() => {}) });
      }
      throw error;
    }
  });
  return saving;
}

const unsaved = () => last && JSON.stringify(current()) !== last;

addEventListener("beforeunload", (event) => {
  if (!leaving && unsaved()) event.preventDefault();
});
const pageAddress = (to) => (to === "index" ? base : `${base}?page=${to}`);

/** Shows a page that was just read, and starts keeping track of it. */
function load(files) {
  last = undefined;
  editor.select();
  show(files);
  last = JSON.stringify(current());
  seen = state();
  // Looks for a dropdown that came from adding a page to a folder.
  bringLooks(last.replaceAll('\\"', '"'));
  showHeader();
  setScope();
  status("Saved");
  if (JSON.stringify(current()) !== last) changed();
}

/** Goes to another page without loading the editor again, so nothing here is forgotten. */
async function openPage(to, { push = true, drop = false } = {}) {
  if (last && !drop) await save();
  const files = await api("GET", `pages/${to}`);
  if (push && to !== slug) history.pushState(null, "", pageAddress(to));
  slug = to;
  here = site.pages.find((page) => page.slug === slug);
  load(files);
  editor.Canvas.getWindow()?.scrollTo(0, 0);
  drawPages();
  note();
}
addEventListener("popstate", () => {
  const to = new URLSearchParams(location.search).get("page") || "index";
  if (to === slug) return;
  const there = site.pages.some((page) => page.slug === to);
  const stay = () => history.pushState(null, "", pageAddress(slug));
  if (there) openPage(to, { push: false }).catch(stay); // save() has shown why.
  else stay();
});

/** After the server changed the pages or the menu. The page that's open is read again. */
async function pagesChanged(to, change) {
  const { header, footer } = seen;
  change?.();
  site = await api("GET", "site");
  await openPage(to, { drop: true });
  timeline.moved("header", header, seen.header);
  timeline.moved("footer", footer, seen.footer);
  note();
}

editor.onReady(async () => {
  // Its own appendTo option puts this on the page twice.
  $("#selectors").append(editor.SelectorManager.render([]));
  editor.UndoManager.stop();
  for (const way of ["undo", "redo"]) editor.Commands.add(`core:${way}`, { run: () => void step(way) });
  try {
    load(await api("GET", `pages/${slug}`));
    drawSaved();
  } catch (error) {
    return notice(error.message);
  }
  showOutlines();
  fit();
  for (const kind of ["mousedown", "click"]) editor.Canvas.getDocument().addEventListener(kind, selectMore, true);
  // A drag puts one thing in one place, so it's only about the one that's held.
  editor.Canvas.getDocument().addEventListener("dragstart", ({ target }) => {
    const it = target.__gjsv?.model;
    if (it && several()) editor.select(it);
  }, true);
  setupClipboard({ editor, parts, columns, base, api, rules, isKnown: (name) => chunks.has(name), bringLooks, freshCopy, addBlock, giveSection, partOfPage, upload, roomBetweenButtons, note, status, notice });
  editor.Canvas.getDocument().addEventListener("click", ({ target }) => {
    const empty = target.closest?.("[data-empty]");
    if (empty) return bringBack(empty === parts.header.getEl() ? "header" : "footer");
    if (target.closest?.(".menu-toggle")) parts.header.getEl().classList.toggle("menu-open");
  }, true);
  document.body.classList.add("ready");
  editor.on("update", changed);
  // GrapesJS writes the classes again after a change, without the one from here.
  editor.on("update", showHeader);
  editor.Keymaps.add("save-page", "\u2318+s, ctrl+s", () => void save().catch(() => {}), { prevent: true });
  let fixing = false; // setClass() first takes the class off, which is a change as well.
  editor.on("component:update:classes", (component) => {
    if (fixing || component !== editor.getWrapper() || component.getClasses().join() === "site") return;
    fixing = true;
    component.setClass("site");
    fixing = false;
  });
  note();
  const brand = new URLSearchParams(location.search).get("brand");
  if (!brand) return;
  // A new site that starts from a brand gets it right away.
  history.replaceState(null, "", pageAddress(slug));
  try {
    await openBrand(brand);
    $("#dialog-brand form").requestSubmit();
  } catch (error) {
    notice(error.message);
  }
});

editor.on("asset:remove", async (removed) => {
  const name = removed.get("src").replace(/^assets\//, "");
  try {
    await api("DELETE", `assets/${encodeURIComponent(name)}`);
  } catch (error) {
    if (error.code === "missing_file") return;
    editor.AssetManager.add(asset(name));
    editor.AssetManager.close();
    notice(error.message);
  }
});

// The page list and buttons

/** What address fields offer: the pages, and the sections on this one that have a name. */
function drawNames() {
  const named = parts.page ? pieces().map((one) => one.getAttributes().id).filter((id) => id && !AUTOMATIC.test(id)) : [];
  pageNames.replaceChildren(...site.pages.map((page) => element("option", page.title, { value: `${page.slug}.html` })), ...named.map((id) => element("option", `On ${here.title}`, { value: `${slug}.html#${id}` })));
}

function drawPages() {
  $("#site-name").textContent = site.name;
  $("#page-title").textContent = here.title;
  document.title = `${here.title} - ${site.name}`;
  const linkTo = (page) => {
    const link = element("a", page.title, { href: pageAddress(page.slug) });
    if (page.slug === slug) link.setAttribute("aria-current", "page");
    link.onclick = async (event) => {
      event.preventDefault();
      if (page.slug !== slug) await openPage(page.slug).catch((error) => notice(error.message));
    };
    return link;
  };
  const names = [...new Set(site.pages.map((page) => page.folder).filter(Boolean))];
  $("#folder-names").replaceChildren(...names.map((name) => element("option", "", { value: name })));
  // A folder is where its first page is.
  const seen = new Set();
  $("#page-list").replaceChildren(...site.pages.flatMap((page) => {
    if (!page.folder) return linkTo(page);
    if (seen.has(page.folder)) return [];
    seen.add(page.folder);
    const folder = element("details", "", { open: true });
    const summary = element("summary");
    summary.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.500 5.500a1.500 1.500 0 0 1 1.500-1.500h3.500l2 2.500H16a1.500 1.500 0 0 1 1.500 1.500v6.500A1.500 1.500 0 0 1 16 16H4a1.500 1.500 0 0 1-1.500-1.500z"/></svg>';
    summary.append(element("span", page.folder));
    folder.append(summary, ...site.pages.filter((one) => one.folder === page.folder).map(linkTo));
    return folder;
  }));
  drawNames();
}
drawPages();

const tabs = [...document.querySelectorAll("[role=tab]")];
function openTab(name) {
  for (const tab of tabs) {
    const open = tab.getAttribute("aria-controls") === name;
    tab.ariaSelected = String(open);
    tab.tabIndex = open ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !open;
  }
}
tabs.forEach((tab, i) => {
  tab.onclick = () => openTab(tab.getAttribute("aria-controls"));
  tab.onkeydown = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    next.click();
    next.focus();
  };
});

/**
 * A desktop's page is wider than the room there is for it on most laptops. It's shown smaller then,
 * so that columns are side by side here as well, the way visitors see them.
 */
const DESKTOP = 1144;
function fit() {
  const { clientWidth, clientHeight } = $("#canvas");
  const device = editor.Devices.getSelected();
  if (!device || !clientWidth) return;
  const desktop = device.id === "desktop";
  const width = desktop ? Math.max(DESKTOP, clientWidth) : parseInt(device.get("width"), 10);
  const zoom = Math.min(1, clientWidth / width);
  if (desktop) device.set("width", zoom < 1 ? `${width}px` : "");
  device.set("height", zoom < 1 ? `${Math.ceil(clientHeight / zoom)}px` : "");
  editor.Canvas.setZoom(zoom * 100);
  editor.Canvas.setCoords(0, 0);
  editor.refresh();
}
new ResizeObserver(fit).observe($("#canvas"));
editor.on("device:select", () => setTimeout(fit));

const outline = setupOutlines({ editor, frame: $("#canvas"), parts, toggle });
/** On for everyone at first, and kept in this browser after that. */
function showOutlines(on) {
  try {
    if (on === undefined) on = localStorage.getItem("outlines") !== "off";
    else localStorage.setItem("outlines", on ? "on" : "off");
  } catch {} // Some browsers refuse to keep anything.
  outline(on ?? true);
  $("#outlines").setAttribute("aria-pressed", String(on ?? true));
}
$("#outlines").onclick = ({ currentTarget }) => showOutlines(currentTarget.getAttribute("aria-pressed") !== "true");

for (const button of document.querySelectorAll("[data-device]")) {
  button.onclick = () => {
    editor.setDevice(button.dataset.device);
    for (const other of document.querySelectorAll("[data-device]")) other.setAttribute("aria-pressed", String(other === button));
  };
}
// The window for choosing a picture is GrapesJS's own, which only closes with its cross.
document.addEventListener("keydown", ({ key }) => {
  if (key === "Escape" && editor.Modal.isOpen()) editor.Modal.close();
});

$("#undo").onclick = () => step("undo");
$("#redo").onclick = () => step("redo");

/** Runs a task that needs the page saved first, and shows what went wrong. */
const withSaved = (task) => async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await save();
  } catch {
    return void (button.disabled = false); // save() has shown why.
  }
  try {
    await task();
  } catch (error) {
    notice(error.message);
  } finally {
    button.disabled = false;
  }
};

$("#all-sites").onclick = withSaved(() => leave("/"));
setupAccount({ beforeSignOut: save }).catch((error) => notice(error.message));

$("#preview").onclick = withSaved(() => void window.open(`${site.previewBase}${slug}.html`, "_blank", "noopener"));

const suggest = (title) => title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

$("#add-page").onclick = withSaved(() => {
  $("#copies").replaceChildren(...site.pages.map((page) => element("option", page.title, { value: `copy:${page.slug}` })));
  openForm("#dialog-add", { title: "", slug: "", folder: here.folder, menu: true, template: "blank" }, async ({ template, ...given }) => {
    const [, from] = /^copy:(.*)$/.exec(template) ?? [];
    if (from) {
      const { page } = await api("GET", `pages/${from}`);
      const html = freshCopy(page);
      await save();
      await api("POST", "pages", { ...given, html });
    } else await api("POST", "pages", { ...given, template });
    await pagesChanged(given.slug);
  });
  const { title, slug: address } = $("#dialog-add form").elements;
  let typed = false;
  address.oninput = () => (typed = true);
  title.oninput = () => {
    if (!typed) address.value = suggest(title.value);
  };
});

$("#open-page").onclick = withSaved(() => {
  const home = slug === "index";
  $("#page-address").hidden = home;
  $("#delete-page").hidden = home;
  openForm("#dialog-page", { title: here.title, slug, folder: here.folder, description: here.description }, async (given) => {
    const from = slug;
    const { slug: next } = await api("PATCH", `pages/${from}`, given);
    if (next !== from) history.replaceState(null, "", pageAddress(next));
    await pagesChanged(next, () => {
      if (next === from) return;
      timeline.renamed(from, next);
      slug = next;
    });
  });
});

$("#delete-page").onclick = async () => {
  $("#dialog-page").close();
  try {
    const { pages } = await api("GET", `links/${slug}`);
    const message = ["It's also taken out of the menu in the header and footer. This can't be undone here."];
    if (pages.length) message.push("These pages still have a link to it, which will stop working:", list(pages));
    if (!(await ask({ title: `Delete ${here.title}?`, message, yes: "Delete page", cancel: true, danger: true }))) return;
    const gone = slug;
    await api("DELETE", `pages/${gone}`);
    await pagesChanged("index", () => timeline.deleted(gone));
  } catch (error) {
    notice(error.message);
  }
};

// The images of this site

const chooseFiles = (accept, multiple) => new Promise((done) => {
  const input = element("input", "", { type: "file", accept, multiple, onchange: () => done([...input.files]), oncancel: () => done([]) });
  input.click();
});
const sizeOf = (bytes) => (bytes < 1000 ? `${bytes} bytes` : bytes < 999_500 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** The window for choosing a picture has a list of its own. */
function listPictures(files) {
  site.assets = files.map((file) => file.name);
  const all = editor.AssetManager.getAll();
  // Not remove(), which means that someone wants the file deleted.
  all.reset(site.assets.filter(isImage).map(asset));
  editor.AssetManager.getAllVisible().reset(all.models);
}

async function openImages() {
  const dialog = $("#dialog-images");
  const error = dialog.querySelector(".error");
  const grid = $("#images");
  let files = [];
  let view = "all";
  const unused = () => files.filter((file) => !file.used.length);

  /** Does something, and shows what the site has after that, also when only part of it worked. */
  const run = (task) => async () => {
    closeMenus();
    error.textContent = "";
    try {
      await task();
    } catch (problem) {
      error.textContent = problem.message;
    }
    await read().catch((problem) => (error.textContent = problem.message));
  };
  const read = async () => {
    ({ files } = await api("GET", "assets"));
    files.sort((a, b) => b.added - a.added);
    listPictures(files);
    draw();
  };
  const swap = async (from, change) => {
    await save();
    const { name } = await api("PATCH", `assets/${from}`, change);
    if (name !== from) await pagesChanged(slug, () => timeline.swapped(from, name));
  };
  const send = async (chosen) => {
    const problems = [];
    const names = [];
    for (const file of chosen) {
      try {
        names.push((await api("POST", `assets/${encodeURIComponent(file.name)}`, new Blob([await shrink(file)]))).name);
      } catch (problem) {
        problems.push(problem.code === "too_large" ? `${file.name} is larger than 25 MB.` : problem.message);
      }
    }
    if (problems.length) throw new Error(problems.join(" "));
    return names;
  };
  const replace = async (file) => {
    const [next] = await chooseFiles("image/*");
    if (!next) return;
    const where = file.used.length ? `It takes the place of ${file.name} everywhere: ${file.used.map((one) => one.title).join(", ")}.` : `It takes the place of ${file.name}.`;
    if (!(await ask({ title: `Use ${next.name} instead?`, message: [where, "The old image is deleted. This can't be undone."], yes: "Replace", cancel: true, danger: true }))) return;
    const [name] = await send([next]);
    if (name === file.name) throw new Error("That's the same image.");
    await swap(file.name, { to: name });
  };
  const remove = async (which) => {
    const title = which.length === 1 ? `Delete ${which[0].name}?` : `Delete ${which.length} files?`;
    if (!(await ask({ title, message: [`${which.length === 1 ? "It isn't" : "They aren't"} used on this site. This can't be undone.`], yes: "Delete", cancel: true, danger: true }))) return;
    // What's on the page now may use one of them already.
    await save();
    for (const file of which) await api("DELETE", `assets/${file.name}`);
  };

  const cardOf = (file) => {
    const address = `${base}assets/${file.name}`;
    const card = element("li");
    const shown = element("div", "", { className: "shown" });
    const facts = element("small", sizeOf(file.size));
    const about = element("div", "", { className: "about" });
    if (isImage(file.name)) {
      shown.append(element("img", "", { src: address, alt: "", loading: "lazy", onload: ({ target }) => (facts.textContent = `${target.naturalWidth} \u00d7 ${target.naturalHeight}, ${sizeOf(file.size)}`) }));
    } else {
      shown.append(element("span", file.name.split(".").at(-1).toUpperCase()));
    }
    const places = element("small", file.used.length ? "" : "Not used", { className: "places" });
    places.append(...file.used.map((one) => (one.slug ? element("button", one.title, { type: "button", title: `Go to ${one.title}`, onclick: () => {
      dialog.close();
      if (one.slug !== slug) openPage(one.slug).catch(() => {}); // save() has shown why.
    } }) : element("span", one.title))));
    about.append(element("strong", file.name), facts, places);
    card.append(shown, about, menuOf(file.name, [
      ...(isImage(file.name) ? [button("Replace", run(() => replace(file)))] : []),
      button("Rename", () => {
        closeMenus();
        const dot = file.name.lastIndexOf(".");
        openForm("#dialog-rename-image", { name: file.name.slice(0, dot) }, (given) => swap(file.name, { name: given.name }), run(async () => {}));
      }),
      button("Download", () => {
        closeMenus();
        element("a", "", { href: address, download: file.name }).click();
      }),
      button("Delete", run(() => (file.used.length ? Promise.reject(new Error(`${file.name} is still used here: ${file.used.map((one) => one.title).join(", ")}. Take it out there first, or replace it.`)) : remove([file]))), "danger"),
    ]));
    return card;
  };
  const draw = () => {
    const free = unused();
    if (view === "unused" && !free.length) view = "all";
    const [all, not] = dialog.querySelectorAll("[data-view]");
    all.textContent = `All ${files.length}`;
    not.textContent = `Not used ${free.length}`;
    not.disabled = !free.length;
    for (const one of [all, not]) one.setAttribute("aria-pressed", String(one.dataset.view === view));
    $("#delete-unused").hidden = view !== "unused";
    grid.replaceChildren(...(view === "unused" ? free : files).map(cardOf));
    $("#no-images").textContent = files.length ? "" : "No images yet. Add some, or drop them here.";
  };

  for (const one of dialog.querySelectorAll("[data-view]")) one.onclick = () => {
    view = one.dataset.view;
    draw();
  };
  $("#add-images").onclick = run(async () => send(await chooseFiles("image/*", true)));
  $("#delete-unused").onclick = run(() => remove(unused()));
  dialog.ondragover = (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    grid.classList.add("over");
  };
  dialog.ondragleave = (event) => {
    if (!dialog.contains(event.relatedTarget)) grid.classList.remove("over");
  };
  dialog.ondrop = (event) => {
    event.preventDefault();
    grid.classList.remove("over");
    const dropped = [...event.dataTransfer.files];
    run(() => send(dropped))();
  };
  error.textContent = "";
  await read();
  dialog.showModal();
}
$("#open-images").onclick = withSaved(openImages);

async function openSettings() {
  const { language, css, head, smooth } = await api("GET", "settings");
  openForm("#dialog-settings", { language, css, head, smooth }, async (given) => {
    site = await api("PUT", "settings", given);
    drawPages();
    // The page on screen shows custom.css too.
    if (given.css !== css) for (const link of editor.Canvas.getDocument().querySelectorAll('link[href*="custom.css"]')) link.href = `${base}custom.css?${Date.now()}`;
  });
}
$("#open-settings").onclick = withSaved(openSettings);

const brokenLinks = (broken) => (broken.length ? ["These links lead to a page that isn't there:", list(broken.map((one) => `${one.href}, on ${one.page}`))] : []);

$("#open-export").onclick = withSaved(async () => {
  const { folder, files, broken } = await api("POST", "export");
  await ask({ title: "Exported", message: [`${files} files are in this folder. You can put them on any web host.`, element("code", folder), ...brokenLinks(broken)] });
});

// Colors, fonts and the logo

/** The colors in use now. Someone may have changed them on the Style tab since. */
function colors() {
  const found = { ...START, ...site.colors };
  for (const [role, [name, styles]] of Object.entries(WHERE)) {
    const style = editor.Css.getRule(name)?.getStyle() ?? {};
    const color = styles.map((one) => firstColor(style[one])).find(Boolean);
    if (color) found[role] = color;
  }
  return found;
}

function useColors(next) {
  const from = colors();
  const to = complete(next);
  for (const rule of rules()) {
    const style = rule.getStyle();
    const changed = recolor(nameOf(rule), style, from, to);
    if (JSON.stringify(changed) !== JSON.stringify(style)) rule.setStyle(changed);
  }
  return to;
}

const HEADINGS = "h1, h2, h3";
const fontOf = (name) => editor.Css.getRule(name)?.getStyle()["font-family"] ?? "";
const sameFont = (a, b) => a.replace(/["'\s]/g, "").toLowerCase() === b.replace(/["'\s]/g, "").toLowerCase();
function useFont(name, family) {
  const rule = editor.Css.getRule(name) ?? editor.Css.setRule(name, {});
  const { "font-family": _, ...style } = rule.getStyle();
  rule.setStyle(family ? { ...style, "font-family": family } : style);
}

/** What a header or footer starts with, for when everything in it was deleted. */
const STANDARD = {
  header: () => `<a class="site-name" href="index.html">${escapeHtml(site.name)}</a><button class="menu-toggle" type="button" aria-label="Menu"><span></span></button><nav class="site-menu">${site.pages.map((page) => `<a href="${page.slug}.html">${escapeHtml(page.title)}</a>`).join("")}</nav>`,
  footer: () => '<p>Made with <a href="https://github.com/Chupp-Development-Works/OSSite">OSSite</a></p>',
};

const isEmpty = (part) => !part.getEl()?.textContent.trim() && !part.getEl()?.querySelector("img, svg, video, iframe, input, .menu-toggle, .theme-switch");

/** An empty header or footer would be a strip that nobody can find again. */
function markEmpty() {
  for (const name of Object.keys(STANDARD)) {
    const el = parts[name]?.getEl();
    if (el && isEmpty(parts[name])) el.dataset.empty = `The ${name} is empty. Click to bring it back.`;
    else el?.removeAttribute("data-empty");
  }
}

function bringBack(name) {
  const part = parts[name];
  if (!part.getClasses().length) part.addClass(`site-${name}`);
  part.components(STANDARD[name]());
  markEmpty();
  editor.select(part);
}

/** Sets styles for a name. "padding" and the like are split up, so that one side can change. */
function useStyle(name, style) {
  const rule = editor.Css.getRule(name) ?? editor.Css.setRule(name, {});
  const { padding, "border-radius": radius, ...rest } = rule.getStyle();
  const split = {};
  if (padding !== undefined && Object.keys(style).some((one) => one.startsWith("padding"))) {
    const probe = element("i");
    probe.style.padding = padding;
    for (const side of ["top", "right", "bottom", "left"]) split[`padding-${side}`] = probe.style[`padding-${side}`];
  } else if (padding !== undefined) split.padding = padding;
  if (radius !== undefined && !Object.keys(style).some((one) => one.endsWith("radius"))) split["border-radius"] = radius;
  rule.setStyle({ ...rest, ...split, ...style });
}

const logo = () => parts.header.find("img.site-logo")[0];
const siteName = () => parts.header.find(".site-name")[0];
const escapeHtml = (text) => element("p", text).innerHTML.replaceAll('"', "&quot;");

function useLogo(src, name, showName) {
  const link = siteName() ?? parts.header.append('<a class="site-name" href="index.html"></a>', { at: 0 })[0];
  const image = src ? `<img class="site-logo" src="${escapeHtml(src)}" alt="${showName ? "" : escapeHtml(name)}">` : "";
  link.components(image + (showName || !src ? `<span>${escapeHtml(name)}</span>` : ""));
  if (src && !editor.Css.getRule(".site-logo")) editor.Css.setRule(".site-logo", { height: "40px", width: "auto", "margin-right": "12px", "vertical-align": "middle" });
}

/** A place to choose one image. get() is its address in the site, or nothing. */
function picker(id, start) {
  const box = $(id);
  const [input] = box.getElementsByTagName("input");
  const shown = box.querySelector(".shown");
  let value = start;
  const draw = () => {
    shown.classList.toggle("has", Boolean(value));
    if (value) shown.querySelector("img").src = value;
    box.querySelector(".quiet").hidden = !value;
  };
  input.value = "";
  input.onchange = async () => {
    const [added] = await upload([...input.files]);
    if (added) value = added.src;
    draw();
  };
  box.querySelector(".quiet").onclick = () => {
    value = "";
    draw();
  };
  draw();
  return {
    get: () => value,
    set(next) {
      value = next;
      draw();
    },
  };
}

async function openBrand(start = "") {
  let { brands } = await api("GET", "brands");
  const dialog = $("#dialog-brand");
  const form = dialog.querySelector("form");
  const field = form.elements;
  const before = colors();
  const link = siteName();
  const written = link?.getEl()?.textContent.trim() ?? "";
  const logoPicker = picker("#pick-logo", logo()?.getAttributes().src ?? "");
  const iconPicker = picker("#pick-icon", site.icon ? `assets/${site.icon}` : "");
  const base = fontOf(".site");
  const heads = fontOf(HEADINGS);
  const options = (select, now, first) => {
    select.replaceChildren(...(first ? [element("option", first, { value: "" })] : []), ...Object.entries(fonts).map(([label, value]) => element("option", label, { value })));
    if (now && !Object.values(fonts).some((one) => sameFont(one, now))) select.append(element("option", "The one you have now", { value: now }));
    select.value = Object.values(fonts).find((one) => sameFont(one, now)) ?? now;
  };
  options(field.font, base);
  options(field.headings, heads, "Same as the rest");
  const styleOf = (name) => editor.Css.getRule(name)?.getStyle() ?? {};
  const sizes = { textSize: styleOf(".site")["font-size"], width: styleOf(".wrap")["max-width"], corners: styleOf(".button")["border-top-left-radius"] ?? styleOf(".button")["border-radius"] };
  for (const [name, now] of Object.entries(sizes)) {
    field[name].querySelector("[data-own]")?.remove();
    if (now && ![...field[name].options].some((one) => one.value === now)) {
      const own = element("option", `${now}, now`, { value: now });
      own.dataset.own = "";
      field[name].append(own);
    }
    sizes[name] = field[name].value = now ?? { textSize: "18px", width: "1080px", corners: "8px" }[name];
  }
  const roles = ["background", "text", "button", "link", "second"];
  const chosen = () => Object.fromEntries(roles.map((role) => [role, field[role].value]));
  const draw = () => {
    const now = chosen();
    const sample = dialog.querySelector(".sample");
    sample.style.cssText = `background:${now.background};color:${now.text};font-family:${field.font.value};font-size:${field.textSize.value}`;
    sample.querySelector("strong").style.fontFamily = field.headings.value || "inherit";
    sample.querySelector("span").style.color = now.link;
    sample.querySelector("b").style.cssText = `background:${now.button};color:${recolor(".button", { color: "#ffffff" }, before, complete(now)).color};border-radius:${field.corners.value}`;
    dialog.querySelector(".advice").textContent = contrast(now.text, now.background) < 4.5 ? "The text is hard to read on this background." : contrast(now.link, now.background) < 3 ? "Links are hard to see on this background." : "";
  };
  dialog.querySelector(".looks").replaceChildren(...Object.entries(looks).map(([label, look]) => {
    const button = element("button", "", { type: "button" });
    const dot = element("i");
    dot.append(...[look.background, look.button, look.second].map((color) => Object.assign(element("b"), { style: `background:${color}` })));
    button.append(dot, label);
    button.onclick = () => {
      for (const role of roles) field[role].value = look[role];
      draw();
    };
    return button;
  }));
  form.oninput = draw;

  // A brand fills in this window. It's only on the site once someone saves that.
  const which = $("#which-brand");
  const said = $("#brand-state");
  const listBrands = (now = "") => {
    which.replaceChildren(element("option", brands.length ? "None" : "None saved yet", { value: "" }), ...brands.map((one) => element("option", one.name, { value: one.id })));
    which.value = now;
  };
  const choose = (select, value) => {
    const there = [...select.options].find((one) => one.value === value || sameFont(one.value, value));
    if (!there) select.append(element("option", value.split(",")[0].replace(/["']/g, ""), { value }));
    select.value = there?.value ?? value;
  };
  const fillIn = async (id) => {
    const one = await api("POST", `brands/${id}`);
    for (const role of roles) field[role].value = one.colors[role];
    for (const name of ["font", "headings", "textSize", "width", "corners"]) choose(field[name], one[name]);
    // A brand without a logo leaves the one that's here.
    if (one.logo) {
      logoPicker.set(`assets/${one.logo}`);
      field.showName.checked = one.showName;
    }
    if (one.icon) iconPicker.set(`assets/${one.icon}`);
    site.assets = [...new Set([...site.assets, one.logo, one.icon].filter(Boolean))];
    said.textContent = `${one.name} is filled in. Select Save to use it.`;
    draw();
  };
  listBrands();
  said.textContent = "";
  which.onchange = () => {
    said.textContent = "";
    if (which.value) fillIn(which.value).catch((error) => (said.textContent = error.message));
  };
  $("#keep-brand").onclick = () => openForm("#dialog-keep-brand", { name: brands.find((one) => one.id === which.value)?.name ?? site.name.slice(0, 60) }, async ({ name }) => {
    const file = (from) => from.get().replace("assets/", "");
    const kept = await api("POST", "brands", {
      name, colors: chosen(), font: field.font.value, headings: field.headings.value, textSize: field.textSize.value, width: field.width.value, corners: field.corners.value,
      logo: file(logoPicker), icon: file(iconPicker), showName: field.showName.checked,
    });
    ({ brands } = kept);
    listBrands(kept.id);
    said.textContent = "Saved. You can use it on your other sites now.";
  });
  openForm("#dialog-brand", { name: site.name, themes: site.themes, showName: !logo() || Boolean(written), ...Object.fromEntries(roles.map((role) => [role, before[role]])) }, async (given) => {
    const old = site.name;
    const now = chosen();
    const wantsFont = [given.font, given.headings].some((family) => family.includes("Hanken"));
    if (wantsFont) {
      await api("POST", "font");
      if (!editor.getCss({ keepUnusedStyles: true }).includes("hanken-grotesk.woff2")) editor.Css.addRules('@font-face { font-family: "Hanken Grotesk"; src: url("assets/hanken-grotesk.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }');
    }
    const recolored = roles.some((role) => now[role] !== before[role]);
    const next = recolored ? useColors(now) : site.colors;
    site = await api("PUT", "settings", { name: given.name, icon: iconPicker.get().replace("assets/", ""), colors: next, themes: given.themes });
    if (!sameFont(given.font, base)) useFont(".site", given.font);
    if (!sameFont(given.headings, heads)) useFont(HEADINGS, given.headings);
    if (given.textSize !== sizes.textSize) useStyle(".site", { "font-size": given.textSize });
    if (given.corners !== sizes.corners) for (const name of [".button", ".button-plain", ".button-white"]) if (editor.Css.getRule(name)) useStyle(name, Object.fromEntries(["top-left", "top-right", "bottom-right", "bottom-left"].map((corner) => [`border-${corner}-radius`, given.corners])));
    if (given.width !== sizes.width) {
      useStyle(".wrap", { "max-width": given.width });
      if (editor.Css.getRule(".foot")) useStyle(".foot", { "max-width": given.width });
      // The header lines up with what's under it.
      const edge = given.width === "none" ? "32px" : `max(32px, calc(50% - ${parseInt(given.width, 10) / 2}px))`;
      useStyle(".site-header", { "padding-left": edge, "padding-right": edge });
    }
    const src = logoPicker.get();
    const had = logo()?.getAttributes().src ?? "";
    // The name in the header may say something else on purpose. Then only a new logo changes it.
    const follows = !written || written === old;
    if (src !== had || (follows && site.name !== old) || (src && given.showName !== Boolean(written))) useLogo(src, follows ? site.name : written, given.showName);
    useSwitch(given.themes === "button");
    drawPages();
  });
  draw();
  if (start && brands.some((one) => one.id === start)) {
    which.value = start;
    await fillIn(start);
  }
}
$("#open-brand").onclick = withSaved(() => openBrand());

// The menu in the header

const menuNav = () => parts.header.find("nav")[0];

/** The menu as a list. Something in it that isn't a link or a dropdown is kept the way it is. */
function readMenu() {
  const link = (it) => ({ kind: "link", label: it.getEl().textContent.trim(), href: it.getAttributes().href ?? "", button: it.getClasses().includes("menu-button"), target: it.getAttributes().target ?? "" });
  const read = (list) => list.filter((it) => it.getEl()?.nodeType === 1).flatMap((it) => {
    if (it.getEl().matches("a")) return link(it);
    if (it.getEl().matches("details")) return { kind: "folder", label: it.find("summary")[0]?.getEl().textContent.trim() ?? "", items: it.find("a").map(link) };
    if (it.getEl().matches("ul, ol, li")) return read(it.components().models);
    return { kind: "other", label: it.getName(), html: it.toHTML() };
  });
  return read(menuNav()?.components().models ?? []);
}

const isLocked = () => editor.Css.getRule(".site-header")?.getStyle().position === "sticky";

/** Keeps the header at the top while the page scrolls under it, or lets it go along again. */
function lockHeader(on) {
  const header = editor.Css.getRule(".site-header") ?? editor.Css.setRule(".site-header", {});
  const { position, top, "z-index": layer, ...style } = header.getStyle();
  // Without a background, the page would show through.
  header.setStyle(on ? { ...style, position: "sticky", top: "0px", "z-index": "50", "background-color": style["background-color"] || colors().background } : style);
  // A long menu on a phone has to scroll by itself then, since the header doesn't move.
  const phone = { atRuleType: "media", atRuleParams: "(max-width: 760px)" };
  const menu = editor.Css.getRule(".menu-open .site-menu", phone);
  const { "max-height": _, "overflow-y": __, "flex-wrap": ___, ...rest } = menu?.getStyle() ?? {};
  if (on) editor.Css.setRule(".menu-open .site-menu", { ...rest, "max-height": "calc(100dvh - 96px)", "overflow-y": "auto", "flex-wrap": "nowrap" }, phone);
  else menu?.setStyle(rest);
}

function writeMenu(items, { fold, place, stick, height }) {
  const link = ({ label, href, button, target }) => `<a href="${escapeHtml(href)}"${button ? ' class="button menu-button"' : ""}${target ? ` target="${escapeHtml(target)}"` : ""}>${escapeHtml(label)}</a>`;
  const html = items.map((item) => (item.kind === "other" ? item.html : item.kind === "link" ? link(item)
    : `<details class="menu-folder"><summary>${escapeHtml(item.label)}</summary><div class="menu-list">${item.items.map(link).join("")}</div></details>`)).join("");
  bringLooks(`${html}${fold ? ' class="menu-toggle"' : ""}`);
  editor.select();
  const nav = menuNav() ?? parts.header.append('<nav class="site-menu"></nav>')[0];
  nav.addClass("site-menu");
  nav.components(html);
  const [toggle] = parts.header.find(".menu-toggle");
  if (fold && !toggle) parts.header.append('<button class="menu-toggle" type="button" aria-label="Menu"><span></span></button>', { at: nav.index() });
  if (!fold) toggle?.remove();
  // Only on wide screens: on phones, the button always goes to the right.
  const header = editor.Css.getRule(".site-header") ?? editor.Css.setRule(".site-header", {});
  header.setStyle({ ...header.getStyle(), "justify-content": place === "center" ? "flex-start" : place });
  lockHeader(Boolean(stick));
  const phone = { atRuleType: "media", atRuleParams: "(max-width: 760px)" };
  if (place !== "space-between") editor.Css.setRule(".site-header", { "justify-content": "space-between" }, phone);
  const menu = editor.Css.getRule(".site-menu") ?? editor.Css.setRule(".site-menu", {});
  const { "margin-left": _, "margin-right": __, ...rest } = menu.getStyle();
  menu.setStyle(place === "center" ? { ...rest, "margin-left": "auto", "margin-right": "auto" } : rest);
  if (place === "center") editor.Css.setRule(".site-menu", { "margin-left": "0px", "margin-right": "0px" }, phone);
  if (height) useStyle(".site-header", { "padding-top": height, "padding-bottom": height });
  roomForSwitch();
  showHeader();
}

const SWITCH = '<button class="theme-switch" type="button" aria-label="Dark theme"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button>';

/** The button that visitors choose the theme with. On phones it's next to the one for the menu. */
function useSwitch(on) {
  const found = parts.header.find(".theme-switch");
  if (!on) for (const one of found) one.remove();
  if (on && !found.length) {
    bringLooks(SWITCH);
    parts.header.append(SWITCH, { at: parts.header.find(".menu-toggle")[0]?.index() ?? menuNav()?.index() });
  }
  roomForSwitch();
}

/** Keeps the menu where it was: the button takes the right end, and the rest doesn't spread out. */
function roomForSwitch() {
  const there = parts.header.find(".theme-switch").length > 0;
  const place = editor.Css.getRule(".site-header")?.getStyle()["justify-content"] ?? "space-between";
  const set = (name, side, on) => {
    const rule = editor.Css.getRule(name);
    if (!rule) return;
    const { [side]: _, ...rest } = rule.getStyle();
    rule.setStyle(on ? { ...rest, [side]: "auto" } : rest);
  };
  set(".site-name", "margin-right", there && place === "space-between");
  const centered = editor.Css.getRule(".site-menu")?.getStyle()["margin-left"] === "auto";
  set(".theme-switch", "margin-left", there && place !== "space-between" && !centered);
}

function openMenu() {
  const dialog = $("#dialog-menu");
  const box = $("#menu-items");
  const items = readMenu();
  const before = editor.Css.getRule(".site-header")?.getStyle() ?? {};
  const iconButton = (label, path, run, disabled = false) => {
    const button = element("button", "", { type: "button", className: "quiet", title: label, onclick: run, disabled });
    button.setAttribute("aria-label", label);
    button.innerHTML = arrow(path);
    return button;
  };
  const folders = () => items.filter((item) => item.kind === "folder");
  const move = (list, i, step) => {
    list.splice(i + step, 0, ...list.splice(i, 1));
    draw();
  };
  const row = (item, i, list) => {
    const li = element("li");
    const line = element("div", "", { className: "menu-row" });
    const name = element("input", "", { value: item.label, maxLength: 80, placeholder: item.kind === "folder" ? "Name of the dropdown" : "Name", oninput: () => (item.label = name.value) });
    name.setAttribute("aria-label", "Name");
    line.append(name);
    if (item.kind === "other") name.disabled = true;
    if (item.kind === "link") {
      const to = element("input", "", { value: item.href, placeholder: "Choose a page, or type an address" });
      to.setAttribute("list", "page-names");
      to.setAttribute("aria-label", "Goes to");
      to.oninput = () => {
        item.href = to.value.trim();
        const page = site.pages.find((one) => `${one.slug}.html` === item.href);
        if (page && !name.value.trim()) item.label = name.value = page.title;
      };
      const where = element("select");
      where.setAttribute("aria-label", "Where it is");
      const other = folders();
      where.append(element("option", "In the menu", { value: "" }), ...other.map((one, n) => element("option", `Under ${one.label || "the dropdown"}`, { value: String(n) })), element("option", "In the menu, as a button", { value: "button" }));
      where.value = list === items ? (item.button ? "button" : "") : String(other.findIndex((one) => one.items === list));
      where.onchange = () => {
        list.splice(i, 1);
        item.button = where.value === "button";
        if (where.value === "" || item.button) items.splice(list === items ? i : items.length, 0, item);
        else other[Number(where.value)].items.push(item);
        draw();
      };
      line.append(to, where);
    }
    const tools = element("span", "", { className: "menu-tools" });
    tools.append(iconButton("Move up", "M12 19V5M6 11l6-6 6 6", () => move(list, i, -1), i === 0), iconButton("Move down", "M12 5v14M6 13l6 6 6-6", () => move(list, i, 1), i === list.length - 1),
      iconButton("Remove", "M6 6l12 12M18 6 6 18", () => {
        // Taking away a dropdown leaves its links in the menu.
        list.splice(i, 1, ...(item.kind === "folder" ? item.items : []));
        draw();
      }));
    line.append(tools);
    li.append(line);
    if (item.kind === "folder") {
      li.className = "menu-group";
      const inside = element("ul");
      inside.append(...item.items.map(row));
      li.append(inside, element("button", "Add a link to it", { type: "button", className: "quiet", onclick: () => {
        item.items.push({ kind: "link", label: "", href: "", target: "" });
        draw(true);
      } }));
    }
    return li;
  };
  const draw = (fresh) => {
    box.replaceChildren(...items.map(row));
    if (fresh) [...box.querySelectorAll("input")].findLast((input) => !input.value)?.focus();
  };
  dialog.querySelector("[data-add=page]").onclick = () => {
    const unused = site.pages.find((page) => ![...items, ...folders().flatMap((one) => one.items)].some((item) => item.href === `${page.slug}.html`));
    items.push({ kind: "link", label: unused?.title ?? "", href: unused ? `${unused.slug}.html` : "", target: "" });
    draw(true);
  };
  dialog.querySelector("[data-add=folder]").onclick = () => {
    items.push({ kind: "folder", label: "", items: [] });
    draw(true);
  };
  draw();
  const middle = editor.Css.getRule(".site-menu")?.getStyle()["margin-left"] === "auto";
  const place = middle ? "center" : before["justify-content"];
  const tall = parseFloat(getComputedStyle(parts.header.getEl()).paddingTop);
  const height = tall < 18 ? "12px" : tall < 36 ? "26px" : "44px";
  openForm("#dialog-menu", { fold: true, height, place: ["center", "flex-start"].includes(place) ? place : "space-between", stick: before.position === "sticky" ? "sticky" : "" }, async (given) => {
    const all = [...items, ...folders().flatMap((one) => one.items)];
    const bad = all.find((item) => item.kind !== "other" && (!item.label.trim() || (item.kind === "link" && !item.href)));
    if (bad) [...box.querySelectorAll("input")].find((input) => !input.value.trim())?.focus();
    if (bad) throw new Error(bad.kind === "folder" ? "Give the dropdown a name." : `${bad.label.trim() ? `Choose where "${bad.label.trim()}" goes` : "Give every link a name"}.`);
    const empty = folders().find((one) => !one.items.length);
    if (empty) throw new Error(`Put a link under "${empty.label.trim()}", or remove it.`);
    writeMenu(items, { ...given, height: given.height === height ? "" : given.height });
  });
}
$("#open-menu").onclick = withSaved(openMenu);

/** Scripts don't run on the page in here, so this does what menu.js does on the website. */
function showHeader() {
  const header = parts.header?.getEl();
  header?.classList.toggle("has-menu", Boolean(header.querySelector(".menu-toggle") && header.querySelector(".site-menu")));
  markEmpty();
}

// Ready-made pages

function useDesign(design, withColors) {
  const html = design.parts.map((part) => sections[part]).join("\n");
  if (withColors) {
    const next = useColors(looks[design.look]);
    api("PUT", "settings", { colors: next }).then((answer) => (site = answer), (error) => notice(error.message));
    site.colors = next;
  }
  bringLooks(html);
  // Lines the header up with the sections. Sites from before 0.2 have it at the edges.
  const header = editor.Css.getRule(".site-header");
  const { "padding-left": left, "padding-right": right, padding } = header?.getStyle() ?? {};
  const edge = "max(32px, calc(50% - 540px))";
  const section = editor.Css.getRule(".section");
  if (section?.getStyle()["padding-top"] === "72px") section.addStyle({ "padding-top": "104px", "padding-bottom": "104px" });
  if (left === "32px" && right === "32px") header.addStyle({ "padding-left": edge, "padding-right": edge });
  else if (/^20px 32px(?: 20px 32px)?$/.test(padding)) header.addStyle({ padding: `20px ${edge}` });
  editor.select();
  parts.page.components(html);
  editor.Canvas.getWindow()?.scrollTo(0, 0);
}

function openDesigns() {
  const dialog = $("#dialog-designs");
  dialog.querySelector(".designs").replaceChildren(...designs.map((design) => {
    const button = element("button", "", { type: "button" });
    const words = element("span", design.name);
    words.append(element("small", design.about));
    button.append(element("img", "", { src: `/editor/${design.id}.webp`, alt: "" }), words);
    button.onclick = async () => {
      const { checked } = dialog.querySelector("[name=colors]");
      dialog.close();
      const fresh = parts.page.toHTML().includes("Say what you do here");
      if (!fresh && !(await ask({ title: "Replace what's on this page?", message: [`${design.name} takes the place of everything between the header and the footer on ${here.title}.`], yes: "Replace it", cancel: true, danger: true }))) return;
      useDesign(design, checked);
    };
    return button;
  }));
  dialog.showModal();
}
$("#open-designs").onclick = withSaved(openDesigns);

// The HTML of anything

const inPart = (component) => Object.values(parts).includes(component);
$("#edit-html").onclick = async () => {
  const selected = editor.getSelected();
  const it = !selected || selected === editor.getWrapper() ? parts.page : selected;
  const { html } = await shared("POST", "html/text", { html: it.toHTML() });
  $("#dialog-html .label").textContent = it.getName();
  openForm("#dialog-html", { html }, async (given) => {
    const { html: next } = await shared("POST", "html/boxes", { html: given.html });
    if (!inPart(it)) return void editor.select(next.trim() ? it.replaceWith(next)[0] : it.remove() && undefined);
    // The header, the page and the footer stay where they are, so only what's in them changes.
    const [root] = new DOMParser().parseFromString(single(next, it.get("tagName")), "text/html").body.children;
    const attributes = Object.fromEntries([...root.attributes].filter(({ name }) => name !== "class").map(({ name, value }) => [name, value]));
    it.setAttributes(attributes);
    it.setClass(root.className);
    it.components(root.innerHTML);
  });
};
const htmlOf = () => {
  const selected = editor.getSelected();
  $("#edit-html-of").textContent = `Of: ${(!selected || selected === editor.getWrapper() ? parts.page : selected)?.getName() ?? ""}${several() ? ", the last one you selected" : ""}`;
};
editor.on("component:selected component:deselected", htmlOf);

// Publishing

const TOKEN_FORM = `https://dash.cloudflare.com/profile/api-tokens?${new URLSearchParams({ permissionGroupKeys: JSON.stringify([{ key: "page", type: "edit" }]), accountId: "*", zoneId: "all", name: "OSSite" })}`;

function connectCloudflare() {
  const dialog = $("#dialog-connect");
  const which = $("#which-account");
  const byId = $("#account-id");
  dialog.querySelector("a.button").href = TOKEN_FORM;
  dialog.querySelector(".plain").hidden = isSecureContext;
  which.hidden = true;
  byId.hidden = true;
  which.querySelector("select").replaceChildren();
  openForm("#dialog-connect", { token: "", accountId: "" }, async (given) => {
    try {
      const account = byId.hidden ? given.account : given.accountId;
      const { accounts, publishing } = await shared("POST", "cloudflare", { token: given.token, account });
      if (accounts) {
        which.querySelector("select").replaceChildren(...accounts.map(({ id, name }) => element("option", name, { value: id })));
        which.hidden = false;
        throw new ApiError("This token works for more than one account. Choose the one to publish to.");
      }
      site.publishing = publishing;
    } catch (error) {
      if (error.code === "need_account") byId.hidden = false;
      throw error;
    }
  }, () => void publish());
}

async function publish() {
  const dialog = $("#dialog-publish");
  const { account, fixed } = site.publishing;
  dialog.querySelector(".account span").textContent = account ? `Cloudflare account: ${account}` : "Connected to Cloudflare";
  $("#open-versions").hidden = !site.project;
  $("#open-versions").onclick = () => {
    dialog.close();
    void openVersions();
  };
  $("#disconnect").hidden = fixed;
  $("#disconnect").onclick = async () => {
    dialog.close();
    try {
      ({ publishing: site.publishing } = await shared("DELETE", "cloudflare"));
      await ask({ title: "Disconnected", message: ["Your website stays the way it is. OSSite has forgotten the token. To make sure nobody can use it, delete it in Cloudflare too, under My Profile, then API Tokens."] });
    } catch (error) {
      notice(error.message);
    }
  };
  openForm("#dialog-publish", { project: site.project || suggest(site.name).slice(0, 58) || "my-site" }, async ({ project }) => {
    if (project !== site.project) site = await api("PUT", "settings", { project });
    status("Publishing");
    try {
      const send = (replace) => api("POST", "publish", { replace });
      return await send(false).catch(async (error) => {
        if (error.code !== "project_exists") throw error;
        const sure = await ask({ title: "Replace the website that's there?", message: [error.message], yes: "Replace it", cancel: true, danger: true });
        if (!sure) throw new ApiError("Nothing was published. Choose another address.");
        return send(true);
      });
    } finally {
      status("Saved");
    }
  }, (result) => {
    const link = element("a", result.url, { href: result.url, target: "_blank", rel: "noopener" });
    ask({ title: "Your site is live", message: [link, "A new address can take a few minutes to work.", ...brokenLinks(result.broken)] });
  });
}
/** What was on the website before, and a way back to it. */
async function openVersions() {
  const dialog = $("#dialog-versions");
  const box = $("#versions");
  const state = dialog.querySelector(".state");
  const problem = dialog.querySelector(".error");
  const off = $("#take-offline");
  const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const work = async (text, task) => {
    problem.textContent = "";
    state.textContent = text;
    for (const button of dialog.querySelectorAll("button")) button.disabled = true;
    try {
      await task();
    } catch (error) {
      problem.textContent = error.message;
      state.textContent = "";
    } finally {
      for (const button of dialog.querySelectorAll("button")) button.disabled = false;
    }
  };
  const draw = async (said = "") => {
    const { url, versions } = await api("GET", "versions");
    state.replaceChildren(...(versions.length ? [said ? `${said} ` : "", element("a", url.replace("https://", ""), { href: url, target: "_blank", rel: "noopener" })] : ["Nothing was published from here yet."]));
    off.hidden = !versions.length || versions.some((one) => one.live && one.offline);
    box.replaceChildren(...versions.map((one) => {
      const row = element("li");
      const words = element("span");
      const at = day.format(new Date(one.at));
      words.append(element("strong", at), ...(one.offline ? [element("small", "The page that says it's offline")] : []));
      const look = one.look ? element("a", "Look at it", { href: one.look, target: "_blank", rel: "noopener" }) : element("span");
      const back = one.live ? element("span", "Live now", { className: "live" }) : element("button", "Go back to it", { type: "button", onclick: async () => {
        if (!(await ask({ title: "Put this version on your website?", message: [`Visitors see the version from ${at} right away.`, "Your pages in here stay the way they are. The next time you publish, those go on the website again."], yes: "Put it on", cancel: true }))) return;
        await work("Going back", async () => {
          await api("POST", "versions", { id: one.id });
          await draw("Done. It can take a minute until everyone sees it.");
        });
      } });
      row.append(words, look, back);
      return row;
    }));
  };
  off.onclick = async () => {
    if (!(await ask({ title: "Take your website offline?", message: ["Visitors only see that it's offline right now. Nothing is deleted, and your own domain stays connected.", "To put it back, publish again or go back to an earlier version. Earlier versions can still be opened by anyone who has their own long address. To remove it all for good, delete the project in the Cloudflare dashboard."], yes: "Take it offline", cancel: true, danger: true }))) return;
    await work("Taking it offline", async () => {
      await api("POST", "publish", { offline: true });
      await draw("It's offline now. It can take a minute until everyone sees it.");
    });
  };
  box.replaceChildren();
  off.hidden = true;
  dialog.showModal();
  await work("Asking Cloudflare", draw);
}
$("#publish").onclick = withSaved(() => (site.publishing.ready ? publish() : connectCloudflare()));
