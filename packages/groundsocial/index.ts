import {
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
import { options } from "./openapi.js";

const groundsocial = defineProvider({
  name: "Groundsocial",
  hosts: ["api.groundsocial.dev"],
  auth: {
    apiKey: secrets({
      label: "API key",
      guide: "Create a key at [groundsocial.dev/app](https://groundsocial.dev/app/sign-in?new=1) (100 free credits, no card).",
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  async health({ account, fetch, signal }) {
    const response = await fetch("https://api.groundsocial.dev/v1/account", {
      signal,
      headers: { authorization: `Bearer ${account.fields.token}` },
    });
    await decodeJson(response, object({}));
  },
});

export default defineApp(
  { user: { accounts: { groundsocial: groundsocial.many() } }, icons },
  async ({ user, cache, fetch, signal }) => ({
    tools: router(
      await accountRouter(
        user?.accounts.groundsocial ?? [],
        (account) =>
          withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool) =>
            tool.kind === "mutation" ? always() : undefined,
          ),
        { signal },
      ),
      {
        title: "Groundsocial",
        description:
          "Read public social and web data: posts, comments, profiles and search across Reddit, X, TikTok, Instagram, YouTube, LinkedIn, Threads, Bluesky, Hacker News and 70+ more platforms.",
        icons,
      },
    ),
  }),
);
