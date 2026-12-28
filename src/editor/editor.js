import { blocks } from "./blocks.js";
import { START, WHERE, complete, contrast, firstColor, fonts, recolor } from "./brand.js";
import { quick } from "./quick.js";
import { designs, looks, sections } from "./sections.js";

const $ = (selector) => document.querySelector(selector);
const token = $('meta[name="ossite-page"]').content;
const slug = new URLSearchParams(location.search).get("page") || "index";

class ApiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function api(method, path, body) {
  const raw = body instanceof Blob;
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { "x-ossite-page": token, ...(body && !raw && { "content-type": "application/json" }) },
      body: raw ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("OSSite isn't running any more. Start it again in the terminal.", "offline");
  }
  const answer = await response.json().catch(() => ({}));
  if (answer.code === "signed_out") notice("You're signed out.", { label: "Sign in", run: () => leave("/sign-in") });
  if (!response.ok) throw new ApiError(answer.error ?? `OSSite answered with an error (${response.status}).`, answer.code);
  return answer;
}

const element = (tag, text, attributes = {}) => {
  const node = Object.assign(document.createElement(tag), attributes);
  if (text) node.textContent = text;
  return node;
};

// Notices and dialogs

function notice(message, action) {
  const box = $("#notice");
  box.hidden = !message;
  box.firstElementChild.textContent = message ?? "";
  const button = box.lastElementChild;
  button.hidden = !action;
  button.textContent = action?.label ?? "";
  button.onclick = action?.run ?? null;
}

for (const button of document.querySelectorAll("[data-close]")) button.onclick = () => button.closest("dialog").close();

/** Opens a form. submit() gets its values, and an error keeps the form open. after() runs once it's closed. */
function openForm(id, values, submit, after) {
  const dialog = $(id);
  const form = dialog.querySelector("form");
  const error = form.querySelector(".error");
  for (const [name, value] of Object.entries(values)) {
    const field = form.elements[name];
    if (field.type === "checkbox") field.checked = value;
    else field.value = value;
  }
  if (error) error.textContent = "";
  form.onsubmit = async (event) => {
    event.preventDefault();
    const given = {};
    for (const field of form.elements) if (field.name) given[field.name] = field.type === "checkbox" ? field.checked : field.value;
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      const result = await submit(given);
      dialog.close();
      after?.(result);
    } catch (problem) {
      if (!error) throw problem;
      error.textContent = problem.message;
    } finally {
      if (button) button.disabled = false;
    }
  };
  dialog.showModal();
}

/** Asks a question, or just tells something when there's no choice to make. */
function ask({ title, message = [], yes = "Close", cancel = false, danger = false }) {
  const dialog = $("#dialog-ask");
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector(".message").replaceChildren(...message.map((part) => (typeof part === "string" ? element("p", part) : part)));
  const button = dialog.querySelector("[value=yes]");
  button.textContent = yes;
  button.classList.toggle("danger", danger);
  dialog.querySelector("[data-close]").hidden = !cancel;
  dialog.returnValue = "";
  dialog.querySelector("form").onsubmit = null;
  dialog.showModal();
  return new Promise((done) => dialog.addEventListener("close", () => done(dialog.returnValue === "yes"), { once: true }));
}

const list = (items) => {
  const ul = element("ul");
  ul.append(...items.map((item) => element("li", item)));
  return ul;
};

// The editor

let site = await api("GET", "site").catch((error) => void notice(error.message));
if (!site) throw new Error("OSSite didn't start.");
if (!site.pages.some((page) => page.slug === slug)) location.replace("/");
const here = site.pages.find((page) => page.slug === slug);

const { grapesjs } = window;
const asset = (name) => ({ src: `assets/${name}`, name, type: "image" });
const isImage = (name) => /\.(?:png|jpe?g|gif|webp|avif|svg|ico)$/.test(name);

