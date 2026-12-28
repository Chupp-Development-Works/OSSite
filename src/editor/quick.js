/**
 * The simple choices on the Style tab. Each is a few steps that look right together, so nobody
 * has to think in pixels. A step is a set of styles, and an empty value takes one away.
 */
const both = (a, b, value) => ({ [a]: value, [b]: value });
const steps = (name, list) => Object.entries(list).map(([label, value]) => [label, typeof value === "object" ? value : { [name]: value }]);

const TEXT = "h1, h2, h3, h4, h5, h6, p, a, li, ul, ol, blockquote, summary, span, strong, em, small, figcaption, div, section, header, footer, main, nav, details";
const BOX = "section, div, header, footer, details";

export const quick = [
  { label: "Text size", for: "h1, h2, h3, h4, h5, h6, p, a, li, ul, ol, blockquote, summary, span", steps: steps("font-size", { S: "16px", M: "20px", L: "28px", XL: "clamp(32px, 5vw, 48px)", XXL: "clamp(40px, 7vw, 72px)" }) },
  { label: "Weight", for: "h1, h2, h3, h4, h5, h6, p, a, li, ul, ol, blockquote, summary, span", steps: steps("font-weight", { Light: "300", Normal: "400", Bold: "700" }) },
  { label: "Line up", for: TEXT, steps: steps("text-align", { Left: "left", Middle: "center", Right: "right" }) },
  { label: "Text color", for: TEXT, colors: "color" },
  { label: "Background", for: `${BOX}, a, blockquote`, colors: "background-color" },
  { label: "Room inside", for: "section", steps: Object.entries({ None: "0px", S: "clamp(24px, 4vw, 48px)", M: "clamp(40px, 7vw, 80px)", L: "clamp(64px, 9vw, 120px)", XL: "clamp(88px, 13vw, 180px)" }).map(([label, value]) => [label, both("padding-top", "padding-bottom", value)]) },
  { label: "Room inside", for: "div, a, header, footer, blockquote", steps: Object.entries({ None: "0px", S: "14px", M: "28px", L: "48px" }).map(([label, value]) => [label, { ...both("padding-top", "padding-bottom", value), ...both("padding-left", "padding-right", value) }]) },
  { label: "Room below", for: "h1, h2, h3, h4, h5, h6, p, a, ul, ol, blockquote, img, iframe, div, hr", steps: steps("margin-bottom", { None: "0px", S: "12px", M: "28px", L: "56px" }) },
  { label: "Gap between columns", for: ".columns", steps: Object.entries({ None: "0px", S: "16px", M: "32px", L: "72px" }).map(([label, value]) => [label, both("row-gap", "column-gap", value)]) },
  { label: "Width", for: "img, iframe, .column, .card, .wrap", steps: [["Auto", { width: "", "max-width": "" }], ["Narrow", { width: "100%", "max-width": "360px" }], ["Half", { width: "100%", "max-width": "620px" }], ["Full", { width: "100%", "max-width": "none" }]] },
  { label: "Corners", for: `${BOX}, a, img, iframe`, steps: Object.entries({ Square: "0px", Soft: "10px", Round: "24px", Pill: "999px" }).map(([label, value]) => [label, Object.fromEntries(["top-left", "top-right", "bottom-right", "bottom-left"].map((corner) => [`border-${corner}-radius`, value]))]) },
  { label: "Shadow", for: "div, a, img, iframe", steps: steps("box-shadow", { None: "none", Soft: "0 8px 24px -10px #0d152640", Strong: "0 30px 70px -24px #0d152666" }) },
];
