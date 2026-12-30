import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderError } from "apps";
import { client, readResponse, wantsMarkdown } from "./client.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
const text = (status: number, body: string, type: string) => new Response(body, { status, headers: { "content-type": type } });

const recorder = (response: () => Response) => {
  const urls: URL[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    urls.push(new URL(String(input)));
    return response();
  }) as typeof fetch;
  return { urls, fetcher };
};

test("returns parsed JSON for a successful search", async () => {
  const body = { search_metadata: { status: "Success" }, organic_results: [{ title: "Coffee" }] };
  assert.deepEqual(await readResponse(json(200, body), false), body);
});

test("passes through a successful search that found nothing", async () => {
  const body = { search_metadata: { status: "Success" }, error: "Google hasn't returned any results for this query." };
  assert.deepEqual(await readResponse(json(200, body), false), body);
});

test("returns Markdown as text when it was asked for", async () => {
  assert.equal(await readResponse(text(200, "# Coffee\n\n1. [Coffee](https://example.com)", "text/markdown; charset=utf-8"), true), "# Coffee\n\n1. [Coffee](https://example.com)");
});

test("returns the JSON of a search that is still running, even when Markdown was asked for", async () => {
  const body = { search_metadata: { id: "abc", status: "Processing" } };
  assert.deepEqual(await readResponse(json(200, body), true), body);
});

test("refuses outputs that are pages or files, before any request is made", async () => {
  for (const output of ["html", "raw_html", "csv", "plain", "prettify", "rank:example.com", ""]) {
    assert.throws(() => wantsMarkdown(output), /not available here.*"md" for Markdown/, String(output));
  }
  const { urls, fetcher } = recorder(() => json(200, {}));
  await assert.rejects(client("key", fetcher, undefined)("/search.json", { engine: "google", q: "coffee", output: "html" }), /"html" output is not available here/);
  assert.equal(urls.length, 0);
});

test("accepts SerpApi's JSON outputs and Markdown in any letter case", () => {
  assert.equal(wantsMarkdown(undefined), false);
  assert.equal(wantsMarkdown(null), false);
  for (const output of ["json", "JSON", "json_with_images", "json_with_pixel_position"]) assert.equal(wantsMarkdown(output), false, output);
  for (const output of ["md", "MD"]) assert.equal(wantsMarkdown(output), true, output);
});

test("reports SerpApi's own message for a failed request", async () => {
  await assert.rejects(readResponse(json(400, { error: "Missing query `q` parameter." }), false), {
    name: "Error",
    message: "SerpApi: Missing query `q` parameter. (HTTP 400)",
  });
  await assert.rejects(readResponse(json(429, { error: "Your account has run out of searches." }), false), {
    name: "Error",
    message: "SerpApi: Your account has run out of searches. (HTTP 429)",
  });
  await assert.rejects(readResponse(json(410, { error: "This search is not in our archive anymore." }), false), /not in our archive anymore\. \(HTTP 410\)/);
  // A search that failed comes back as 503 with the search itself, error included.
  await assert.rejects(
    readResponse(json(503, { search_metadata: { status: "Error" }, error: "We couldn't process your search." }), false),
    /SerpApi: We couldn't process your search\. \(HTTP 503\)/,
  );
});

test("reports the status alone when the failure has no message", async () => {
  await assert.rejects(readResponse(text(502, "<html><body>Bad gateway</body></html>", "text/html"), false), {
    name: "Error",
    message: "SerpApi request failed with HTTP 502.",
  });
  await assert.rejects(readResponse(json(500, { error: "" }), false), /^Error: SerpApi request failed with HTTP 500\.$/);
});

test("a refused key is an unauthorized ProviderError", async () => {
  const refused = json(401, { error: "Invalid API key. Your API key should be here: https://serpapi.com/manage-api-key" });
  await assert.rejects(readResponse(refused, false), (error: unknown) => {
    assert.ok(error instanceof ProviderError);
    assert.equal(error.reason, "unauthorized");
    assert.equal(error.status, 401);
    return true;
  });
});

test("a 401 that is not about the key reports SerpApi's message", async () => {
  const refused = json(401, { error: "ZeroTrace Mode is only available for Enterprise users." });
  await assert.rejects(readResponse(refused, false), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.ok(!(error instanceof ProviderError));
    assert.equal(error.message, "SerpApi: ZeroTrace Mode is only available for Enterprise users. (HTTP 401)");
    return true;
  });
});

test("a 401 with no readable message is still an unauthorized ProviderError", async () => {
  for (const refused of [text(401, "<html><body>Unauthorized</body></html>", "text/html"), json(401, {}), json(401, { error: "" })]) {
    await assert.rejects(readResponse(refused, false), (error: unknown) => {
      assert.ok(error instanceof ProviderError);
      assert.equal(error.reason, "unauthorized");
      assert.equal(error.status, 401);
      return true;
    });
  }
});

