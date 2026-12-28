/**
 * Where things are on the page. Every section shares one grid of 12 steps. A row has columns in it,
 * and each column has a start and a span on those steps, so things can go anywhere and still line
 * up. How high a row is comes from what's in it, so nothing overlaps, also when text gets longer.
 */
export const STEPS = 12;
const PHONE = "(max-width: 600px)";
const TABLET = "(max-width: 900px)";
const INNER_GAP = 16;
const between = (value, low, high) => Math.min(high, Math.max(low, value));

const endOf = ({ start, span }) => start + span - 1;
/** Next to each other from the first step on, with nothing between them. */
const inOrder = (spans) => spans.map((span, i) => ({ start: 1 + spans.slice(0, i).reduce((sum, one) => sum + one, 0), span }));
export const equal = (count) => inOrder(Array.from({ length: count }, (_, i) => Math.floor(STEPS / count) + (i < STEPS % count ? 1 : 0)));
const isEqual = (places) => {
  const spans = places.map((one) => one.span);
  return spans.reduce((sum, one) => sum + one, 0) === STEPS && Math.max(...spans) - Math.min(...spans) <= 1;
};

/** The nearest places for columns that look like this, from left to right. */
export function placesFor(boxes, { left, width, gap }) {
  const step = (width + gap) / STEPS;
  let free = 1;
  return boxes.map((box, i) => {
    const last = STEPS - (boxes.length - 1 - i); // The ones after it need a step as well.
    const start = between(Math.round((box.left - left) / step) + 1, free, last);
    const end = between(Math.round((box.left + box.width + gap - left) / step), start, last);
    free = end + 1;
    return { start, span: end - start + 1 };
  });
}

/** A place in the empty steps around this step, as wide as asked if that fits. */
export function freePlace(places, step, span) {
  const taken = (at) => places.some((one) => at >= one.start && at <= endOf(one));
  if (step < 1 || step > STEPS || taken(step)) return null;
  let from = step;
  let to = step;
  while (from > 1 && !taken(from - 1)) from--;
  while (to < STEPS && !taken(to + 1)) to++;
  const room = to - from + 1;
  if (room < 2) return null;
  const width = Math.min(span, room);
  return { start: between(step - Math.floor(width / 2), from, to - width + 1), span: width };
}

/** Makes room on one side of a column. Equal columns stay equal. Otherwise it takes half of that column. */
export function squeeze(places, at, side) {
  const index = at + (side === "right" ? 1 : 0);
  const { start, span } = places[at];
  if (isEqual(places) || span < 2) return { index, places: equal(places.length + 1) };
  const half = Math.floor(span / 2);
  const pair = [{ start, span: span - half }, { start: start + span - half, span: half }];
  return { index, places: places.toSpliced(at, 1, ...(side === "right" ? pair : [{ start, span: half }, { start: start + half, span: span - half }])) };
}

/** Moves an edge by some steps. Columns that touch share the edge, and otherwise it stops at the next one. */
export function moveEdge(places, at, side, by) {
  const one = places[at];
  const next = places[at + (side === "right" ? 1 : -1)];
  const least = (place) => Math.min(2, place.span);
  if (side === "right") {
    const touching = next && next.start === endOf(one) + 1;
    const furthest = !next ? STEPS : touching ? endOf(next) - least(next) : next.start - 1;
    const end = between(endOf(one) + by, one.start + least(one) - 1, furthest);
    const changed = places.with(at, { start: one.start, span: end - one.start + 1 });
    return touching ? changed.with(at + 1, { start: end + 1, span: endOf(next) - end }) : changed;
  }
  const touching = next && endOf(next) === one.start - 1;
  const furthest = !next ? 1 : touching ? next.start + least(next) : endOf(next) + 1;
  const start = between(one.start + by, furthest, endOf(one) - least(one) + 1);
  const changed = places.with(at, { start, span: endOf(one) - start + 1 });
  return touching ? changed.with(at - 1, { start: next.start, span: start - next.start }) : changed;
}

/** How wide a new block is at first. The others are half a row. */
const SPANS = { button: 3, link: 3, image: 4, box: 4, spacer: STEPS, divider: STEPS };
export const spanOf = (block) => SPANS[block.getId()] ?? 6;

