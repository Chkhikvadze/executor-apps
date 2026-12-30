import {
  accountRouter,
  defineApp,
  defineProvider,
  oauth2,
  router,
  withApprovals,
} from "apps";
import { always } from "apps/operations/approval";
import { liveOpenapiRouter } from "apps/openapi";
import { icons } from "./icon.js";
import { throughServer } from "./route.js";
import { address, restThroughServer, server } from "./server.js";
import { gmail as gmailTools } from "./tools/gmail.js";
import { options } from "./openapi.js";

const gmail = defineProvider({
  name: "Gmail",
  // The second is Google's own Gmail server for AI agents (see route.ts). An account connected before
  // it was listed keeps the first until it is reconnected.
  hosts: ["gmail.googleapis.com", "gmailmcp.googleapis.com"],
  auth: {
    // Google offers no client registration: the connect page asks for an OAuth client.
    oauth: oauth2({
      discover: "https://accounts.google.com",
      scopes: [
        "https://mail.google.com/",
        "https://www.googleapis.com/auth/gmail.settings.basic",
      ],
      clientGuide: `Follow [Google's guide](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server) from "Enable the APIs":

1. In your own Google Cloud project, enable **Gmail API** and **Gmail MCP API**.
2. Set up the consent screen. While the app is in testing, add your address as a test user.
3. Create an OAuth client of type **Web application** and add the redirect URL above.
4. Select **Use this client for an AI-powered agent**, then copy the client ID and secret here.

Google can take minutes to hours to apply new settings. If it refuses the sign-in at first, try again later.

Running Executor yourself, for your own account only? [Google's one-page setup](https://console.cloud.google.com/auth/overview/personal?apis=ws,wsmcp,tasksmcp&clientType=web&isAgent=true) does all of this at once.

On Google's sign-in page, tick both Gmail permissions. Google leaves them unticked.

With the Gmail MCP API turned on, the account goes through Google's own Gmail server. It cannot open attachments, send or delete saved drafts, send from another address, or change vacation replies and forwarding. Google asks for the agent setting in step 4; today it also accepts clients without it, which may change.

Turning that API on also brings its limit: 5,000 requests a day, shared by everyone using the same Google project. A search counts as 10. At the limit, Gmail stops working here until midnight Pacific time. A sync that reads mails one by one will probably reach it. Google's [paid tier](https://developers.google.com/workspace/guides/quota-pricing) allows more, and charges for it.`,
      // Google issues refresh tokens only when asked for offline access.
      authorizationParams: { access_type: "offline", prompt: "consent" },
    }),
  },
  async health({ account, fetch, signal }) {
    const email = await address({ fetch, signal }, account);
    return { accountInfo: { externalId: email, email } };
  },
});

export default defineApp(
  { user: { accounts: { gmail: gmail.many() } }, icons },
  async ({ user, cache, fetch, signal, elicit }) => {
    const curated = gmailTools(
      { accounts: user?.accounts.gmail ?? [], address, api: () => "api" },
      { server, takes: (ctx, target) => throughServer(ctx, target.account) },
    );
    /** The Gmail API's requests for one account, or Google's server in their place. */
    const fetchFor = (account: { readonly id: string; readonly fields: { readonly access_token: string } }) => async (input: string | URL | Request, init?: RequestInit) => {
      const ctx = { cache, fetch, signal, elicit };
      if (!(await throughServer(ctx, account))) return fetch(input, init);
      try {
        return await restThroughServer(ctx, { account, email: "this Gmail account" }, new Request(input, init));
      } catch (error) {
        // A read goes on with the Gmail API if Google's server has just stopped serving the account.
        const method = init?.method ?? (input instanceof Request ? input.method : "GET");
        if (method === "GET" && !(await throughServer(ctx, account))) return fetch(input, init);
        // The API's tools report a service's stated reason, but only that a request failed when it throws.
        const message = error instanceof Error ? error.message : "Google's Gmail server did not do this.";
        return Response.json({ error: { code: 422, message } }, { status: 422 });
      }
    };
    return {
      tools: router(
        {
          ...curated.tools,
          api: router(
            await accountRouter(
              user?.accounts.gmail ?? [],
              (account) =>
                withApprovals(liveOpenapiRouter({ ...options, cache, fetch: fetchFor(account), signal, account }), (tool) =>
                  tool.kind === "mutation" ? always() : undefined,
                ),
              { signal },
            ),
            {
              title: "Gmail API",
              description: "The complete Gmail API, per account: every tool takes accountId and the API's own input.",
            },
          ),
        },
        {
          instructions: curated.meta.instructions,
          title: "Gmail",
          description:
            "Read, search, send and organize Gmail messages, threads, drafts, labels, filters and settings.",
          icons,
        },
      ),
    };
  },
);
