import Image from 'next/image'
import type { Metadata } from 'next'
import { config } from '@/src/config'
import { SiriHubClient } from './SiriHubClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'bet365 for Siri & Shortcuts | iOS / macOS 27.3',
  description: 'Apple-signed Siri Shortcuts for live bet365 odds, scores, Apple Intelligence query normalization, and interactive mobile cards.',
}

const SHORTCUTS = [
  {
    slug: 'show-me-the-odds',
    name: 'Show me the odds',
    badge: 'Recommended · Zero AI quota',
    voice: '“Hey Siri, show me the odds”',
    description:
      'Asks which match, team, player, or sport (or accepts Shortcut Input), hits POST /api/siri/odds, speaks live bet365 odds immediately (non-blocking), and pops a retina Quick Look odds card PNG with zero browser chrome.',
  },
  {
    slug: 'ask-bet365-ai',
    name: 'Ask bet365 (Apple Intelligence)',
    badge: 'iOS 27 Use Model · On-device',
    voice: '“Hey Siri, ask bet365”',
    description:
      'Uses iOS 27’s on-device Apple Intelligence Use Model action (is.workflow.actions.askllm, web search off) to normalize messy spoken requests (including stake return previews like “$25 on Brentford”) into structured JSON, with full server fallback.',
  },
  {
    slug: 'live-scores',
    name: 'bet365 Live Scores',
    badge: '1-Tap · Action Button / Control Center',
    voice: '“Hey Siri, bet365 live scores”',
    description:
      'Zero-prompt instant lookup of live in-play games and scores (or next upcoming games when nothing is in play). Speaks headline scores and displays a multi-game Quick Look slate card.',
  },
  {
    slug: 'interactive-odds',
    name: 'bet365 Interactive Odds',
    badge: 'SFSafariViewController Sheet',
    voice: '“Hey Siri, bet365 interactive odds”',
    description:
      'Speaks headline odds and opens the interactive mobile bet365 sheet (/siri/card) directly inside Shortcuts with live US/UK/Decimal toggles, tap-to-price stake return previews, and follow-up search.',
  },
] as const

