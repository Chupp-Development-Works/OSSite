import { projectsBlock } from "./projects.js";
import { sections } from "./sections.js";

/** The blocks on the Add tab. Their looks come from styles.css in the site's own folder. */
const icon = (body) => `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
/** A section with empty columns, each as wide as its number says compared with the others. */
const layout = (...widths) => section(`<div class="columns">${widths.map((width) => `<div class="column${width > 1 ? " column-wide" : widths.length > 3 ? " column-narrow" : ""}"></div>`).join("")}</div>`);
/** The same, as a picture: boxes with a gap between them. */
const boxes = (...widths) => {
  const each = (40 - 3 * (widths.length - 1)) / widths.reduce((sum, width) => sum + width);
  let x = 4;
  return icon(widths.map((width) => {
    const box = `<rect x="${x}" y="6" width="${width * each}" height="20" rx="2"/>`;
    x += width * each + 3;
    return box;
  }).join(""));
};

const card = (title) => `<div class="column card"><h3>${title}</h3><p>Tell people about it.</p></div>`;
const section = (content, extra = "") => `<section class="section${extra}"><div class="wrap">${content}</div></section>`;

export const blocks = [
  ["Layout", [
    ["layout-1", "One column", boxes(1), layout(1)],
    ["layout-2", "Two columns", boxes(1, 1), layout(1, 1)],
    ["layout-3", "Three columns", boxes(1, 1, 1), layout(1, 1, 1)],
    ["layout-4", "Four columns", boxes(1, 1, 1, 1), layout(1, 1, 1, 1)],
    ["layout-left", "Wide left", boxes(2, 1), layout(2, 1)],
    ["layout-right", "Wide right", boxes(1, 2), layout(1, 2)],
    ["box", "Box", icon('<rect x="10" y="6" width="28" height="20" rx="5"/>'), '<div class="card column"></div>'],
    ["spacer", "Space", icon('<path d="M8 7h32M8 25h32M24 11v10M21 13l3-3 3 3M21 19l3 3 3-3"/>'), '<div class="spacer"></div>'],
    ["divider", "Line", icon('<path d="M6 16h36"/>'), '<hr class="divider">'],
  ]],
  ["Elements", [
    ["heading", "Heading", icon('<path d="M15 7v18M31 7v18M15 16h16" stroke-width="4"/>'), "<h2>A heading</h2>"],
    ["text", "Text", icon('<path d="M8 8h32M8 14h32M8 20h32M8 26h20"/>'), "<p>Write something here.</p>"],
    ["button", "Button", icon('<rect x="6" y="9" width="36" height="14" rx="4" fill="currentColor"/>'), '<a class="button" href="index.html">Read more</a>'],
    ["link", "Link", icon('<path d="M22 11h-6a5 5 0 0 0 0 10h6M26 11h6a5 5 0 0 1 0 10h-6M19 16h10"/>'), '<a href="index.html">A link</a>'],
    ["image", "Image", icon('<rect x="8" y="5" width="32" height="22" rx="3"/><path d="m10 24 9-9 6 6 4-4 9 8"/><circle cx="31" cy="11" r="2"/>'), { type: "image" }],
    ["video", "YouTube video", icon('<rect x="8" y="5" width="32" height="22" rx="3"/><path d="m21 11 8 5-8 5z" fill="currentColor"/>'), { type: "embed" }],
    ["list", "List", icon('<path d="M17 9h22M17 16h22M17 23h22"/><path d="M9 9h.1M9 16h.1M9 23h.1" stroke-width="4"/>'), "<ul><li>First thing</li><li>Second thing</li><li>Third thing</li></ul>"],
    ["projects", "Projects", icon('<rect x="4" y="5" width="11" height="22" rx="2"/><rect x="18.500" y="5" width="11" height="22" rx="2"/><rect x="33" y="5" width="11" height="22" rx="2"/><path d="M4 15h11M18.500 15h11M33 15h11"/>'), section(projectsBlock)],
    ["quote", "Quote", icon('<path d="M9 7v18" stroke-width="4"/><path d="M17 10h22M17 16h22M17 22h13"/>'), '<blockquote class="quote">What someone said about you.</blockquote>'],
    ["code", "Custom code", icon('<path d="m17 9-8 7 8 7M31 9l8 7-8 7M27 6l-6 20"/>'), { type: "code" }],
  ]],
  ["Ready-made", [
    ["hero-picture", "With a picture", icon('<rect x="4" y="3" width="40" height="26" rx="3"/><path d="M9 11h13" stroke-width="3"/><path d="M9 17h10"/><rect x="27" y="9" width="13" height="14" rx="2" fill="currentColor"/>'), sections.heroPicture],
    ["hero-center", "Centered", icon('<rect x="4" y="3" width="40" height="26" rx="3"/><path d="M15 10h18" stroke-width="3"/><path d="M18 15h12"/><path d="M13 29v-8h22v8" fill="currentColor"/>'), sections.heroCenter],
    ["hero-code", "With code", icon('<rect x="4" y="3" width="40" height="26" rx="3"/><path d="M9 11h11" stroke-width="3"/><path d="M9 17h9"/><path d="m31 11-4 5 4 5M36 11l4 5-4 5"/>'), sections.heroCode],
    ["hero-type", "Big words", icon('<path d="M6 9h36M6 17h26" stroke-width="5"/><path d="M6 26h14"/>'), sections.bigType],
    ["features", "Six features", icon('<path d="M6 7h8M20 7h8M34 7h8M6 19h8M20 19h8M34 19h8" stroke-width="5"/><path d="M6 13h8M20 13h8M34 13h8M6 25h8M20 25h8M34 25h8"/>'), sections.features],
    ["tiles", "Tiles", icon('<rect x="4" y="4" width="25" height="11" rx="2"/><rect x="33" y="4" width="11" height="11" rx="2" fill="currentColor"/><rect x="4" y="19" width="11" height="10" rx="2"/><rect x="19" y="19" width="25" height="10" rx="2"/>'), sections.tiles],
    ["picture", "Words and picture", icon('<path d="M5 10h16M5 16h16M5 22h10"/><rect x="27" y="6" width="17" height="20" rx="2"/>'), sections.picture],
    ["code-section", "Words and code", icon('<path d="M5 10h14M5 16h14M5 22h9"/><rect x="24" y="6" width="20" height="20" rx="2"/><path d="m31 13-3 3 3 3M37 13l3 3-3 3"/>'), sections.code],
    ["names", "Names in a row", icon('<path d="M4 16h8M16 16h7M27 16h6M37 16h7" stroke-width="4"/>'), sections.names],
    ["stats", "Numbers", icon('<path d="M10 9v14M7 11l3-2M21 9h6l-4 14M36 9a4 7 0 1 0 0 14 4 7 0 1 0 0-14"/>'), sections.stats],
    ["steps", "Steps", icon('<circle cx="10" cy="11" r="5"/><circle cx="24" cy="11" r="5"/><circle cx="38" cy="11" r="5"/><path d="M5 23h10M19 23h10M33 23h10"/>'), sections.steps],
    ["pricing", "Prices", icon('<rect x="4" y="8" width="11" height="18" rx="2"/><rect x="18" y="4" width="12" height="24" rx="2" fill="currentColor"/><rect x="33" y="8" width="11" height="18" rx="2"/>'), sections.pricing],
    ["said", "What someone said", icon('<path d="M10 20h6v-7h-6zM10 13c0-3 2-5 5-5M21 20h6v-7h-6zM21 13c0-3 2-5 5-5M33 20h8"/>'), sections.said],
    ["questions", "Questions", icon('<path d="M6 8h28M6 16h28M6 24h28M40 7v3M40 15v3M40 23v3"/>'), sections.questions],
    ["call", "Last nudge", icon('<rect x="4" y="5" width="40" height="22" rx="5"/><path d="M14 12h20"/><rect x="18" y="17" width="12" height="5" rx="1" fill="currentColor"/>'), sections.call],
    ["foot", "Footer columns", icon('<path d="M4 9h13M22 9h5M31 9h5M40 9h4M4 15h10M22 15h5M31 15h5M40 15h4M22 21h5M31 21h5"/>'), sections.foot],
    ["hero", "Big heading", icon('<rect x="4" y="3" width="40" height="26" rx="3"/><path d="M11 11h22" stroke-width="4"/><path d="M11 17h16"/><rect x="11" y="21" width="10" height="4" rx="1" fill="currentColor"/>'),
      section('<h1>Say what you do here</h1><p class="lead">Add a sentence or two about who it\'s for.</p><a class="button" href="index.html">Read more</a>', " hero")],
    ["cards", "Three cards", icon('<rect x="3" y="7" width="12" height="18" rx="2"/><rect x="18" y="7" width="12" height="18" rx="2"/><rect x="33" y="7" width="12" height="18" rx="2"/>'), section(`<div class="columns">${card("First thing")}${card("Second thing")}${card("Third thing")}</div>`)],
  ]],
];
