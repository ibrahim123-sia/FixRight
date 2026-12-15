# Architecture

FixRight is an open agentic web for home repairs. There is no central platform and no
server-side agent runtime. Six static sites, each on its own origin, publish agents as data. A
visitor's browser runs them.

```mermaid
flowchart LR
  subgraph Browser["Visitor's browser (the agent container)"]
    UI["FixRight page<br/>consent, trace, cards, review"]
    RT["Reference runtime<br/>(unchanged copy)"]
    CON["fixright_concierge<br/>triage_agent, compare_agent"]
    PEER["Peer agents, run locally<br/>front desk, quote, schedule"]
    UI --- RT
    RT --- CON
    RT --- PEER
  end
  ROUTER["Router<br/>default: FixRight /api/llm<br/>or your own Groq / Gemini key"]
  RT -- "model calls only" --> ROUTER
  subgraph Sites["Contractor sites, separate origins"]
    C1["Copper Pipe Plumbing"]
    C2["Riverbend Plumbing and Drain"]
    H1["CoolBreeze Heating and Air"]
    H2["Northwind Climate Control"]
    E1["BrightSpark Electric"]
  end
  RT -- "after consent: manifest, network file,<br/>links.json, bridge" --> Sites
  Sites -- "booking window on their own origin" --> Browser
  Sites --- DB[("Upstash Redis<br/>bookings, booked slots")]
```

## One quote, step by step

1. The visitor writes a problem. The concierge asks `triage_agent` for the trade.
2. The concierge asks every contractor tool of that trade for a quote, in one step. Each tool
   is a named link in `links.json`.
3. For each contractor, FixRight's consent gate checks the request against the privacy
   policy and shows the origin and exact fields. The visitor approves.
4. After approval the runtime fetches that site's `agent-manifest.json`, network file and
   `links.json`, loads its bridge in a hidden frame, and runs its front agent in the
   browser on the visitor's router.
5. The contractor's front agent calls its registered actions directly (`get_price_range`,
   `get_free_slots`). They run on the contractor's origin and read its `data/*.json` and its
   booking service. The agent answers with one JSON object.
6. FixRight reads each answer strictly and draws a card. The model never writes a price.
7. The visitor picks a slot. FixRight shows the destination and the exact request. On
   confirm, the concierge sends that request. The consent gate allows it only if it equals
   what was reviewed.
8. The contractor's front agent calls its shared write, which opens a window on the
   contractor's own origin. The visitor types name, phone and address there and confirms.
   The contractor stores the booking and returns a booking id. FixRight shows it.

## What each origin can see

| Party | Sees | Never sees |
| --- | --- | --- |
| A contractor | trade, problem summary, ZIP, day, time of day; the slot and service for a booking; the details the visitor types in its own window | the visitor's key, the other contractors, the visitor's other chats |
| FixRight's router | the conversation, tool results and instructions of every agent, including the peer agents | nothing is filtered: a visitor who does not want this uses their own key with a provider they trust |
| FixRight's server | router requests only | the visitor's key when they bring their own; contractor requests |
| The visitor's browser | everything | |

## Repository

| Folder | What it is |
| --- | --- |
| `sites/fixright` | The caller: network, policy, consent, trace, cards, router, conformance page. |
| `sites/plumber` | The contractor source of truth: data, desk logic, actions, bridge, booking API, tests. |
| `sites/plumber2`, `hvac`, `hvac2`, `electrician` | Generated from `plumber` by `scripts/gen-contractor.mjs` (own data, colour, text). |
| `scripts` | Generator, build wrapper, local servers. |
| `e2e` | Playwright tests for the deployed sites. |
| `docs` | Checklist, assumptions, demo script, Devpost text. |

Each site is its own Vercel project (root directory set to its folder). Nothing is imported
across sites at run time.
