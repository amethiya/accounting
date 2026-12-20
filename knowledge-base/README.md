# BooksERP knowledge base (Obsidian vault)

Open this folder as a vault: **Obsidian → Open folder as vault → select `knowledge-base/`**.

Start at **`00 - BooksERP Feature Map.md`**, then switch to **Graph View** (left ribbon) to see every feature and its dependencies as a graph — nodes in `modules/` are backend features, nodes in `frontend/` are frontend concepts, and the map note is highlighted separately. Click a node to open that feature's note.

Each feature note follows the same shape: Purpose, Depends on, Used by, key tables, permission key, and current status. **Keep it current** — when a ticket changes which modules call into which, update the two or three notes it touches. A stale graph is worse than no graph.

This vault is not a replacement for `HANDOFF.md`, `PROGRESS.md`, or `docs/tickets/` — it answers "what connects to what and why," those answer "how do we build it" and "what's the current state."
