# Desearch

Search the web and social platforms, extract pages, and get cited answers through [Desearch's official remote MCP server](https://www.desearch.ai/docs/guide/sdk/mcp) at `https://mcp.desearch.ai/mcp`. It uses Streamable HTTP. Executor requests approval for tools unless the server explicitly marks them read-only.

## Auth

Create an API key in the [Desearch Console](https://console.desearch.ai/api-keys), then paste the key into the **API key** sign-in form in Executor. Executor uses Bearer authentication for MCP requests to `mcp.desearch.ai` and checks the key through the free balance endpoint at `api.desearch.ai` when MCP discovery is anonymous.

## Known gaps

- Desearch restricts OAuth redirect URIs to an allowlist. Use an API key to connect this catalog app.
- This app exposes the MCP tool surface. See the [Desearch API docs](https://www.desearch.ai/docs) for REST endpoints.

## Icon

The Desearch mark from the [official MCP repository](https://github.com/Desearch-ai/mcp-desearch/blob/1e127ac16fad5ba2ded3e299fd0c83bd71cf96e2/public/icon-512.png).