const WORDS = "h1, h2, h3, h4, h5, h6, p, ul, ol, blockquote, a";
const SINGLE = `${WORDS}, img, iframe, hr, .spacer, .card, [data-ossite-code]`;

export function setupColumns({ editor, frame, parts }) {
  const isElement = (one) => one.getEl()?.nodeType === 1;
  const has = (one, name) => Boolean(one?.getClasses?.().includes(name));
  const columnsOf = (row) => row.components().models.filter(isElement);
  const page = () => editor.Canvas.getDocument();
  const style = (element) => editor.Canvas.getWindow().getComputedStyle(element);

  /** Styles for one thing only. Without a screen, they're for the one that's shown. */
  function give(component, given, screen) {
    const options = screen === undefined ? {} : { mediaText: screen };
    const rule = editor.Css.getIdRule(component.getId(), options) ?? editor.Css.setIdRule(component.getId(), {}, options);
    rule.addStyle(given);
  }
  function take(component, names, screen) {
    const rule = editor.Css.getIdRule(component.getId(), { mediaText: screen });
    if (rule) rule.setStyle(Object.fromEntries(Object.entries(rule.getStyle()).filter(([name]) => !names.includes(name))));
  }

  /** Whether this is a column or a box, or in one. Rows in there are for small things, like a logo beside its name. */
  const isInside = (element) => Boolean(element.closest("main .column, main .card"));

  /** The steps of the grid on the page, for a row or for the box that a section's content is in. */
  function gridOf(element) {
    const box = element.getBoundingClientRect();
    const { paddingLeft, paddingRight } = style(element);
    const left = box.left + parseFloat(paddingLeft);
    const width = box.right - parseFloat(paddingRight) - left;
    const row = element.matches(".columns") ? element : element.querySelector(":scope > .columns");
    const gap = row ? parseFloat(style(row).columnGap) || 0 : isInside(element) ? INNER_GAP : 32;
    return { left, width, gap, step: (width + gap) / STEPS };
  }

  function read(row) {
    const boxes = columnsOf(row).map((one) => one.getEl().getBoundingClientRect());
    // On a second row, or under each other, they have no places yet.
    if (boxes.some((box, i) => i && box.left < boxes[i - 1].right - 2)) return equal(boxes.length);
    return placesFor(boxes, gridOf(row.getEl()));
  }

  function write(row, places) {
    const wide = !editor.Devices.getSelected()?.getWidthMedia();
    const all = columnsOf(row);
    const inner = isInside(row.getEl().parentElement);
    give(row, { display: "grid", "grid-template-columns": `repeat(${STEPS}, minmax(0, 1fr))` });
    all.forEach((one, i) => {
      give(one, { "grid-column-start": String(places[i].start), "grid-column-end": `span ${places[i].span}`, "grid-row-start": "1", "min-width": "0" });
      // A column has the whole width on a phone, so what's side by side in it can stay that way.
      if (inner) return;
      // Four or more get too narrow on a tablet, so they go two by two.
      if (wide && all.length > 3) give(one, { "grid-column-start": "auto", "grid-column-end": "span 6", "grid-row-start": "auto" }, TABLET);
      else if (wide) take(one, ["grid-column-start", "grid-column-end", "grid-row-start"], TABLET);
      give(one, { "grid-column-start": "1", "grid-column-end": "-1", "grid-row-start": "auto" }, PHONE);
    });
  }

  // The grid, and the box where something lands. Both lie over the page.

  const cover = Object.assign(document.createElement("div"), { id: "grid", hidden: true });
  const lines = document.createElement("div");
  lines.className = "lines";
  lines.append(...Array.from({ length: STEPS }, () => document.createElement("i")));
  const mark = Object.assign(document.createElement("div"), { className: "mark", hidden: true });
  cover.append(lines, mark);
  frame.append(cover);

  /** Puts something over a place on the page. The page can be shown smaller than it is. */
  function lay(element, { left, top, width, height }) {
    const area = frame.getBoundingClientRect();
    const shown = editor.Canvas.getFrameEl();
    const outer = shown.getBoundingClientRect();
    const zoom = outer.width / shown.offsetWidth || 1;
    Object.assign(element.style, { left: `${outer.left - area.left + left * zoom}px`, width: `${width * zoom}px` });
    if (top !== undefined) Object.assign(element.style, { top: `${outer.top - area.top + top * zoom}px`, height: `${height * zoom}px` });
    return zoom;
  }

  /** Shows the steps where this row, or the content of a section, is. */
  function show(element = page().querySelector("main .wrap")) {
    cover.hidden = !element;
    if (!element) return;
    const grid = gridOf(element);
    lines.style.columnGap = `${grid.gap * lay(lines, grid)}px`;
  }
  function hide() {
    cover.hidden = true;
    mark.hidden = true;
    frame.classList.remove("placing");
  }

  // Dragging. There's one spot at any time, and what's shown is what happens.

  let spot = null;
  let moving = null;
  let width = 6;
  let dragging = false;

  const modelOf = (element) => {
    const look = (it) => {
      if (it.getEl() === element) return it;
      for (const one of it.components().models) if (one.getEl()?.contains?.(element)) return look(one);
      return null;
    };
    return element && look(parts.page);
  };
  const boxOf = (element) => element.getBoundingClientRect();

  /** How wide something looks. A heading's box goes on after its words. */
  function looks(element) {
    if (!element.matches(WORDS)) return boxOf(element);
    const range = page().createRange();
    range.selectNodeContents(element);
    const box = range.getBoundingClientRect();
    return box.width ? box : boxOf(element);
  }
  /** The column that has only this in it moves along with it. */
  const columnFor = (it) => {
    const column = it && (has(it, "column") ? it : it.parent());
    if (!has(column, "column") || !has(column.parent(), "columns")) return null;
    return column === it || (!has(column, "card") && columnsOf(column).length === 1) ? column : null;
  };

  function find(x, y) {
    const under = page().elementFromPoint(x, y);
    const wrap = under?.closest("main > section")?.querySelector(":scope > .wrap");
    return wrap ? findIn(wrap, x, y, 0) : null;
  }

  /** The spot in a section's content, or in a column or box when it's deeper. */
  function findIn(box, x, y, depth) {
    const grid = gridOf(box);
    const step = between(Math.floor((x - grid.left + grid.gap / 2) / grid.step) + 1, 1, STEPS);
    const across = ({ start, span }) => ({ left: grid.left + (start - 1) * grid.step, width: span * grid.step - grid.gap });
    const own = columnFor(moving)?.getEl();
    const source = moving?.getEl();
    if (source?.contains(box)) return { kind: "none" };
    // The content of a section can be a row itself.
    const isRow = !depth && box.matches(".columns");
    if (!isRow && !["block", "flow-root", "grid"].includes(style(box).display)) return null;
    if (!isRow && !depth && style(box).display === "grid") return null;
    const items = isRow ? [box] : [...box.children].filter((one) => one.getBoundingClientRect().height || one.children.length);
    // In a column, something takes the room there is.
    const wanted = depth ? STEPS : width;

    /** Before the item at this index: a row of its own, or just above it in a column. */
    const above = (index) => {
      const before = items[index - 1];
      const after = items[index];
      const room = boxOf(box);
      const line = before && after ? (boxOf(before).bottom + boxOf(after).top) / 2 : before ? boxOf(before).bottom + (depth ? 6 : 12) : after ? boxOf(after).top - (depth ? 6 : 12) : room.top + (depth ? room.height / 2 : 20);
      if (depth) return { kind: "in", into: box, before: after ?? null, box: { left: grid.left, width: grid.width, top: line - 4, height: 8 } };
      const place = freePlace([], step, width);
      return { kind: "row", wrap: box, before: after ?? null, place, box: { ...across(place), top: line - 6, height: 12 } };
    };
    const at = items.findIndex((one) => y <= boxOf(one).bottom);
    const item = items[at];
    if (!item) return above(items.length);
    const { top, bottom, left, right, height } = boxOf(item);
    if (y < top) return above(at);
    const beside = (place) => ({ ...across(place), top, height: Math.max(height, 24) });
    const edgeOf = (line) => ({ left: line - 5, width: 10, top, height });

    if (item.matches(".columns")) {
      const edge = Math.min(depth ? 5 : 8, height / 6);
      if (y < top + edge) return above(at);
      if (y > bottom - edge) return above(at + 1);
      const row = modelOf(item);
      const all = columnsOf(row);
      const places = read(row);
      const place = freePlace(places.filter((_, i) => all[i].getEl() !== own), step, wanted);
      if (place) return { kind: "slot", row: item, place, box: beside(place) };
      const i = places.findIndex((one, j) => all[j].getEl() !== own && step >= one.start && step <= endOf(one));
      if (i < 0) return { kind: "none" };
      const near = all[i].getEl();
      const room = boxOf(near);
      // An empty column is there to be filled, so only the gap next to it makes a new one.
      const zone = near.children.length || near.textContent.trim() ? Math.min(room.width * 0.12, 36) : 0;
      const side = x < room.left + zone ? "left" : x > room.right - zone ? "right" : "";
      // Six is as many as anyone can read next to each other, and in a column that's three.
      if (side && all.length < (depth ? 3 : 6) + (own?.parentElement === item ? 1 : 0)) {
        return { kind: "squeeze", row: item, near, side, box: edgeOf(side === "left" ? room.left - grid.gap / 2 : room.right + grid.gap / 2) };
      }
      return findIn(near, x, y, depth + 1);
    }

    if (item === source) {
      if (depth) return { kind: "none" };
      const place = freePlace([], step, width);
      return { kind: "slot", item, place, box: beside(place) };
    }
    // Into a box, unless the pointer is right at its edge.
    if (item.matches(".card") && x > left + 14 && x < right - 14 && y > top + 14 && y < bottom - 14) return findIn(item, x, y, depth + 1);
    if (item.matches(SINGLE)) {
      const middle = Math.abs(y - (top + height / 2)) < Math.max(height * 0.35, depth ? 9 : 14);
      if (middle && depth < 3) {
        const seen = looks(item);
        // All the steps it touches, or its words would go onto a second line.
        const first = between(Math.floor((seen.left - grid.left + 1) / grid.step) + 1, 1, STEPS);
        const from = { start: first, span: between(Math.ceil((seen.right + grid.gap - grid.left) / grid.step), first, STEPS) - first + 1 };
        const place = freePlace([from], step, wanted);
        if (place) return { kind: "slot", item, from, place, box: beside(place) };
        const zone = depth ? grid.width * 0.3 : 75;
        const side = x < grid.left + zone ? "left" : x > grid.left + grid.width - zone ? "right" : "";
        if (side) return { kind: "squeeze", item, near: item, side, box: edgeOf(side === "left" ? grid.left - (depth ? 0 : 11) : grid.left + grid.width + (depth ? 0 : 11)) };
      }
      return above(y < top + height / 2 ? at : at + 1);
    }
    // Something ready-made has a layout of its own, which GrapesJS can put things in.
    return y < top + 14 ? above(at) : y > bottom - 14 ? above(at + 1) : null;
  }

  function follow({ clientX, clientY }) {
    if (!dragging) return;
    spot = find(clientX, clientY);
    show(page().elementFromPoint(clientX, clientY)?.closest("main > section")?.querySelector(":scope > .wrap") ?? undefined);
    frame.classList.toggle("placing", Boolean(spot));
    mark.hidden = !spot?.box;
    if (spot?.box) lay(mark, spot.box);
  }
  /** Escape puts things back where they were, so nothing lands anywhere. */
  function cancel({ key }) {
    if (key !== "Escape") return;
    spot = null;
    dragging = false;
    hide();
  }
  document.addEventListener("keydown", cancel, true);

  /** The source is what's dragged, when that's on the page already. */
  function start({ source = null, span = 6 }) {
    dragging = true;
    spot = null;
    moving = source;
    width = span;
    const element = source?.getEl();
    if (element) {
      const column = columnFor(source);
      const wrap = element.closest("main > section > .wrap");
      if (column) width = read(column.parent())[columnsOf(column.parent()).indexOf(column)].span;
      else if (wrap) {
        const grid = gridOf(wrap);
        width = between(Math.ceil((looks(element).width + grid.gap) / grid.step), 2, STEPS);
      }
    }
    // Adding the same function twice does nothing, so this can run on every drag.
    for (const kind of ["dragover", "mousemove"]) page().addEventListener(kind, follow, true);
    page().addEventListener("keydown", cancel, true);
    page().addEventListener("dragleave", ({ relatedTarget }) => {
      if (relatedTarget) return;
      spot = null;
      mark.hidden = true;
    }, true);
    show();
  }

  /** Ends a drag, and tells where it was let go. */
  function stop() {
    const found = spot;
    dragging = false;
    spot = null;
    hide();
    if (!found) return null;
    const models = Object.fromEntries(["wrap", "before", "row", "near", "into", "item"].filter((name) => found[name]).map((name) => [name, modelOf(found[name])]));
    return { ...found, ...models };
  }

  /** A row around something that has none, so that it gets a place. */
  function giveRow(item, place) {
    const [row] = item.parent().append('<div class="columns"></div>', { at: item.index() });
    const [column] = row.append('<div class="column"></div>');
    if (isInside(row.getEl().parentElement)) give(row, { "column-gap": `${INNER_GAP}px`, "row-gap": `${INNER_GAP}px`, "align-items": "center" }, "");
    item.move(column, { at: 0 });
    write(row, [place]);
    return row;
  }

  /** Puts something where it was let go. The old place is where it was before the drag. */
  function place(it, found, old = null) {
    const { kind, item, near, side, into, wrap } = found;
    let { before } = found;
    let { row } = found;
    if (kind === "row" && has(wrap, "columns")) {
      // Another row can only go above or below it if it's a row inside of the content.
      const all = columnsOf(wrap);
      const places = read(wrap);
      const [inner] = wrap.append('<div class="columns"></div>');
      for (const one of all) one.move(inner, { at: inner.components().length });
      wrap.removeClass("columns");
      for (const screen of ["", TABLET, PHONE]) take(wrap, ["display", "grid-template-columns"], screen);
      write(inner, places);
      if (before) before = inner;
    }
    // GrapesJS has dropped it already, in a place of its own choice.
    if (old) {
      const { parent, index } = old;
      it.move(parent, { at: it.parent() === parent && it.index() < index ? index + 1 : index });
    } else it.move(parts.page, { at: parts.page.components().length });
    const column = old?.column ?? null;
    const isColumn = has(it, "column");
    if (kind === "none" || before === it || into === it) return void editor.select(it);
    if (item === it) {
      giveRow(it, found.place);
      return void editor.select(it);
    }
    if (kind === "in") {
      const all = columnsOf(into).filter((one) => one !== it);
      if (isColumn) for (const one of columnsOf(it)) one.move(into, before ? { at: before.index() } : { at: into.components().length });
      else it.move(into, { at: before ? before.index() : all.length ? all.at(-1).index() + 1 : 0 });
      if (isColumn) it.remove();
    } else if (kind === "row" && found.place.span === STEPS && !has(it, "card") && !isColumn) {
      it.move(wrap, { at: before ? before.index() : wrap.components().length });
    } else {
      // What moves is the column that it has to itself, or a new one.
      const put = (target, at) => {
        if (isColumn) it.move(target, { at });
        else it.move(target.append('<div class="column"></div>', { at })[0], { at: 0 });
      };
      if (kind === "row") {
        const at = before ? before.index() : wrap.components().length;
        [row] = wrap.append('<div class="columns"></div>', { at });
        give(row, { "margin-top": "16px", "margin-bottom": "16px" }, "");
        put(row, 0);
        write(row, [found.place]);
      } else {
        const first = kind === "squeeze" ? { start: 1, span: STEPS } : found.from;
        if (first && item && found.place) {
          // The other one keeps what's left on its side.
          const after = found.place.start > first.start;
          row = giveRow(item, after ? { start: first.start, span: found.place.start - first.start } : { start: endOf(found.place) + 1, span: Math.max(1, Math.min(STEPS, Math.max(endOf(first), endOf(found.place) + 1)) - endOf(found.place)) });
        } else if (item) row = giveRow(item, first);
        const own = isColumn ? it : column?.parent() === row ? column : null;
        const all = columnsOf(row);
        const places = read(row);
        const others = all.filter((one) => one !== own);
        const rest = places.filter((_, i) => all[i] !== own);
        let next;
        let index;
        if (kind === "slot") {
          index = rest.filter((one) => one.start < found.place.start).length;
          next = rest.toSpliced(index, 0, found.place);
        } else {
          const at = others.indexOf(item ? row.components().at(0) : near);
          index = at + (side === "right" ? 1 : 0);
          // In its own row it only changes the order, and everyone keeps their width.
          if (own && all.includes(own)) next = inOrder(rest.map((one) => one.span).toSpliced(index, 0, places[all.indexOf(own)].span));
          else next = squeeze(rest, at, side).places;
        }
        if (own && !isColumn) own.remove();
        else if (own && isColumn && all.includes(own)) {
          // Its own spot goes first, so that the index counts without it.
          const target = others[index];
          own.move(row, { at: target ? target.index() : row.components().length });
        }
        if (!(isColumn && all.includes(own))) put(row, others[index] ? others[index].index() : row.components().length);
        write(row, next);
      }
    }
    tidy(old, it);
    editor.select(it);
  }

  /** A column that something was taken out of has done its job, and so has a row without columns. */
  function tidy(old, it) {
    const { column, row } = old ?? {};
    if (column && column !== it && column.parent() && !columnsOf(column).length) column.remove();
    if (!row?.parent()) return;
    const left = columnsOf(row);
    if (!left.length) row.remove();
    else if (left.length === 1 && !has(left[0], "card") && isInside(row.getEl().parentElement)) {
      // Nothing's beside it any more, so it goes back to being straight in the column.
      for (const one of columnsOf(left[0])) one.move(row.parent(), { at: row.index() });
      row.remove();
    }
  }

  /** An empty column next to something, to put something in. */
  function addBeside(given) {
    const it = unitOf(given);
    const own = columnFor(it);
    const row = own?.parent() ?? giveRow(it, { start: 1, span: STEPS });
    const column = own ?? it.parent();
    const { index, places } = squeeze(read(row), columnsOf(row).indexOf(column), "right");
    const [added] = row.append('<div class="column"></div>', { at: column.index() + 1 });
    write(row, places);
    return columnsOf(row)[index] ?? added;
  }
  const canHaveBeside = (given) => {
    const it = unitOf(given);
    const element = it?.getEl();
    if (!element?.matches?.("main .wrap *") || !element.matches(SINGLE) || element.matches("li a, p a")) return false;
    const row = columnFor(it)?.parent();
    return !row || columnsOf(row).length < (isInside(row.getEl().parentElement) ? 3 : 6);
  };

  /** A picture with a link around it is one thing. This is what moves then. */
  const unitOf = (it) => {
    const around = it?.parent();
    return around?.get("tagName") === "a" && columnsOf(around).length === 1 && it.getEl()?.matches("img") ? around : it;
  };

  /** Where something is before it's dragged, for putting it back and for cleaning up after it. */
  function remember(it) {
    const column = columnFor(it);
    return { parent: it.parent(), index: it.index(), column: column === it ? null : column, row: (column ?? it)?.parent()?.getClasses?.().includes("columns") ? (column ?? it).parent() : null };
  }

  /** The column that this is or is in, for changing its edges. */
  function holder(it) {
    for (let one = it; one && one !== parts.page; one = one.parent()) if (has(one.parent(), "columns") && isElement(one)) return one;
    return null;
  }
  /** Something straight in a section's content can get a place too, once its edge is dragged. */
  const canHaveRow = (it) => {
    const element = unitOf(it)?.getEl();
    return Boolean(element?.matches?.("main > section > .wrap > *") && element.matches(SINGLE));
  };

  return { start, stop, place, read, write, show, hide, columnsOf, gridOf, giveRow, holder, canHaveRow, remember, unitOf, addBeside, canHaveBeside };
}
