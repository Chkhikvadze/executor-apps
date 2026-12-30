import {
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  json,
  oauth2,
  router,
  withApprovals,
} from "apps";
import { always } from "apps/operations/approval";
import { liveOpenapiRouter } from "apps/openapi";
import { icons } from "./icon.js";
import { options } from "./openapi.js";

const pipedream = defineProvider({
  name: "Pipedream",
  hosts: ["api.pipedream.com"],
  auth: {
    oauth: oauth2({
      grant: "client_credentials",
      tokenUrl: "https://api.pipedream.com/v1/oauth/token",
      tokenEndpointAuthMethod: "client_secret_post",
      tokenRequestFormat: "json",
      // Without a scope the token gets every scope the client has.
      scopes: [],
      clientGuide: `
        In Pipedream's [API settings](https://connect.pipedream.com/settings/api), click **New API client**,
        choose **Client secret** under **Authentication**, and select the scopes your tools need.
        For an existing client, **Rotate secret** gives you a new secret.
      `,
    }),
  },
  async health({ account, fetch, signal }) {
    const response = await fetch("https://api.pipedream.com/v1/connect/projects", {
      signal,
      headers: { Authorization: `Bearer ${account.fields.access_token}`, Accept: "application/json" },
    });
    // A client without connect:projects:read still works for its own scopes. Pipedream then answers 403 and names the scope.
    const missingScope = response.status === 403 && /insufficient_scope|connect:projects:read/i.test(await response.clone().text());
    if (!missingScope) await decodeJson(response, json());
    return { accountInfo: { externalId: "pipedream", displayName: "Pipedream workspace" } };
  },
});

export default defineApp(
  { user: { accounts: { pipedream: pipedream.many() } }, icons },
  async ({ user, cache, fetch, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.pipedream ?? [],
        (account) =>
          withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool) =>
            tool.kind === "mutation" ? always() : undefined,
          ),
        { signal },
      ),
      {
        title: "Pipedream",
        description:
          "Pipedream Connect and REST API: projects, external users, connected accounts, apps, actions, triggers, deployed triggers, custom OAuth clients and the Connect proxy.",
        icons,
        instructions:
          "Most tools take a project_id and an x-pd-environment value (development or production). Find the project id with the projects tools.",
      },
    ),
  }),
);
