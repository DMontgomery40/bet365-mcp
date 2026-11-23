# Apple Siri, Apple Intelligence & Shortcuts (`iOS / macOS 27.3`)

*Checked 23 November 2026 on macOS 27.2 (`BuildVersion 26B123`) and iOS 27.2 Simulator (`iPhone 18 Pro`), targeting iOS / macOS 27.3.*

## 1. Executive Summary

- **Does iOS / macOS 27.3 support consumer MCP servers directly inside Siri?** **No.** Apple's developer toolchain adopted MCP (`xcrun mcpbridge` in Xcode 27), but consumer Siri and Apple Intelligence do **not** connect directly to third-party remote MCP servers. Apple's first-party protocol for exposing app data and rich UI cards to Siri, Spotlight, and Apple Intelligence is **App Intents** (`AppShortcutsProvider` + `ShowsSnippetView`).
- **What about Siri Extensions?** iOS 27 supports Siri Extensions (with ChatGPT integrated natively); third-party assistants such as Claude or Gemini do not expose arbitrary custom MCP connectors directly through consumer Siri voice triggers.
- **How do we ship *"Hey Siri, show me the odds on ..."* today without waiting for bet365's native iOS app release?** **Apple-signed Siri Shortcuts (`.shortcut`)** backed by our existing `bet365-mcp` server (`https://bet365-mcp.vercel.app`):
  1. `POST /api/siri/odds` — natural-language voice resolver reusing the exact same `getProviders()`, fuzzy team/player matching, exact integer payout math, and jurisdiction `priceAccess()` compliance gates as the MCP tools.
  2. `GET /api/siri/card.png` — 860px-wide retina bet365 PNG card (`next/og`) rendered natively inside Siri Shortcuts **Quick Look** (`is.workflow.actions.previewdocument`) with zero Safari chrome, paired with non-blocking `Speak Text` (`WFSpeakTextWait: false`).
  3. `GET /siri/card` — interactive mobile-first bet365 odds & read-only stake-return sheet displayed inside **Show Webpage** (`SFSafariViewController`).
  4. `GET /api/siri/shortcuts/[slug]` — four Apple-signed `.shortcut` binaries built programmatically and signed via `/usr/bin/shortcuts sign --mode anyone` on macOS.

## 2. iOS / macOS 27.3 Capabilities & Constraints Verified

### A. Apple Intelligence `Use Model` (`is.workflow.actions.askllm`) & iOS 27.3 Cloud Quotas
- Shortcuts exposes the **Use Model** action (`is.workflow.actions.askllm`) with `WFLLMModel: "Apple Intelligence"`, `WFLLMPrompt`, `WFGenerativeResultType: "Text"`, `WFAllowWebSearch`, and `FollowUp`.
- **iOS 27.3 quota caveat:** Apple Foundation Models Cloud / Cloud Pro calls count against daily per-user server quotas (expanded on iCloud+ 200GB+ tiers). On-device execution and direct server calls consume **zero** Cloud AI quota.
- **Our architecture:**
  - `Show me the odds.shortcut` (default recommended) runs **zero** `askllm` calls — it sends the spoken query directly to `POST /api/siri/odds`, where `parseSiriQuery()` strips conversational Siri phrasing, extracts teams, leagues, market filters, and optional read-only stake previews in milliseconds.
  - `Ask bet365 (Apple Intelligence).shortcut` pairs on-device `is.workflow.actions.askllm` (`WFAllowWebSearch: false`) with dual submission (`{ query, ai }`). Even if the on-device model wraps JSON in markdown fences, returns prose, or is unavailable on an older device, the server falls back cleanly to `query`.

### B. Visual Rendering inside Siri Shortcuts
| Shortcuts Action | Identifier | Behavior in iOS / macOS 27.3 | How we use it |
|---|---|---|---|
| **Show Result** | `is.workflow.actions.showresult` | Inline Siri text dialog; prints raw HTML literally (does **not** render HTML). | Avoided for rich cards; plain `output` text returned at end of shortcut. |
| **Quick Look** | `is.workflow.actions.previewdocument` | Native full-width retina modal for `image/png` with zero browser chrome, pinch-zoom, and share sheet. | Primary visual surface for `Show me the odds`, `Ask bet365 (Apple Intelligence)`, and `bet365 Live Scores`, fed by `GET /api/siri/card.png`. |
| **Speak Text** | `is.workflow.actions.speaktext` | With `WFSpeakTextWait: false`, starts reading spoken odds immediately while Quick Look renders the PNG card. | Paired directly before Quick Look and Show Webpage. |
| **Show Webpage** | `is.workflow.actions.showwebpage` | Launches an in-app `SFSafariViewController` sheet directly over Siri/Shortcuts. | Powers `bet365 Interactive Odds` (`/siri/card`) with live US/UK/Decimal toggles and tap-to-price stake preview. |

