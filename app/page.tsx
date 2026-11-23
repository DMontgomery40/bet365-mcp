import Image from 'next/image'
import { config } from '@/src/config'
import { TOOLS } from '@/src/tools'
import { PLATFORMS } from '@/src/platforms'
import { fieldTable } from '@/src/canonical/fields'
import { ERROR_CODES } from '@/src/canonical/errors'
import { SCOPES } from '@/src/auth/scopes'
import { WIDGETS } from '@/src/widgets'
import { SAMPLES } from '@/src/site/samples'
import { FieldTable } from './FieldTable'

export const dynamic = 'force-dynamic'

const PROFILE_ORDER = ['generic', 'claude', 'chatgpt', 'grok', 'gemini'] as const

const INTEGRATIONS = [
  ['Odds', 'Fixture, market, selection and price contracts', 'Internal adapter is a stub. A configured development feed can supply limited sample coverage.'],
  ['Account and balance', 'Identity, status, currency, balance and activity', 'PlacementAPI and User Total Balance fields are cited; customer access and several canonical fields remain unresolved.'],
  ['Betting and Cash Out', 'Quote, place, My Bets, settle and close bet', 'Receipt and close-bet documents cover specific payloads. No customer placement or offer service is connected.'],
  ['Bet Credits and Offers', 'Account Bet Credits, per-bet Offers and eligibility', 'These are distinct systems. RG Marketing and Allow Offer status restrict eligibility; no owned provider contract is verified.'],
  ['Responsible Gambling and location', 'RGDD permissions, limits and device checks', 'RGDD is a derived permission service. Product rules and a verified device-location integration remain open.'],
] as const

function gallerySrc(name: string) {
  const widget = WIDGETS.find((entry) => entry.name === name)!
  return widget.html().replace('</body>', `<script>window.bet365Render && window.bet365Render(${JSON.stringify(SAMPLES[name]).replace(/</g, '\\u003c')})</script></body>`)
}

