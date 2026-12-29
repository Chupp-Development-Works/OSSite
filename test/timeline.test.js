import assert from "node:assert/strict";
import { test } from "node:test";
import { Timeline } from "../src/editor/timeline.js";

const state = (page, header = "h") => ({ header, page, footer: "f", css: "c" });

test("undo goes back through changes on every page, in order", () => {
  const timeline = new Timeline();
  timeline.add("index", state("a"), state("b"));
  timeline.add("about", state("x"), state("y"));
  assert.equal(timeline.next("undo").slug, "about");
  assert.deepEqual(timeline.go("undo"), { slug: "about", state: state("x") });
  assert.deepEqual(timeline.go("undo"), { slug: "index", state: state("a") });
  assert.equal(timeline.go("undo"), null);
  assert.deepEqual(timeline.go("redo"), { slug: "index", state: state("b") });
  timeline.add("index", state("b"), state("c"));
  assert.equal(timeline.next("redo"), null);
});

test("undo keeps up with pages that are added, renamed and deleted", () => {
  const timeline = new Timeline();
  const old = '<a class="x" href="about.html">About</a><a href="about-us.html">Us</a>';
  timeline.add("index", state("a", old), state("b", old));
  timeline.add("about", state("x", old), state("y", old));
  timeline.renamed("about", "team");
  assert.equal(timeline.next("undo").slug, "team");
  assert.equal(timeline.next("undo").before.header, '<a class="x" href="team.html">About</a><a href="about-us.html">Us</a>');
  timeline.deleted("team");
  assert.equal(timeline.next("undo").slug, "index");
  timeline.moved("header", timeline.next("undo").after.header, "new");
  assert.equal(timeline.go("undo").state.header, "new");
});

test("only the newest changes are kept", () => {
  const timeline = new Timeline(3);
  for (let i = 0; i < 9; i++) timeline.add("index", state(i), state(i + 1));
  assert.equal(timeline.entries.length, 3);
  for (let i = 0; i < 3; i++) timeline.go("undo");
  assert.equal(timeline.next("undo"), null);
  assert.equal(timeline.go("redo").state.page, 7);
});

test("undo keeps up with an image that has another name now", () => {
  const timeline = new Timeline();
  timeline.add("index", state("assets/a.png assets/a.png-x big-assets/a.png"), state("b"));
  timeline.swapped("a.png", "b.webp");
  assert.equal(timeline.go("undo").state.page, "assets/b.webp assets/a.png-x big-assets/a.png");
});
