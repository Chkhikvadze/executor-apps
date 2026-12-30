import assert from "node:assert/strict";
import { test } from "node:test";
import { archivePath, archiveQuery, ranges } from "./archive.ts";

test("with no filters, sends none and leaves the defaults to SerpApi", () => {
  assert.deepEqual(archiveQuery({}), { engine: undefined, range: undefined, start: undefined, end: undefined, team_member: undefined, page: undefined });
});

test("names the filters as SerpApi does", () => {
  assert.deepEqual(archiveQuery({ engine: "google", range: "last_30_days", teamMember: "ada@example.com", page: 2 }), {
    engine: "google",
    range: "last_30_days",
    start: undefined,
    end: undefined,
    team_member: "ada@example.com",
    page: 2,
  });
  assert.deepEqual(archiveQuery({ start: "2026-11-01", end: "2026-11-30" }), {
    engine: undefined,
    range: undefined,
    start: "2026-11-01",
    end: "2026-11-30",
    team_member: undefined,
    page: undefined,
  });
});

test("a single day is a valid span", () => {
  assert.equal(archiveQuery({ start: "2026-11-30", end: "2026-11-30" }).start, "2026-11-30");
});

test("refuses one date bound without the other", () => {
  assert.throws(() => archiveQuery({ start: "2026-11-01" }), /start and end together/);
  assert.throws(() => archiveQuery({ end: "2026-11-30" }), /start and end together/);
});

test("refuses dates SerpApi would silently replace with its default span", () => {
  for (const value of ["11/30/2026", "2026-11-30T12:00:00Z", "yesterday", "2026-02-30", "2026-13-01", ""]) {
    assert.throws(() => archiveQuery({ start: value, end: "2026-12-01" }), /is not a date\. Use YYYY-MM-DD/, value);
    assert.throws(() => archiveQuery({ start: "2026-01-01", end: value }), /is not a date\. Use YYYY-MM-DD/, value);
  }
});

test("refuses a span that ends before it starts", () => {
  assert.throws(() => archiveQuery({ start: "2026-12-01", end: "2026-11-30" }), /start must not be after end/);
});

test("refuses range together with start and end", () => {
  assert.throws(() => archiveQuery({ range: "today", start: "2026-11-01", end: "2026-11-30" }), /either range, or start and end/);
});

test("refuses a page that is not a whole number from 0", () => {
  assert.equal(archiveQuery({ page: 0 }).page, 0);
  for (const page of [-1, 1.5, Number.NaN, 2 ** 53, 1e20]) assert.throws(() => archiveQuery({ page }), /page must be a whole number/, String(page));
});

test("refuses a blank engine or team member, which SerpApi would read as no filter", () => {
  for (const blank of [" ", "\t\n"]) {
    assert.throws(() => archiveQuery({ engine: blank }), /engine must not be blank\. Leave it out to list searches on every engine\./);
    assert.throws(() => archiveQuery({ teamMember: blank }), /teamMember must not be blank\. Leave it out to list every team member's searches\./);
  }
  assert.equal(archiveQuery({ teamMember: " ada@example.com " }).team_member, "ada@example.com");
});

test("refuses a range SerpApi would silently replace with its default span", () => {
  for (const range of ["last_24_hours", "Today", ""]) {
    assert.throws(() => archiveQuery({ range }), /is not a range\. Use one of today, yesterday, last_7_days, last_30_days, this_month, last_month, or pass start and end\./, range);
  }
  for (const range of ranges) assert.equal(archiveQuery({ range }).range, range);
});

test("refuses the old params input, whose filters would never be sent", () => {
  assert.throws(() => archiveQuery({ params: { engine: "google", page: 2 } }), /takes no params\. Pass its filters as inputs of their own: engine, range, start, end, teamMember and page\./);
  assert.throws(() => archiveQuery({ params: "engine=google" }), /takes no params/);
  for (const params of [undefined, null, {}]) assert.equal(archiveQuery({ engine: "google", params }).engine, "google");
});

test("sends an engine id and a team member's address in lower case", () => {
  assert.equal(archiveQuery({ engine: " Google_Maps " }).engine, "google_maps");
  assert.equal(archiveQuery({ teamMember: " Ada@Example.com " }).team_member, "ada@example.com");
});

test("builds the path of a search from its ID", () => {
  assert.equal(archivePath("6564f0e6fdbbf0d6ec5c2b3c"), "/searches/6564f0e6fdbbf0d6ec5c2b3c.json");
  assert.equal(archivePath(" 6564F0E6FDBBF0D6EC5C2B3C\n"), "/searches/6564F0E6FDBBF0D6EC5C2B3C.json");
});

test("refuses text that is not a search ID, so no other path under /searches/ is asked for", () => {
  const others = ["latest", "not-an-id", "6564f0e6fdbbf0d6ec5c2b3c/extra", "../account", "6564f0e6fdbbf0d6ec5c2b3", "6564f0e6fdbbf0d6ec5c2b3cc", "6564f0e6fdbbf0d6ec5c2b3g", ""];
  for (const id of others) assert.throws(() => archivePath(id), /is not a search ID\. Pass search_metadata\.id from a result/, id);
});
