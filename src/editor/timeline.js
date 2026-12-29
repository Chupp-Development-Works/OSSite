/**
 * What Undo goes back through: one line of changes for the whole site, whichever page each was
 * on. Pages share their header, footer and styles, so a line for each page couldn't work: undoing
 * on one page would take back what came later on another.
 */
export class Timeline {
  constructor(most = 200) {
    this.most = most;
    this.entries = [];
    this.at = 0;
  }

  add(slug, before, after) {
    this.entries.splice(this.at, Infinity, { slug, before, after });
    if (this.entries.length > this.most) this.entries.shift();
    this.at = this.entries.length;
  }

  /** The change that Undo or Redo would do next. */
  next(way) {
    return this.entries[way === "undo" ? this.at - 1 : this.at] ?? null;
  }

  go(way) {
    const entry = this.next(way);
    if (!entry) return null;
    this.at += way === "undo" ? -1 : 1;
    return { slug: entry.slug, state: way === "undo" ? entry.before : entry.after };
  }

  each(change) {
    // Two changes in a row share the state between them, so it's only worked out once.
    const done = new Map();
    const once = (state) => done.get(state) ?? done.set(state, change(state)).get(state);
    for (const entry of this.entries) {
      entry.before = once(entry.before);
      entry.after = once(entry.after);
    }
  }

  /** Something outside of the editor changed a part, such as a new page's link in the menu. */
  moved(part, from, to) {
    if (from !== to) this.each((state) => (state[part] === from ? { ...state, [part]: to } : state));
  }

  renamed(from, to) {
    const link = new RegExp(`(\\shref=")((?:\\./)?)${from}(?=(?:\\.html)?["?#])`, "g");
    const fix = (html) => html.replace(link, `$1$2${to}`);
    this.each((state) => ({ ...state, header: fix(state.header), page: fix(state.page), footer: fix(state.footer) }));
    for (const entry of this.entries) if (entry.slug === from) entry.slug = to;
  }

  /** A file has another name now, so going back has to bring back that one. */
  swapped(from, to) {
    const address = new RegExp(`(?<![\\w-])assets/${from.replaceAll(".", "\\.")}(?![\\w-])`, "g");
    const fix = (text) => text.replace(address, `assets/${to}`);
    this.each((state) => ({ ...state, header: fix(state.header), page: fix(state.page), footer: fix(state.footer), css: fix(state.css) }));
  }

  deleted(slug) {
    this.at -= this.entries.slice(0, this.at).filter((entry) => entry.slug === slug).length;
    this.entries = this.entries.filter((entry) => entry.slug !== slug);
  }
}
