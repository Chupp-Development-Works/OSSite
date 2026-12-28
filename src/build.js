import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { otherTheme } from "./dark.js";
import { SiteError } from "./errors.js";
import { escapeHtml, mapLinks } from "./links.js";
import { ASSET_TYPES } from "./store.js";

const TYPES = { ...ASSET_TYPES, html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8" };
export const contentType = (name) => TYPES[name.slice(name.lastIndexOf(".") + 1)] ?? "application/octet-stream";

const MENU = readFileSync(new URL("./menu.js", import.meta.url));
const THEME = readFileSync(new URL("./theme.js", import.meta.url));
const MARK = "Made by OSSite. It replaces this folder every time you export.\n";

/**
 * Puts the site together: each page between the shared header and footer.
 *
 * With clean, links lead to "about" and not "about.html". Cloudflare Pages serves pages that
 * way, and would send every visitor through a redirect otherwise.
 *
 * @returns {{ files: Map<string, () => Buffer>, broken: { page: string, href: string }[] }}
 */
export function build(site, { clean = false } = {}) {
  const info = site.info();
  const slugs = new Set(info.pages.map((page) => page.slug));
  const header = site.read("blocks", "header.html").trim();
  const footer = site.read("blocks", "footer.html").trim();
  const head = site.readOptional("head.html").trim();
  const custom = site.readOptional("custom.css");
  // It can be missing if the file was removed by hand.
  const icon = site.assets().includes(info.icon) && `assets/${info.icon}`;
  // A header that stays at the top would cover the start of the place that a link leads to.
  const covered = /\.site-header\s*\{[^}]*position:\s*sticky/.test(site.read("styles.css"));
  const smooth = info.smooth && `<style>html{scroll-behavior:smooth${covered ? ";scroll-padding-top:80px" : ""}}@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style>`;
  // In the page itself, as a file of its own would arrive after the first theme was drawn.
  const other = info.themes && otherTheme(site.read("styles.css"), custom);
  const themes = other && `<style id="other-theme" data-theme="${other.theme}" media="(prefers-color-scheme: ${other.theme})">${other.css}</style>${info.themes === "button" ? '\n<script src="theme.js"></script>' : ""}`;
  const menu = /\bclass="[^"]*\b(?:menu-toggle|menu-folder)\b/.test(header + footer);
  // What the editor shows for an image that nobody chose yet. Visitors would see a gray box.
  const withoutEmpty = (html) => html.replace(/<img\b[^>]*\ssrc="data:image\/svg\+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIHZpZXdCb3g9IjAgMCAyNCAyNCIgc3R5bGU9[^>]*>/g, "");
  const files = new Map();
  const broken = [];
  const address = (slug) => (clean ? (slug === "index" ? "./" : `./${slug}`) : `${slug}.html`);

  for (const page of info.pages) {
    const links = (html, current) =>
      mapLinks(html, (link, href) => {
        // A place on this page itself. Without the page's name, it's never loaded again.
        if (link.slug === page.slug && link.rest.startsWith("#") && page.slug !== "404") return link.rest;
        if (slugs.has(link.slug)) return address(link.slug) + link.rest;
        if (link.explicit && !broken.some((one) => one.page === current && one.href === href)) broken.push({ page: current, href });
      });
    // Lets the header's styles pick out the page you're on.
    const mark = (html) =>
      html.replace(/<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, (tag) =>
        tag.includes(`href="${address(page.slug)}"`) && !/\saria-current\b/.test(tag) ? tag.replace(/^<a/i, '$& aria-current="page"') : tag,
      );
    const title = page.slug === "index" ? info.name : `${page.title} - ${info.name}`;
    const html = [
      "<!doctype html>",
      `<html lang="${escapeHtml(info.language)}">`,
      "<head>",
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      // This page is shown for addresses at any depth, so its files need a fixed starting point.
      clean && page.slug === "404" && '<base href="/">',
      `<title>${escapeHtml(title)}</title>`,
      page.description && `<meta name="description" content="${escapeHtml(page.description)}">`,
      icon && `<link rel="icon" href="${icon}">`,
      smooth,
      '<link rel="stylesheet" href="styles.css">',
      custom.trim() && '<link rel="stylesheet" href="custom.css">',
      themes,
      menu && '<script src="menu.js" defer></script>',
      head,
      "</head>",
      '<body class="site">',
      mark(links(header, "Header")),
      links(withoutEmpty(site.read("pages", `${page.slug}.html`)).trim(), page.title),
      mark(links(footer, "Footer")),
      "</body>",
      "</html>\n",
    ].filter(Boolean).join("\n");
    files.set(`${page.slug}.html`, () => Buffer.from(html));
  }
  // Without this page, Cloudflare Pages answers every wrong address with the home page.
  if (clean && !slugs.has("404")) files.set("404.html", () => Buffer.from(notFound(info)));

  const css = site.read("styles.css");
  files.set("styles.css", () => Buffer.from(css));
  if (custom.trim()) files.set("custom.css", () => Buffer.from(custom));
  if (menu) files.set("menu.js", () => MENU);
  if (info.themes === "button") files.set("theme.js", () => THEME);
  for (const name of site.assets()) files.set(`assets/${name}`, () => readFileSync(site.assetPath(name)));
  return { files, broken };
}

const notFound = (info) => `<!doctype html>
<html lang="${escapeHtml(info.language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found - ${escapeHtml(info.name)}</title>
<style>body { margin: 0; min-height: 100vh; display: grid; place-content: center; text-align: center; font: 1.125rem/1.6 system-ui, sans-serif; } h1 { margin: 0; }</style>
</head>
<body>
<h1>Page not found</h1>
<p><a href="/">Go to the home page</a></p>
</body>
</html>
`;

/** Writes the finished site to the folder "export" in the site's own folder. */
export function exportSite(site) {
  const folder = site.path("export");
  const mark = join(folder, ".ossite-export");
  if (existsSync(folder) && !existsSync(mark)) {
    throw new SiteError('The site\'s folder has a folder named "export" that OSSite didn\'t make. Rename it, then export again.', 409, "export_taken");
  }
  const { files, broken } = build(site);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  writeFileSync(mark, MARK);
  for (const [name, content] of files) {
    const path = join(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content());
  }
  return { folder, files: files.size, broken };
}
