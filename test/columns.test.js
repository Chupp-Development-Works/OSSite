import assert from "node:assert/strict";
import { test } from "node:test";
import { STEPS, equal, freePlace, moveEdge, placesFor, squeeze } from "../src/editor/columns.js";

const at = (start, span) => ({ start, span });
/** Columns never overlap, and never leave the grid. */
function fits(places) {
  let free = 1;
  for (const { start, span } of places) {
    assert.ok(start >= free && span >= 1, JSON.stringify(places));
    free = start + span;
  }
  assert.ok(free <= STEPS + 1, JSON.stringify(places));
}

test("columns that are there already get the nearest steps", () => {
  const grid = { left: 100, width: 1080, gap: 32 };
  const step = (1080 + 32) / 12;
  assert.deepEqual(placesFor([{ left: 100, width: 524 }, { left: 656, width: 524 }], grid), [at(1, 6), at(7, 6)]);
  assert.deepEqual(placesFor([{ left: 100 + 2 * step + 9, width: 3 * step - 32 }], grid), [at(3, 3)]);
  // Also for a lot of narrow ones.
  const narrow = placesFor(Array.from({ length: 6 }, (_, i) => ({ left: 100 + i * 20, width: 10 })), grid);
  assert.equal(narrow.length, 6);
  fits(narrow);
});

test("something goes in the empty steps where you point, and never over something else", () => {
  assert.deepEqual(freePlace([], 10, 3), at(9, 3));
  assert.deepEqual(freePlace([], 12, 6), at(7, 6));
  assert.deepEqual(freePlace([at(1, 5)], 7, 6), at(6, 6));
  assert.deepEqual(freePlace([at(1, 4), at(9, 4)], 6, 6), at(5, 4));
  assert.equal(freePlace([at(1, 5)], 3, 2), null);
  assert.equal(freePlace([at(1, 5), at(7, 6)], 6, 2), null);
});

test("a new column makes room for itself", () => {
  assert.deepEqual(squeeze(equal(3), 1, "left"), { index: 1, places: equal(4) });
  assert.deepEqual(squeeze([at(1, 8), at(9, 4)], 0, "right"), { index: 1, places: [at(1, 4), at(5, 4), at(9, 4)] });
  assert.deepEqual(squeeze([at(3, 5)], 0, "left"), { index: 0, places: [at(3, 2), at(5, 3)] });
  for (let count = 1; count < 7; count++) fits(equal(count));
});

test("columns that touch share an edge, and others stop where the next one is", () => {
  assert.deepEqual(moveEdge([at(1, 6), at(7, 6)], 0, "right", 2), [at(1, 8), at(9, 4)]);
  assert.deepEqual(moveEdge([at(1, 6), at(7, 6)], 1, "left", -2), [at(1, 4), at(5, 8)]);
  assert.deepEqual(moveEdge([at(1, 4), at(8, 5)], 0, "right", 9), [at(1, 7), at(8, 5)]);
  assert.deepEqual(moveEdge([at(1, 12)], 0, "left", 3), [at(4, 9)]);
  for (let by = -14; by < 15; by++) {
    for (const side of ["left", "right"]) for (let i = 0; i < 3; i++) fits(moveEdge([at(1, 3), at(4, 4), at(9, 1)], i, side, by));
  }
});