async function upload(files) {
  const added = [];
  for (const file of files) {
    try {
      const { name } = await api("POST", `assets/${encodeURIComponent(file.name)}`, new Blob([file]));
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
  canvas: { styles: ["/custom.css"] },
  canvasCss: `
    .gjs-selected { outline-color: #a85800 !important; }
    .column:empty, .wrap:empty, .columns:empty, .tile:empty { min-height: 160px; display: grid; place-items: center; outline: 2px dashed #a85800a6; outline-offset: -4px; border-radius: 12px; background: #a858000d; }
    .column:empty::before, .wrap:empty::before, .columns:empty::before, .tile:empty::before { content: "Empty"; font: 600 16px/1.4 system-ui, sans-serif; color: #a85800; }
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
  assetManager: {
    assets: site.assets.filter(isImage).map(asset),
    upload: "assets",
    uploadText: "Drop images here, or select this box to choose them",
    addBtnText: "Use this address",
    modalTitle: "Choose an image",
    uploadFile: (event) => upload([...(event.dataTransfer?.files ?? event.target.files)]),
  },
});

// Styles made for one element are tied to its id, and all pages share one stylesheet. GrapesJS
// only makes sure that ids differ on the page that's open, so these are long enough not to clash.
editor.Components.Component.getNewId = () => "i" + Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => (n % 36).toString(36)).join("");

const pageNames = document.body.appendChild(element("datalist", "", { id: "page-names" }));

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

// "Div" says nothing to most people.
const NAMES = [["section", "Section"], [".columns", "Columns"], [".column.card, .card", "Box"], [".column", "Column"], [".wrap", "Content"], ["h1, h2, h3, h4, h5, h6", "Heading"], ["p", "Text"], ["a.button, a.button-plain, a.button-white", "Button"], ["a", "Link"], ["img", "Image"], ["ul, ol", "List"], ["li", "List item"], ["blockquote", "Quote"], ["hr", "Line"], [".spacer", "Space"], ["nav", "Menu"], ["div", "Box"], ["span, strong, em, b, i, small", "Words"]];
const { prototype } = editor.Components.Component;
const ownName = prototype.getName;
prototype.getName = function getName(...given) {
  const element = this.getEl?.();
  if (this.get("custom-name") || element?.nodeType !== 1) return ownName.apply(this, given);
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
  model: { defaults: { tagName: "section", name: "Section", draggable: (_, target) => target === parts.page } },
});

editor.Components.addType("image", {
  model: { defaults: { traits: [{ type: "text", name: "alt", label: "Describe it", placeholder: "For people who can't see it" }] } },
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

for (const [category, items] of blocks) {
  for (const [id, label, media, content] of items) {
    // Dropping an image opens the list to choose it from.
    editor.Blocks.add(id, { label, media, content, category: { id: category, label: category, open: category !== "Ready-made" }, select: true, activate: id === "image" });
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
  const content = block.get("content");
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
    // A section keeps its content in one centered box.
    const box = at === undefined && place.components().models.length === 1 && place.components().at(0);
    if (box && box.getClasses().includes("wrap")) place = box;
  }
  const [added] = place.append(content, at === undefined ? {} : { at });
  giveSection(added);
  editor.select(added);
  editor.Canvas.scrollTo(added, { behavior: "smooth", block: "nearest" });
  if (block.get("activate")) editor.runCommand("open-assets", { target: added, types: ["image"], accept: "image/*" });
}
// Where a block is held, inside the page. GrapesJS drops nothing near an edge or between two
// things, so then it goes to the nearest place that can hold it.
let held = null;
const hold = ({ clientX, clientY }) => (held = { x: clientX, y: clientY });
const letGo = (event) => {
  if (!event.relatedTarget) held = null;
};
editor.on("block:drag:start", () => {
  held = null;
  const page = editor.Canvas.getDocument();
  // Adding the same function twice does nothing, so this can run on every drag.
  page.addEventListener("dragover", hold, true);
  page.addEventListener("dragleave", letGo, true);
});
editor.on("block:drag:stop", (component, block) => {
  const landed = component && [component].flat().filter(Boolean);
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
  const isSection = String(block.get("content")).startsWith("<section");
  if (isSection) return addBlock(block, { at: list.find((one) => held.y < middle(one))?.index() ?? parts.page.components().length });
  const near = list.toSorted((a, b) => Math.abs(middle(a) - held.y) - Math.abs(middle(b) - held.y))[0];
  editor.select(near ?? null);
  addBlock(block);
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
const arrow = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const TOOLS = { "tlb-move": "Drag", "tlb-clone": "Copy", "tlb-delete": "Delete" };
editor.on("component:selected", (component) => {
  const tools = component.get("toolbar");
  if (!tools?.length || tools.some((tool) => tool.named)) return;
  const inPage = component.parent() === parts.page;
  const named = tools.filter((tool) => typeof tool.command === "string" || !inPage)
    .map((tool) => ({ ...tool, named: true, attributes: { ...tool.attributes, title: TOOLS[tool.command] ?? "Select what it's in" } }));
  if (inPage) named.unshift(...[["section-up", "Move up", "M12 19V5M6 11l6-6 6 6"], ["section-down", "Move down", "M12 5v14M6 13l6 6 6-6"], ["section-below", "Add a section below", "M12 5v14M5 12h14"]].map(([command, title, path]) => ({ command, label: arrow(path), named: true, attributes: { title } })));
  component.set("toolbar", named);
});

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
  editor.StyleManager.select(editor.getSelected());
  drawQuick();
}
const plain = (value) => String(value ?? "").replace(/\s+/g, "").toLowerCase();

/** The simple choices that make sense for what's selected. The one in use is marked. */
function drawQuick() {
  const selected = editor.getSelected();
  const it = selected?.getEl();
  const box = $("#quick");
  const focused = document.activeElement?.dataset.key;
  if (!it?.matches || selected === editor.getWrapper()) return box.replaceChildren();
  const target = editor.StyleManager.getSelected();
  const from = [target, ...editor.StyleManager.getParentRules(target)].filter(Boolean).map((rule) => rule.getStyle());
  const now = (name) => from.find((style) => style[name] !== undefined && style[name] !== "")?.[name];
  const theme = colors();
  box.replaceChildren(...quick.filter((one) => it.matches(one.for)).map((one) => {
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
    if (one.colors) {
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
  $("#style-hint").textContent = !selected ? "Select something on the page to change its look." : whole ? "This changes the whole site. Branding has its colors and fonts." : scope === "one" ? "Changes only the one you selected." : "Changes everything on your site with the names below.";
  for (const button of document.querySelectorAll("[data-scope]")) button.setAttribute("aria-pressed", String(button.dataset.scope === scope));
  if (selected) editor.StyleManager.select(selected);
  // The whole site only has exact settings here. Its colors and fonts are under Branding.
  $("#exact").hidden = !selected;
  if (whole) $("#exact").open = true;
  drawQuick();
}
editor.on("device:select undo redo", () => setTimeout(drawQuick));
for (const button of document.querySelectorAll("[data-scope]")) button.onclick = () => setScope(button.dataset.scope);
editor.on("component:selected component:deselected", () => setScope());

// The page

const PARTS = { header: "Header, on every page", page: "This page", footer: "Footer, on every page" };
const parts = {};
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
  editor.setStyle(files.css);
  editor.setComponents(single(files.header, "header") + single(page, "main") + single(files.footer, "footer"));
  Object.keys(PARTS).forEach((part, i) => {
    parts[part] = editor.getWrapper().components().at(i);
    parts[part].set({ removable: false, draggable: false, copyable: false, name: PARTS[part], "custom-name": PARTS[part] });
  });
  // Only the three parts are saved, so nothing can go between them. The body itself is
  // styled through its one class, which every page has.
  const body = editor.getWrapper();
  body.set({ droppable: false, name: "Whole site", "custom-name": "Whole site" });
  body.setClass("site");
  editor.UndoManager.clear();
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
}

/** Saves what's there now. One save waits for the one before it. */
function save() {
  clearTimeout(timer);
  saving = saving.catch(() => {}).then(async () => {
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
        notice(`${error.message} Loading it again drops what you changed here since your last save.`, { label: "Load it again", run: () => leave(location.href) });
      } else {
        notice(error.message, { label: "Try again", run: () => save().catch(() => {}) });
      }
      throw error;
    }
  });
  return saving;
}

let leaving = false;
const unsaved = () => last && JSON.stringify(current()) !== last;

addEventListener("beforeunload", (event) => {
  if (!leaving && unsaved()) event.preventDefault();
});
function leave(address) {
  leaving = true;
  location.assign(address);
  if (address === location.href) location.reload();
}
const pageAddress = (to) => (to === "index" ? "/" : `/?page=${to}`);

editor.onReady(async () => {
  // Its own appendTo option puts this on the page twice.
  $("#selectors").append(editor.SelectorManager.render([]));
  try {
    show(await api("GET", `pages/${slug}`));
  } catch (error) {
    return notice(error.message);
  }
  // Looks for a dropdown that came from adding a page to a folder.
  last = JSON.stringify(current());
  bringLooks(last.replaceAll('\\"', '"'));
  showHeader();
  editor.Canvas.getDocument().addEventListener("click", ({ target }) => {
    if (target.closest?.(".menu-toggle")) parts.header.getEl().classList.toggle("menu-open");
  }, true);
  status("Saved");
  document.body.classList.add("ready");
  editor.on("update", changed);
  if (JSON.stringify(current()) !== last) changed();
  // GrapesJS writes the classes again after a change, without the one from here.
  editor.on("update", showHeader);
  editor.Keymaps.add("save-page", "\u2318+s, ctrl+s", () => void save().catch(() => {}), { prevent: true });
  setScope();
  editor.on("undo redo", changed);
  editor.on("component:update:classes", (component) => {
    if (component === editor.getWrapper() && component.getClasses().join() !== "site") component.setClass("site");
  });
  const history = () => {
    $("#undo").disabled = !editor.UndoManager.hasUndo();
    $("#redo").disabled = !editor.UndoManager.hasRedo();
  };
  editor.on("update undo redo", history);
  history();
});

editor.on("component:selected", (component) => {
  if (["link", "code", "embed"].includes(component.get("type"))) openTab("options");
  else if ($("#tab-blocks").ariaSelected === "true") openTab("style");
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

function drawPages() {
  $("#site-name").textContent = site.name;
  $("#page-title").textContent = here.title;
  document.title = `${here.title} - OSSite`;
  $("#version").textContent = `Version ${site.version}`;
  const linkTo = (page) => {
    const link = element("a", page.title, { href: pageAddress(page.slug) });
    if (page.slug === slug) link.setAttribute("aria-current", "page");
    link.onclick = async (event) => {
      event.preventDefault();
      if (page.slug !== slug) await save().then(() => leave(link.href), () => {});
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
  pageNames.replaceChildren(...site.pages.map((page) => element("option", page.title, { value: `${page.slug}.html` })));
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

for (const button of document.querySelectorAll("[data-device]")) {
  button.onclick = () => {
    editor.setDevice(button.dataset.device);
    for (const other of document.querySelectorAll("[data-device]")) other.setAttribute("aria-pressed", String(other === button));
  };
}
$("#undo").onclick = () => editor.UndoManager.undo();
$("#redo").onclick = () => editor.UndoManager.redo();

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

$("#preview").onclick = withSaved(() => void window.open(`${site.previewBase}${slug}.html`, "_blank", "noopener"));

const suggest = (title) => title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/[\s-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

$("#add-page").onclick = withSaved(() => {
  openForm("#dialog-add", { title: "", slug: "", folder: here.folder, menu: true, template: "blank" }, async (given) => {
    const { slug: added } = await api("POST", "pages", given);
    leave(pageAddress(added));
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
    const { slug: next } = await api("PATCH", `pages/${slug}`, given);
    leave(pageAddress(next));
  });
});

$("#delete-page").onclick = async () => {
  $("#dialog-page").close();
  try {
    const { pages } = await api("GET", `links/${slug}`);
    const message = ["It's also taken out of the menu in the header and footer. This can't be undone here."];
    if (pages.length) message.push("These pages still have a link to it, which will stop working:", list(pages));
    if (!(await ask({ title: `Delete ${here.title}?`, message, yes: "Delete page", cancel: true, danger: true }))) return;
    await api("DELETE", `pages/${slug}`);
    leave("/");
  } catch (error) {
    notice(error.message);
  }
};

async function openSettings() {
  const { language, css, head } = await api("GET", "settings");
  openForm("#dialog-settings", { language, css, head }, async (given) => {
    site = await api("PUT", "settings", given);
    drawPages();
    // The page on screen shows custom.css too.
    if (given.css !== css) leave(location.href);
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
  return { get: () => value };
}

function openBrand() {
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
  const roles = ["background", "text", "button", "link", "second"];
  const chosen = () => Object.fromEntries(roles.map((role) => [role, field[role].value]));
  const draw = () => {
    const now = chosen();
    const sample = dialog.querySelector(".sample");
    sample.style.cssText = `background:${now.background};color:${now.text};font-family:${field.font.value}`;
    sample.querySelector("strong").style.fontFamily = field.headings.value || "inherit";
    sample.querySelector("span").style.color = now.link;
    sample.querySelector("b").style.cssText = `background:${now.button};color:${recolor(".button", { color: "#ffffff" }, before, complete(now)).color}`;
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
  openForm("#dialog-brand", { name: site.name, showName: !logo() || Boolean(written), ...Object.fromEntries(roles.map((role) => [role, before[role]])) }, async (given) => {
    const old = site.name;
    const now = chosen();
    const wantsFont = [given.font, given.headings].some((family) => family.includes("Hanken"));
    if (wantsFont) {
      await api("POST", "font");
      if (!editor.getCss({ keepUnusedStyles: true }).includes("hanken-grotesk.woff2")) editor.Css.addRules('@font-face { font-family: "Hanken Grotesk"; src: url("assets/hanken-grotesk.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }');
    }
    const recolored = roles.some((role) => now[role] !== before[role]);
    const next = recolored ? useColors(now) : site.colors;
    site = await api("PUT", "settings", { name: given.name, icon: iconPicker.get().replace("assets/", ""), colors: next });
    if (!sameFont(given.font, base)) useFont(".site", given.font);
    if (!sameFont(given.headings, heads)) useFont(HEADINGS, given.headings);
    const src = logoPicker.get();
    const had = logo()?.getAttributes().src ?? "";
    // The name in the header may say something else on purpose. Then only a new logo changes it.
    const follows = !written || written === old;
    if (src !== had || (follows && site.name !== old) || (src && given.showName !== Boolean(written))) useLogo(src, follows ? site.name : written, given.showName);
    drawPages();
  });
  draw();
}
$("#open-brand").onclick = withSaved(openBrand);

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

function writeMenu(items, { fold, place, stick }) {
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
  const { position, top, "z-index": layer, ...style } = header.getStyle();
  header.setStyle({ ...style, "justify-content": place === "center" ? "flex-start" : place, ...(stick ? { position: "sticky", top: "0px", "z-index": "50", "background-color": style["background-color"] || colors().background } : {}) });
  const phone = { atRuleType: "media", atRuleParams: "(max-width: 760px)" };
  if (place !== "space-between") editor.Css.setRule(".site-header", { "justify-content": "space-between" }, phone);
  const menu = editor.Css.getRule(".site-menu") ?? editor.Css.setRule(".site-menu", {});
  const { "margin-left": _, "margin-right": __, ...rest } = menu.getStyle();
  menu.setStyle(place === "center" ? { ...rest, "margin-left": "auto", "margin-right": "auto" } : rest);
  if (place === "center") editor.Css.setRule(".site-menu", { "margin-left": "0px", "margin-right": "0px" }, phone);
  showHeader();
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
  openForm("#dialog-menu", { fold: true, place: ["center", "flex-start"].includes(place) ? place : "space-between", stick: before.position === "sticky" ? "sticky" : "" }, async (given) => {
    const all = [...items, ...folders().flatMap((one) => one.items)];
    const bad = all.find((item) => item.kind !== "other" && (!item.label.trim() || (item.kind === "link" && !item.href)));
    if (bad) [...box.querySelectorAll("input")].find((input) => !input.value.trim())?.focus();
    if (bad) throw new Error(bad.kind === "folder" ? "Give the dropdown a name." : `${bad.label.trim() ? `Choose where "${bad.label.trim()}" goes` : "Give every link a name"}.`);
    const empty = folders().find((one) => !one.items.length);
    if (empty) throw new Error(`Put a link under "${empty.label.trim()}", or remove it.`);
    writeMenu(items, given);
  });
}
$("#open-menu").onclick = withSaved(openMenu);

/** Scripts don't run on the page in here, so this does what menu.js does on the website. */
function showHeader() {
  const header = parts.header?.getEl();
  header?.classList.toggle("has-menu", Boolean(header.querySelector(".menu-toggle") && header.querySelector(".site-menu")));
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
  const { html } = await api("POST", "html/text", { html: it.toHTML() });
  $("#dialog-html .label").textContent = it.getName();
  openForm("#dialog-html", { html }, async (given) => {
    const { html: next } = await api("POST", "html/boxes", { html: given.html });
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
  $("#edit-html-of").textContent = `Of: ${(!selected || selected === editor.getWrapper() ? parts.page : selected)?.getName() ?? ""}`;
};
editor.on("component:selected component:deselected", htmlOf);

// Who's signed in

const WAYS = { access: "Cloudflare", google: "Google", discord: "Discord", password: "the password" };
const FACES = { access: "/sign-in/access.png", google: "/sign-in/google.svg", discord: "/sign-in/discord.svg" };
function drawMe() {
  const { method, name } = site.person;
  $("#me .face img").src = FACES[method] ?? "/editor/icon.svg";
  $("#me .who").textContent = name || (method === "none" ? "No sign-in" : "Account");
  $("#me .how").textContent = method === "none" ? "Anyone who can reach this address can edit your site." : `Signed in with ${WAYS[method]}`;
  $("#me .full").textContent = name;
  $("#sign-out").hidden = method === "none";
}
drawMe();
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest("#me")) $("#me").open = false;
});
$("#me").ontoggle = () => {
  if ($("#me").open) $("#me .menu").scrollIntoView({ block: "nearest" });
};
$("#me").onkeydown = (event) => {
  if (event.key === "Escape") $("#me").open = false;
};
$("#sign-out").onclick = withSaved(async () => {
  const { to } = await api("DELETE", "session");
  leave(to);
});

$("#open-sign-in").onclick = async () => {
  $("#me").open = false;
  const now = await api("GET", "sign-in").catch((error) => void notice(error.message));
  if (!now) return;
  const dialog = $("#dialog-sign-in");
  const field = dialog.querySelector("form").elements;
  const draw = () => {
    dialog.querySelector(".ways").hidden = field.open.checked;
    for (const way of ["access", "google", "discord", "password"]) dialog.querySelector(`[data-way=${way}] .set`).hidden = !field[`${way}On`].checked;
    $("#allow").hidden = !field.googleOn.checked && !field.discordOn.checked;
    const address = field.url.value.trim().replace(/\/+$/, "") || "https://site.example.com";
    for (const way of ["google", "discord"]) dialog.querySelector(`[data-way=${way}] .back`).textContent = `${/^https?:/.test(address) ? address : `https://${address}`}/sign-in/${way}/callback`;
  };
  dialog.querySelector("form").oninput = draw;
  const found = now.detected && !(now.methods.access && now.detected.aud === now.access.aud) ? now.detected : null;
  const box = dialog.querySelector(".found");
  box.hidden = !found;
  if (found) {
    box.querySelector("p").textContent = `This address is behind Cloudflare Access, for the team ${found.team}.`;
    box.querySelector("button").onclick = () => {
      Object.assign(field.team, { value: found.team });
      Object.assign(field.aud, { value: found.aud });
      field.accessOn.checked = true;
      field.open.checked = false;
      box.hidden = true;
      draw();
    };
  }
  for (const way of ["google", "discord"]) field[`${way}Secret`].placeholder = now[way].secret ? "Saved. Leave it empty to keep it." : "";
  openForm("#dialog-sign-in", {
    open: now.open, url: now.url || (location.protocol === "https:" ? location.origin : ""), allow: now.allow,
    accessOn: now.methods.access, team: now.access.team, aud: now.access.aud,
    googleOn: Boolean(now.google.id), googleId: now.google.id, googleSecret: "", discordOn: Boolean(now.discord.id), discordId: now.discord.id, discordSecret: "",
    passwordOn: now.methods.password, password: "",
  }, async (given) => {
    await api("PUT", "sign-in", {
      open: given.open, url: given.url, allow: given.allow,
      access: { on: given.accessOn, team: given.team, aud: given.aud }, google: { on: given.googleOn, id: given.googleId, secret: given.googleSecret },
      discord: { on: given.discordOn, id: given.discordId, secret: given.discordSecret }, password: { on: given.passwordOn, value: given.password },
    });
    site = await api("GET", "site");
    drawMe();
  });
  draw();
};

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
      const { accounts, publishing } = await api("POST", "cloudflare", { token: given.token, account });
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
  $("#disconnect").hidden = fixed;
  $("#disconnect").onclick = async () => {
    dialog.close();
    try {
      ({ publishing: site.publishing } = await api("DELETE", "cloudflare"));
      await ask({ title: "Disconnected", message: ["OSSite has forgotten the token. To make sure nobody can use it, delete it in Cloudflare too, under My Profile, then API Tokens."] });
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
$("#publish").onclick = withSaved(() => (site.publishing.ready ? publish() : connectCloudflare()));
