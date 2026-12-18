# FixRight

An open agentic web for home repairs, built for the Open Agentic Web Challenge.

You describe a repair problem. FixRight asks separate contractor websites, each with its own
agent on its own domain, for a price range and free times, after you approve each site. You
compare the answers and book. Your name, phone and address are never sent to an agent.

All businesses are fictional. There is no central platform and no server-side agent runtime:
the agents are published as data, and your browser runs them.

## Live sites

| Site | URL |
| --- | --- |
| FixRight (homeowner) | https://fixright-rho.vercel.app |
| Conformance demo | https://fixright-rho.vercel.app/conformance.html |
| Copper Pipe Plumbing | https://fixright-plumber.vercel.app |
| Riverbend Plumbing and Drain | https://fixright-plumber2.vercel.app |
| CoolBreeze Heating and Air | https://fixright-hvac.vercel.app |
| Northwind Climate Control | https://fixright-hvac2.vercel.app |
| BrightSpark Electric | https://fixright-electrician.vercel.app |

Each contractor has a "Bookings received" page at `/bookings.html` (demo PIN required).

## The problem it solves

Small contractors are invisible to AI agents, and a platform in the middle takes a cut and
owns the customer. FixRight shows that any small business can publish its own agent on its own
website, and that a customer's agent can safely find and compare several of them.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Visitor's browser"]
    UI["FixRight page<br/>consent, trace, cards, review"]
    RT["Reference runtime"]
    PEER["Concierge + peer agents"]
    UI --- RT --- PEER
  end
  RT -- "model calls" --> ROUTER["Default router /api/llm<br/>or your own Groq / Gemini key"]
  RT -- "after consent" --> SITES["Five contractor sites<br/>own origin, own agent, own data"]
  SITES --- DB[("Bookings<br/>Upstash Redis")]
```

More detail: [docs/architecture.md](docs/architecture.md).

## Spec conformance

Every MUST in the Minimum Viable Specification (MVP Profile 0.3) is listed with where and how it
is met in [docs/conformance.md](docs/conformance.md). In short:

- Each site publishes `agent-manifest.json`, a resolved data-only `.network.json`, and CORS
  headers. FixRight also publishes `links.json`.
- Peer networks load by exact name from a second origin, after consent, and run in the
  caller's browser on the caller's router.
- A visitor's key goes only to the router they chose, never to a peer.
- Private context is deny by default. Only named fields may cross, and requests containing
  names, phones, addresses, emails or keys are blocked.
- Writes show the destination and exact arguments first, and an unknown outcome is never
  retried or reported as success.
- Finite limits, and visible errors for an invalid network, a cycle, an over-budget request
  and a denied origin ([live demo](https://fixright-rho.vercel.app/conformance.html)).

All six live sites pass the official Stage 1 script (`node conformance/check_site.mjs <url>`).
Results: [docs/conformance-results.md](docs/conformance-results.md).

Decisions where the spec was silent: [docs/assumptions.md](docs/assumptions.md).

## Run it locally

Requirements: Node 22 or newer, and the Cognizant
[agentic-web](https://github.com/cognizant-ai-labs/agentic-web) repository cloned next to this
one (only its build script is used, and the runtime is already copied into each site).

```bash
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web
# Free Groq or Gemini key for the default router, in a local env file that is not committed:
DEV_ENV_FILE=/path/to/.env bash scripts/dev-all.sh
```

FixRight runs on http://127.0.0.1:8080 and the contractors on ports 8081 to 8085, with FixRight's
links pointed at them. Locally the sites keep bookings in memory. Set `BOOKINGS_PIN` for the
bookings page (default `482913` locally).

Tests:

```bash
for s in fixright plumber plumber2 hvac hvac2 electrician; do (cd sites/$s && node --test "tests/*.test.mjs"); done
node scripts/build-all.mjs --check            # published network files are up to date and valid
cd e2e && npm install && npx playwright install chromium firefox
FIXRIGHT_ENV=local npx playwright test        # against the local sites
npx playwright test                           # against the deployed sites
```

## Add your own business

A business can publish its own agent the same way, with no platform:

1. Copy `sites/plumber` and replace `data/business.json`, `data/services.json` and
   `data/availability.json` (prices, service area, hours, slots), the text in `index.html`, and the
   brand colour in `styles.css`. Or add an entry to `scripts/gen-contractor.mjs` and run
   `node scripts/gen-contractor.mjs <key>`.
2. Edit the `.hocon` network file (name, front agent, instructions), then run
   `node scripts/build-all.mjs`. This writes `<network>.network.json`, the bridge and the
   discovery files. Never edit generated files by hand.
3. Deploy as a static site with the serverless functions in `api/`. Keep the CORS headers in
   `vercel.json`. Connect a free Upstash Redis database for bookings.
4. Check it: `node ../agentic-web/skills/agentify-website/scripts/check_partner.mjs <your network URL>`.
5. To appear in FixRight, a FixRight deployer adds the URL to `sites/fixright/links.json`
   and `allowed_peers`. A visitor can also add it themselves on the Contractors page, which
   stores it only in their browser.

## Deploying

Each folder in `sites/` is its own Vercel project with that folder as its root directory.
Environment variables:

| Project | Variable | Purpose |
| --- | --- | --- |
| fixright | `GROQ_API_KEY`, `GEMINI_API_KEY` | Default router. Server side only, never sent to the browser or a peer. |
| every contractor | `BOOKINGS_PIN` | PIN for the "Bookings received" page. |
| all | `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Added by the Upstash integration. |

Never commit keys. `.env*` is ignored.

## Licence

MIT, see [LICENSE](LICENSE). The browser runtime in each site's `runtime/` folder is a copy of
the Apache 2.0 nsdeploy runtime, with its own licence file.
