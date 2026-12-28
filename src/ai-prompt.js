import { complete, START } from "./editor/brand.js";
import { sections } from "./editor/sections.js";
import { SiteError } from "./errors.js";

/** The names of the classes that the AI can use, by example. They are the same as in the editor. */
const EXAMPLES = Object.entries(sections).filter(([name]) => name !== "foot").map(([name, html]) => `<!-- ${name} -->\n${html}`).join("\n");

let made;
export const instructions = () => (made ??= `You write pages for OSSite, a website builder. People change your work by hand afterwards, so it has to be simple, well-made HTML that uses OSSite's own classes.

# What to answer with

Answer with only the HTML that is asked for. No explanation, no Markdown, no <html>, <head>, <body>, <main>, <header> or <footer>. The header with the menu and the footer are there already.

# How a page is made

A page is a list of <section> elements and nothing else. In each is one <div class="wrap">, and the content is in that:

<section class="section"><div class="wrap">...</div></section>

Things next to each other go in columns, up to four in a row:

<div class="columns"><div class="column">...</div><div class="column card">...</div></div>

"card" makes a column a box with a border. On phones, columns go under each other by themselves. Elements: h1 (one on each page), h2, h3, p, <p class="lead"> for a larger introduction, ul, ol, blockquote class="quote", <a class="button">, <a class="button-plain">, <hr class="divider">, <div class="spacer">, details with summary, img, and svg icons drawn with a 24 by 24 viewBox and stroke="currentColor".

These sections are ready to use. Take their classes and change everything in them. "stage" and "glow" have a colored background with dark text, and "band" is dark with light text.

${EXAMPLES}

# Styles of your own

When those aren't enough, put one <style> element before the first section. Every class in it starts with "x-", and every selector starts with such a class. Classes from <styles_it_uses_now> go on working when you keep them, so only write the ones that change. Use the exact colors you're given, so that they change along when someone picks other colors. Write phone styles in @media (max-width: 600px). Don't use url(), position: fixed, animations, style attributes or ids.

# What makes it good

- Write real, specific words for this site, in the language that the person uses. Never use filler such as "Lorem ipsum" or the example words above.
- Don't make up facts: no invented prices, numbers, customers, quotes, addresses or awards. Leave such a section out, or write [your price] where the person has to fill something in.
- Give things plenty of room, and don't use the same layout twice in a row.
- Short headings that say something. Short paragraphs.
- Choose sections that fit what the site is for. Not every page needs all of them.
- Only use images from the list you're given, with the address exactly as it's written there and a good alt text. Without a fitting one, use none.
- Links go to pages on the list, written as slug.html, or to https, mailto: or tel: addresses that you were given.`);

const SCOPES = {
  section: "Change this one section. Answer with the whole new section, and keep what the person doesn't mention.",
  add: "Write one or more new sections to add to this page. Answer with only the new ones.",
  page: "Write this whole page again. Answer with all of its sections, and keep the facts that are on it now unless the person says otherwise.",
  site: `Write the whole website. Start with one line that sets its colors, all six digits long, with text that is easy to read on the background:
<site background="#ffffff" text="#1b2330" button="#1b2330" link="#2456c4" second="#12a594"></site>
Then the <style> element, if you need one. Then each page, in the order of the menu:
<page slug="index" title="Home" description="One sentence for search engines"><section>...</section></page>
The home page has the slug "index". Slugs have only lowercase letters, numbers and dashes. Write 3 to 5 pages, unless the person asks for another number, and link them to each other.`,
};

const text = (value, most) => String(value ?? "").slice(0, most);

/** Everything that the AI has to know about this one job. */
export function request({ scope, wish, html = "", styles = "", name, title, pages = [], images = [], colors = {} }) {
  if (!Object.hasOwn(SCOPES, scope)) throw new SiteError("Choose what to build.");
  const asked = text(wish, 20_000).trim();
  if (!asked) throw new SiteError("Say what you want first.");
  if (html.length > 300_000) throw new SiteError("This page is too long for an AI. Select one section, and ask for a change to that.");
  const { background, text: ink, button, link, second, soft, line, tint, deep } = { ...START, ...complete({ ...START, ...colors }), ...colors };
  return `<job>${SCOPES[scope]}</job>

<website name="${text(name, 200)}">
Pages: ${pages.map((page) => `${text(page.title, 120)} (${text(page.slug, 60)}.html)`).join(", ") || "none"}
Images: ${images.slice(0, 200).map((one) => text(one, 200)).join(", ") || "none"}
Colors: background ${background}, tinted background ${tint}, text ${ink}, softer text ${soft}, lines ${line}, buttons ${button}, links ${link}, second color ${second}, dark sections ${deep}
</website>
${scope === "site" ? "" : `
<page title="${text(title, 120)}">
${html}
</page>
${styles ? `<styles_it_uses_now>\n${text(styles, 60_000)}\n</styles_it_uses_now>\n` : ""}`}
<what_the_person_wants>
${asked}
</what_the_person_wants>`;
}
