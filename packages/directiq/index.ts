import {
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  json,
  object,
  router,
  secrets,
  string,
  toolAnnotations,
  withApprovals,
} from "apps";
import { mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { icons } from "./icon.js";

// DirectIQ's official remote MCP server (Streamable HTTP), documented at https://github.com/directiq/mcp.
const url = "https://mcp.directiq.com/mcp";

const directiq = defineProvider({
  name: "DirectIQ",
  hosts: ["mcp.directiq.com", "api.directiq.com"],
  auth: {
    apiKey: secrets({
      label: "API key",
      guide: "In [DirectIQ](https://app.directiq.com), go to **Settings → API Keys** and copy a key or generate a new one.",
      fields: object({
        token: string({ minLength: 1, title: "API key", description: "Your DirectIQ API key." }),
      }),
    }),
  },
  // The MCP server connects with any key and only refuses a wrong one when a tool runs, so ask
  // the API behind it: it answers a wrong key with a 401.
  async health({ account, fetch, signal }) {
    const response = await fetch("https://api.directiq.com/v2/senders?limit=1", {
      signal,
      headers: { "x-api-key": account.fields.token, Accept: "application/json" },
    });
    await decodeJson(response, json());
  },
});

export default defineApp(
  { user: { accounts: { directiq: directiq.many() } }, icons },
  async ({ user, cache, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.directiq ?? [],
        async (account) =>
          withApprovals(
            await mcpRouter({ url, account, headers: { "x-api-key": account.fields.token }, cache, signal }),
            // DirectIQ marks every tool. One without a mark counts as a change.
            (tool) => (toolAnnotations(tool)?.readOnlyHint === true ? undefined : always()),
          ),
        { signal },
      ),
      {
        title: "DirectIQ",
        description:
          "Email marketing with DirectIQ: contacts, lists, segments and tags, campaigns and their reports, templates, senders and domains, transactional email, suppression lists and webhooks.",
        instructions:
          "DirectIQ has not released automation flows, landing pages, subscription forms, surveys and excluded domains yet. Until it does, their tools answer that the endpoint is not available.",
        icons,
      },
    ),
  }),
);
