import assert from "node:assert/strict";
import { test } from "node:test";
import { locationsQuery } from "./locations.ts";

test("always sends a limit, so SerpApi never answers with its whole list", () => {
  assert.deepEqual(locationsQuery({ q: "Austin" }), { q: "Austin", limit: 10 });
  assert.deepEqual(locationsQuery({ q: "Austin Texas", limit: 3 }), { q: "Austin Texas", limit: 3 });
});

test("refuses a q with no text, which SerpApi reads as no q", () => {
  for (const q of ["", " ", "\t\n"]) assert.throws(() => locationsQuery({ q }), /^Error: q is blank\. Pass one or more words of a place name, such as Austin\.$/, JSON.stringify(q));
});

test("refuses a limit outside 1 to 10, which SerpApi changes without an error", () => {
  for (const limit of [0, -1, 2.5, 11, NaN, Infinity]) assert.throws(() => locationsQuery({ q: "Austin", limit }), /^Error: limit must be a whole number from 1 to 10\.$/, String(limit));
  assert.deepEqual(locationsQuery({ q: "Austin", limit: 1 }), { q: "Austin", limit: 1 });
  assert.deepEqual(locationsQuery({ q: "Austin", limit: 10 }), { q: "Austin", limit: 10 });
});
