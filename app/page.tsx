import { config } from '@/src/config'
import { TOOLS } from '@/src/tools'
import { PLATFORMS } from '@/src/platforms'
import { JURISDICTIONS, allowed } from '@/src/jurisdiction'
import { fieldTable } from '@/src/canonical/fields'
import { ERROR_CODES } from '@/src/canonical/errors'
import { SCOPES } from '@/src/auth/scopes'
import { WIDGETS } from '@/src/widgets'
import { SAMPLES } from '@/src/site/samples'
import { FieldTable } from './FieldTable'

export const dynamic = 'force-dynamic'

const CAPS = [
  ['view_odds', 'Odds'],
  ['view_account', 'Account'],
  ['place_pre_match', 'Bet pre-match'],
  ['place_in_play', 'Bet in-play'],
  ['cash_out', 'Cash out'],
  ['promotions', 'Promos'],
] as const

const PLATFORM_ORDER = ['claude', 'chatgpt', 'grok', 'generic'] as const

function gallerySrc(name: string) {
  const w = WIDGETS.find((x) => x.name === name)!
  return w.html().replace('</body>', `<script>window.bet365Render && window.bet365Render(${JSON.stringify(SAMPLES[name]).replace(/</g, '\\u003c')})</script></body>`)
}

export default function Home() {
  const base = config.baseUrl
  const fields = fieldTable()
  const write = TOOLS.filter((t) => !t.annotations.readOnlyHint)
  return (
    <main>
      <header className="hero">
        <div className="wrap">
          <div className="brand">
            bet<b>365</b> <span>MCP</span>
          </div>
          <h1>bet365 inside the AI assistants people already use.</h1>
          <p className="lede">
            One Model Context Protocol server for Claude, ChatGPT and Grok: pre-match and in-play odds, player props, bet slips with singles, parlays,
            same game parlays, round robins and teasers, cash out, promotions and bonus bets, balance, and safer gambling tools. Every bet is approved by
            the customer on bet365, within an assistant allowance they set, and every capability follows the rules where they are.
          </p>
          <div className="status">
            <span>Odds: {config.oddsProvider === 'dev-feed' ? 'live bet365 prices (development feed)' : "bet365's odds service"}</span>
            <span>Accounts: {config.accountProvider === 'sandbox' ? 'development accounts' : 'bet365'}</span>
            <span>Sign-in: {config.usingDevAuth ? 'development' : 'bet365'}</span>
            <span>Protocol: MCP 2026-07-28 and 2025-11-25</span>
          </div>
        </div>
      </header>

      <div className="wrap">
        <nav className="toc">
          <a href="#connect">Connect</a>
          <a href="#tools">Tools</a>
          <a href="#bets">How a bet is placed</a>
          <a href="#platforms">Platform rules</a>
          <a href="#where">Where it works</a>
          <a href="#legal">Legal</a>
          <a href="#others">Other operators</a>
          <a href="#wiring">Wiring kit</a>
          <a href="#cards">Cards</a>
        </nav>

        <section id="connect">
          <h2>Connect</h2>
          <p>Each platform has its own endpoint, shaped to that platform&apos;s rules. Same server, same tools underneath.</p>
          <div className="cards4">
            {PLATFORM_ORDER.map((id) => {
              const p = PLATFORMS[id]
              const url = id === 'generic' ? `${base}/mcp` : `${base}/mcp/${id}`
              return (
                <div className="card" key={id}>
                  <h3>{p.name}</h3>
                  <code className="url">{url}</code>
                  <p className="small">
                    {id === 'claude' && 'Settings → Connectors → Add custom connector. Odds work straight away; account tools show a Connect prompt.'}
                    {id === 'chatgpt' && "Switched off: OpenAI's plugin rules (§5.2) and Usage Policies prohibit real-money gambling connectors, developer mode included, without a written exception. The profile is ready for one."}
                    {id === 'grok' && 'grok.com → Connectors → Custom. Text only (Grok renders no cards); sign-in first.'}
                    {id === 'generic' && 'Any MCP host: Streamable HTTP, OAuth 2.1, MCP Apps cards.'}
                  </p>
                  <p className="small muted">
                    {p.disabled ? 'off' : `${p.tools.length} tools`} · {p.widgets === 'mcp-apps' ? 'cards' : 'text only'} · sign-in: {p.auth.replace(/-/g, ' ')}
                  </p>
                </div>
              )
            })}
          </div>
        </section>

        <section id="tools">
          <h2>Tools</h2>
          <p>
            {TOOLS.length} tools. {TOOLS.length - write.length} read, {write.length} write. Odds tools work logged out; everything else needs the
            customer&apos;s bet365 sign-in with the scope shown.
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Tool</th>
                  <th>What it does</th>
                  <th>Scope</th>
                  <th>Claude</th>
                  <th>ChatGPT</th>
                  <th>Grok</th>
                </tr>
              </thead>
              <tbody>
                {TOOLS.map((t) => (
                  <tr key={t.name}>
                    <td>
                      <code>{t.name}</code>
                      <div className="small muted">{t.annotations.readOnlyHint ? 'read' : t.annotations.destructiveHint ? 'write, money' : 'write'}</div>
                    </td>
                    <td className="small">{t.description}</td>
                    <td>
                      <code className="small">{t.scope ?? (t.optionalAuth ? 'none (more if signed in)' : 'none')}</code>
                    </td>
                    {(['claude', 'chatgpt', 'grok'] as const).map((p) => (
                      <td key={p} className="center">
                        {!PLATFORMS[p].disabled && PLATFORMS[p].tools.includes(t.name) ? '●' : <span className="muted">–</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>OAuth scopes</h3>
          <ul className="small">
            {Object.entries(SCOPES).map(([k, v]) => (
              <li key={k}>
                <code>{k}</code> {v}
              </li>
            ))}
            <li>Deliberately absent: deposits, withdrawals, raising limits, personal details. Those stay in bet365&apos;s own app.</li>
          </ul>
        </section>

        <section id="bets">
          <h2>How a bet is placed</h2>
          <ol className="steps">
            <li>
              <b>Quote.</b> <code>quote_bet_slip</code> prices the slip and pins the legs, prices, stake and customer on the server. It returns a
              quote id and a read-back.
            </li>
            <li>
              <b>Ask.</b> The customer asks to place it. <code>place_bet</code> takes only the quote id: nothing the model says can change the bet.
            </li>
            <li>
              <b>Approve on bet365.</b> The bet waits for the customer&apos;s approval on bet365, which signs them in again and checks their location.
              The target design is a pending approval in the bet365 app, as Robinhood does for agent trades: nothing travels through the model, so
              injected content can&apos;t fake it. Until bet365 wires that, it&apos;s a signed, single-use link to a bet365 page; hosts with URL
              elicitation open it inside the tool call. The assistant can cancel a pending bet, never approve one.
            </li>
            <li>
              <b>Re-check and place.</b> At that moment the server re-checks jurisdiction, verified location, account status, self-exclusion,
              limits, the customer&apos;s assistant allowance, bet365&apos;s channel ceilings and live prices. A worse price stops the bet unless the
              customer allowed it.
            </li>
            <li>
              <b>Once only.</b> One quote can become one bet; repeats return the same receipt. Every request, approval, decline and placement goes
              to an audit trail.
            </li>
          </ol>
          <p className="small muted">
            Cash out is approved the same way, and is re-priced at approval: if the value has dropped below what the customer approved, it stops.
            Same game parlays and teasers are priced only by bet365&apos;s own pricer, never by multiplying legs.
          </p>
          <h3>The assistant allowance</h3>
          <p className="small">
            Customers decide what assistants may do, in bet365&apos;s own app. It&apos;s off until they turn it on, and then it&apos;s a per-slip and
            per-day budget, in-play on or off, and which bet types. It&apos;s a budget on the normal balance rather than a second wallet, so winnings
            never top it up. It&apos;s always stricter than the account&apos;s own limits and counts towards them, and every bet still needs approval:
            there is no unattended mode. An assistant can lower or pause it when the customer asks, never raise it.
          </p>
        </section>

        <section id="platforms">
          <h2>Platform rules</h2>
          <p>
            Researched 20 November 2026; sources in <code>docs/research/</code>. Where a platform leaves a real choice, its profile in{' '}
            <code>src/platforms/</code> keeps every option as working code with all but one commented out.
          </p>
          <div className="cards3">
            {(['claude', 'chatgpt', 'grok'] as const).map((id) => {
              const p = PLATFORMS[id]
              return (
                <div className="card" key={id}>
                  <h3>{p.name}</h3>
                  <p className="small">
                    <b>Directory:</b> {p.listing.directory}
                  </p>
                  <p className="small">
                    <b>Status:</b> {p.listing.status}
                  </p>
                  <p className="small">
                    <b>Policy:</b> {p.listing.policy}
                  </p>
                  <p className="small">
                    <b>Cards:</b> {p.widgets === 'mcp-apps' ? 'MCP Apps' : 'none (text)'} · <b>Endpoint:</b> {p.disabled ? 'switched off' : 'on'} ·{' '}
                    <b>OAuth redirect:</b> <code>{p.oauthRedirectUris[0]}</code>
                  </p>
                </div>
              )
            })}
          </div>
        </section>

        <section id="where">
          <h2>Where it works</h2>
          <p>
            From the legal research in <code>docs/research/legal.md</code>: a starting point for bet365&apos;s legal and compliance teams, not legal
            advice. Green is allowed through an assistant (&quot;yes&quot; or &quot;likely&quot;); anything else is blocked, and the tools say why
            and link to bet365&apos;s own app. Odds stay available wherever showing them is lawful. Counsel can override any cell with{' '}
            <code>JURISDICTION_OVERRIDES</code>.
          </p>
          <div className="scroll">
            <table className="matrix">
              <thead>
                <tr>
                  <th>Jurisdiction</th>
                  <th>Age</th>
                  {CAPS.map(([, l]) => (
                    <th key={l}>{l}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {JURISDICTIONS.map((j) => (
                  <tr key={j.code}>
                    <td>
                      {j.name} <span className="muted small">{j.code}</span>
                    </td>
                    <td>{j.minAge}+</td>
                    {CAPS.map(([c]) => (
                      <td key={c} className={`g g-${j.capabilities[c]}`} title={j.notes?.[c] ?? j.capabilities[c]}>
                        {allowed(j.capabilities[c]) ? '●' : '○'} <span className="small">{j.capabilities[c]}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="legal">
          <h2>The legal position, in short</h2>
          <ul className="small">
            <li>
              <b>No regulator has ruled on AI assistants placing bets</b> (checked 20 Nov 2026). Today&apos;s rules were written for bots, account
              sharing and location spoofing, so an assistant connector is judged by analogy.
            </li>
            <li>
              <b>Per-bet consent and review.</b> The draft GLI-33 v2.0 standard (§6.4) that most US states adopt says wagers can&apos;t be placed
              automatically without the player&apos;s consent, and players must be able to review and confirm before a wager is submitted. That is the
              approval step here.
            </li>
            <li>
              <b>Location must come from the customer&apos;s device.</b> An MCP request comes from an AI platform&apos;s servers, a &quot;relay&quot;
              under the standard. That&apos;s why approval belongs in the bet365 app, which runs certified geolocation. In US states, placing a bet
              through an assistant also needs the state to approve the connector as a wagering channel. None has yet, so the US shows odds and
              the account, and says betting isn&apos;t available yet.
            </li>
            <li>
              <b>bet365&apos;s own terms currently prohibit it.</b> They ban AI tools, automated players and third-party access to accounts, so
              bet365 would amend them for an official connector.
            </li>
            <li>
              <b>Promotions stay reactive.</b> New York has proposed barring AI-personalised promotions and wager suggestions. The tools only show
              offers when asked, and never suggest a bet.
            </li>
          </ul>
          <p className="small muted">
            Summary of <code>docs/research/legal.md</code>, with citations there. A starting point for bet365&apos;s legal and compliance teams,
            not legal advice.
          </p>
        </section>

        <section id="others">
          <h2>What everyone else has done</h2>
          <ul className="small">
            <li>
              <b>No sportsbook has an assistant connector that places bets</b> (checked 20 Nov 2026). FanDuel&apos;s AceAI researches and builds
              bets inside its own app, but customers still place them themselves. Pinnacle, the one book with a public betting API, closed it to the
              public in July 2025. Suppliers&apos; MCP servers are for data and compliance: OpticOdds (odds) and GeoComply (compliance teams).
            </li>
            <li>
              <b>Robinhood is the closest model.</b> Its MCP lets outside agents trade only from a separately funded account. Trade approvals are
              off by default for those agents, and only the customer can turn them on, in the Robinhood app, where they approve or decline. The
              agent can decline, never approve. Stripe and Coinbase agent wallets work the same way: caps, plus approval in the provider&apos;s own
              app.
            </li>
            <li>
              <b>Here it&apos;s stricter.</b> Every bet is approved in bet365, always. The assistant allowance is a budget on the normal balance
              that winnings never top up, rather than a second wallet. New Jersey allows one account per customer, and per-bet consent plus
              location on the device make unattended betting unworkable in US states.
            </li>
          </ul>
          <p className="small muted">
            From <code>docs/research/operators-and-agent-wallets.md</code>.
          </p>
        </section>

        <section id="wiring">
          <h2>Wiring kit</h2>
          <p>
            Everything bet365 changes is configuration plus six provider interfaces (<code>src/providers/types.ts</code>): odds, account, betting,
            promotions, safer gambling and location. Stubs for each are in <code>src/providers/internal/</code>; <code>mapFrom</code> in{' '}
            <code>src/canonical/map.ts</code> turns a bet365 response into a canonical object in one declarative spec, and the conformance tests
            check the result.
          </p>
          <pre className="code">{`BET365_ODDS_PROVIDER=internal      # was dev-feed
BET365_ACCOUNT_PROVIDER=internal   # was sandbox
AUTH_ISSUER=https://auth.bet365.com
CONFIRM_URL_TEMPLATE=https://www.bet365.com/assistant/confirm?quote={quoteId}&t={token}
JURISDICTION_OVERRIDES={"GB":{"place_in_play":"no"}}`}</pre>
          <h3>Canonical fields ({fields.length})</h3>
          <p className="small">
            Each canonical field, its type, the names other systems use for it, and our best guess at bet365&apos;s name with confidence:
            confirmed (public bet365 source), observed (third-party data about bet365), guess.
          </p>
          <FieldTable rows={fields} />
          <h3>Error codes</h3>
          <div className="scroll">
            <table>
              <tbody>
                {Object.entries(ERROR_CODES).map(([k, v]) => (
                  <tr key={k}>
                    <td>
                      <code>{k}</code>
                    </td>
                    <td className="small">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="cards">
          <h2>Cards</h2>
          <p>
            MCP Apps cards for Claude and ChatGPT (Grok shows text). They display and link out; tapping a price asks the assistant, never bets.
            Light and dark follow the host.
          </p>
          <div className="gallery">
            {WIDGETS.map((w) => (
              <figure key={w.name}>
                <iframe title={w.title} sandbox="allow-scripts" srcDoc={gallerySrc(w.name)} loading="lazy" />
                <figcaption className="small muted">{w.description}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <footer className="foot small muted">
          bet365 MCP · v0.1 · Gamble responsibly: each customer sees the help line for where they are. Development build: development accounts,
          development sign-in, live bet365 prices from a development feed.
        </footer>
      </div>
    </main>
  )
}
