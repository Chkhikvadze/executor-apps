import assert from "node:assert/strict";
import { test } from "node:test";
import { queryParameter, readResource } from "./catalog.ts";
import { engines, isQuery, queryKey, searchParameters, tableEntry, withoutMetadata } from "./engines.ts";

// The tools index.ts writes out by hand, next to the one it makes for each row of the table.
const otherTools = ["search", "extract", "engines", "account", "locations", "searchArchive"];

const camelCase = (id: string) => id.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase());
const repeated = (values: string[]) => values.filter((value, at) => values.indexOf(value) !== at);

test("an engine has one row", () => {
  const ids = engines.map(([engine]) => engine);
  assert.deepEqual(repeated(ids), []);
  for (const id of ids) assert.match(id, /^[a-z][a-z0-9_]*$/);
});

test("a tool is named after its engine, in camelCase", () => {
  for (const [engine, name] of engines) assert.equal(name, camelCase(engine));
});

test("no two tools share a name", () => {
  // A row named like another tool would replace it, or be replaced by it, without any error.
  const names = engines.map(([, name]) => name);
  assert.deepEqual(repeated(names), []);
  assert.deepEqual(names.filter((name) => otherTools.includes(name)), []);
});

test("the main query parameter is a parameter name, or null", () => {
  for (const [engine, , key] of engines) {
    // eBay's is _nkw.
    if (key !== null) assert.match(key, /^[a-z_][a-z0-9_]*$/, engine);
  }
});

test("every row has a description", () => {
  for (const [engine, , , description] of engines) {
    assert.notEqual(description, "", engine);
    assert.equal(description, description.trim(), engine);
  }
});

test("a row without a query parameter says what the engine needs", () => {
  // search quotes the description when it refuses a query for such an engine.
  for (const [engine, , key, description] of engines) if (key === null) assert.match(description, /\bNeeds /, engine);
});

