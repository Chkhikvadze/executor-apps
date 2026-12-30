import {
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  number,
  object,
  router,
  secrets,
  string,
  toolAnnotations,
  withApprovals,
} from "apps";
import { McpCredentialsUnverified, mcpHealth, mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { icons } from "./icon.js";

const url = "https://mcp.desearch.ai/mcp";
const description = "Search the web and social platforms, extract pages, and get cited answers through Desearch's official MCP server.";

const headers = (account: { fields: { token: string } }) => ({
  Authorization: `Bearer ${account.fields.token}`,
});

const desearch = defineProvider({
  name: "Desearch",
  hosts: ["mcp.desearch.ai", "api.desearch.ai"],
  auth: {
    apiKey: secrets({
      label: "API key",
      guide: "Create a key in the [Desearch Console](https://console.desearch.ai/api-keys).",
      fields: object({ token: string({ title: "Desearch API key", minLength: 1 }) }),
    }),
  },
  async health(check) {
    try {
      await mcpHealth(check, { url, headers: headers(check.account) });
    } catch (error) {
      if (!(error instanceof McpCredentialsUnverified)) throw error;
      // Desearch exposes MCP discovery anonymously. Its free balance endpoint requires a key.
      const response = await check.fetch("https://api.desearch.ai/desearch/balance", {
        headers: { Authorization: check.account.fields.token },
        redirect: "error",
        signal: check.signal,
      });
      if (!response.ok) throw new Error(`Desearch key verification failed (HTTP ${response.status})`);
      await decodeJson(response, object({ balance_usd: number() }));
    }
  },
});

export default defineApp(
  { user: { accounts: { desearch: desearch.many() } }, icons },
  async ({ user, cache, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.desearch ?? [],
        async (account) =>
          withApprovals(await mcpRouter({ url, account, headers: headers(account), cache, signal }), (tool) =>
            toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
          ),
        { signal },
      ),
      { title: "Desearch", description, icons },
    ),
  }),
);
