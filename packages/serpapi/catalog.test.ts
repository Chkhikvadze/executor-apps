import assert from "node:assert/strict";
import { test } from "node:test";
import { cached, CatalogUnavailable, describeEngine, engineId, listEngines, mainParameter, maxListedOptions, queryParameter, readEngine, readResource, type Kept } from "./catalog.ts";

type Call = { url: string; init: RequestInit };

const server = (respond: (uri: string) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const fetcher = (async (input: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    const { params } = JSON.parse(String(init.body)) as { params: { uri: string } };
    return respond(params.uri);
  }) as typeof fetch;
  return { calls, fetcher, read: (uri: string) => readResource(fetcher, undefined, uri) };
};

const rpc = (payload: unknown, type = "application/json") => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, ...(payload as object) }), { headers: { "content-type": type } });
const resource = (uri: string, document: unknown) => rpc({ result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(document) }] } });
const unknownEngine = () => rpc({ error: { code: -32602, message: "Unknown engine: 'nope'. See serpapi://engines for the full list." } });

const index = { count: 4, engines: ["amazon", "google", "google_maps", "google_maps_reviews"], schema: {} };
const common = { engine: { description: "Set to the engine id.", group: "serpapi_parameters", required: true }, no_cache: { description: "Skip the cache.", group: "serpapi_parameters", type: "checkbox" } };
const google = {
  engine: "google",
  params: {
    q: { description: "The query.", group: "search_query", required: true },
    location: { description: "Where to search from.", group: "geographic_location", type: "location" },
    gl: { description: "Country.", group: "localization", type: "select", options: Array.from({ length: 244 }, (_, i) => `c${i}`) },
    tbm: { description: "Kind of search.", group: "advanced", type: "select", options: [["isch", "Images - isch"], ["nws", "News - nws"]] },
  },
  common_params: common,
};
const flightsCalendar = {
  engine: "google_flights_calendar",
  params: {
    departure_id: { description: "Where from.", group: "search_query", required: true },
    arrival_id: { description: "Where to.", group: "search_query", required: true },
    currency: { description: "Currency.", group: "localization", type: "select", options: ["USD", "EUR"] },
  },
  common_params: common,
};

test("lists engine ids, and filters them by text", async () => {
  const { calls, read } = server((uri) => resource(uri, index));
  assert.deepEqual(await listEngines(read), { count: 4, engines: index.engines });
  assert.deepEqual(await listEngines(read, " MAPS "), { count: 2, engines: ["google_maps", "google_maps_reviews"] });
  assert.deepEqual(await listEngines(read, "bing"), { count: 0, engines: [] });
  assert.equal(JSON.parse(String(calls[0].init.body)).params.uri, "serpapi://engines");
});

test("asks the MCP server without any credentials", async () => {
  const { calls, read } = server((uri) => resource(uri, google));
  await readEngine(read, "google");
  const [{ url, init }] = calls;
  assert.equal(url, "https://mcp.serpapi.com/mcp");
  assert.equal(init.method, "POST");
  assert.deepEqual(Object.keys(init.headers as Record<string, string>).sort(), ["accept", "content-type", "mcp-protocol-version"]);
  assert.deepEqual(JSON.parse(String(init.body)), { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "serpapi://engines/google" } });
});

test("an engine the catalog does not list reads as undefined", async () => {
  const { calls, read } = server(unknownEngine);
  assert.equal(await readEngine(read, "nope"), undefined);
  assert.equal(calls.length, 1);
});

test("text that cannot be an engine id is never sent to the server", async () => {
  const { calls, read } = server(unknownEngine);
  for (const engine of ["Google", "google maps", "../engines", "google/x", "", "google?x=1"]) assert.equal(await readEngine(read, engine), undefined, engine);
  assert.equal(calls.length, 0);
});

