import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppHandler, hostContext } from "apps/host";
import app from "./index.ts";

const handle = createAppHandler(app);
const request = (body: unknown) =>
  new Request("https://app.invalid", { method: "POST", body: JSON.stringify(body) });

async function check(reply: Response, method: "accessToken" | "oauth" = "accessToken") {
  const requirements = await handle(request({ operation: "requirements" }), hostContext({ app: {} }));
  const { value } = await requirements.json();
  const provider = value.accounts.user.companycam.definition;
  const fields: Record<string, string> = method === "oauth" ? { access_token: "fixture" } : { token: "fixture" };
  const account = { id: "acc_fixture", provider, fields, method };
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    calls.push(`${req.method} ${req.url}`);
    assert.equal(req.headers.get("Authorization"), "Bearer fixture");
    return reply;
  }) as typeof fetch;
  try {
    const result = await handle(
      request({ operation: "account-check", requirement: "companycam" }),
      hostContext({ app: {}, user: { companycam: account } }),
    );
    assert.deepEqual(calls, ["GET https://api.companycam.com/v2/company"]);
    return await result.json();
  } finally {
    globalThis.fetch = original;
  }
}

test("CompanyCam maps a numeric company ID to the same account as its text form", async () => {
  for (const id of [123, "123", "00123", Number.MAX_SAFE_INTEGER]) {
    const result = await check(Response.json({ id, name: "Example", status: "active" }));
    assert.deepEqual(result, {
      ok: true,
      value: { accountInfo: { externalId: String(id), username: "Example" } },
    });
  }
});

test("CompanyCam also accepts a numeric ID on the OAuth health check", async () => {
  const result = await check(Response.json({ id: 42, name: "Example" }), "oauth");
  assert.deepEqual(result.value?.accountInfo, { externalId: "42", username: "Example" });
});

test("CompanyCam rejects missing, malformed and unsafe identifiers and missing names", async () => {
  for (const id of [undefined, null, false, {}, [], "", "   ", "x".repeat(256), 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const result = await check(Response.json({ id, name: "Example" }));
    assert.equal(result.error?.errorName, "ResponseDecodeError", JSON.stringify(id));
  }
  assert.equal((await check(Response.json({ id: 42 }))).error?.errorName, "ResponseDecodeError");
});

test("CompanyCam keeps authentication failures distinct from response errors", async () => {
  for (const status of [401, 403]) {
    const result = await check(Response.json({ id: 42, name: "Example" }, { status }));
    assert.equal(result.ok, false);
    assert.equal(result.error.status, status);
  }
});