export default function Home() {
  const fields = fieldTable()
  const internalCount = fields.filter((row) => row.bet365?.confidence === 'internal').length
  const unknownCount = fields.filter((row) => !row.bet365).length
  const readCount = TOOLS.filter((tool) => tool.annotations.readOnlyHint).length
  const base = config.baseUrl

  return (
    <main>
      <header className="hero">
        <div className="wrap hero-inner">
          <div className="brand-lockup">
            <span className="brand-logo"><Image src="/bet365-logo.png" alt="bet365" width={186} height={40} sizes="(max-width: 760px) 148px, 186px" priority /></span>
            <span className="brand-divider" aria-hidden="true" />
            <span className="brand-product">MCP integration</span>
          </div>
          <div className="hero-copy">
            <h1>Build against evidence. Keep customer systems closed until they are wired.</h1>
            <p>
              An internal engineering prototype for bet365 MCP tools and canonical data. The development sandbox uses synthetic accounts.
              Internal providers, customer token verification and customer approval are still unimplemented.
            </p>
          </div>
          <div className="hero-facts" aria-label="Current implementation status">
            <div><strong>{TOOLS.length}</strong><span>declared prototype tools</span></div>
            <div><strong>{internalCount}</strong><span>fields linked to internal evidence</span></div>
            <div><strong>{unknownCount}</strong><span>fields without a proven bet365 name</span></div>
          </div>
        </div>
      </header>

      <div className="wrap">
        <nav className="toc" aria-label="Page sections">
          <a href="#status">Status</a>
          <a href="#fields">Canonical fields</a>
          <a href="#tools">Tools</a>
          <a href="#integration">Integration work</a>
          <a href="#platforms">Platform profiles</a>
          <a href="#previews">Sample cards</a>
          <a href="#sources">Sources</a>
          <a href="/briefing/overview.html">Briefing</a>
          <a href="/briefing/engineering.html">Engineering guide</a>
          <a href="/siri">Siri Shortcuts</a>
        </nav>

        <section id="status" className="intro-section">
          <div className="section-heading">
            <h2>Current status</h2>
            <p>This is an engineering reference, not a live customer connector.</p>
          </div>
          <div className="status-grid">
            <div className="status-item">
              <span className="state state-dev">Development</span>
              <h3>Synthetic flows</h3>
              <p>The sandbox models accounts, quotes, approvals, bets, Cash Out, promotions and limits. It does not use bet365 customer data.</p>
            </div>
            <div className="status-item">
              <span className="state state-open">Not connected</span>
              <h3>Internal services</h3>
              <p>Customer data and wagering methods return <code>NOT_WIRED</code>. Setting <code>AUTH_ISSUER</code> currently rejects all tokens.</p>
            </div>
            <div className="status-item">
              <span className="state state-review">Review required</span>
              <h3>Customer actions</h3>
              <p>Wagering, Cash Out and promotions need owned contracts and explicit reviewed jurisdiction decisions before internal use.</p>
            </div>
          </div>
          <p className="notice">Corporate dev only. Do not deploy internal source-derived mappings or bet365 data to a public sandbox URL.</p>
        </section>

        <section id="fields">
          <div className="section-heading">
            <h2>Canonical fields</h2>
            <p>Source-specific names show their evidence and service context. Candidate names are marked as guesses; unresolved names remain empty.</p>
          </div>
          <div className="legend small">
            <span><i className="conf conf-internal">internal</i> Internal bet365 source</span>
            <span><i className="conf conf-confirmed">confirmed</i> Public bet365 source</span>
            <span><i className="conf conf-observed">observed</i> Third-party observation</span>
            <span><i className="conf conf-guess">guess</i> Inference</span>
          </div>
          <FieldTable rows={fields} />
          <p className="small muted">Examples of important boundaries: receipt <code>br</code> is a display reference; <code>re</code> is potential return; RGDD play permission is not a self-exclusion flag; Bet Credits are an account pool, while Offers are rewards selected for an individual bet.</p>
        </section>

        <section id="tools">
          <div className="section-heading">
            <h2>Tool inventory</h2>
            <p>{readCount} read and {TOOLS.length - readCount} write definitions. These are prototype interfaces, not verified production capabilities.</p>
          </div>
          <div className="scroll tall">
            <table>
              <thead><tr><th>Tool</th><th>Purpose</th><th>Scope</th><th>Mode</th></tr></thead>
              <tbody>
                {TOOLS.map((tool) => (
                  <tr key={tool.name}>
                    <td><code>{tool.name}</code></td>
                    <td className="small">{tool.guide.returns}</td>
                    <td><code className="small">{tool.scope ?? (tool.optionalAuth ? 'optional' : 'none')}</code></td>
                    <td className="small">{tool.annotations.readOnlyHint ? 'Read' : tool.annotations.destructiveHint ? 'Write: money' : 'Write'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="reference-details"><summary>Declared OAuth scopes</summary>
            <ul className="small">{Object.entries(SCOPES).map(([name, description]) => <li key={name}><code>{name}</code> {description}</li>)}</ul>
            <p className="small">A production customer token issuer and verifier have not been integrated.</p>
          </details>
        </section>

        <section id="integration">
          <div className="section-heading">
            <h2>Integration work</h2>
            <p>Implement these seams with the service owners; environment variables alone cannot connect them.</p>
          </div>
          <div className="scroll"><table>
            <thead><tr><th>Area</th><th>Contract needed</th><th>Evidence today</th></tr></thead>
            <tbody>{INTEGRATIONS.map(([area, contract, evidence]) => <tr key={area}><td><strong>{area}</strong></td><td>{contract}</td><td className="small">{evidence}</td></tr>)}</tbody>
          </table></div>
          <div className="integration-callout">
            <h3>Before a customer-facing dev test</h3>
            <ol>
              <li>Resolve the approved package feed and run build, typecheck and the full MCP suite.</li>
              <li>Implement owned providers and a scoped customer token exchange.</li>
              <li>Define customer approval, device location, RGDD and limit checks with their owners.</li>
              <li>Record reviewed jurisdiction decisions for each money or promotion capability.</li>
            </ol>
          </div>
          <details className="reference-details"><summary>Error code reference</summary>
            <div className="scroll tall"><table><tbody>{Object.entries(ERROR_CODES).map(([code, description]) => <tr key={code}><td><code>{code}</code></td><td className="small">{description}</td></tr>)}</tbody></table></div>
          </details>
        </section>

        <section id="platforms">
          <div className="section-heading">
            <h2>Platform profiles</h2>
            <p>Routes exist in the prototype. A route being present does not establish platform acceptance or customer readiness.</p>
          </div>
          <div className="scroll"><table>
            <thead><tr><th>Profile</th><th>Prototype route</th><th>Auth behavior</th><th>Listing position</th></tr></thead>
            <tbody>{PROFILE_ORDER.map((id) => {
              const profile = PLATFORMS[id]
              const route = id === 'generic' ? `${base}/mcp` : `${base}/mcp/${id}`
              return <tr key={id}><td><strong>{profile.name}</strong></td><td><code>{route}</code></td><td className="small">{profile.auth.replace(/-/g, ' ')}</td><td className="small">{id === 'generic' ? 'Generic MCP route; no listing.' : profile.listing.status}</td></tr>
            })}</tbody>
          </table></div>
          <p className="small muted">Current OpenAI policy prohibits real-money gambling without an explicit exception. Other platform listing and custom connector acceptance remain unverified. The development sign-in is not bet365 customer authentication.</p>
        </section>

        <section id="previews">
          <div className="section-heading">
            <h2>Sample cards</h2>
            <p>Rendered with synthetic fixtures and accounts for interface review. They do not show customer or live service data.</p>
          </div>
          <div className="gallery">
            {WIDGETS.map((widget) => <figure key={widget.name}><iframe title={widget.title} sandbox="allow-scripts" srcDoc={gallerySrc(widget.name)} loading="lazy" /><figcaption className="small muted">{widget.description}</figcaption></figure>)}
          </div>
        </section>

        <section id="sources">
          <div className="section-heading">
            <h2>Sources and limits</h2>
            <p>The internal contract map is curated from Search365 evidence. Public policy and legal research need owner review before use.</p>
          </div>
          <ul className="source-list">
            <li><a href="https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core">Private GitLab repository</a><span>Versioned prototype and implementation backlog</span></li>
            <li><a href="https://confluence/spaces/CSUPRG/pages/161481781/RGDD+Service">RGDD Service</a><span>Derived user permissions and status sources</span></li>
            <li><a href="https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis">Standard Receipt Analysis</a><span>Receipt field names and nesting</span></li>
            <li><a href="https://confluence/spaces/CORDDBA/pages/304059606/User+Total+Balance+UTB">User Total Balance</a><span>Balance field semantics</span></li>
            <li><a href="https://confluence/spaces/~ubellamkonda/pages/716087384/Bet+Credits+Rewards+in+the+React+Betslip">Bet Credits and Rewards in the React Betslip</a><span>Account credits and per-bet offers are distinct</span></li>
            <li><a href="https://confluence/spaces/PRODMAN/pages/249699108/bet365+Status+Overview">bet365 Status Overview</a><span>Offer eligibility status boundaries</span></li>
          </ul>
          <p className="small muted">More citations and unresolved mappings: <code>docs/research/search365-internal.md</code> and the field table above.</p>
        </section>

        <footer className="foot small muted">
          bet365 MCP integration prototype · Internal development reference · Logo from <a href="https://commons.wikimedia.org/wiki/File:Bet_365_logo.png">Wikimedia Commons</a>
        </footer>
      </div>
    </main>
  )
}
