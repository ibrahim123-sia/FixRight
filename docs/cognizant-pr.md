# Prepared pull request: add FixRight to the list of agentic websites

Not opened. Decide when to open it. Target repository: `cognizant-ai-labs/agentic-web`, file
`docs/agentic_websites.md`. Check the live URLs and the DevPost team name first.

Title: `Add FixRight and its five contractor sites to the list of agentic websites`

## Rows to append to the table

```markdown
|https://fixright-rho.vercel.app/|FixRight| Describe a home repair problem: FixRight asks separate contractor sites, each on its own origin, for a price range and free times after a consent card per site, compares the cards, and books in the contractor's own window. Name, phone and address are never sent to an agent. Includes a live conformance page for the spec's section 6 checks. | <DevPost team> | [Link](https://fixright-rho.vercel.app/fixright_concierge.network.json) |
|https://fixright-plumber.vercel.app/|Copper Pipe Plumbing (FixRight demo)| Fictional plumber. Answers whether it handles a problem in a ZIP code, the price range from its price list, and free arrival windows. Callable by peers through its bridge; a booking opens a window on its own origin. | <DevPost team> | [Link](https://fixright-plumber.vercel.app/copper_pipe_plumbing.network.json) |
|https://fixright-plumber2.vercel.app/|Riverbend Plumbing and Drain (FixRight demo)| Fictional second plumber with different prices, hours and service area, so a caller can compare. Same published interface. | <DevPost team> | [Link](https://fixright-plumber2.vercel.app/riverbend_plumbing.network.json) |
|https://fixright-hvac.vercel.app/|CoolBreeze Heating and Air (FixRight demo)| Fictional heating and cooling company: price ranges and free windows for AC, furnace, heat pump, thermostat and duct jobs. | <DevPost team> | [Link](https://fixright-hvac.vercel.app/coolbreeze_hvac.network.json) |
|https://fixright-hvac2.vercel.app/|Northwind Climate Control (FixRight demo)| Fictional second heating and cooling company with its own prices, slots and service area. | <DevPost team> | [Link](https://fixright-hvac2.vercel.app/northwind_climate.network.json) |
|https://fixright-electrician.vercel.app/|BrightSpark Electric (FixRight demo)| Fictional electrician: outlets, lighting, breaker panels, ceiling fans, EV chargers and fault finding, with price ranges and free windows. | <DevPost team> | [Link](https://fixright-electrician.vercel.app/brightspark_electric.network.json) |
```

## Pull request description

FixRight is a caller site and five contractor sites for the Open Agentic Web Challenge. Each is a
static bundle on its own Vercel origin, built with the agentify-website skill and its
unchanged runtime.

- All six sites publish `agent-manifest.json`, a resolved network file and CORS headers.
  `check_partner.mjs` passes for the five contractors.
- FixRight loads each contractor's network after a consent dialog per origin and runs it in the
  visitor's browser on the visitor's router. A peer cannot change the router, and the key
  never goes to a peer.
- Private context is deny by default. Name, phone and address never reach an agent: the
  contractor collects them in its own window.
- Source (MIT): https://github.com/ibrahim123-sia/FixRight. Spec checklist:
  `docs/conformance.md`. Live checks: https://fixright-rho.vercel.app/conformance.html.

Checklist

- [ ] The sites are reachable over https and the manifest URLs return 200 with CORS.
- [ ] The Agent URL column points at each network file.
- [ ] The DevPost team name is filled in.
