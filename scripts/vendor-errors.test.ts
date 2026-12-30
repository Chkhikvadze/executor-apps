// Autumn and X, called through the app with the refusals those services answer. Neither document
// declares them, so the agent reads the service's own words only from apps 0.0.1-beta.158 on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppHandler, hostContext, type HostContext } from "apps/host";
import { Effect } from "effect";
import autumn from "../packages/autumn/index.ts";
import { options as autumnOptions } from "../packages/autumn/openapi.ts";
import twitter from "../packages/twitter/index.ts";
import { options as twitterOptions } from "../packages/twitter/openapi.ts";

/** The host's cache, in memory: every load is claimed, and nothing expires. */
function memoryCache(): NonNullable<HostContext["cache"]> {
  const entries = new Map<string, any>();
  const read = (key: string) => entries.get(key) ?? null;
  return {
    transport: (command) =>
      Effect.sync(() => {
        switch (command.operation) {
          case "read":
            return command.keys.map(read);
          case "acquire":
            return { entry: read(command.key), lease: "lease", reads: (command.reads ?? []).map(read) };
          case "publish":
            entries.set(command.key, command.entry);
            return true;
          case "write":
            for (const { key, entry } of command.entries) entries.set(key, entry);
            return true;
          default:
            return true;
        }
      }),
    background: () => Effect.void,
  };
}

async function refusal(app: unknown, name: string, method: string, source: string, tool: string, input: unknown, answer: () => Response) {
  const handler = createAppHandler(app);
  const cache = memoryCache();
  const call = { tool, input: { accountId: "acc_test", input } };
  // Autumn's calls need approval, so each command carries the host's approval of this exact call.
  const ask = async (command: unknown, accounts: Parameters<typeof hostContext>[0]) =>
    (await handler(new Request("https://app.invalid", { method: "POST", body: JSON.stringify(command) }), { ...hostContext(accounts, call), cache })).json() as Promise<any>;
  const requirements = await ask({ operation: "requirements" }, { app: {}, user: {} });
  const account = {
    id: "acc_test",
    provider: requirements.value.accounts.user?.[name]?.definition ?? requirements.value.accounts[name].definition,
    method,
    fields: method === "oauth" ? { access_token: "test-secret-token" } : { token: "test-secret-token" },
  };
  const real = globalThis.fetch;
  const sent: string[] = [];
  globalThis.fetch = async (request, init) => {
    const url = new Request(request, init).url;
    if (url === source) return real(request, init);
    sent.push(url);
    return answer();
  };
  try {
    const body = await ask({ operation: "call", ...call }, { app: {}, user: { [name]: [account] } } as never);
    assert.equal(sent.length, 1, JSON.stringify(body));
    return JSON.stringify(body.error);
  } finally {
    globalThis.fetch = real;
  }
}

test("Autumn: a 400 on a billing call states Autumn's message and code", async () => {
  const error = await refusal(
    autumn, "autumn", "apiKey", autumnOptions.source.url, "billing.previewAttach",
    { headers: { "x-api-version": "2.8.0" }, body: { customer_id: "customer", plan_id: "plan" } },
    () => Response.json({ message: "Received unknown parameter: automatic_tax", code: "stripe_error", env: "sandbox" }, { status: 400 }),
  );
  assert.match(error, /Received unknown parameter: automatic_tax/);
  assert.match(error, /stripe_error/);
});

test("X: a 403 on bookmarks states X's detail", async () => {
  const error = await refusal(
    twitter, "twitter", "oauth", twitterOptions.source.url, "users.getUsersBookmarks",
    { path: { id: "1" } },
    () => new Response(JSON.stringify({ title: "Forbidden", detail: "Bookmarks need another plan", type: "about:blank", status: 403 }), { status: 403, headers: { "content-type": "application/problem+json" } }),
  );
  assert.match(error, /Bookmarks need another plan/);
});
