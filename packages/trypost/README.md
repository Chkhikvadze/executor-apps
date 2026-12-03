# TryPost

Schedule and publish social media posts on X, LinkedIn, Instagram, Facebook, Threads, TikTok, YouTube, Pinterest, Bluesky, Mastodon, Google Business Profile, Discord and Telegram with [TryPost](https://trypost.it): posts and threads, previews, channels and their queues, media, ideas, labels, signatures, repurposing, analytics and webhooks. TryPost's MCP server is mounted under `mcp` for OAuth accounts, and its REST API under `api` for API-key accounts.

**Interface:** TryPost's official remote MCP server at https://app.trypost.it/mcp/trypost ([docs](https://docs.trypost.it)), with tools listed live, and TryPost's official OpenAPI document at https://docs.trypost.it/openapi.json (REST API at https://app.trypost.it/api). MCP tools without `readOnlyHint` ask for approval, and so does every REST mutation.

## Auth

- **OAuth** (`oauth`, first): TryPost's authorization server (`https://app.trypost.it`), discovered from the MCP server's protected-resource metadata. It supports dynamic client registration, S256 PKCE and the token endpoint auth method `none`, so no OAuth app has to be created. Scope: `mcp:use`, from the server's metadata. On the consent screen the user picks the workspace the connection acts on. These tokens only work on the MCP server, so OAuth accounts get the `mcp` tools only. Health check: `mcpHealth`.
- **API key** (`apiKey`): create one in TryPost under Settings > Integrations > API (https://app.trypost.it/settings/workspace/api-keys). Only workspace admins can create and use keys, and each key belongs to one workspace. Sent as `Authorization: Bearer`. The MCP server refuses API keys, so API-key accounts get the `api` tools only. Health check: `GET /api/workspace`.

Each account acts on one workspace; connect one account per workspace.

## Known gaps

- TryPost needs an active subscription: without one, both interfaces answer `402` (the health check included).
- Self-hosted TryPost is not supported; this app targets TryPost Cloud at `app.trypost.it`.
- AI writing features are web only; neither interface calls them.
