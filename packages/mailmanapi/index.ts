import {
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  object,
  renameTools,
  router,
  secrets,
  string,
  toolAnnotations,
  withApprovals,
} from "apps";
import { mcpRouter } from "apps/mcp";
import { always } from "apps/operations/approval";
import { liveOpenapiRouter } from "apps/openapi";
import { icons } from "./icon.js";
import { options } from "./openapi.js";

// MailmanAPI's official remote MCP server. It answers without credentials: a draft made that way is
// free, and a person checks and pays for it on the page at its approval_url.
const mcpUrl = "https://mailmanapi.com/mcp?ref=executor";

const mailmanapi = defineProvider({
  name: "MailmanAPI",
  hosts: ["mailmanapi.com"],
  auth: {
    apiKey: secrets({
      label: "API key",
      guide:
        "Sign in at https://mailmanapi.com/account/keys and make a key. A **test** key prints nothing and costs nothing. A **live** key sends real mail and pays from your prepaid balance.",
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  async health({ account, fetch, signal }) {
    const response = await fetch("https://mailmanapi.com/v1/balance", {
      signal,
      headers: { Authorization: `Bearer ${account.fields.token}` },
    });
    const { mode } = await decodeJson(response, object({ mode: string() }));
    return { accountInfo: { displayName: `MailmanAPI (${mode} key)` } };
  },
});

// A quote only computes a price, so it runs without approval although it is a POST call. An address
// check asks first: it passes a name and address on to the print partner.
const computeOnly = new Set(["prices.createQuote"]);

// These MCP tools work only with an API key. An account gets the same through the REST API.
const needsKey = new Set(["list_mail", "get_balance", "approve_mail"]);

export default defineApp(
  { user: { accounts: { mailmanapi: mailmanapi.many() } }, icons },
  async ({ user, cache, fetch, signal }) => ({
    tools: router(
      {
        mcp: router(
          withApprovals(
            renameTools(await mcpRouter({ url: mcpUrl, cache, signal }), (name) => (needsKey.has(name) ? undefined : name)),
            (tool) => (toolAnnotations(tool)?.readOnlyHint === true ? undefined : always()),
          ),
          {
            title: "MailmanAPI without an account",
            description:
              "MailmanAPI's MCP server, used without an account: prices, address checks and free drafts of letters and postcards. A person checks each draft and pays by card at its approval_url.",
            // Replaces the server's own instructions, which name tools left out here.
            instructions:
              "send_mail makes a free draft. Give the person its whole approval_url: they check the draft and pay there. Never open, approve or pay at that link for them. For several drafts, bundle_approvals makes one link to pay once. Keep the mail_url to read or cancel a piece with get_mail and cancel_mail.",
          },
        ),
        api: router(
          await accountRouter(
            user?.accounts.mailmanapi ?? [],
            (account) =>
              withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool, name) =>
                tool.kind === "mutation" && !computeOnly.has(name) ? always() : undefined,
              ),
            { signal },
          ),
          {
            title: "MailmanAPI API",
            description:
              "MailmanAPI's REST API: draft, send, list and cancel mail, read tracking and return receipts, check addresses, and manage webhooks and the balance. Needs an API key account.",
          },
        ),
      },
      {
        title: "MailmanAPI",
        description:
          "Print and mail real letters, Certified Mail and postcards by USPS in the U.S.: draft, price, send, track, and get the signed return receipt.",
        instructions:
          "With an API key account, use the api tools. Without one, use the mcp tools: send_mail makes a free draft, and the person checks it and pays at its approval_url. Give them that whole link. Nothing is printed, mailed or charged before that. Even an unpaid draft stores the names, addresses and letter contents at MailmanAPI.",
        icons,
      },
    ),
  }),
);
