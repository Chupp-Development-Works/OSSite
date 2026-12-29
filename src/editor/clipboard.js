/**
 * Copy, cut, paste and duplicate. What's copied stays in this browser, and the clipboard itself
 * only gets a key to it. So it can be pasted on another page or another site, while a website that
 * puts something on the clipboard can't get its code on your page.
 */
import { $, element } from "./common.js";

const KIND = "application/x-ossite";
const STORE = "ossite-copied";
const ASSET = /assets\/([a-z0-9][\w-]*\.[a-z0-9]{2,5})/g;
const GRID = /^(?:grid-|order$)/;

const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const squash = (text) => text.replace(/\s+/g, " ").trim();

// Text from elsewhere: a document, an email or another website. Headings, lists, links, bold and
// italic come along. Fonts, sizes and colors don't, since those would break this site's look.

const SKIP = /^(?:script|style|meta|title|link|head|template|svg|button|iframe|object|input|select|textarea|noscript|img)$/;

function inline(node) {
  if (node.nodeType === 3) return escape(node.data.replace(/\s+/g, " "));
  if (node.nodeType !== 1) return "";
  const tag = node.localName;
  if (SKIP.test(tag)) return "";
  if (tag === "br") return "<br>";
  let inside = [...node.childNodes].map(inline).join("");
  if (!inside.trim()) return inside;
  const { fontWeight, fontStyle } = node.style ?? {};
  // Google Docs puts everything in a <b> that isn't bold.
  const bold = fontWeight ? fontWeight === "bold" || Number(fontWeight) >= 600 : /^(?:b|strong)$/.test(tag);
  if (bold && !/^h\d$/.test(tag)) inside = `<strong>${inside}</strong>`;
  if (fontStyle ? fontStyle === "italic" : /^(?:i|em)$/.test(tag)) inside = `<em>${inside}</em>`;
  const href = tag === "a" ? node.getAttribute("href") ?? "" : "";
  return /^(?:https?:|mailto:|tel:)/i.test(href.trim()) ? `<a href="${escape(href.trim())}">${inside}</a>` : inside;
}

const isBlock = (node) => node.nodeType === 1 && (/^(?:p|h[1-6]|ul|ol|li|blockquote|div|section|article|header|footer|main|nav|aside|table|thead|tbody|tfoot|tr|td|th|figure|figcaption|pre|dl|dt|dd|hr|body|details|summary|form|fieldset)$/.test(node.localName) || [...node.children].some(isBlock));
const trimmed = (html) => html.replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, "");

function listItems(node) {
  return [...node.children].map((item) => {
    if (/^[uo]l$/.test(item.localName)) return listItems(item);
    const words = trimmed([...item.childNodes].filter((one) => !/^[uo]l$/.test(one.localName ?? "")).map(inline).join(""));
    const under = [...item.children].filter((one) => /^[uo]l$/.test(one.localName)).map(listOf).join("");
    return words || under ? `<li>${words}${under}</li>` : "";
  }).join("");
}
function listOf(node) {
  const items = listItems(node);
  return items && `<${node.localName}>${items}</${node.localName}>`;
}

/** @returns {string[]} The pieces of text in some HTML from elsewhere, each safe to put on a page. */
export function piecesOf(html) {
  const out = [];
  let line = "";
  const end = () => {
    // Two line breaks in a row are how some programs write a new paragraph.
    for (const part of line.split(/(?:<br>\s*){2,}/)) if (trimmed(part)) out.push(`<p>${trimmed(part)}</p>`);
    line = "";
  };
  const walk = (node) => {
    for (const one of node.childNodes) {
      if (!isBlock(one)) {
        line += inline(one);
        continue;
      }
      end();
      const tag = one.localName;
      if (SKIP.test(tag)) continue;
      if (/^[uo]l$/.test(tag)) out.push(listOf(one));
      else if (/^(?:p|h[1-6]|blockquote|pre)$/.test(tag) && ![...one.children].some(isBlock)) {
        const words = trimmed(inline(one));
        const as = { h5: "h4", h6: "h4", pre: "p" }[tag] ?? tag;
        if (words) out.push(as === "blockquote" ? `<blockquote class="quote">${words}</blockquote>` : `<${as}>${words}</${as}>`);
      } else walk(one);
      end();
    }
  };
  walk(new DOMParser().parseFromString(html, "text/html").body);
  end();
  return out.filter(Boolean);
}