test("a server that is down, slow or confused is CatalogUnavailable, never 'not listed'", async () => {
  const failures: [string, () => Response | Promise<Response>][] = [
    ["HTTP 503", () => new Response("upstream down", { status: 503 })],
    ["did not answer", () => Promise.reject(new TypeError("fetch failed"))],
    ["cannot read", () => new Response("<html>hello</html>", { headers: { "content-type": "text/html" } })],
    ["reported an error", () => rpc({ error: { code: -32603, message: "Internal error" } })],
    ["document this app cannot read", () => rpc({ result: { contents: [{ text: "not json" }] } })],
    ["document this app cannot read", () => rpc({ result: { contents: [] } })],
    ["engine description this app cannot read", () => resource("serpapi://engines/google", { engine: "google" })],
  ];
  for (const [expected, respond] of failures) {
    const { read } = server(respond);
    await assert.rejects(readEngine(read, "google"), (error: unknown) => {
      assert.ok(error instanceof CatalogUnavailable, expected);
      assert.match(error.message, /^SerpApi's engine catalog could not be read \(/);
      assert.ok(error.message.includes(expected), `${error.message} should mention: ${expected}`);
      return true;
    });
  }
  for (const document of [{ count: 0 }, { count: 0, engines: [] }]) {
    const { read } = server(() => resource("serpapi://engines", document));
    await assert.rejects(listEngines(read), (error: unknown) => error instanceof CatalogUnavailable && error.message.includes("sent no engine ids"));
  }
});

test("a cancelled call stays cancelled instead of reading as an outage", async () => {
  const controller = new AbortController();
  const cancelled = new DOMException("The operation was aborted.", "AbortError");
  const { fetcher } = server(() => {
    controller.abort(cancelled);
    return Promise.reject(cancelled);
  });
  await assert.rejects(readEngine((uri) => readResource(fetcher, controller.signal, uri), "google"), (error: unknown) => error === cancelled);
});

test("a server that never answers is cut off, and reads as an outage", async () => {
  const neverAnswers = ((_input: unknown, init: RequestInit = {}) =>
    new Promise<Response>((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))) as typeof fetch;
  // With and without a signal from the caller, which is combined with the time limit.
  for (const signal of [undefined, new AbortController().signal]) {
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const stillWaiting = new Promise<string>((resolve) => {
      giveUp = setTimeout(() => resolve("still waiting"), 2_000);
    });
    const outcome = await Promise.race([readResource(neverAnswers, signal, "serpapi://engines", 5).catch((error: unknown) => error), stillWaiting]);
    clearTimeout(giveUp);
    assert.ok(outcome instanceof CatalogUnavailable, String(outcome));
    assert.match(outcome.message, /its server did not answer/);
  }
});

// A store as the app gives one, holding what was kept by URI.
const memory = () => {
  const kept = new Map<string, Kept>();
  return { kept, store: { get: async (uri: string) => kept.get(uri), set: async (uri: string, value: Kept) => void kept.set(uri, value) } };
};
const minute = 60 * 1000;

test("a document is kept and served for an hour without asking the server again", async () => {
  const { calls, read } = server((uri) => resource(uri, google));
  let time = Date.parse("2026-12-06T12:00:00Z");
  const kept = cached(memory().store, read, () => time);
  await readEngine(kept, "google");
  time += 59 * minute;
  assert.deepEqual(Object.keys((await readEngine(kept, "google"))?.params ?? {}), ["q", "location", "gl", "tbm"]);
  assert.equal(calls.length, 1);
  time += minute;
  await readEngine(kept, "google");
  assert.equal(calls.length, 2);
});

test("an engine the catalog does not list is not kept, so it is found once the catalog has it", async () => {
  let listed = false;
  const { calls, read } = server((uri) => (listed ? resource(uri, google) : unknownEngine()));
  const { kept, store } = memory();
  assert.equal(await readEngine(cached(store, read), "brand_new"), undefined);
  assert.equal(kept.size, 0);
  listed = true;
  assert.notEqual(await readEngine(cached(store, read), "brand_new"), undefined);
  assert.equal(calls.length, 2);
  assert.deepEqual([...kept.keys()], ["serpapi://engines/brand_new"]);
});

test("while the server cannot be read, a kept document is served past its hour", async () => {
  let down = false;
  const { read } = server((uri) => (down ? new Response("down", { status: 503 }) : resource(uri, index)));
  let time = Date.parse("2026-12-06T12:00:00Z");
  const kept = cached(memory().store, read, () => time);
  await listEngines(kept);
  down = true;
  time += 120 * minute;
  assert.equal((await listEngines(kept)).count, 4);
  // Nothing was kept for this one, so the outage is reported.
  await assert.rejects(readEngine(kept, "google"), CatalogUnavailable);
});

test("a document the app cannot use is not kept, and a kept one is served in its place", async () => {
  let sent: unknown = index;
  const { read } = server((uri) => resource(uri, sent));
  let time = Date.parse("2026-12-06T12:00:00Z");
  const { kept, store } = memory();
  const reader = cached(store, read, () => time);
  await listEngines(reader);
  for (const unusable of [{ detail: "The catalog is being rebuilt." }, { count: 0, engines: [] }]) {
    sent = unusable;
    time += 61 * minute;
    assert.equal((await listEngines(reader)).count, 4);
    assert.deepEqual(kept.get("serpapi://engines")?.document, index);
  }
  // Nothing was kept for this one, so the failure is reported, and it is still not kept.
  await assert.rejects(readEngine(reader, "google"), CatalogUnavailable);
  assert.deepEqual([...kept.keys()], ["serpapi://engines"]);
});

test("a cancelled call stays cancelled even when a document was kept", async () => {
  const controller = new AbortController();
  const cancelled = new DOMException("The operation was aborted.", "AbortError");
  const { fetcher } = server((uri) => {
    if (!controller.signal.aborted) return resource(uri, index);
    return Promise.reject(cancelled);
  });
  let time = Date.parse("2026-12-06T12:00:00Z");
  const kept = cached(memory().store, (uri) => readResource(fetcher, controller.signal, uri), () => time);
  await listEngines(kept);
  time += 120 * minute;
  controller.abort(cancelled);
  await assert.rejects(listEngines(kept), (error: unknown) => error === cancelled);
});

test("a store that fails is treated as empty", async () => {
  const { calls, read } = server((uri) => resource(uri, index));
  const broken = { get: () => Promise.reject(new Error("no store")), set: () => Promise.reject(new Error("no room")) };
  assert.equal((await listEngines(cached(broken, read))).count, 4);
  assert.equal((await listEngines(cached(broken, read))).count, 4);
  assert.equal(calls.length, 2);
});

test("reads a reply sent as an event stream", async () => {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { contents: [{ text: JSON.stringify(google) }] } });
  const { read } = server(() => new Response(`event: message\r\ndata: ${body}\r\n\r\n`, { headers: { "content-type": "text/event-stream" } }));
  assert.deepEqual(Object.keys((await readEngine(read, "google"))?.params ?? {}), ["q", "location", "gl", "tbm"]);
});

