/**
 * Handles on the page, for changing a size by dragging. Sizes go in steps, so things keep lining
 * up without anyone having to aim. What's dragged on a wide screen gets a fitting size on phones.
 */
import { moveEdge, STEPS } from "./columns.js";

/** The toolbar of something narrow at the left edge would be cut off. */
function keepInside(toolbar, area) {
  if (!toolbar.offsetWidth) return;
  const moved = parseFloat(toolbar.style.translate) || 0;
  const left = toolbar.getBoundingClientRect().left - moved - area.left;
  // Whole pixels, or it would never come to rest where the page is shown smaller.
  const by = Math.max(0, Math.ceil(4 - left));
  if (Math.abs(by - moved) > 1) toolbar.style.translate = by ? `${by}px` : "";
}

const PHONE = "(max-width: 600px)";
const near = (value, step) => Math.round(value / step) * step;
const between = (value, low, high) => Math.min(high, Math.max(low, value));

const SIZES = [14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72, 84, 96, 120];
export const TEXTS = "h1, h2, h3, h4, h5, h6, p, a, li, ul, ol, blockquote, summary, span, strong, em, small";

/** Big text gets smaller on phones, and small text stays as it is. */
const onPhone = (size) => (size <= 28 ? size : Math.round(28 + (size - 28) * 0.3));

