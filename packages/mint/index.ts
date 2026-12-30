import { accountRouter, defineApp, defineProvider, oauth2, router, toolAnnotations, withApprovals } from "apps";
import { mcpHealth, mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { icons } from "./icon.js";

// Mint's official remote MCP server (Streamable HTTP), registry ID gg.mint.mcp/mcp.
const url = "https://mcp.mint.gg/mcp";

type Account = { method: "oauth"; fields: { access_token: string } };

const headers = (account: Account) => ({ Authorization: `Bearer ${account.fields.access_token}` });

// The server's protected-resource metadata names the authorization server https://mcp.mint.gg,
// which supports dynamic client registration and S256 PKCE, and accepts only public clients
// (token_endpoint_auth_methods_supported: none). Scopes are the resource's scopes_supported.
const mint = defineProvider({
  name: "Mint",
  hosts: ["mcp.mint.gg"],
  auth: {
    oauth: oauth2({ discover: url, tokenEndpointAuthMethod: "none" }),
  },
  health: (check) => mcpHealth(check, { url, headers: headers(check.account) }),
});

export default defineApp({ user: { accounts: { mint: mint.many() } }, icons }, async ({ user, signal }) => ({
  tools: router(
    await accountRouter(
      user?.accounts.mint ?? [],
      async (account) =>
        withApprovals(await mcpRouter({ url, account, headers: headers(account), signal }), (tool) =>
          toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
        ),
      { signal },
    ),
    {
      title: "Mint",
      description:
        "Find free CC0 3D models, and make 3D models, worlds, materials and asset packs from text or images, then download the files. Generation spends the account's Mint Credits.",
      icons,
    },
  ),
}));