// SerpApi's engine catalog, knowing one engine that is newer than the table. Counts its requests.
const catalog = () => {
  const count = { requests: 0 };
  const fetcher = (async () => {
    count.requests += 1;
    const document = { engine: "brand_new", params: { term: { group: "search_query", required: true } }, common_params: {} };
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { contents: [{ text: JSON.stringify(document) }] } }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { count, unlisted: (engine: string) => queryParameter((uri) => readResource(fetcher, undefined, uri), engine) };
};

test("the table names the query parameter of the engines it lists", () => {
  assert.equal(queryKey("google_light"), "q");
  assert.equal(queryKey("amazon_product"), "asin");
  assert.equal(queryKey("google_flights"), null);
  assert.equal(queryKey("brand_new"), undefined);
});

test("the table gives the tool, query parameter and description of an engine it lists", () => {
  const [engine, tool, key, description] = engines[0];
  assert.deepEqual(tableEntry(engine), { tool, queryParameter: key, description });
  assert.equal(tableEntry("google_flights")?.queryParameter, null);
  assert.equal(tableEntry("brand_new"), undefined);
});

test("search sends a query under the table's parameter, without asking the catalog", async () => {
  const { count, unlisted } = catalog();
  assert.deepEqual(await searchParameters({ engine: "google_light", query: "coffee" }, unlisted), { engine: "google_light", q: "coffee" });
  assert.deepEqual(await searchParameters({ engine: "amazon_product", query: "B0CHX1W1XY", params: { amazon_domain: "amazon.de" } }, unlisted), {
    engine: "amazon_product",
    asin: "B0CHX1W1XY",
    amazon_domain: "amazon.de",
  });
  assert.equal(count.requests, 0);
});

test("search refuses a query for an engine the table gives no parameter, without asking the catalog", async () => {
  const { count, unlisted } = catalog();
  await assert.rejects(searchParameters({ engine: "google_flights", query: "Paris to Austin" }, unlisted), {
    name: "Error",
    message:
      'The google_flights engine takes no single query. Leave query out and pass its parameters in params. Its description: "Google Flights. Needs departure_id, arrival_id and outbound_date, and either return_date for a round trip or type 2 for one way."',
  });
  assert.equal(count.requests, 0);
  assert.deepEqual(await searchParameters({ engine: "google_flights", params: { departure_id: "CDG", arrival_id: "AUS", outbound_date: "2027-01-15" } }, unlisted), {
    engine: "google_flights",
    departure_id: "CDG",
    arrival_id: "AUS",
    outbound_date: "2027-01-15",
  });
});

test("search asks the catalog only about an engine the table does not list", async () => {
  const { count, unlisted } = catalog();
  assert.deepEqual(await searchParameters({ engine: "brand_new", params: { term: "tea" } }, unlisted), { engine: "brand_new", term: "tea" });
  assert.equal(count.requests, 0);
  assert.deepEqual(await searchParameters({ engine: "brand_new", query: "coffee" }, unlisted), { engine: "brand_new", term: "coffee" });
  assert.equal(count.requests, 1);
});

test("query wins over the same parameter in params", async () => {
  const { unlisted } = catalog();
  assert.deepEqual(await searchParameters({ engine: "google_light", query: "coffee", params: { q: "tea", hl: "fr" } }, unlisted), { engine: "google_light", q: "coffee", hl: "fr" });
  assert.deepEqual(await searchParameters({ engine: "brand_new", query: "coffee", params: { term: "tea" } }, unlisted), { engine: "brand_new", term: "coffee" });
});

test("search runs google_light unless an engine is named, as an input or in params", async () => {
  const { count, unlisted } = catalog();
  assert.deepEqual(await searchParameters({ query: "coffee" }, unlisted), { engine: "google_light", q: "coffee" });
  assert.deepEqual(await searchParameters({ query: "coffee", params: { engine: "yahoo" } }, unlisted), { engine: "yahoo", p: "coffee" });
  assert.deepEqual(await searchParameters({ engine: "bing", query: "coffee", params: { engine: "yahoo" } }, unlisted), { engine: "bing", q: "coffee" });
  assert.equal(count.requests, 0);
});

test("a blank query needs a native value and never triggers catalog discovery", async () => {
  const { count, unlisted } = catalog();
  for (const query of ["", "   "]) {
    assert.equal(isQuery(query), false);
    assert.deepEqual(await searchParameters({ query, params: { q: "coffee" } }, unlisted), { engine: "google_light", q: "coffee" });
    await assert.rejects(searchParameters({ engine: "google_flights", query, params: { departure_id: "CDG" } }, unlisted), /takes no single query/);
    await assert.rejects(searchParameters({ engine: "brand_new", query }, unlisted), /blank/);
  }
  assert.equal(isQuery(undefined), false);
  assert.equal(isQuery("coffee"), true);
  assert.equal(count.requests, 0);
});

test("an engine id is matched in lower case, as SerpApi reads it", async () => {
  const { count, unlisted } = catalog();
  assert.deepEqual(await searchParameters({ engine: " Google ", query: "coffee" }, unlisted), { engine: "google", q: "coffee" });
  assert.deepEqual(await searchParameters({ query: "coffee", params: { engine: "YAHOO" } }, unlisted), { engine: "yahoo", p: "coffee" });
  assert.deepEqual(await searchParameters({ engine: " ", query: "coffee" }, unlisted), { engine: "google_light", q: "coffee" });
  assert.equal(count.requests, 0);
});

test("compact leaves the five metadata blocks out of a finished search", () => {
  const result = {
    search_metadata: { id: "6564f0e6fdbbf0d6ec5c2b3c", status: "Success" },
    search_parameters: { q: "coffee" },
    search_information: { total_results: 1 },
    pagination: { next: "2" },
    serpapi_pagination: { next: "2" },
    organic_results: [{ title: "Coffee" }],
  };
  assert.deepEqual(withoutMetadata(result), { organic_results: [{ title: "Coffee" }] });
  assert.deepEqual(withoutMetadata({ organic_results: [], pagination: { next: "2" } }), { organic_results: [] });
});

test("compact keeps the metadata of a search that has not finished, or whose status was left out", () => {
  for (const search_metadata of [{ id: "6564f0e6fdbbf0d6ec5c2b3c", status: "Processing" }, { id: "6564f0e6fdbbf0d6ec5c2b3c", status: "Error" }, { id: "6564f0e6fdbbf0d6ec5c2b3c" }]) {
    const result = { search_metadata, search_parameters: { q: "coffee" } };
    assert.deepEqual(withoutMetadata(result), result);
  }
});

test("compact leaves alone a result that is not an object", () => {
  assert.equal(withoutMetadata("# Coffee"), "# Coffee");
  assert.deepEqual(withoutMetadata(["a"]), ["a"]);
});
