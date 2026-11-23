# bet365 Siri Shortcuts (`iOS / macOS 27.3`)

Four Apple-signed `.shortcut` packages (`shortcuts sign --mode anyone`) ready for one-tap install on iPhone, iPad, and Mac via `https://bet365-mcp.vercel.app/siri` or directly from `/api/siri/shortcuts/<slug>`.

| Shortcut | Voice phrase | Route | What it does |
|---|---|---|---|
| `Show me the odds.shortcut` | *"Hey Siri, show me the odds"* | `/api/siri/shortcuts/show-me-the-odds` | Recommended everyday shortcut. Prompts for match/team/player/sport (or accepts Shortcut Input), calls `POST /api/siri/odds`, speaks live odds non-blocking, and opens a retina Quick Look bet365 PNG card (`/api/siri/card.png`). Zero Apple Intelligence Cloud quota. |
| `Ask bet365 (Apple Intelligence).shortcut` | *"Hey Siri, ask bet365"* | `/api/siri/shortcuts/ask-bet365-ai` | Runs iOS 27's on-device `Use Model` (`is.workflow.actions.askllm`, `WFAllowWebSearch: false`) to normalize natural spoken questions (including stake return previews) before calling `POST /api/siri/odds`, with deterministic server fallback. |
| `bet365 Live Scores.shortcut` | *"Hey Siri, bet365 live scores"* | `/api/siri/shortcuts/live-scores` | Zero-prompt instant lookup (great for Action Button / Control Center) of live in-play scores and headline lines, falling back to soonest upcoming matches when nothing is in play. |
| `bet365 Interactive Odds.shortcut` | *"Hey Siri, bet365 interactive odds"* | `/api/siri/shortcuts/interactive-odds` | Speaks headline odds and opens the interactive mobile bet365 sheet (`/siri/card`) inside `SFSafariViewController` with live US/UK/Decimal toggles and tap-to-price stake return calculator. |

## Rebuild & re-sign (macOS)

```bash
npm run shortcuts
npm run shortcuts -- --origin https://bet365-mcp.vercel.app
npm run shortcuts -- --check
```

Each shortcut also has a deterministic `*.spec.json` source committed alongside the Apple-signed `.shortcut` binary so diffs stay reviewable in Git.
