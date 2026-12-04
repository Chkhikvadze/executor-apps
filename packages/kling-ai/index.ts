import { accountRouter, defineApp, defineProvider, oauth2, router, toolAnnotations, withApprovals } from "apps";
import { mcpHealth, mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { icons } from "./icon.js";

// Kling AI's official remote MCP server (Streamable HTTP), registry ID io.github.klingai-dev/kling-ai.
const url = "https://kling.ai/mcp/plugin";

type Account = { method: "oauth"; fields: { access_token: string } };

const headers = (account: Account) => ({ Authorization: `Bearer ${account.fields.access_token}` });

// The server's protected-resource metadata names the authorization server https://kling.ai/auth,
// which supports dynamic client registration and S256 PKCE, and accepts only public clients
// (token_endpoint_auth_methods_supported: none). Scopes are the resource's scopes_supported.
const kling = defineProvider({
  name: "Kling AI",
  hosts: ["kling.ai"],
  auth: {
    oauth: oauth2({ discover: url, tokenEndpointAuthMethod: "none" }),
  },
  health: (check) => mcpHealth(check, { url, headers: headers(check.account) }),
});

export default defineApp({ user: { accounts: { kling: kling.many() } }, icons }, async ({ user, cache, signal }) => ({
  tools: router(
    await accountRouter(
      user?.accounts.kling ?? [],
      async (account) =>
        withApprovals(await mcpRouter({ url, account, headers: headers(account), cache, signal }), (tool) =>
          toolAnnotations(tool)?.readOnlyHint === true ? undefined : always(),
        ),
      { signal },
    ),
    {
      title: "Kling AI",
      description:
        "Kling AI video and image generation: text to video, image to video, reference and motion-control video, text and image to image, reusable elements, task status and credit balance.",
      icons,
    },
  ),
}));
