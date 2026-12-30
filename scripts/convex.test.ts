import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountId } from "apps/contracts";
import { Effect } from "effect";
import app from "../packages/convex/index.ts";

async function check(method: "apiKey" | "oauth", token: string, response: Response) {
  const health = app.accounts.user.convex.provider.health;
  assert.ok(health);
  const signal = new AbortController().signal;
  const requests: Request[] = [];
  await Effect.runPromise(
    health.run({
      account: {
        id: AccountId.make("acc_test"),
        method,
        fields: method === "oauth" ? { access_token: token } : { token },
        headers: () => ({}),
        url: String,
      },
      signal,
      async fetch(input, init) {
        assert.equal(init?.signal, signal);
        requests.push(new Request(input, init));
        return response;
      },
    }),
  );
  assert.equal(requests.length, 1);
  assert.equal(requests[0].headers.get("Authorization"), `Bearer ${token}`);
  return requests[0];
}

test("personal, team and preview credentials use the bodyless Convex authorization check", async () => {
  for (const token of ["personal", "team:sample|secret", "preview:sample:project|secret"]) {
    const request = await check("apiKey", token, new Response(null, { status: 200 }));
    assert.equal(request.method, "HEAD");
    assert.equal(request.url, "https://api.convex.dev/api/authorize");
  }
});

test("OAuth still checks the team token details", async () => {
  const request = await check("oauth", "oauth-token", Response.json({ teamId: 1 }));
  assert.equal(request.method, "GET");
  assert.equal(request.url, "https://api.convex.dev/v1/token_details");
  await assert.rejects(check("oauth", "oauth-token", new Response(null)), { _tag: "ResponseDecodeError" });
});

test("both account checks propagate HTTP failures", async () => {
  for (const method of ["apiKey", "oauth"] as const) {
    for (const status of [401, 403, 503]) {
      await assert.rejects(check(method, "rejected", new Response(null, { status })), {
        _tag: "ResponseStatusError",
        status,
      });
    }
  }
});