test("the hourly throttle is a rate_limited ProviderError", async () => {
  const throttled = json(429, { error: "Your account has been throttled. You are exceeding 1000 searches per hour." });
  await assert.rejects(readResponse(throttled, false), (error: unknown) => {
    assert.ok(error instanceof ProviderError);
    assert.equal(error.reason, "rate_limited");
    assert.equal(error.status, 429);
    return true;
  });
});

test("a 429 with no readable message is still a rate_limited ProviderError", async () => {
  for (const limited of [text(429, "<html><body>Too Many Requests</body></html>", "text/html"), json(429, {}), json(429, { error: "" })]) {
    await assert.rejects(readResponse(limited, false), (error: unknown) => {
      assert.ok(error instanceof ProviderError);
      assert.equal(error.reason, "rate_limited");
      assert.equal(error.status, 429);
      return true;
    });
  }
});

test("a successful response that is not JSON is an error", async () => {
  await assert.rejects(readResponse(text(200, "<html></html>", "text/html"), false), /HTTP 200 with a body that is not JSON/);
});

test("sends parameters as a query string, with the account's key last", async () => {
  const { urls, fetcher } = recorder(() => json(200, { ok: true }));
  const call = client("account-key", fetcher, undefined);
  await call("/search.json", { engine: "google", q: "coffee shops", num: 5, safe: undefined, hl: null, filter: { a: 1 }, api_key: "someone-else" });
  const [url] = urls;
  assert.equal(`${url.origin}${url.pathname}`, "https://serpapi.com/search.json");
  assert.deepEqual([...url.searchParams.entries()], [
    ["engine", "google"],
    ["q", "coffee shops"],
    ["num", "5"],
    ["filter", '{"a":1}'],
    ["api_key", "account-key"],
  ]);
});

test("an error never carries the request URL or the key", async () => {
  const { fetcher } = recorder(() => json(400, { error: "Unsupported `x` output." }));
  const failure = await client("account-key", fetcher, undefined)("/search.json", { engine: "google" }).catch((error: unknown) => error);
  assert.ok(failure instanceof Error);
  assert.doesNotMatch(`${failure.message} ${failure.stack ?? ""}`, /account-key|api_key|search\.json/);
});

test("sends a list as its values with commas between them, and JSON only for objects", async () => {
  const { urls, fetcher } = recorder(() => json(200, { ok: true }));
  await client("account-key", fetcher, undefined)("/search.json", {
    include_tags: ["article", "main"],
    map_bounds: [30.1, -97.9, 30.5, -97.5],
    flags: [true, null, "x"],
    nothing: [],
    multi_city_json: [{ departure_id: "CDG", arrival_id: "NRT" }],
  });
  assert.deepEqual([...urls[0].searchParams.entries()], [
    ["include_tags", "article,main"],
    ["map_bounds", "30.1,-97.9,30.5,-97.5"],
    ["flags", "true,x"],
    ["multi_city_json", '[{"departure_id":"CDG","arrival_id":"NRT"}]'],
    ["api_key", "account-key"],
  ]);
});

test("an output given as a list is sent as the text it was checked as", async () => {
  const { urls, fetcher } = recorder(() => text(200, "# Coffee", "text/markdown"));
  assert.equal(await client("account-key", fetcher, undefined)("/search.json", { engine: "google", output: ["md"] }), "# Coffee");
  assert.equal(urls[0].searchParams.get("output"), "md");
});

test("refuses a whole number too large to arrive exactly, before any request is made", async () => {
  const { urls, fetcher } = recorder(() => json(200, { ok: true }));
  const call = client("account-key", fetcher, undefined);
  // As the call's JSON was read: the last digits are already gone.
  const rounded = JSON.parse("14414772292044717666") as number;
  assert.notEqual(String(rounded), "14414772292044717666");
  for (const params of [{ data_cid: rounded }, { data_cid: [rounded] }, { data_cid: { id: rounded } }]) {
    await assert.rejects(call("/search.json", params), /^Error: data_cid is too large a number to send exactly\. Pass it as a string\.$/);
  }
  assert.equal(urls.length, 0);
  await call("/search.json", { data_cid: "14414772292044717666", num: Number.MAX_SAFE_INTEGER, lat: 30.5 });
  assert.deepEqual([...urls[0].searchParams.entries()], [
    ["data_cid", "14414772292044717666"],
    ["num", "9007199254740991"],
    ["lat", "30.5"],
    ["api_key", "account-key"],
  ]);
});
