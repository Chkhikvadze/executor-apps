import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppHandler, hostContext, isolatedCacheSession } from "apps/host";
import app from "./index.ts";

// Exercise Executor's decoder too: a field omitted from a tool's input can disappear before its handler runs.
const handle = createAppHandler(app);
const request = (body: unknown) => new Request("https://app.invalid", { method: "POST", body: JSON.stringify(body) });
const accountId = "acc_test";
const context = async () => {
  const response = await handle(request({ operation: "requirements" }), hostContext({ app: {} }));
  const { value } = await response.json();
  const provider = value.accounts.user.serpapi.definition;
  const account = { id: accountId, provider, method: "apiKey", fields: { token: "test-only" } };
  return hostContext({ app: {}, user: { serpapi: [account] } });
};

type Params = Record<string, unknown>;

async function call(tool: string, input: Params, catalogParams?: Params) {
  const urls: URL[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (resource: string | URL | Request) => {
    urls.push(new URL(resource instanceof Request ? resource.url : resource));
    return Response.json({ results: [] });
  }) as typeof fetch;
  try {
    const host = await context();
    // A warm catalog lets us assert zero HTTP requests even when the mapping needs a lookup.
    const now = Date.now();
    const entry = { version: "1", freshUntil: now + 60000, staleUntil: now + 60000, value: { at: now, document: { params: catalogParams } } };
    const { cache } = isolatedCacheSession(async () => ({ ok: true, value: [entry] }));
    const command = { operation: "call", tool, input: { accountId, input } };
    const response = await handle(request(command), catalogParams ? { ...host, cache } : host);
    return { urls, result: await response.json() };
  } finally {
    globalThis.fetch = original;
  }
}

async function refused(tool: string, input: Params, message: RegExp, catalogParams?: Params) {
  const { urls, result } = await call(tool, input, catalogParams);
  assert.equal(urls.length, 0, tool);
  assert.equal(result.ok, false, tool);
  assert.match(result.error.message, message);
}

async function sent(tool: string, input: Params, expected: Params, catalogParams?: Params) {
  const { urls, result } = await call(tool, input, catalogParams);
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(urls.length, 1, tool);
  assert.equal(urls[0].origin + urls[0].pathname, "https://serpapi.com/search.json");
  assert.deepEqual(Object.fromEntries(urls[0].searchParams), { ...expected, api_key: "test-only" });
}

test("params-only engines reject a query even when the other parameters could run a search", async () => {
  const flight = { departure_id: "CDG", arrival_id: "AUS", outbound_date: "2027-01-15", type: "2" };
  const cases: [string, string, Params][] = [
    ["google_maps_directions", "googleMapsDirections", { start_addr: "Paris", end_addr: "Nice" }],
    ["google_flights", "googleFlights", flight],
    ["google_flights_calendar", "googleFlightsCalendar", { ...flight, date_range_start: "2027-01-15", date_range_end: "2027-01-20" }],
    ["google_ads_transparency_center_ad_details", "googleAdsTransparencyCenterAdDetails", { advertiser_id: "AR123", creative_id: "CR123" }],
    ["expedia_flights", "expediaFlights", flight],
    ["omio", "omio", { departure_id: "376217", arrival_id: "376218", outbound_date: flight.outbound_date }],
  ];
  for (const [engine, name, params] of cases) {
    for (const query of ["unexpected", "  "]) {
      await refused(name, { query, params }, /takes no single query/);
      await refused("search", { engine, query, params }, /takes no single query/);
    }
    await sent(name, { params }, { engine, ...params });
    await sent("search", { engine, params }, { engine, ...params });
  }
});

for (const [engine, name, key, target] of [
  ["google_lens", "googleLens", "url", "https://example.invalid/image?a=1&b=2"],
  ["facebook_profile", "facebookProfile", "profile_id", "example"],
  ["open_table_reviews", "openTableReviews", "rid", "r/example"],
]) {
  test(`${name} and search require a target and preserve native parameters`, async () => {
    for (const tool of [name, "search"]) {
      const base = tool === "search" ? { engine } : {};
      for (const query of [undefined, "", " \t"]) {
        await refused(tool, { ...base, query, params: { hl: "fr" } }, new RegExp(key));
        await refused(tool, { ...base, query, params: { [key]: "  " } }, new RegExp(key));
        const params = { [key]: target, hl: "fr" };
        await sent(tool, { ...base, query, params }, { engine, ...params });
      }
      await sent(tool, { ...base, query: target }, { engine, [key]: target });
      await sent(tool, { ...base, query: target, params: { [key]: "other", hl: "fr" } }, { engine, [key]: target, hl: "fr" });
    }
  });
}

test("blank text cannot start a search by itself, and valid no-query searches still work", async () => {
  await refused("search", { query: " " }, /blank/);
  await refused("search", { query: "", engine: "new_engine" }, /blank/);
  await sent("search", { query: " ", params: { q: "coffee" } }, { engine: "google_light", q: "coffee" });
  await sent("facebookProfile", { params: { profile_id: 123 } }, { engine: "facebook_profile", profile_id: "123" });
  await sent("googlePlayBooks", {}, { engine: "google_play_books" });
  await sent("search", { engine: "google_news", params: { topic_token: "news" } }, { engine: "google_news", topic_token: "news" });
  await sent("search", { engine: "new_engine", params: { term: "tea" } }, { engine: "new_engine", term: "tea" });
});

test("catalog routing uses the sole required field regardless of order and refuses ambiguous groups", async () => {
  const optional = { group: "search_query" };
  const required = { ...optional, required: true };
  const input = { engine: "new_engine", query: "tea", params: { hint: "local", target: "coffee" } };
  const expected = { engine: "new_engine", hint: "local", target: "tea" };
  await sent("search", input, expected, { hint: optional, target: required });
  await sent("search", input, expected, { target: required, hint: optional });
  await sent("search", input, expected, { target: optional });
  await refused("search", input, /no single query/, { hint: optional, target: optional });
  await refused("search", input, /no single query/, { hint: required, target: required });
  await refused("search", input, /takes no query/, {});
});