test("an engine id is read in lower case, without the spaces around it", () => {
  assert.equal(engineId(" Google_Maps\n"), "google_maps");
});

test("a unique required query parameter wins over optional fields in any order", () => {
  assert.deepEqual(mainParameter(google.params), { name: "q" });
  const optional = { group: "search_query" };
  const required = { ...optional, required: true };
  assert.deepEqual(mainParameter({ hint: optional, k: required }), { name: "k" });
  assert.deepEqual(mainParameter({ k: required, hint: optional }), { name: "k" });
  assert.deepEqual(mainParameter({ hl: { group: "localization" }, k: optional }), { name: "k" });
  assert.equal(mainParameter({ departure_id: optional, arrival_id: optional }).name, undefined);
});

test("an engine needing more than one, or with no search_query group, has no main parameter", () => {
  assert.deepEqual(mainParameter(flightsCalendar.params), { name: undefined, required: ["departure_id", "arrival_id"] });
  assert.deepEqual(mainParameter({ token: { group: "advanced", required: true }, hl: { group: "localization" } }), { name: undefined, required: ["token"] });
  assert.deepEqual(mainParameter({}), { name: undefined, required: [] });
});

test("describes an engine, cutting long lists of accepted values", () => {
  const document = { params: google.params, commonParams: google.common_params };
  const description = describeEngine("google", document);
  assert.equal(description.listed, true);
  assert.equal(description.queryParameter, "q");
  assert.deepEqual(description.parameters.map(({ name }) => name), ["q", "location", "gl", "tbm"]);
  assert.deepEqual(description.parameters[0], { name: "q", required: true, group: "search_query", description: "The query." });
  const gl = description.parameters[2];
  assert.equal(gl.options?.length, maxListedOptions);
  assert.equal(gl.optionCount, 244);
  assert.deepEqual(description.parameters[3].options, ["isch", "nws"]);
  assert.deepEqual(description.parameters[3].optionLabels, { isch: "Images - isch", nws: "News - nws" });
  assert.deepEqual(description.commonParameters.map(({ name }) => name), ["engine", "no_cache"]);
  assert.equal(describeEngine("google_flights_calendar", { params: flightsCalendar.params, commonParams: {} }).queryParameter, null);
});

