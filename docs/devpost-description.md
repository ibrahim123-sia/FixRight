# FixRight: Devpost description

## Try it

Submission URL (FixRight, serves `agent-manifest.json`): https://fixright-rho.vercel.app/

The five fictional contractor sites, each on its own origin with its own agent:

- Copper Pipe Plumbing: https://fixright-plumber.vercel.app/
- Riverbend Plumbing and Drain: https://fixright-plumber2.vercel.app/
- CoolBreeze Heating and Air: https://fixright-hvac.vercel.app/
- Northwind Climate Control: https://fixright-hvac2.vercel.app/
- BrightSpark Electric: https://fixright-electrician.vercel.app/

All six pass the official Stage 1 conformance script
(`node conformance/check_site.mjs <url>`), with some warnings that are explained in
`docs/conformance-results.md`. Source (MIT): https://github.com/ibrahim123-sia/FixRight

## Inspiration

When something breaks at home, you search, call three businesses and wait. Small contractors
have no way to talk to an AI agent, and a big platform in the middle takes a cut and owns the
customer. The Open Agentic Web idea says a business can publish its own agent on its own
website, and a customer's agent can find it. We wanted to show that for a job everyone knows:
a home repair.

## What it does

You describe a problem in plain words, such as "My AC is blowing warm air, can someone come
Saturday morning?" FixRight works out the trade and asks the separate contractor websites of
that trade for a price range and free times. There are five fictional businesses, each on its
own domain with its own agent: two plumbers, two heating and air companies, and an electrician.

- For each site, FixRight shows a consent dialog with the origin, the fields it will send, and
  what is never sent. You approve each one.
- A live trace shows every step, which site it went to, and exactly what was sent.
- Cards compare the answers side by side: price range, earliest slot, notes. Prices and times
  come from each contractor's own data, not from the AI model.
- You pick a slot and see a "Review before sending" screen with the destination and the exact
  request. The booking is finished in the contractor's own window, where you type your name,
  phone and address. FixRight never sees them.
- The booking then appears on the contractor's own "Bookings received" page, with your phone
  and address masked.

A Conformance demo page runs the spec's checks live: two-agent network, default router and
your own key, a second origin loaded after approval, key and private data never sent to a
peer, and visible errors for an invalid network, a composition cycle, an over-budget request
and a denied origin.

## How we built it

- Each contractor site is a normal small-business page plus a published agent network
  (`agent-manifest.json`, a resolved `.network.json`, CORS headers) with a front desk, a quote
  agent and a schedule agent. Prices, service areas and slots live in JSON files and are
  returned by registered site actions.
- FixRight is a static site that runs the reference browser runtime from the Cognizant
  agentic-web repository, unchanged. Its `links.json` maps names to the contractor networks.
  Peer agents run in the visitor's browser on the visitor's router.
- A small policy module checks every request before it leaves: only named fields, no private
  details. A booking request is allowed only if it equals the one the visitor reviewed.
- The default router is a small serverless endpoint that uses the site's own free Groq and
  Gemini keys, with limits and a fallback. Visitors can bring their own key instead. The key
  stays in the browser and goes only to that provider.
- Bookings are stored in a free Upstash Redis database, and the booking API refuses to say
  "booked" if storage fails.
- Three of the five contractors are generated from one source by a script, so a new business
  needs only a data file and a colour.

## Challenges

- **Free model limits.** One quote uses several model calls, and free keys allow few. We cut
  the path (contractor agents call their tools directly), added a provider fallback, and found
  a Gemini rule that rejects tool calls signed by another model.
- **Privacy by default.** Keeping the name, phone and address away from every agent forced a
  design where the contractor's own window collects them.
- **Fail closed.** A quote card is built only from a strictly checked answer, and a booking
  counts only with a valid booking id. An unknown outcome is shown as unknown and never retried.

## Accomplishments

Five independent origins, a consent and privacy gate we can test, a booking that really lands
on another website, and an automated test suite that runs against the live sites in Chromium
and Firefox.

## What we learned

The spec is small, and that is the point. A manifest, a data-only network and CORS are enough
for a customer's browser to find and compare businesses without a registry.

## What is next

More trades and cities, a way for a business to see its agent's answers in a dashboard, local
inference when browsers can run tool-calling models, authenticated actions for real bookings,
and an entry in the shared list of agentic websites.
