import {
  ProviderError,
  accountRouter,
  decodeJson,
  defineApp,
  defineProvider,
  object,
  router,
  secrets,
  string,
  withApprovals,
} from "apps";
import { always } from "apps/operations/approval";
import { liveOpenapiRouter } from "apps/openapi";
import { icons } from "./icon.js";
import { logsRouter } from "./logs.js";
import { options } from "./openapi.js";

const User = object({ id: string(), username: string(), email: string() });

const vercel = defineProvider({
  name: "Vercel",
  hosts: ["api.vercel.com"],
  auth: {
    apiKey: secrets({
      label: "Access token",
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  async health({ account, fetch, signal }) {
    const response = await fetch("https://api.vercel.com/v2/user", {
      signal,
      headers: { Authorization: `Bearer ${account.fields.token}` },
    });
    // Vercel answers an unknown or revoked token with 403 and `invalidToken: true`.
    if (response.status === 403 && (await response.clone().json()).error?.invalidToken === true)
      throw new ProviderError({ reason: "unauthorized", status: 403 });
    const { user } = await decodeJson(response, object({ user: User }));
    return {
      accountInfo: {
        externalId: user.id,
        username: user.username,
        email: user.email,
      },
    };
  },
});

export default defineApp(
  { user: { accounts: { vercel: vercel.many() } }, icons },
  async ({ user, cache, fetch, signal }) => ({
    tools: router(
      {
        logs: router(
          await accountRouter(user?.accounts.vercel ?? [], (account) => logsRouter(account.fields.token, fetch, signal), {
            signal,
          }),
          { title: "Vercel logs", description: "Search past runtime logs and CDN request records of a project." },
        ),
        api: router(
          await accountRouter(
            user?.accounts.vercel ?? [],
            (account) =>
              withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool) =>
                tool.kind === "mutation" ? always() : undefined,
              ),
            { signal },
          ),
          {
            title: "Vercel API",
            description: "Projects, deployments, domains, environment variables, teams and the rest of the Vercel REST API.",
          },
        ),
      },
      {
        title: "Vercel",
        description:
          "Search past runtime logs and CDN requests (logs), plus projects, deployments, domains, environment variables, teams and the rest of the Vercel API (api).",
        instructions:
          "For past runtime logs use logs.search, not api.logs.getRuntimeLogs (a live stream that never ends). " +
          "Most api endpoints act on the token's personal scope unless you pass teamId (or slug). List teams first when the user names a team.",
        icons,
      },
    ),
  }),
);
