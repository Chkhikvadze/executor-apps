# Brave Search

Brave's independent search index through the Brave Search API: web search (with optional local and rich results), news, image and video search, local places and point-of-interest descriptions, LLM Context (token-budgeted page extracts per result, for grounding), Answers (cited answers through an OpenAI-compatible chat completions endpoint), autosuggest and spell check. An admin key adds the read-only Admin API: usage by key, endpoint and plan, and the list of API and admin keys. 20 tools, all read-only, so none ask for approval; searches spend the account's Brave credits.

## Interface

OpenAPI, Brave's official OpenAPI 3.1 document at https://api-dashboard.search.brave.com/openapi.json (linked from https://api-dashboard.search.brave.com/llms.txt). Search operations are served from `https://api.search.brave.com/res`, the Admin API from `https://api.search.brave.com/admin/v1`. The POST forms of web, news, video and LLM Context search and Answers only read, so `openapi.ts` marks them as queries. Brave also publishes an MCP server (`@brave/brave-search-mcp-server`), but it is self-hosted and its HTTP transport has no authentication, so it is not used.

## Auth

- **API key** (`apiKey`): create one in the [dashboard](https://api-dashboard.search.brave.com/app/keys) after activating a plan (every plan includes free monthly credits; a card is required). Sent in the `X-Subscription-Token` header. It works for every search tool.
- **Admin key** (`adminKey`): for the Admin API only; it cannot search. Create one under [Admin keys](https://api-dashboard.search.brave.com/app/admin-keys) (they start with `bsk_admin_`). Sent as `Authorization: Bearer`. Health check: `GET /admin/v1/me`.

Health check for an API key: there is no account endpoint for search keys, and every search spends credits. The check sends `GET /res/v1/web/search` without a query: Brave validates the key first and answers 422 `SUBSCRIPTION_TOKEN_INVALID` for a bad key (checked with a made-up key), and otherwise rejects the missing query without running a search. Only a key rejection (or 401/403) fails the check; the response for a valid key was not observed.

## Known gaps

- Not exercised with a real key; only made-up keys were sent.
- Rich results (`web.searchRichCallback`) need the callback key a web search returns when rich data is available.
- Pay-per-request agent payments (x402) are not supported; a key is required.
- The icon is Brave's lion from Simple Icons (`brave`), which Brave Search uses as its mark.