test("describes an engine with the query parameter it is given, in place of the catalog's rule", () => {
  const document = { params: google.params, commonParams: google.common_params };
  assert.equal(describeEngine("google", document, undefined, null).queryParameter, null);
  assert.equal(describeEngine("google", document, "gl", "text").queryParameter, "text");
  assert.equal(describeEngine("google", document, undefined, undefined).queryParameter, "q");
});

test("naming one parameter returns all of its accepted values", () => {
  const document = { params: google.params, commonParams: google.common_params };
  const description = describeEngine("google", document, "gl");
  assert.deepEqual(description.parameters.map(({ name }) => name), ["gl"]);
  assert.equal(description.parameters[0].options?.length, 244);
  assert.equal(description.parameters[0].optionCount, undefined);
  assert.deepEqual(description.commonParameters, []);
  assert.deepEqual(describeEngine("google", document, "no_cache").commonParameters.map(({ name }) => name), ["no_cache"]);
  assert.throws(() => describeEngine("google", document, "nope"), /google engine has no parameter "nope"/);
});

test("a query goes under the engine's main parameter", async () => {
  const { read } = server((uri) => resource(uri, uri.endsWith("/google") ? google : { engine: "amazon", params: { k: { group: "search_query", required: true } }, common_params: {} }));
  assert.equal(await queryParameter(read, "google"), "q");
  assert.equal(await queryParameter(read, "amazon"), "k");
});

test("a query for an engine the catalog does not list fails, asking for the engine's own parameter", async () => {
  const { read } = server(unknownEngine);
  await assert.rejects(queryParameter(read, "brand_new_engine"), {
    name: "Error",
    message:
      'SerpApi\'s engine catalog does not list "brand_new_engine", so query cannot be matched to one of its parameters. If the id is right, the engine is newer than the catalog, which is rebuilt weekly: leave query out and pass the engine\'s own query parameter in params.',
  });
});

test("a query fails the same way when the catalog cannot be read", async () => {
  const { read } = server(() => new Response("down", { status: 502 }));
  await assert.rejects(queryParameter(read, "google"), {
    name: "Error",
    message:
      "SerpApi's engine catalog could not be read (its server answered HTTP 502). Without it, query cannot be matched to a parameter of google: leave query out and pass the engine's own query parameter in params.",
  });
});

test("a query for an engine with no single query parameter fails, naming what the engine needs", async () => {
  const { read } = server((uri) => resource(uri, uri.endsWith("/google_flights_calendar") ? flightsCalendar : { engine: "x", params: { hl: { group: "localization" } }, common_params: {} }));
  await assert.rejects(queryParameter(read, "google_flights_calendar"), /has no single query parameter\. Leave query out and pass departure_id, arrival_id in params\./);
  await assert.rejects(queryParameter(read, "x"), /The x engine takes no query\. Leave query out and pass its parameters in params\./);
});
