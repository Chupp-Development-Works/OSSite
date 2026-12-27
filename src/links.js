/**
 * Links between pages are kept as ordinary addresses, such as href="about.html", so a site
 * reads like any other. Renaming a page therefore rewrites the links to it, in every file.
 */
const TAG = /<(?:a|area)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const HREF = /(\shref\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const PAGE = /^(?:\.\/|\/)?(?:([a-z0-9][a-z0-9-]*)(\.html)?)?([?#].*)?$/;

/** The page an address leads to, or null when it leads somewhere else. */
export function parseLink(href) {
  const match = PAGE.exec(href.trim());
  if (!match) return null;
  const [, slug, extension, rest = ""] = match;
  // "#contact" and "?a=1" stay on the page they're on.
  if (!slug && !/^(?:\.\/|\/)/.test(href.trim())) return null;
  return { slug: slug ?? "index", explicit: Boolean(extension || !slug), rest };
}

/** Runs change(link, href) on every link. It returns the new address, or undefined to leave it. */
export function mapLinks(html, change) {
  return html.replace(TAG, (tag) =>
    tag.replace(HREF, (whole, before, double, single, bare) => {
      const href = double ?? single ?? bare;
      const link = parseLink(href);
      const next = link && change(link, href);
      return next === undefined || next === null ? whole : `${before}"${next}"`;
    }),
  );
}

export function renameLinks(html, from, to) {
  return mapLinks(html, (link) => (link.slug === from ? `${to}.html${link.rest}` : undefined));
}

export function linksTo(html, slug) {
  let found = false;
  mapLinks(html, (link) => void (found ||= link.slug === slug));
  return found;
}

/** Takes a deleted page out of the menus in the header and footer. */
export function removeMenuLinks(html, slug) {
  return html.replace(/<nav\b[\s\S]*?<\/nav>/gi, (nav) =>
    nav.replace(/\s*<a\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/a>/gi, (link) => (linksTo(link, slug) ? "" : link)),
  );
}

/** Adds a page to the first menu, if there is one. */
export function addMenuLink(html, slug, title) {
  return html.replace(/\s*<\/nav>/i, (end) => `\n    <a href="${slug}.html">${escapeHtml(title)}</a>${end}`);
}

export const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
