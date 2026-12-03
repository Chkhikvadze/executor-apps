import {
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  oauth2,
  object,
  router,
  secrets,
  string,
  toolAnnotations,
  withApprovals,
} from "apps";
import { mcpHealth, mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { liveOpenapiRouter } from "apps/openapi";
import { icons } from "./icon.js";
import { options } from "./openapi.js";

// TryPost's official remote MCP server. Its authorization server (app.trypost.it) supports dynamic
// client registration, S256 PKCE and the token endpoint auth method none, so signing in needs no
// OAuth app of the user's own.
const mcpUrl = "https://app.trypost.it/mcp/trypost";

const trypost = defineProvider({
  name: "TryPost",
  hosts: ["app.trypost.it"],
  auth: {
    // First, so the connect page starts with it. Its tokens work only on the MCP server: the REST API
    // answers them with 403.
    oauth: oauth2({ discover: mcpUrl, tokenEndpointAuthMethod: "none" }),
    // A workspace API key works only on the REST API: the MCP server answers it with 403.
    apiKey: secrets({
      label: "API key",
      guide:
        "In TryPost, open **Settings > Integrations > API** (https://app.trypost.it/settings/workspace/api-keys) and create a key. Only workspace admins can create and use API keys. Each key belongs to one workspace.",
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  async health(check) {
    const { account, fetch, signal } = check;
    if (account.method === "oauth") {
      return mcpHealth(check, { url: mcpUrl, headers: { Authorization: `Bearer ${account.fields.access_token}` } });
    }
    const response = await fetch("https://app.trypost.it/api/workspace", {
      signal,
      headers: { Authorization: `Bearer ${account.fields.token}`, Accept: "application/json" },
    });
    const workspace = await decodeJson(response, object({ id: string(), name: string() }));
    return { accountInfo: { externalId: workspace.id, displayName: workspace.name } };
  },
});

// Each credential works on one interface only, so OAuth accounts get the MCP tools and API-key
// accounts the REST API tools. Each accountRouter gets the accounts of one method, since every
// account's router there must have the same shape.
export default defineApp(
  { user: { accounts: { trypost: trypost.many() } }, icons },
  async ({ user, cache, fetch, signal }) => {
    const accounts = user?.accounts.trypost ?? [];
    return {
      tools: router(
        {
          mcp: router(
            await accountRouter(
              accounts.flatMap((account) => (account.method === "oauth" ? [account] : [])),
              async (account) =>
                withApprovals(
                  await mcpRouter({
                    url: mcpUrl,
                    account,
                    headers: { Authorization: `Bearer ${account.fields.access_token}` },
                    cache,
                    signal,
                  }),
                  (tool) => (toolAnnotations(tool)?.readOnlyHint === true ? undefined : always()),
                ),
              { signal },
            ),
            {
              title: "TryPost MCP",
              description:
                "TryPost's MCP server: create, schedule, publish and preview posts, manage channels, queues, media, ideas, labels, signatures, repurposing and webhooks, and read analytics. Needs an OAuth account.",
            },
          ),
          api: router(
            await accountRouter(
              accounts.flatMap((account) => (account.method === "apiKey" ? [account] : [])),
              (account) =>
                withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool) =>
                  tool.kind === "mutation" ? always() : undefined,
                ),
              { signal },
            ),
            {
              title: "TryPost API",
              description:
                "TryPost's REST API: posts, channels, queues, media, ideas, labels, signatures, analytics and webhooks. Needs an API key account.",
            },
          ),
        },
        {
          title: "TryPost",
          description:
            "Schedule and publish social media posts on X, LinkedIn, Instagram, Facebook, Threads, TikTok, YouTube, Pinterest, Bluesky, Mastodon, Google Business Profile, Discord and Telegram, through TryPost's MCP server (mcp, OAuth) or its REST API (api, API key).",
          instructions:
            "Each account is bound to one TryPost workspace. Use the mcp tools for OAuth accounts and the api tools for API-key accounts. Read-only tools run without approval; everything else asks.",
          icons,
        },
      ),
    };
  },
);
