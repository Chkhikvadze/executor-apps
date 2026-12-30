# Mint

Mint (mint.gg) finds and makes 3D assets. Through Mint's official remote MCP server an agent can search more than 9,000 free CC0 3D models, make 3D models, explorable worlds, PBR materials and asset packs from text or images, revise, optimize or animate them, follow running jobs and download the files. Searching the free models and reading the account cost nothing. Generation spends the account's Mint Credits, which are paid.

## Interface

Official remote MCP server (Streamable HTTP), https://mcp.mint.gg/mcp, listed in the MCP registry as `gg.mint.mcp/mcp`. Docs: https://docs.mint.gg/integrations/mcp. Tools are listed live from the server (61 on 2026-12-29). Every tool without `readOnlyHint` asks for approval, and that includes every tool that can spend Credits.

## Auth

OAuth 2.1, one click. The server's protected-resource metadata names the authorization server `https://mcp.mint.gg`, which supports dynamic client registration and S256 PKCE and takes only public clients (`token_endpoint_auth_methods_supported: none`), so no OAuth app has to be created. The server answers `initialize` and `tools/list` without a sign-in, which is why `scripts/mcp-probe.ts` reports `anonymous`; tools that need an account answer 401 with the same OAuth metadata. Executor requests the resource's `scopes_supported`: `mint:read`, `mint:projects:write`, `mint:generate:start`, `mint:generate:approve` and `offline_access`.

## Known gaps

- Probed without an account only. No tool has been run with a connected account inside Executor yet.
- Mint's server also searches the free models without a sign-in. This app needs a connected Mint account for every tool.
- Generation runs asynchronously: a start tool returns an operation, and the agent polls it until the result is ready. A new account has no Credits.
- Mint's REST API (https://api.mint.gg/openapi.json) uses its own API keys and is not wrapped here.
- Some tools open a model in an MCP Apps viewer. In clients without that support they still return links.
