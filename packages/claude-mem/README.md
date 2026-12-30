# Claude-Mem

[Claude-Mem](https://github.com/thedotmack/claude-mem) is open-source memory for coding agents. This app searches and reads the notes a person has synced to Claude-Mem's cloud service, cmem.ai, and saves new ones there. It does not reach the local Claude-Mem database.

## Interface

Official remote MCP server (Streamable HTTP), https://cmem.ai/api/mcp, listed in the MCP registry as `ai.cmem/claude-mem` and named in Claude-Mem's own README. Tools are listed live. Every tool without `readOnlyHint` asks for approval.

## Auth

OAuth 2.1, one click. The server's protected-resource metadata names the authorization server `https://cmem.ai`, which supports dynamic client registration and S256 PKCE and takes only public clients, so no OAuth app has to be created. Executor requests `read:memory` and `write:memory`, from the server's challenge, and `offline_access`. It does not request `spend:inference`, which lets an app use the account's paid allowance.

## What goes where

Searches and saved notes are sent to cmem.ai. Its [privacy policy](https://cmem.ai/privacy) says that it stores synced memory and saved notes until the account is deleted, does not sell them or train models on them, and names the services it runs on.

## Known gaps

- Probed without an account only: 401 with valid OAuth metadata. The tool list and its read-only marks are unverified.
- Needs a cmem.ai account with Cloud Sync. On 2026-12-30 it cost $12 a month after 30 free days, or $99 a year without a trial; TeamBrain seats and existing bundled Pro subscriptions include it ([pricing](https://cmem.ai/pricing)). Notes appear only once Claude-Mem has synced them.
- Tools that need `spend:inference`, such as generated answers, are refused by the server.

Requested by AJ Green of Claude-Mem.
