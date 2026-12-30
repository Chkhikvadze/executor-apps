import {
  accountRouter,
  boolean,
  decodeJson,
  defineApp,
  defineProvider,
  json,
  number,
  object,
  query,
  record,
  router,
  secrets,
  string,
  type AppCache,
} from "apps";
import { shown, withoutKey } from "./account.ts";
import { archivePath, archiveQuery, ranges } from "./archive.ts";
import { cached, CatalogUnavailable, describeEngine, engineId, listEngines, queryParameter, readEngine, readResource, type Read } from "./catalog.ts";
import { base, client, type Fetch } from "./client.ts";
import { engines, queryKey, searchParameters, tableEntry, withoutMetadata, type SearchInput } from "./engines.ts";
import { icons } from "./icon.ts";
import { locationsQuery } from "./locations.ts";

const serpapi = defineProvider({
  name: "SerpApi",
  hosts: ["serpapi.com"],
  auth: {
    apiKey: secrets({
      label: "API key",
      guide: `
        Copy your private API key from [serpapi.com/manage-api-key](https://serpapi.com/manage-api-key).

        Searches made with this key use the account's plan credits. Until a new account has confirmed its email address and phone number, SerpApi answers searches with an error that says which step is missing.
      `,
      fields: object({ token: string({ minLength: 1, title: "API key", description: "Your private API key." }) }),
    }),
  },
  // The Account API is free and answers for any key that works, whatever the plan has left.
  async health({ account, fetch, signal }) {
    const response = await fetch(`${base}/account.json?api_key=${encodeURIComponent(account.fields.token)}`, { signal });
    const { account_id, account_email } = await decodeJson(response, object({ account_id: json().optional(), account_email: json().optional() }));
    const externalId = shown(account_id);
    const email = shown(account_email);
    return { accountInfo: { ...(externalId === undefined ? {} : { externalId }), ...(email === undefined ? {} : { email }) } };
  },
});

const given = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

const orAdvise = async <T>(read: Promise<T>, advice: string): Promise<T> => {
  try {
    return await read;
  } catch (error) {
    if (error instanceof CatalogUnavailable) throw new Error(`${error.message} ${advice}`);
    throw error;
  }
};
const searchStillWorks = "Searches do not need the catalog: run any engine through search, with its own parameters in params.";

const kept = object({ at: number(), document: record(json()) });

// The catalog is public and the same for every account, so it is kept in the cache all accounts share.
const catalog = (cache: AppCache, fetcher: Fetch, signal: AbortSignal | undefined) =>
  cached(
    {
      get: (uri) => cache.read(["catalog", uri], kept),
      set: async (uri, value) => cache.write([{ key: ["catalog", uri], value: kept.parse(value) }], "1 day"),
    },
    (uri) => readResource(fetcher, signal, uri),
  );

