# Equibles

Financial market data from [Equibles](https://equibles.com): stock, ETF, crypto, forex and commodity prices for the markets Equibles covers, financial statements, SEC filings, earnings call transcripts, analyst estimates, institutional 13F holdings, insider and congressional trades, options chains, short interest, debt profiles, dividends, macro series, and account portfolios and watchlists.

## Interface

Official remote MCP server (Streamable HTTP), `https://mcp.equibles.com/mcp` (docs at https://equibles.com/mcp and https://equibles.com/docs/mcp). Tools are listed live from the server (210 on 2026-12-30: 200 marked `readOnlyHint: true`, plus 10 write tools for portfolios, watchlists and feedback that ask for approval).

## Auth

- **OAuth (`oauth`)**, one click (default): the server's protected-resource metadata at `https://mcp.equibles.com/.well-known/oauth-protected-resource/mcp` points to `https://equibles.com/`, which supports dynamic client registration (`https://equibles.com/connect/register`) and S256 PKCE with scopes `mcp` and `offline_access`. No manual OAuth app is needed. The server answers `initialize` and `tools/list` without credentials (which is why `scripts/mcp-probe.ts` reports `anonymous`), and returns HTTP 401 on an invalid bearer token so `mcpHealth` validates credentials.
- **API key (`apiKey`)**: create a key (prefix `eq_`) at https://equibles.com/dashboard/apikeys, sent as `Authorization: Bearer <key>`.

## Known gaps

- Probed without credentials only; sign-in and tool calls were not exercised inside Executor with a connected account.
- Free accounts have daily request limits, and live quotes, options chains and some datasets require a paid plan.
- Equibles also publishes a REST OpenAPI document (`https://api.equibles.com/openapi/v1.json`); it is not wrapped separately here because the MCP server already exposes the platform's tools under both OAuth and API keys.
- Portfolio and watchlist tools write to the signed-in user's Equibles account. The feedback tools, `ReportProblem` and `SuggestToolImprovement`, send Equibles a text the agent writes about a tool call and that call's arguments. All of them ask for approval before running.
