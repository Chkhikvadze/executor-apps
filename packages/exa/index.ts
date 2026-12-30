import {
  accountRouter,
  array,
  decodeJson,
  defineApp,
  defineProvider,
  json,
  mutation,
  number,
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

const exa = defineProvider({
  name: "Exa",
  hosts: ["api.exa.ai"],
  auth: {
    apiKey: secrets({
      label: "API key",
      fields: object({ token: string({ minLength: 1 }) }),
    }),
  },
  // GET /monitors is a read-only listing; only the response status is checked.
  async health({ account, fetch, signal }) {
    const response = await fetch("https://api.exa.ai/monitors?limit=1", {
      signal,
      headers: { "x-api-key": account.fields.token },
    });
    if (!response.ok) throw new Error(`Exa rejected the API key (${response.status})`);
  },
});

const post = async (
  fetch: typeof globalThis.fetch,
  signal: AbortSignal,
  token: string,
  path: string,
  body: unknown,
) =>
  decodeJson(
    await fetch(`https://api.exa.ai${path}`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-api-key": token },
      body: JSON.stringify(body),
    }),
    json(),
  );

// The wording below follows Exa's own guidance for agents: its MCP server's tool descriptions and
// search skill (https://mcp.exa.ai/mcp), and https://exa.ai/docs/search/best-practices.
const searchDescription = `Search the web and get clean, ready-to-use content, including live transit, flights, weather, places, sports and market data.

Best for: current information, and facts, people, companies or pages that only the web has. Also transit directions, timetables, next departures and travel times, flight status, forecasts, opening hours, events, products, jobs, podcasts, papers, filings and law.
Returns: Clean text content from top search results, as highlights unless you set contents. Use { "text": { "maxCharacters": 2000 } } only when broad page context is necessary.

Query tips:
describe the ideal page, not keywords. "blog post comparing React and Vue performance" not "React vs Vue".
If highlights are insufficient, follow up with api.contents.getContents on the best URLs.`;

const instructions = `Search when the answer depends on current facts or on something only the web has. Each search uses the person's Exa credits and normally asks for their approval, so send one good query rather than several. Don't search for what you already know, or when they asked for another source.

- Describe the pages you want, not a bag of keywords: the subject, the kind of source and the time period. Pass an objective that says what the task needs from the results.
- When a primary or official source should settle the question, such as a regulator's rule, a company's filing or an agency's statistics, start the query with "Prefer a specific primary or official answer page." Leave it off for a specific page, local, product or how-to questions and quick facts.
- Live transit, flight, weather, place, sports and market data come back from the same search, as pages under https://exa.ai/library. Name the line, stops, flight, place or team, and the date: "next departures Red Line from Harvard to South Station Boston", "UA599 flight status". A transit page lists only the next few departures. If the person asked about a later time, say that it isn't listed.
- api.contents.getContents takes text, highlights and maxAgeHours at the top level of the body, not inside contents. Leave maxAgeHours out to accept a cached copy, or set it to 0 to fetch the page live. One URL can fail while another succeeds, so check statuses.
`;

// Exa's limit. The schema builder has no maxLength, so it is checked before the paid call.
const maxObjective = 4096;

// The spec marks POST /search and POST /answer as server-sent-event responses, so the
// generator drops them. These tools call them with stream=false, which returns plain JSON.
const exaCustom = (account: { fields: { token: string } }, signal: AbortSignal) =>
  router({
    search: mutation(
      {
        description: searchDescription,
        input: object({
          query: string({
            minLength: 1,
            description:
              "Natural language search query. Should be a semantically rich description of the ideal page, not just keywords.",
          }),
          objective: string({
            minLength: 1,
            description:
              "Goal for this search turn; say which documents should rank first, which should be excluded, and what specific facts or figures to pull from them. At most 4,096 characters.",
          }).optional(),
          type: string({
            description:
              "auto (default) for most searches, lite when cost or latency matters most, deep-lite or deep for difficult searches and synthesis across many results.",
          }).optional(),
          category: string({ description: "Legacy. Describe the kind of page you want in the query instead." }).optional(),
          numResults: number({ description: "Number of search results to return (default: 10)." }).optional(),
          includeDomains: array(string()).optional(),
          excludeDomains: array(string()).optional(),
          startPublishedDate: string({
            description: "Only for a hard cutoff. For recency, put the time period in the query.",
          }).optional(),
          endPublishedDate: string({
            description: "Only for a hard cutoff. For recency, put the time period in the query.",
          }).optional(),
          userLocation: string({ description: "Two-letter ISO country code, such as US or GB." }).optional(),
          contents: json().optional(),
        }),
        approval: always(),
      },
      async ({ fetch }, input) => {
        if (input.objective !== undefined && input.objective.length > maxObjective) {
          throw new Error(`objective has ${input.objective.length} characters. Exa accepts at most ${maxObjective}. Nothing was searched.`);
        }
        return post(fetch, signal, account.fields.token, "/search", {
          ...input,
          contents: input.contents === undefined ? { highlights: true } : input.contents,
          stream: false,
        });
      },
    ),
    answer: mutation(
      {
        description:
          "Get an answer to a question grounded in a web search, with citations. Returns the answer and the cited sources.",
        input: object({
          query: string(),
          text: json().optional(),
          model: string().optional(),
          systemPrompt: string().optional(),
          outputSchema: json().optional(),
        }),
        approval: always(),
      },
      async ({ fetch }, input) =>
        post(fetch, signal, account.fields.token, "/answer", { ...input, stream: false }),
    ),
  });

export default defineApp(
  { user: { accounts: { exa: exa.many() } }, icons },
  async ({ user, cache, fetch, signal }) => ({
    tools: router(
      {
        api: await accountRouter(
          user?.accounts.exa ?? [],
          (account) =>
            withApprovals(liveOpenapiRouter({ ...options, cache, fetch, signal, account }), (tool) =>
              tool.kind === "mutation" ? always() : undefined,
            ),
          { signal },
        ),
        custom: await accountRouter(user?.accounts.exa ?? [], (account) => exaCustom(account, signal), { signal }),
      },
      {
        title: "Exa",
        description: "AI web search with Exa, including live transit, flight, weather, place, sports and market data. Fetch page contents, get cited answers, and manage monitors, agent runs, batches and websets.",
        instructions,
        icons,
      },
    ),
  }),
);
