import {
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  object,
  ProviderError,
  router,
  secrets,
  string,
  withApprovals,
} from "apps";
import { always } from "apps/operations/approval";
import { liveOpenapiRouter } from "apps/openapi";
import { icons } from "./icon.js";
import { options } from "./openapi.js";

const origin = "https://api.search.brave.com";

const braveSearch = defineProvider({
  name: "Brave Search",
  hosts: ["api.search.brave.com"],
  auth: {
    apiKey: secrets({
      label: "API key",
      guide: `
        Create a key in the [Brave Search API dashboard](https://api-dashboard.search.brave.com/app/keys).
        A key needs an active plan; every plan includes free monthly credits, and searches spend them.
      `,
      fields: object({ token: string({ minLength: 1 }) }),
    }),
    adminKey: secrets({
      label: "Admin key",
      guide: `
        For the read-only Admin API only (usage by key, endpoint and plan, and the list of keys); it
        cannot search. Create one under [Admin keys](https://api-dashboard.search.brave.com/app/admin-keys).
        Admin keys start with \`bsk_admin_\`.
      `,
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  async health({ account, fetch, signal }) {
    if (account.method === "adminKey") {
      const response = await fetch(`${origin}/admin/v1/me`, {
        signal,
        headers: { Authorization: `Bearer ${account.fields.token}` },
      });
      if (response.status === 401) throw new ProviderError({ reason: "unauthorized", status: 401 });
      await decodeJson(response, object({}));
      return {};
    }
    // Documented exception to the authoring guide: a search key can call no account endpoint (the
    // Admin API takes admin keys only), and every search spends credits. A search with no query
    // costs nothing: Brave checks the key first and answers 422 SUBSCRIPTION_TOKEN_INVALID for a bad
    // one, and otherwise rejects the missing query. Only the key rejection fails the check.
    const response = await fetch(`${origin}/res/v1/web/search`, {
      signal,
      headers: { "X-Subscription-Token": account.fields.token, Accept: "application/json" },
    });
    if (response.status >= 500) throw new ProviderError({ reason: "unavailable", status: response.status });
    if (response.status === 429) throw new ProviderError({ reason: "rate_limited", status: 429 });
    const body: unknown = await response.json().catch(() => undefined);
    const code = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
    if (code === "SUBSCRIPTION_TOKEN_INVALID" || response.status === 401 || response.status === 403)
      throw new ProviderError({ reason: "unauthorized", status: response.status });
    return {};
  },
});

export default defineApp(
  { user: { accounts: { brave: braveSearch.many() } }, icons },
  async ({ user, cache, fetch, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.brave ?? [],
        (account) =>
          withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool) =>
            tool.kind === "mutation" ? always() : undefined,
          ),
        { signal },
      ),
      {
        title: "Brave Search",
        description:
          "Brave's independent search index: web, news, image, video and local search, LLM-ready page context, cited answers, suggestions and spell check, plus the Admin API's usage and keys.",
        instructions:
          "For grounding an answer in page text, prefer llm.context (token-budgeted extracts per result) over web.searchWeb; web.searchWeb's extra_snippets adds up to 5 more excerpts per result. Every search spends the account's Brave credits. usage, apiKeys, adminKeys and me need an admin-key account; the search tools need an API-key account.",
        icons,
      },
    ),
  }),
);