/** The same for plain words. An address on its own becomes a link. */
export function paragraphsOf(text) {
  const words = text.replace(/\r\n?/g, "\n").trim();
  if (/^https?:\/\/\S+$/.test(words)) return [`<p><a href="${escape(words)}">${escape(words)}</a></p>`];
  return words.split(/\n\s*\n/).filter((one) => one.trim()).map((one) => `<p>${escape(one.trim()).replaceAll("\n", "<br>")}</p>`);
}

/** In the middle of a text, there's no room for paragraphs and lists. Their lines stay lines. */
const asLines = (pieces) => pieces.join("<br>").replace(/<\/li>\s*<li>/g, "<br>").replace(/<(?:ul|ol)>/g, (tag, at, all) => (at && !/>$/.test(all.slice(0, at)) ? "<br>" : "")).replace(/<\/?(?:p|h\d|ul|ol|li|blockquote)\b[^>]*>/g, "");

/**
 * @param {object} options What the editor lends: its page, its rules and its ways to add things.
 */
export function setupClipboard({ editor, parts, columns, base, api, rules, isKnown, bringLooks, freshCopy, addBlock, giveSection, partOfPage, upload, roomBetweenButtons, note, status, notice }) {
  let kept = null; // For browsers that refuse to store anything.
  const page = () => editor.Canvas.getDocument();
  const flash = (text) => {
    status(text);
    setTimeout(() => $("#saved").textContent === text && status("Saved"), 1800);
  };

  // Copying

  /** What's selected, from top to bottom, without what's inside something else that's selected. */
  function chosen() {
    const wrapper = editor.getWrapper();
    const all = [...new Set(editor.getSelectedAll().map((one) => columns.unitOf(one)))].filter((one) => one !== wrapper && !Object.values(parts).includes(one) && one.getEl()?.nodeType === 1);
    return all.filter((one) => !all.some((other) => other !== one && other.getEl().contains(one.getEl())))
      .sort((a, b) => (a.getEl().compareDocumentPosition(b.getEl()) & 4 ? -1 : 1));
  }

  function pack(components) {
    const html = components.map((one) => one.toHTML());
    const all = html.join("");
    const ids = {};
    const own = new Set([...all.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id));
    const classes = new Set([...all.matchAll(/\sclass="([^"]*)"/g)].flatMap(([, names]) => names.split(/\s+/)));
    const looks = [];
    for (const rule of rules()) {
      const id = /^#([\w-]+)$/.exec(rule.selectorsToString({ skipState: true }))?.[1];
      if (own.has(id)) (ids[id] ??= []).push({ style: rule.getStyle(), media: rule.get("mediaText") || "", state: rule.get("state") || "" });
      const names = [...rule.selectorsToString().matchAll(/\.([\w-]+)/g)].map(([, name]) => name);
      // The looks that come with OSSite are on every site, in that site's own colors.
      if (names.length && names.every((name) => classes.has(name)) && names.some((name) => !isKnown(name))) looks.push({ names, css: rule.toCSS() });
    }
    const words = components.map((one) => one.getEl().innerText.trim()).filter(Boolean).join("\n\n") || "Copied from OSSite";
    return { key: crypto.getRandomValues(new Uint32Array(4)).join("-"), site: base, html, ids, looks, words, cut: false };
  }

  function keep(what) {
    kept = what;
    try {
      localStorage.setItem(STORE, JSON.stringify(what));
    } catch {
      // Too large or not allowed. It still works until this tab is closed.
      try {
        localStorage.removeItem(STORE);
      } catch {}
    }
  }
  function last() {
    try {
      return JSON.parse(localStorage.getItem(STORE)) ?? kept;
    } catch {
      return kept;
    }
  }

  function copy(event, { cut = false } = {}) {
    const components = chosen();
    if (!components.length) return false;
    const what = { ...pack(components), cut };
    keep(what);
    event?.clipboardData.setData(KIND, what.key);
    event?.clipboardData.setData("text/plain", what.words);
    event?.preventDefault();
    if (cut) remove(components);
    flash(cut ? "Cut" : "Copied");
    return true;
  }

  function remove(components) {
    note();
    const near = components[0].parent()?.components().at(components[0].index() - 1);
    editor.select(components);
    editor.runCommand("core:component-delete");
    // So that pasting right away puts it back where it was.
    editor.select(near?.getEl()?.nodeType === 1 ? near : null);
    note();
  }

  // Pasting

  const matches = (one, what) => one?.getEl()?.matches?.(what);
  const climb = (from, fits) => {
    for (let one = from; one && one !== editor.getWrapper(); one = one.parent()) if (fits(one)) return one;
    return null;
  };
  const isEmpty = (one) => !one.components().length;

  /** Puts one piece where someone expects it, and returns what's on the page then. */
  function put(html, after) {
    const root = new DOMParser().parseFromString(html, "text/html").body.firstElementChild;
    const selected = after ?? editor.getSelected();
    const from = selected && selected !== editor.getWrapper() ? columns.unitOf(selected) : null;
    const append = (place, what, at) => [place.append(what, at === undefined ? {} : { at })].flat()[0];
    if (!root) return null;
    const names = [...root.classList];
    if (names.includes("wrap") && root.localName !== "section") return put(`<section class="section">${html}</section>`, after);
    if (root.localName === "section") {
      const near = from && partOfPage(from);
      return append(parts.page, html, near ? near.index() + 1 : undefined);
    }
    if (names.includes("column") && !names.includes("card")) {
      const beside = climb(from, (one) => one.getClasses().includes("column") && one.parent()?.getClasses().includes("columns"));
      const empty = beside && isEmpty(beside);
      if (beside && (empty || columns.canHaveBeside(beside) || columns.columnsOf(beside.parent()).length < 6)) {
        const column = empty ? beside : columns.addBeside(beside);
        // The place in the row is its own. The rest of its look comes along.
        for (const { style, media, state } of idsNow[root.id] ?? []) {
          const look = Object.fromEntries(Object.entries(style).filter(([name]) => !GRID.test(name)));
          if (!Object.keys(look).length) continue;
          const there = editor.Css.getIdRule?.(column.getId(), { mediaText: media, state })?.getStyle() ?? {};
          editor.Css.setIdRule(column.getId(), { ...there, ...look }, { mediaText: media, state });
        }
        column.append(root.innerHTML);
        return column;
      }
      let at = after;
      for (const one of [...root.children]) at = put(one.outerHTML, at) ?? at;
      return at;
    }
    // Next to one of its own kind, such as a card, a button or a line in a list.
    const same = climb(from, (one) => one.get("tagName") === root.localName && [...one.getClasses()].sort().join() === [...names].sort().join() && !one.getClasses().includes("wrap"));
    const twin = root.localName === "div" && !names.length ? null : same;
    if (twin?.parent()) return append(twin.parent(), html, twin.index() + 1);
    const box = "section, main, div, header, footer";
    if (from && (after || !matches(from, box))) {
      const beside = climb(from, (one) => matches(one.parent(), `${box}, body`));
      if (beside && !beside.parent().getClasses().includes("columns")) {
        const added = append(beside.parent(), html, beside.index() + 1);
        giveSection(added);
        return added;
      }
    }
    addBlock({ get: (name) => (name === "content" ? html : undefined), getId: () => "" });
    return editor.getSelected();
  }

  let idsNow = {};
  function putAll(pieces, ids = {}) {
    note();
    idsNow = ids;
    bringLooks(pieces.join(""));
    const added = [];
    for (const html of pieces) {
      const one = put(html, added.at(-1));
      if (one) added.push(one);
    }
    idsNow = {};
    if (!added.length) return;
    roomBetweenButtons();
    editor.select(added);
    const { top, bottom } = added[0].getEl().getBoundingClientRect();
    if (top < 0 || bottom > page().documentElement.clientHeight) editor.Canvas.scrollTo(added[0], { behavior: "smooth", block: "nearest" });
    note();
  }

  /** A picture that's on another site is sent to this one too. */
  async function bringAssets(what) {
    const names = new Set([...JSON.stringify(what).matchAll(ASSET)].map(([, name]) => name));
    if (what.site === base || !names.size) return what;
    status("Copying images");
    const now = new Map();
    for (const name of names) {
      const file = await fetch(`${what.site}assets/${name}`).catch(() => null);
      if (!file?.ok) continue;
      now.set(name, (await api("POST", `assets/${name}`, await file.blob())).name);
    }
    editor.AssetManager.add([...now.values()].map((name) => ({ src: `assets/${name}`, name, type: "image" })));
    return JSON.parse(JSON.stringify(what).replace(ASSET, (all, name) => (now.has(name) ? `assets/${now.get(name)}` : all)));
  }

  async function pasteOwn(given) {
    const what = await bringAssets(given);
    if (what.site !== base) {
      const there = rules().map((rule) => rule.selectorsToString()).join("\n");
      for (const { names, css } of what.looks) if (names.some((name) => !isKnown(name) && !new RegExp(`\\.${name}(?![\\w-])`).test(there))) editor.Css.addRules(css);
    }
    // Something that was cut is the same thing in another place, so it keeps its name.
    const ids = {};
    const pieces = what.html.map((html) => freshCopy(html, { styles: what.ids, keep: what.cut, was: (from, to) => (ids[to] = what.ids[from] ?? []) }));
    putAll(pieces, ids);
    if (what.cut) keep({ ...given, cut: false });
    flash("Pasted");
  }

  async function pasteFiles(files) {
    status("Adding the image");
    const added = await upload(files);
    if (!added.length) return status("Saved");
    const selected = editor.getSelected();
    // An image block that nobody chose a picture for yet is waiting for one.
    if (added.length === 1 && matches(selected, 'img[src^="data:image/svg+xml"]')) {
      note();
      selected.set("src", added[0].src);
      selected.addAttributes({ src: added[0].src });
      note();
    } else {
      putAll(added.map(({ src }) => `<img src="${src}" alt="">`));
    }
    flash("Pasted");
  }

  async function paste({ key, html, text, files }, editing) {
    const what = last();
    try {
      if (!editing && key && what?.key === key) return await pasteOwn(what);
      const pieces = html && !key ? piecesOf(html) : [];
      const pictures = pieces.length ? [] : files.filter((file) => file.type.startsWith("image/"));
      if (pictures.length) return await pasteFiles(pictures);
      if (!pieces.length && text?.trim()) pieces.push(...paragraphsOf(text));
      if (editing) return void (pieces.length && page().execCommand("insertHTML", false, asLines(pieces)));
      if (!pieces.length) return;
      putAll(pieces);
      flash("Pasted");
    } catch (error) {
      status("Saved");
      notice(error.message);
    }
  }

  function duplicate() {
    const components = chosen();
    if (!components.length) return;
    const what = pack(components);
    const ids = {};
    const pieces = what.html.map((html) => freshCopy(html, { styles: what.ids, was: (from, to) => (ids[to] = what.ids[from] ?? []) }));
    editor.select(components.at(-1));
    putAll(pieces, ids);
  }

  // Where it starts: the keys, the toolbar and the right mouse button

  const isTyping = (target) => Boolean(target?.closest?.("input, textarea, select, [contenteditable=true], .CodeMirror"));
  const open = () => document.querySelector("dialog[open]") || editor.Modal.isOpen();
  function listen(doc) {
    const ours = (event) => !isTyping(event.target) && !isTyping(doc.activeElement) && !(doc === document && (open() || !getSelection().isCollapsed));
    // Safari only sends the events below when something has said that it can use them.
    for (const kind of ["beforecopy", "beforecut", "beforepaste"]) doc.addEventListener(kind, (event) => ours(event) && editor.getSelected() && event.preventDefault());
    doc.addEventListener("copy", (event) => ours(event) && copy(event), true);
    doc.addEventListener("cut", (event) => ours(event) && copy(event, { cut: true }), true);
    doc.addEventListener("paste", (event) => {
      const editing = doc !== document && isTyping(event.target);
      if (!editing && !ours(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const { clipboardData: data } = event;
      paste({ key: data.getData(KIND), html: data.getData("text/html"), text: data.getData("text/plain"), files: [...data.files] }, editing);
    }, true);
  }
  listen(document);
  listen(page());
  for (const name of ["core:copy", "core:paste"]) editor.Keymaps.remove(name);
  editor.Commands.add("duplicate", duplicate);
  editor.Keymaps.add("duplicate", "\u2318+d, ctrl+d", "duplicate", { prevent: true });

  /** A click on Paste has no clipboard with it, so the browser has to be asked. It may say no. */
  async function pasteByClick() {
    const what = last();
    let given = null;
    try {
      const [item] = await navigator.clipboard.read();
      const read = async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : "");
      const picture = item.types.find((type) => type.startsWith("image/"));
      given = { html: await read("text/html"), text: await read("text/plain"), files: picture ? [new File([await item.getType(picture)], `pasted.${picture.slice(6).replace(/\W.*/, "")}`, { type: picture })] : [] };
    } catch {}
    if (what && (!given || squash(given.text) === squash(what.words))) return paste({ key: what.key, files: [] });
    if (given) return paste(given);
    notice("Your browser doesn't let a click read the clipboard here. Press Ctrl+V, or Command+V on a Mac.");
  }

  /** Asks the browser for a copy event, as only that one can reach the clipboard on every address. */
  function copyByClick(cut) {
    const before = last()?.key;
    document.execCommand(cut ? "cut" : "copy");
    if (last()?.key === before) copy(null, { cut });
  }

  const mac = /Mac|iP/.test(navigator.platform);
  const menu = element("div", "", { id: "click-menu", popover: "manual", role: "menu" });
  const items = [
    ["Cut", "X", () => copyByClick(true)], ["Copy", "C", () => copyByClick(false)], ["Paste", "V", pasteByClick],
    ["Duplicate", "D", duplicate], ["Delete", "", () => remove(chosen())],
  ].map(([name, key, run]) => {
    const item = element("button", "", { type: "button", role: "menuitem" });
    item.append(element("span", name), element("kbd", key ? (mac ? `\u2318${key}` : `Ctrl+${key}`) : "Del"));
    item.onclick = () => {
      hide();
      run();
    };
    if (name === "Delete") item.className = "danger";
    return item;
  });
  menu.append(...items);
  document.body.append(menu);
  const hide = () => menu.matches(":popover-open") && menu.hidePopover();
  page().addEventListener("contextmenu", (event) => {
    if (isTyping(event.target)) return; // The browser's own menu can correct spelling.
    event.preventDefault();
    let one = event.target;
    while (one && !one.__gjsv) one = one.parentElement;
    const component = one?.__gjsv?.model;
    if (component && !editor.getSelectedAll().some((other) => other.getEl()?.contains(one))) editor.select(component);
    const some = chosen().length > 0;
    for (const [i, item] of items.entries()) item.disabled = i !== 2 && !some;
    const frame = editor.Canvas.getFrameEl().getBoundingClientRect();
    const zoom = frame.width / editor.Canvas.getFrameEl().offsetWidth;
    menu.showPopover();
    const { offsetWidth, offsetHeight } = menu;
    menu.style.left = `${Math.min(frame.left + event.clientX * zoom, innerWidth - offsetWidth - 8)}px`;
    menu.style.top = `${Math.min(frame.top + event.clientY * zoom, innerHeight - offsetHeight - 8)}px`;
    (items.find((item) => !item.disabled) ?? items[2]).focus({ focusVisible: false });
  });
  for (const doc of [document, page()]) {
    doc.addEventListener("pointerdown", (event) => !menu.contains(event.target) && hide(), true);
    doc.addEventListener("wheel", hide, { passive: true });
  }
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") return void (hide(), event.stopPropagation());
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const free = items.filter((item) => !item.disabled);
    free[(free.indexOf(document.activeElement) + step + free.length) % free.length].focus();
  });
}
