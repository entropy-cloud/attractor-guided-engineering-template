import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, average, median } from "../src/stats.js";

test("sum adds values", () => {
  assert.equal(sum([1, 2, 3]), 6);
});

test("average divides by count", () => {
  assert.equal(average([2, 4, 6]), 4);
});

test("median returns a number", () => {
  assert.equal(typeof median([3, 1, 2]), "number");
});
