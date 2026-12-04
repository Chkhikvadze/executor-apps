# Mofi

Balances, cards, transactions, statements, recurring charges and spending from Brazilian banks connected to Mofi through regulated Open Finance (15 tools). Bank access is read-only and no tool moves money. Two tools write only inside Mofi and ask for approval: `mofi_classifications_save` (saves a transaction's category in Mofi) and `mofi_connections_sync` (requests a new sync of an existing bank connection). Every other tool is `readOnlyHint` and runs without approval.

## Interface

Mofi's official remote MCP server, `https://omofi.com.br/api/mcp` ([docs](https://omofi.com.br/docs/mcp), [manifest repo](https://github.com/Omofi/mofi-mcp), MCP Registry `br.com.omofi/mofi`). Mofi offers no public OpenAPI document, so the MCP server is the interface. Tools are listed live from the server.

## Auth

- **OAuth** (`oauth`): discovered from the server's protected-resource metadata (authorization server `https://omofi.com.br`). The server advertises dynamic client registration and Client ID Metadata Documents with S256 PKCE and token endpoint auth method `none`, so Executor connects in one click with no user-owned OAuth app. Scopes from discovery: `mcp:read`, `mcp:sync`.

The user needs a Mofi account with an active plan and at least one bank connected in the Mofi app. Without an active plan the server answers 402.

Health check: `mcpHealth` (initialize and list tools with the account's credentials).

## Known gaps

- Brazilian banks only, through regulated Open Finance in Brazil.
- Bank connections are created in the Mofi app, not through MCP.
- Executor's `mcp-probe` reports `anonymous`, because `initialize` and `tools/list` answer without a token. Tool calls still need OAuth. This package declares OAuth so those calls carry the user's token.

## Icon

The official app icon (the "m." mark) published at `https://omofi.com.br/icon-1024.png`. The site's SVG favicon is the wordmark, so it was not used.