### C. Distribution & Apple Signing
- Unsigned `.shortcut` plists are rejected by iOS and macOS.
- macOS ships `/usr/bin/shortcuts sign --mode anyone --input <unsigned.shortcut> --output <signed.shortcut>`, which contacts Apple's signing service and produces an Apple Archive (`AEA1`) signed `.shortcut` file importable by any iPhone, iPad, or Mac user with one tap.
- `WFWorkflowImportQuestions` prompts users once on install to pick their preferred odds format (`american`, `fractional`, `decimal`) and server URL (defaulting to `https://bet365-mcp.vercel.app`).
- All 4 shortcuts accept `ShortcutInput` (`WFWorkflowHasShortcutInputVariables: true`, `WFCondition: 100` "Has Any Value") so they work hands-free via Siri (*"Hey Siri, show me the odds"*), via Share Sheet / Back Tap / Action Button, and via macOS CLI (`shortcuts run`).

### D. Compliance & Safety Boundaries
- Read-only only: no bets are ever placed from Siri or Shortcuts.
- Optional stake return previews (`"$25 on Brentford"`) compute exact integer returns via `returnFor()` in `src/canonical/price.ts` and label every surface `"Preview only — nothing placed"`.
- Reuses `priceAccess()` from `src/prices.ts`: prices are automatically withheld in jurisdictions graded `"no"` for viewing odds, matching every MCP platform profile.
- `/api/siri/*` and `/siri/card` bypass the site invite cookie (`src/http/invites.ts`) so Shortcuts on customer devices work cleanly, while `/siri` remains behind the standard invite gate.

---

## 3. Native iOS Blueprint for bet365's iOS Team (`Swift AppIntents`)

When bet365's enterprise iOS app team is ready to ship true zero-setup native Siri (*"Hey Siri, show me the odds on Brentford vs Everton in bet365"*, inline SwiftUI card right inside Siri's overlay without opening Shortcuts), drop the following Swift module into the bet365 iOS target. It calls the **exact same `POST /api/siri/odds` contract** we already deployed.

```swift
import AppIntents
import SwiftUI

struct SiriOddsResponse: Decodable {
    struct SelectionDTO: Decodable, Identifiable {
        let id: String
        let name: String
        let status: String
        let price: PriceDTO
    }
    struct PriceDTO: Decodable {
        let american: String
        let fractional: String?
        let decimal: Double
    }
    struct MarketDTO: Decodable, Identifiable {
        let id: String
        let name: String
        let selections: [SelectionDTO]
    }
    let title: String
    let subtitle: String
    let spoken: String
    let format: String
    let markets: [MarketDTO]
    let bet365Url: URL
}

struct ShowBet365OddsIntent: AppIntent {
    static var title: LocalizedStringResource = "Show bet365 Odds"
    static var description = IntentDescription("Check live pre-match or in-play bet365 odds for any team, matchup, player, or sport.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Match, Team, or Sport", requestValueDialog: "Which team, match, or sport?")
    var query: String

    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        var req = URLRequest(url: URL(string: "https://bet365-mcp.vercel.app/api/siri/odds")!)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body: [String: String] = [
            "query": query,
            "tz": TimeZone.current.identifier,
            "locale": Locale.current.identifier
        ]
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, _) = try await URLSession.shared.data(for: req)
        let res = try JSONDecoder().decode(SiriOddsResponse.self, from: data)

        return .result(
            dialog: IntentDialog(stringLiteral: res.spoken),
            view: Bet365SiriSnippetView(response: res)
        )
    }
}

struct Bet365AppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ShowBet365OddsIntent(),
            phrases: [
                "Show me the odds on \(\.$query) in \(.applicationName)",
                "Check \(\.$query) odds on \(.applicationName)",
                "What are the \(\.$query) lines on \(.applicationName)"
            ],
            shortTitle: "Show Odds",
            systemImageName: "sportscourt.fill"
        )
    }
}

struct Bet365SiriSnippetView: View {
    let response: SiriOddsResponse

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(response.title).font(.headline).bold()
                Spacer()
                Text("bet365").font(.caption).bold().foregroundStyle(Color(red: 0.28, green: 0.86, blue: 0.67))
            }
            Text(response.subtitle).font(.caption).foregroundStyle(.secondary)
            ForEach(response.markets.prefix(2)) { market in
                VStack(alignment: .leading, spacing: 6) {
                    Text(market.name.uppercased()).font(.caption2).foregroundStyle(.secondary)
                    HStack(spacing: 8) {
                        ForEach(market.selections.prefix(3)) { sel in
                            VStack(spacing: 2) {
                                Text(sel.name).font(.caption).lineLimit(1)
                                Text(sel.price.american).font(.subheadline).bold().foregroundStyle(Color(red: 0.28, green: 0.86, blue: 0.67))
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 10))
                        }
                    }
                }
            }
        }
        .padding()
    }
}
```
