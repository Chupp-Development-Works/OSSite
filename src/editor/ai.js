/**
 * Turns what an AI wrote into something that's safe to put on the page. It could have been talked
 * into anything by words on a page it read, so only what's on these lists gets through: no
 * scripts, no forms, and nothing that loads from somewhere else.
 */
const TAGS = new Set("section div h1 h2 h3 h4 h5 h6 p a ul ol li dl dt dd strong em b i u s small sub sup span br hr blockquote cite q figure figcaption img details summary pre code kbd table thead tbody tr th td svg g path circle rect line polyline polygon ellipse".split(" "));
/** These go with everything in them. Of other tags, only the tag itself goes. */
const GONE = "script, style, template, noscript, iframe, object, embed, link, meta, base, input, button, select, textarea, video, audio, canvas, math, dialog, foreignObject, use, image, animate, set, title";
const ATTRIBUTES = new Set("class href target alt title src open role viewbox d fill stroke stroke-width stroke-linecap stroke-linejoin fill-rule clip-rule cx cy r rx ry x y x1 y1 x2 y2 points width height transform colspan rowspan start".split(" "));

function clean(root, { images, code }) {
  for (const one of root.querySelectorAll(GONE)) one.remove();
  for (const one of [...root.querySelectorAll("*")]) {
    if (!TAGS.has(one.localName)) {
      one.replaceWith(...one.childNodes);
      continue;
    }
    for (const { name, value } of [...one.attributes]) {
      const low = name.toLowerCase();
      // Custom code that was on the page already stays, but the AI can't write its own.
      if (low === "data-ossite-code" && code.has(value)) continue;
      if (!ATTRIBUTES.has(low) && !low.startsWith("aria-")) one.removeAttribute(name);
    }
    if (one.hasAttribute("href")) {
      const to = one.getAttribute("href").trim();
      if (!/^(?:https?:\/\/|mailto:|tel:|#[\w-]*$|[a-z0-9][a-z0-9-]*\.html(?:#[\w-]*)?$|assets\/)/i.test(to)) one.setAttribute("href", "index.html");
    }
    if (one.getAttribute("target") === "_blank") one.setAttribute("rel", "noopener");
    if (one.localName === "img" && !images.has(one.getAttribute("src"))) one.remove();
  }
  const comments = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const found = [];
  while (comments.nextNode()) found.push(comments.currentNode);
  for (const one of found) one.remove();
}

/** Styles for the AI's own names only, so that they can't change anything else on the site. */
function cleanStyles(css, rename) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const own = (rule) => {
    if (!(rule instanceof CSSStyleRule) || rule.cssRules?.length) return "";
    const selectors = rule.selectorText.split(/,(?![^(]*\))/).map((one) => one.trim());
    if (!selectors.every((one) => /^\.x-[\w-]+/.test(one) && !/[<>{}]/.test(one.replaceAll(">", "")))) return "";
    const styles = [...rule.style].map((name) => [name, rule.style.getPropertyValue(name)]).filter(([name, value]) => !/url\(|image-set\(|expression/i.test(value) && !(name === "position" && /fixed|sticky/.test(value)) && !name.startsWith("animation"));
    // Whole properties read better in styles.css than each of their parts.
    const short = document.createElement("i").style;
    for (const [name, value] of styles) short.setProperty(name, value);
    return short.length ? `${rename(rule.selectorText)} { ${short.cssText} }` : "";
  };
  return [...sheet.cssRules].map((rule) => {
    if (!(rule instanceof CSSMediaRule)) return own(rule);
    const inner = [...rule.cssRules].map(own).filter(Boolean).join("\n");
    return inner && `@media ${rule.media.mediaText} {\n${inner}\n}`;
  }).filter(Boolean).join("\n");
}

/** What's in an answer: colors, styles, and the sections or the pages. */
export function readAnswer(text, { images, html = "" }) {
  // Some models think out loud first, and some put their answer in a code block.
  const only = text.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "").replace(/^\s*```\w*\s*$/gm, "");
  const { body } = new DOMParser().parseFromString(`<body>${only.slice(Math.max(0, only.search(/<(?:site|style|page|section)\b/i)))}</body>`, "text/html");
  const code = new Set([...html.matchAll(/data-ossite-code="([^"]*)"/g)].map(([, value]) => value));
  const mark = `x-${Math.random().toString(36).slice(2, 6)}`;
  // Each answer gets names of its own, so that two of them can't change each other. A name that
  // isn't in its styles is one that's on the page already, and keeps the look it has.
  const named = new Set();
  const css = cleanStyles([...body.querySelectorAll("style")].map((one) => one.textContent).join("\n"), (names) => names.replace(/\.x-([\w-]+)/g, (_, name) => {
    named.add(`x-${name}`);
    return `.${mark}-${name}`;
  }));
  const site = body.querySelector("site");
  const sectionsOf = (root) => {
    clean(root, { images: new Set(images), code });
    const outer = [...root.querySelectorAll("section")].filter((one) => !one.parentElement.closest("section"));
    return outer.map((one) => {
      for (const inner of one.querySelectorAll("section")) inner.replaceWith(...inner.childNodes);
      for (const styled of [one, ...one.querySelectorAll('[class*="x-"]')]) styled.setAttribute("class", (styled.getAttribute("class") ?? "").split(/\s+/).map((name) => (named.has(name) ? `${mark}-${name.slice(2)}` : name)).join(" "));
      return one.outerHTML;
    }).join("\n");
  };
  const pages = [...body.querySelectorAll("page")].map((page) => ({
    slug: (page.getAttribute("slug") ?? "").toLowerCase().replace(/\.html$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60),
    title: (page.getAttribute("title") ?? "").trim().slice(0, 120),
    description: (page.getAttribute("description") ?? "").trim().slice(0, 400),
    page,
  }));
  const colors = Object.fromEntries(["background", "text", "button", "link", "second"].map((name) => [name, site?.getAttribute(name)?.toLowerCase()]));
  return {
    css,
    colors: Object.values(colors).every((one) => /^#[0-9a-f]{6}$/.test(one ?? "")) ? colors : null,
    pages: pages.filter((one) => one.slug && one.title).map(({ page, ...one }) => ({ ...one, html: sectionsOf(page) })).filter((one) => one.html),
    html: pages.length ? "" : sectionsOf(body),
  };
}

/** Asks the server, and tells how far it is while the AI writes. */
export async function build(given, { token, signal, progress }) {
  const response = await fetch("/api/ai/build", { method: "POST", headers: { "x-ossite-page": token, "content-type": "application/json" }, body: JSON.stringify(given), signal });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `OSSite answered with an error (${response.status}).`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += value;
    const lines = rest.split("\n");
    rest = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const { t, error, end } = JSON.parse(line);
      if (error) throw new Error(error);
      if (end) return text;
      text += t;
      progress(text);
    }
  }
  throw new Error("The connection broke off, so it isn't finished. Try again.");
}
