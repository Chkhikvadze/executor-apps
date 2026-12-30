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

const url = "https://connect.reportei.com/mcp/v1";

type Account =
  | { method: "oauth"; fields: { access_token: string } }
  | { method: "apiKey"; fields: { token: string } };

// The MCP server takes an OAuth access token or an account API key, both as bearer tokens.
const headers = (account: Account) => ({
  Authorization: `Bearer ${account.method === "oauth" ? account.fields.access_token : account.fields.token}`,
});

const reporteiConnect = defineProvider({
  name: "Reportei Connect",
  hosts: ["connect.reportei.com", "app.connect.reportei.com"],
  auth: {
    // The authorization server supports dynamic client registration. Explicit scopes, because
    // omitting them requests every advertised one, including credentials:reveal, which can hand out
    // the account's API key and customer tokens. No other tool needs it.
    oauth: oauth2({
      discover: url,
      scopes: [
        "account:read",
        "customers:read",
        "customers:write",
        "connections:read",
        "connections:write",
        "metrics:read",
        "content:read",
        "content:write",
        "ads:read",
        "ads:write",
        "ads:activate",
        "toolkits:read",
        "toolkits:write",
        "webhooks:read",
        "webhooks:write",
      ],
    }),
    apiKey: secrets({
      label: "API key",
      guide: "Create an account and copy its API key from the [API key screen](https://app.connect.reportei.com/api-keys). An API key gives full access to the account; signing in with OAuth is more limited.",
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  health: (check) => mcpHealth(check, { url, headers: headers(check.account) }),
});

export default defineApp(
  { user: { accounts: { reporteiConnect: reporteiConnect.many() } }, icons },
  async ({ user, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.reporteiConnect ?? [],
        async (account) =>
          withApprovals(await mcpRouter({ url, account, headers: headers(account), signal }), (tool) =>
            toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
          ),
        { signal },
      ),
      {
        title: "Reportei Connect",
        description:
          "Connect your clients' social, ads and analytics accounts, then read metrics, publish posts and manage ads for each of them.",
        icons,
      },
    ),
  }),
);