export function setupGrips({ editor, frame, columns, changed }) {
  /** Styles for one thing only. Without a screen, they're for the one that's shown. */
  function give(component, style, screen) {
    const options = screen === undefined ? {} : { mediaText: screen };
    const id = component.getId();
    const rule = editor.Css.getIdRule(id, options) ?? editor.Css.setIdRule(id, {}, options);
    rule.addStyle(style);
  }
  const wide = () => !editor.Devices.getSelected()?.getWidthMedia();

  // What can be dragged, and what that does

  const inner = (element) => {
    const { paddingLeft, paddingRight } = getComputedStyle(element);
    return element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  };

  /** Moves the left or right edge of a column over the steps of the grid. */
  const edge = (side) => (given) => {
    const component = columns.unitOf(given);
    let own = columns.holder(component);
    const grid = columns.gridOf(own ? own.parent().getEl() : component.getEl().parentElement);
    let row = own?.parent();
    let places = own ? columns.read(row) : [{ start: 1, span: STEPS }];
    const at = own ? columns.columnsOf(row).indexOf(own) : 0;
    let last = 0;
    return (dx) => {
      const by = Math.round(dx / grid.step);
      const next = moveEdge(places, at, side, by);
      if (by !== last) {
        last = by;
        if (!own) {
          row = columns.giveRow(component, next[0]);
          own = component.parent();
          editor.select(given);
        }
        columns.write(row, next);
      }
      columns.show(row?.getEl() ?? component.getEl().parentElement);
      return `${next[at].span} of ${STEPS}`;
    };
  };

  function width(component, element) {
    const room = inner(element.parentElement);
    const from = element.offsetWidth;
    return (dx) => {
      const share = between(near(((from + dx) / room) * 100, 5), 10, 100);
      give(component, { width: `${share}%`, "max-width": "none" });
      if (wide()) give(component, { width: `${between(share * 1.5, 50, 100)}%` }, PHONE);
      return `${share}% wide`;
    };
  }

  function height(component, element, name, least) {
    const from = element.offsetHeight;
    return (_, dy) => {
      const size = Math.max(least, near(from + dy, 8));
      give(component, { [name]: `${size}px` });
      return `${size} high`;
    };
  }

  /** A section grows on both sides of what's in it. */
  function room(component, element) {
    const style = getComputedStyle(element);
    const from = (parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)) / 2;
    return (_, dy) => {
      const size = between(near(from + dy / 2, 8), 0, 400);
      give(component, { "padding-top": `${size}px`, "padding-bottom": `${size}px` });
      if (wide()) give(component, { "padding-top": `${near(size * 0.6, 4)}px`, "padding-bottom": `${near(size * 0.6, 4)}px` }, PHONE);
      return size ? `${size} of room` : "No room";
    };
  }

  function logo(component, element) {
    const from = element.offsetHeight;
    return (dx, dy) => {
      const size = between(near(from + Math.max(dx, dy), 4), 16, 200);
      give(component, { height: `${size}px`, width: "auto" });
      return `${size} high`;
    };
  }

  const boxHeight = (component, element) => height(component, element, "min-height", 40);

  function gripsFor(component) {
    const element = component?.getEl();
    if (!element?.matches || !element.isConnected) return {};
    if (element.matches(".site-logo")) return { corner: logo };
    // On phones everything is as wide as the screen.
    const phone = editor.Canvas.getWindow().innerWidth <= 600;
    const own = columns.holder(component);
    const sides = !phone && (own || columns.canHaveRow(component)) ? { left: edge("left"), right: edge("right") } : {};
    if (element.matches("img, iframe, video")) return { ...(sides.right ? sides : { right: width }), corner: width };
    if (element.matches(".spacer")) return { ...sides, bottom: (it, el) => height(it, el, "height", 8) };
    if (element.matches("section, header, footer")) return { bottom: room };
    if (element.matches(".columns > .card, .tile, .plan, .project")) return { ...sides, bottom: boxHeight };
    if (element.matches(".card")) return { bottom: boxHeight, ...(sides.right ? sides : { right: width }) };
    return sides;
  }

  // The handles. They lie over the page, and follow what's selected.

  const cover = document.createElement("div");
  cover.id = "grips";
  const label = Object.assign(document.createElement("output"), { hidden: true });
  const grips = Object.fromEntries(["left", "right", "bottom", "corner"].map((side) => [side, Object.assign(document.createElement("div"), { className: `grip ${side}`, title: "Drag to change the size" })]));
  cover.append(...Object.values(grips), label);
  frame.append(cover);
  let holding = false;

  function place() {
    requestAnimationFrame(place);
    const component = editor.getSelected();
    const element = component?.getEl();
    const page = editor.Canvas.getFrameEl();
    if (!element?.getBoundingClientRect || !page) return void (cover.hidden = true);
    const can = holding ? null : gripsFor(component);
    const area = frame.getBoundingClientRect();
    for (const toolbar of frame.querySelectorAll(".gjs-toolbar")) keepInside(toolbar, area);
    const outer = page.getBoundingClientRect();
    const zoom = outer.width / page.offsetWidth || 1;
    const box = (element.matches("section, header, footer") ? element : columns.holder(component)?.getEl() ?? element).getBoundingClientRect();
    const right = outer.left - area.left + box.right * zoom;
    const bottom = outer.top - area.top + box.bottom * zoom;
    const top = outer.top - area.top + box.top * zoom;
    const left = outer.left - area.left + box.left * zoom;
    const middle = (low, high, end) => (Math.max(low, 0) + Math.min(high, end)) / 2;
    // A handle changes one thing.
    cover.hidden = bottom < 0 || top > area.height || editor.getSelectedAll().length > 1;
    const at = { left: [Math.max(left - 11, 10), middle(top, bottom, area.height)], right: [Math.min(right + 11, area.width - 10), middle(top, bottom, area.height)], bottom: [middle(left, right, area.width), Math.min(bottom, area.height - 10)], corner: [right, bottom] };
    for (const [side, grip] of Object.entries(grips)) {
      if (can) grip.hidden = !can[side];
      grip.style.transform = `translate(${at[side][0]}px, ${at[side][1]}px) translate(-50%, -50%)`;
    }
    label.style.transform = `translate(${between(right, 90, area.width - 90)}px, ${between(bottom + 30, 20, area.height - 20)}px) translate(-50%, -50%)`;
  }
  requestAnimationFrame(place);

  for (const [side, grip] of Object.entries(grips)) {
    grip.addEventListener("pointerdown", (event) => {
      const component = editor.getSelected();
      const change = gripsFor(component)[side]?.(component, component.getEl());
      if (!change || event.button) return;
      event.preventDefault();
      grip.setPointerCapture(event.pointerId);
      holding = true;
      cover.classList.add("holding");
      const from = [event.clientX, event.clientY];
      let shown = "";
      const move = ({ clientX, clientY }) => {
        // The page can be shown smaller than it is.
        const page = editor.Canvas.getFrameEl();
        const zoom = page.getBoundingClientRect().width / page.offsetWidth || 1;
        shown = change((clientX - from[0]) / zoom, (clientY - from[1]) / zoom);
        label.textContent = shown;
        label.hidden = false;
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("lostpointercapture", () => {
        grip.removeEventListener("pointermove", move);
        holding = false;
        label.hidden = true;
        columns.hide();
        cover.classList.remove("holding");
        if (shown) changed();
      }, { once: true });
    });
  }

  /** One step bigger or smaller, for text. A button grows with its words. */
  function resizeText(component, step) {
    const element = component.getEl();
    const now = parseFloat(getComputedStyle(element).fontSize);
    const size = step > 0 ? SIZES.find((one) => one > now + 0.5) : SIZES.findLast((one) => one < now - 0.5);
    if (!size) return;
    const button = element.matches(".button, .button-plain, .button-white") ? { "padding-top": "0.65em", "padding-bottom": "0.65em", "padding-left": "1.35em", "padding-right": "1.35em" } : {};
    give(component, { "font-size": `${size}px`, ...button });
    if (wide()) give(component, { "font-size": `${onPhone(size)}px` }, PHONE);
    changed();
  }
  return { resizeText };
}