export default function SiriPage() {
  const base = config.baseUrl
  return (
    <main>
      <header className="hero">
        <div className="wrap hero-inner">
          <div className="brand-lockup">
            <span className="brand-logo">
              <Image src="/bet365-logo.png" alt="bet365" width={186} height={40} priority />
            </span>
            <span className="brand-divider" aria-hidden="true" />
            <span className="brand-product">Siri &amp; Shortcuts · iOS / macOS 27.3</span>
          </div>
          <div className="hero-copy">
            <h1>“Hey Siri, show me the odds on …”</h1>
            <p>
              Apple-signed <code>.shortcut</code> packages backed by the same bet365 MCP providers, fuzzy team/player resolver,
              exact payout math, and jurisdiction <code>priceAccess</code> gates — ready to install on iPhone, iPad, and Mac while
              native Swift <code>AppIntents</code> wait on the iOS app team.
            </p>
          </div>
          <div className="hero-facts">
            <div>
              <strong>4</strong>
              <span>Apple-signed .shortcut packages</span>
            </div>
            <div>
              <strong>0</strong>
              <span>iOS 27.3 Cloud AI quota required</span>
            </div>
            <div>
              <strong>Read-only</strong>
              <span>Live odds &amp; stake previews · never places bets</span>
            </div>
          </div>
        </div>
      </header>

      <div className="wrap">
        <nav className="toc" aria-label="Siri hub navigation">
          <a href="/">← MCP Home</a>
          <a href="#install">Install Shortcuts</a>
          <a href="#test">Live Tester</a>
          <a href="#endpoints">Endpoints</a>
          <a href="#ios27">iOS 27.3 Setup &amp; App Intents Roadmap</a>
        </nav>

        <section id="install">
          <div className="section-heading">
            <h2>One-tap Apple-signed Shortcuts</h2>
            <p>
              Tap any link on iPhone, iPad, or Mac to open the native “Add Shortcut” sheet. On install, Shortcuts asks for your
              preferred odds format (<code>american</code>, <code>fractional</code>, or <code>decimal</code>) and server URL.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            {SHORTCUTS.map((s) => (
              <div
                key={s.slug}
                style={{
                  background: 'var(--paper)',
                  border: '1px solid var(--line)',
                  padding: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div>
                  <span className="state state-dev" style={{ marginBottom: 8 }}>
                    {s.badge}
                  </span>
                  <h3>{s.name}</h3>
                  <p className="small" style={{ color: 'var(--green)', fontWeight: 700, marginBottom: 8 }}>
                    {s.voice}
                  </p>
                  <p className="small muted" style={{ margin: 0 }}>
                    {s.description}
                  </p>
                </div>
                <a
                  href={`/api/siri/shortcuts/${s.slug}`}
                  style={{
                    display: 'inline-block',
                    textAlign: 'center',
                    background: 'var(--green)',
                    color: '#fff',
                    textDecoration: 'none',
                    fontWeight: 700,
                    padding: '10px 14px',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                >
                  Install {s.name}.shortcut
                </a>
              </div>
            ))}
          </div>
        </section>

        <section id="test">
          <div className="section-heading">
            <h2>Live Siri query &amp; card tester</h2>
            <p>Test the exact same spoken readback, JSON payload, retina Quick Look PNG, and interactive sheet served to iOS 27.3.</p>
          </div>
          <SiriHubClient />
        </section>

        <section id="endpoints">
          <div className="section-heading">
            <h2>Siri HTTP endpoints</h2>
            <p>Open without an invite cookie so iPhones and Macs can call them directly from Shortcuts.</p>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Endpoint</th>
                  <th>Method</th>
                  <th>Returns</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <code>{base}/api/siri/odds</code>
                  </td>
                  <td>GET / POST</td>
                  <td className="small">
                    JSON with <code>spoken</code>, <code>text</code>, <code>markets</code>, <code>events</code>, <code>stakePreview</code>,{' '}
                    <code>cardImageUrl</code>, and <code>cardWebUrl</code>. Accepts <code>{`{ query, ai, format, tz, intent, stake }`}</code>.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>{base}/api/siri/card.png</code>
                  </td>
                  <td>GET</td>
                  <td className="small">
                    860px-wide retina bet365 PNG card via <code>next/og</code> (supports <code>?q=…&amp;format=…&amp;theme=dark|light</code>) for native Shortcuts Quick Look.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>{base}/siri/card</code>
                  </td>
                  <td>GET</td>
                  <td className="small">Interactive mobile HTML/React odds &amp; stake-preview sheet for Shortcuts Show Webpage (SFSafariViewController).</td>
                </tr>
                <tr>
                  <td>
                    <code>{base}/api/siri/shortcuts/[slug]</code>
                  </td>
                  <td>GET</td>
                  <td className="small">
                    Signed <code>application/x-apple-shortcut</code> binaries (<code>show-me-the-odds</code>, <code>ask-bet365-ai</code>, <code>live-scores</code>, <code>interactive-odds</code>).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="ios27">
          <div className="section-heading">
            <h2>iOS 27.3 tips &amp; native App Intents path</h2>
            <p>Why Shortcuts today, and how the enterprise iOS team upgrades this to native Siri.</p>
          </div>
          <div className="status-grid">
            <div className="status-item">
              <span className="state state-dev">Voice trigger</span>
              <h3>Hands-free Siri</h3>
              <p>
                Rename the shortcut in Apple Shortcuts to change the Siri phrase. Saying “Hey Siri, show me the odds” invokes it
                immediately, listens for the match or team, speaks the lines, and shows the retina card.
              </p>
            </div>
            <div className="status-item">
              <span className="state state-review">iOS 27.3 quotas</span>
              <h3>Zero Cloud AI drain</h3>
              <p>
                iOS 27.3 enforces daily quotas on Apple Foundation Models Cloud / Cloud Pro calls. Our default shortcut uses deterministic
                server parsing (zero quota), and the Apple Intelligence variant disables web search to prefer on-device execution.
              </p>
            </div>
            <div className="status-item">
              <span className="state state-open">Native Swift next</span>
              <h3>AppIntents blueprint</h3>
              <p>
                Apple uses Swift <code>AppIntents</code> (not consumer MCP) for native app-to-Siri widgets. See{' '}
                <code>docs/research/apple.md</code> for the ready-to-drop-in <code>ShowOddsIntent</code> + <code>ShowsSnippetView</code>{' '}
                blueprint calling this same <code>/api/siri/odds</code> endpoint.
              </p>
            </div>
          </div>
        </section>

        <footer className="foot small muted">
          bet365 Siri Shortcuts · Read-only odds &amp; quote preview · Built on bet365 MCP
        </footer>
      </div>
    </main>
  )
}
