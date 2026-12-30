# Goony

[Goony](https://goonyai.com) schedules tasks around fixed events and deadlines. You can check your week, preview a schedule, add tasks and reminders, move work sessions and undo recent changes.

## Connect a planner

The app uses Goony's official remote MCP server at `https://goonyai.com/mcp`. Choose **Connect**, sign in to Goony and approve access to your planner. Each user connects their own account. Executor discovers the OAuth settings from the server. Goony supports dynamic client registration and client ID metadata documents, so you do not need an API key or your own OAuth app.

The health check initializes the MCP connection and lists the tools. To try a read, ask “What is due this week?” To revoke access, open **Settings → Connect** in Goony and choose **Disconnect** beside the connection.

## Permissions and limits

Goony grants read and write access together. Executor asks for approval unless Goony marks the tool read-only. Even a preview through a tool that can save tasks requires approval. A planner export is a read and can include private notes.

The server lists the tools available to the connected account. Imported calendar events are read-only. A move can fail if the new time overlaps another session or a fixed event.
