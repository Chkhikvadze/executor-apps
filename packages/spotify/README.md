# Spotify

Search the Spotify catalog (tracks, albums, artists, shows, episodes, audiobooks), read and edit playlists, manage the saved library and followed artists, read listening history and top items, and control playback on Spotify Connect devices. 55 tools, 18 of them mutations (each requires approval).

**Interface:** OpenAPI. Spotify's Personal tier document, https://developer.spotify.com/reference/web-api/open-api-schema-personal.yaml, served against `https://api.spotify.com/v1`.

**Auth:** OAuth 2.0 authorization code only. Spotify issues no personal access tokens, and its client-credentials flow cannot reach user data, so no API key method is offered.
Create an app at https://developer.spotify.com/dashboard, copy its Client ID and Client Secret into the connect page, and add Executor's callback URL shown there as a Redirect URI on the app (Spotify matches it exactly). Scopes requested cover the generated tools (playlists, library, follow, top items, recently played, playback read and control, image upload); `streaming` and `app-remote-control` are left out because they are for in-app SDK players.

**Known gaps:**
- Spotify apps in development mode only serve users added under "User Management" in the dashboard, and playback control requires a Premium account.
- The catalog uses the Personal tier for development mode apps. Operations exclusive to other access tiers are unavailable.
- Spotify also runs a pilot MCP server (`https://mcp-gateway-external-pilot.spotify.net/mcp`). It was not probed or assessed; the official Web API OpenAPI document was chosen as the interface.
