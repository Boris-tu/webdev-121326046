# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-13 | Gemini CLI — Exercise 1 (Gemini 2.5 Flash) | 28,735 (10,293 cache reads) | 125 | — | ~$0.0092 |
| 2026-12-13 | Gemini CLI — Exercise 2 Slice 1 (`gemini-3-flash-preview`, 35 reqs) | 419,352 (284,253 cache reads) | 8,841 | — | ~$0.0711 |
| 2026-12-13 | Gemini CLI — Exercise 2 Slice 1 (`gemini-3.8-flash`, 20 reqs; hit daily free-tier quota) | 26,835 | 40 | — | ~$0.0082 |
| 2026-12-14 | Gemini Web — Exercise 3 Slices 2–5 (rules, AI agenda, MCP, Google OAuth) | — (web UI does not report tokens) | — | — | — |

**List-price source:** Google AI Studio pricing (`https://ai.google.dev/gemini-api/docs/pricing` / `aistudio.google.com/docs/pricing`), calculated at Gemini Flash list rates ($0.30 / 1M uncached input tokens, $0.03 / 1M cached input tokens, $2.50 / 1M output tokens).