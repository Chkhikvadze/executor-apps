# Kling AI

Kling AI (global, kling.ai) video and image generation through Kling's official remote MCP server: text to video, image to video, reference ("omni") video, motion control, text to image and image to image, reusable character and product elements, task status polling and the membership and credit balance. Generation spends the account's Kling credits.

## Interface

Official remote MCP server (Streamable HTTP), https://kling.ai/mcp/plugin, listed in the MCP registry as `io.github.klingai-dev/kling-ai`. Docs: https://kling.ai/app/mcp/guide and https://github.com/klingai-tech/claude-plugin. Tools are listed live from the server. Every tool without `readOnlyHint` asks for approval.

## Auth

OAuth 2.1, one click. The server's protected-resource metadata (`https://kling.ai/.well-known/oauth-protected-resource/mcp/plugin`) names the authorization server `https://kling.ai/auth`. That server supports dynamic client registration and S256 PKCE and takes only public clients (`token_endpoint_auth_methods_supported: none`), so no OAuth app has to be created. Executor requests the resource's `scopes_supported`: `generation.create`, `generation.read` and `account.credit.read`. Credentials go only to `kling.ai`. Health check: an MCP initialize and tool listing.

Kling's separate developer API (access key and secret signed into a JWT) is not offered.

## Known gaps

- Probed without an account only (401 with valid OAuth metadata). The tool list and annotations are unverified.
- Generation tasks run asynchronously: a create tool returns a task, and the agent polls it until the result is ready.
- This is the global service (kling.ai), not the mainland China service (klingai.kuaishou.com).
- The icon is Kling's official logo from https://github.com/klingai-tech/claude-plugin (`assets/kling-logo.png`); Simple Icons has no Kling entry.
