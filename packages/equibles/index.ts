import {
  accountRouter,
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
import { icons } from "./icon.js";

// Equibles' official remote MCP server (Streamable HTTP).
const url = "https://mcp.equibles.com/mcp";

type Account =
  | { method: "oauth"; fields: { access_token: string } }
  | { method: "apiKey"; fields: { token: string } };

// Both OAuth access tokens and Equibles API keys are sent as bearer tokens.
const headers = (account: Account) => ({
  Authorization: `Bearer ${account.method === "oauth" ? account.fields.access_token : account.fields.token}`,
});

// The server's protected-resource metadata names https://equibles.com/ as its authorization
// server, which advertises dynamic client registration and S256 PKCE with scopes mcp and
// offline_access. The server answers initialize and tools/list without credentials, and
// returns 401 for an invalid bearer token so mcpHealth validates both sign-in methods.
const equibles = defineProvider({
  name: "Equibles",
  hosts: ["mcp.equibles.com", "equibles.com"],
  auth: {
    oauth: oauth2({ discover: url }),
    apiKey: secrets({
      label: "API key",
      guide: "Create an API key at [equibles.com/dashboard/apikeys](https://equibles.com/dashboard/apikeys). Keys start with `eq_`.",
      fields: object({
        token: string({
          minLength: 1,
          title: "API key",
          description: "Your Equibles API key (starts with eq_).",
        }),
      }),
    }),
  },
  health: (check) => mcpHealth(check, { url, headers: headers(check.account) }),
});

export default defineApp(
  { user: { accounts: { equibles: equibles.many() } }, icons },
  async ({ user, cache, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.equibles ?? [],
        async (account) =>
          withApprovals(await mcpRouter({ url, account, headers: headers(account), cache, signal }), (tool) =>
            toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
          ),
        { signal },
      ),
      {
        title: "Equibles",
        description:
          "Financial market data from Equibles: stock, ETF, crypto, forex and commodity prices, financial statements, SEC filings, earnings call transcripts, analyst estimates, institutional 13F and insider filings, options, short interest, debt profiles, macro series, and account portfolios and watchlists.",
        icons,
      },
    ),
  }),
);
