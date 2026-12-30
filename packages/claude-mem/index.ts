import { accountRouter, defineApp, defineProvider, oauth2, router, toolAnnotations, withApprovals } from "apps";
import { mcpHealth, mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { icons } from "./icon.js";

// Claude-Mem's official remote MCP server (Streamable HTTP), registry ID ai.cmem/claude-mem.
const url = "https://cmem.ai/api/mcp";

type Account = { method: "oauth"; fields: { access_token: string } };

const headers = (account: Account) => ({ Authorization: `Bearer ${account.fields.access_token}` });

// The authorization server https://cmem.ai supports dynamic client registration and S256 PKCE, and
// takes only public clients. The server's challenge asks for read:memory and write:memory, so
// Executor requests those and offline_access. It leaves out spend:inference, which uses up the
// account's paid allowance.
const claudeMem = defineProvider({
  name: "Claude-Mem",
  hosts: ["cmem.ai"],
  auth: {
    oauth: oauth2({ discover: url, tokenEndpointAuthMethod: "none" }),
  },
  health: (check) => mcpHealth(check, { url, headers: headers(check.account) }),
});

export default defineApp({ user: { accounts: { claudeMem: claudeMem.many() } }, icons }, async ({ user, cache, signal }) => ({
  tools: router(
    await accountRouter(
      user?.accounts.claudeMem ?? [],
      async (account) =>
        withApprovals(await mcpRouter({ url, account, headers: headers(account), cache, signal }), (tool) =>
          toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
        ),
      { signal },
    ),
    {
      title: "Claude-Mem",
      description:
        "Search and read the coding notes that Claude-Mem has synced to its cloud, cmem.ai, and save new ones there. Needs a cmem.ai account with Cloud Sync.",
      icons,
    },
  ),
}));
