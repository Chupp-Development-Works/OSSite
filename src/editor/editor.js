import { blocks } from "./blocks.js";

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

/** Opens a form. submit() gets its values, and an error keeps the form open. */
function openForm(id, values, submit) {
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
      await submit(given);
      dialog.close();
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
  canvasCss: ".gjs-selected { outline-color: #a85800 !important; }",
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
  blockManager: { appendTo: "#blocks" },
  layerManager: { appendTo: "#layers" },
  traitManager: { appendTo: "#traits" },
  styleManager: {
    appendTo: "#styles",
    sectors: [
      { name: "Text", open: true, properties: ["font-family", "font-size", "font-weight", "color", "line-height", "letter-spacing", "text-align", "text-decoration", "text-transform"] },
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
    editor.Blocks.add(id, { label, media, content, category: { id: category, label: category, open: true }, select: true, activate: id === "image" });
  }
}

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
  editor.setStyle(files.css);
  editor.setComponents(single(files.header, "header") + single(files.page, "main") + single(files.footer, "footer"));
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
  last = JSON.stringify(current());
  status("Saved");
  document.body.classList.add("ready");
  editor.on("update", changed);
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
  $("#page-list").replaceChildren(...site.pages.map((page) => {
    const link = element("a", page.title, { href: pageAddress(page.slug) });
    if (page.slug === slug) link.setAttribute("aria-current", "page");
    link.onclick = async (event) => {
      event.preventDefault();
      if (page.slug !== slug) await save().then(() => leave(link.href), () => {});
    };
    return link;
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
  openForm("#dialog-add", { title: "", slug: "", menu: true }, async (given) => {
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
  openForm("#dialog-page", { title: here.title, slug, description: here.description }, async (given) => {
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
  const { name, language, project, css, head } = await api("GET", "settings");
  openForm("#dialog-settings", { name, language, project, css, head }, async (given) => {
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

$("#publish").onclick = withSaved(async () => {
  if (!site.publishing.ready) {
    return void (await ask({ title: "Connect Cloudflare first", message: ["Put CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in the file .env, in OSSite's folder. Then stop OSSite and start it again.", "The readme has the steps, under Publish to Cloudflare Pages."] }));
  }
  if (!site.project) {
    await openSettings();
    $("#dialog-settings").querySelector("[name=project]").focus();
    return;
  }
  if (!(await ask({ title: "Publish your site?", message: [`Everyone can see it after this. It goes to the Cloudflare project "${site.project}".`], yes: "Publish", cancel: true }))) return;
  status("Publishing");
  try {
    const send = (replace) => api("POST", "publish", { replace });
    const result = await send(false).catch(async (error) => {
      if (error.code !== "project_exists") throw error;
      const sure = await ask({ title: "Replace the website that's there?", message: [error.message], yes: "Replace it", cancel: true, danger: true });
      return sure ? send(true) : null;
    });
    if (!result) return;
    const link = element("a", result.url, { href: result.url, target: "_blank", rel: "noopener" });
    await ask({ title: "Published", message: [link, "A new address can take a few minutes to work.", ...brokenLinks(result.broken)] });
  } finally {
    status("Saved");
  }
});