function build(call: ReturnType<typeof client>, read: Read) {
  const search = async (input: SearchInput) => call("/search.json", await searchParameters(input, (engine) => queryParameter(read, engine)));
  const engineTools = Object.fromEntries(
    engines.map(([engine, name, key, description]) => {
      const about = `${description} Engine: ${engine}. One credit, free when cached.`;
      const params = record(json()).optional();
      // Executor drops undeclared inputs. Keep query visible so params-only engines can reject it before a search.
      const help = key === null ? "Leave query out. This engine takes params only." : `Sent to the engine as ${key}. Wins over ${key} in params.`;
      return [
        name,
        query(
          { description: about, input: object({ query: string({ description: help }).optional(), params }) },
          async (_ctx, input) => search({ ...input, engine }),
        ),
      ];
    }),
  );

  return router({
    search: query(
      {
        description:
          "Web search: search Google or any other SerpApi engine by its id. engine defaults to google_light, a fast Google web search. Other parameters go in params; engines.describe lists them. One credit, free when cached; the extract engine's crawl mode costs one per page.",
        input: object({
          engine: string({ minLength: 1, description: "An engine id, such as google, bing or youtube. Engines newer than this app's own tools work too. Defaults to google_light." }).optional(),
          query: string({
            description: "What to search for. Sent under the engine's main query parameter (q for many engines), which engines.describe names. Wins over that parameter in params.",
          }).optional(),
          params: record(json()).optional(),
          compact: boolean({
            description:
              'Leave search_metadata, search_parameters, search_information, pagination and serpapi_pagination out of a JSON result. To keep only some parts, name them in json_restrictor in params, such as organic_results[0:5].{title,link,snippet},error; output "md" in params returns Markdown instead.',
          }).optional(),
        }),
      },
      async (_ctx, { compact, ...input }) => {
        const result = await search(input);
        return compact === true ? withoutMetadata(result) : result;
      },
    ),
    extract: query(
      {
        description:
          "Read a web page as Markdown, with its title, meta tags, links, images and structured data as JSON. mode map lists a site's URLs instead; mode crawl follows links on the same site and reads each page. Scrape and map cost one credit. A crawl costs one credit per page it reads, up to max_pages (10 unless set, at most 100); search_metadata.credits_consumed shows the cost. Cached results are free. Other options go in params: max_pages, max_depth, include_subdomains, include_sitemap, include_tags, exclude_tags, include_markdown, prefetch_delay, timeout. Engine: extract.",
        input: object({
          url: string({ minLength: 1, description: "The page's absolute http or https URL." }),
          mode: string({ description: "scrape (the default) reads one page, map lists the site's URLs, crawl follows links and reads each page." }).optional(),
          output: string({ description: "json (the default), or md for the Markdown alone." }).optional(),
          params: record(json()).optional(),
        }),
      },
      async (_ctx, { url, mode, output, params }) => call("/search.json", { ...(params ?? {}), ...given({ url, mode, output }), engine: "extract" }),
    ),
    engines: router(
      {
        list: query(
          {
            description:
              "List the ids of SerpApi's engines, optionally only those containing some text such as maps or amazon. Read from SerpApi's engine catalog, which is rebuilt weekly, so an engine released in the last week can be missing. Free: no search is run.",
            input: object({ contains: string({ description: "Only ids containing this text, such as maps." }).optional() }),
          },
          async (_ctx, { contains }) => orAdvise(listEngines(read, contains), searchStillWorks),
        ),
        describe: query(
          {
            description:
              "One engine's parameters: their names, which are required, what each means and the values it accepts. Use it to fill in params for search or for an engine's own tool. Long lists of values are cut to 20; name one parameter to get all of its values. Free: no search is run.",
            input: object({
              engine: string({ minLength: 1, description: "An engine id, such as google_maps." }),
              parameter: string({ minLength: 1, description: "Only this parameter, with every value it accepts." }).optional(),
            }),
          },
          async (_ctx, input) => {
            const { parameter } = input;
            const engine = engineId(input.engine);
            const document = await orAdvise(readEngine(read, engine), searchStillWorks);
            if (document !== undefined) return describeEngine(engine, document, parameter, queryKey(engine));
            return {
              engine,
              listed: false,
              ...tableEntry(engine),
              note: `"${engine}" is not in SerpApi's engine catalog. The catalog is rebuilt weekly, so an engine released in the last week is not listed yet; engines.list shows the ids it has. An engine that is not listed can still be run through search, with its own parameters in params.`,
            };
          },
        ),
      },
      { title: "Engines", description: "SerpApi's engine catalog: which engines exist and the parameters each one takes." },
    ),
    ...engineTools,
    account: query(
      {
        description: "Plan, searches used this month, searches left, hourly rate limit and account status. The API key itself is left out. Free.",
        input: object({}),
      },
      async () => withoutKey(await call("/account.json")),
    ),
    locations: query(
      {
        description:
          "Look up the places SerpApi accepts in the location parameter of Google and other engines. Returns up to 10 places whose name has every word of q; pass a result's canonical_name as location. Free.",
        input: object({
          q: string({ minLength: 1, description: "Whole words of a place name, such as Austin or Austin Texas." }),
          limit: number({ description: "How many places to return, from 1 to 10. Defaults to 10." }).optional(),
        }),
      },
      async (_ctx, input) => call("/locations.json", locationsQuery(input)),
    ),
    searchArchive: router(
      {
        get: query(
          {
            description:
              "Fetch a search this account ran before, by its ID (search_metadata.id in any result). Also collects a search submitted with async: true once it has finished. SerpApi keeps searches for up to 31 days. Free.",
            input: object({
              searchId: string({ minLength: 1, description: "The search's ID, from search_metadata.id." }),
              output: string({ description: "json (the default), or md for Markdown text." }).optional(),
            }),
          },
          async (_ctx, { searchId, output }) => call(archivePath(searchId), { output }),
        ),
        list: query(
          {
            description:
              "List the IDs of searches run by this account and its team, newest first, 100 per page. Covers the last 7 days unless range, or start and end, say otherwise. Returns IDs only; fetch a search with searchArchive.get. Filters are inputs of their own; it takes no params. Free.",
            input: object({
              engine: string({ minLength: 1, description: "Only searches on this engine, such as google." }).optional(),
              range: string({ description: `A named span, in UTC: ${ranges.join(", ")}. Defaults to last_7_days.` }).optional(),
              start: string({ description: "First day to include, as YYYY-MM-DD in UTC. Give end too." }).optional(),
              end: string({ description: "Last day to include, as YYYY-MM-DD in UTC. Give start too." }).optional(),
              teamMember: string({ minLength: 1, description: "Only searches by the team member with this email address." }).optional(),
              page: number({ description: "Which page of 100 IDs, starting at 0." }).optional(),
              // The old input. An undeclared input is dropped without an error, so it is declared, and archiveQuery refuses it.
              params: json().optional(),
            }),
          },
          async (_ctx, filters) => call("/searches.json", archiveQuery(filters)),
        ),
      },
      { title: "Search archive", description: "Past searches stored by SerpApi." },
    ),
  });
}

export default defineApp(
  { user: { accounts: { serpapi: serpapi.many() } }, icons },
  async ({ user, fetch, signal, cache }) => ({
    tools: router(
      await accountRouter(user?.accounts.serpapi ?? [], (account) => build(client(account.fields.token, fetch, signal), catalog(cache, fetch, signal)), { signal }),
      {
        title: "SerpApi",
        // Tool search counts this text for every tool, so engine names and "search" stay out of it.
        description: "Real-time structured data from SerpApi, one tool per engine.",
        instructions:
          "For a web search use search or googleLight; google returns the whole results page, often more than 80,000 characters. To get less from any engine, name the parts you want in json_restrictor in params, such as organic_results[0:5].{title,link,snippet},error, or call the tool from a program and return only what you need. Keep error among those parts: without it, a search that fails or finds nothing comes back empty. Setting output to md in params returns Markdown instead, roughly half the size. Markdown leaves out tokens such as next_page_token, so use JSON when a result feeds another tool.",
        icons,
      },
    ),
  }),
);
