# Torta Studios

Search and read Torta Studios' essays, pages, field guides and Proofing Room newsletter issues, request a field guide, subscribe to the Proofing Room, find the link to book a call, and see where Torta Studios stands on hiring: `search_content`, `read_content`, `get_field_guide`, `subscribe_to_proofing_room`, `book_a_call` and `careers`.

Interface: Torta Studios' official remote MCP server at `https://tortastudios.com/mcp` (Streamable HTTP). The tool list is read live from the server. Tools not marked read-only require approval. `get_field_guide` and `subscribe_to_proofing_room` act for a person, with the name and email address they give, and the server sends a confirmation email.

Auth: none. `scripts/mcp-probe.ts` reports the server as anonymous, so the package declares no account.

Icon: Torta Studios' own mark, the SVG logo at tortastudios.com.
