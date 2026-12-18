# Official Stage 1 conformance results

Script: `node conformance/check_site.mjs <url>`, from the Cognizant agentic-web repository
(`main` at commit 0cd82ff, pulled 18 December 2026). Run on 18 December 2026 against the live
sites, with Chrome 159, on Windows. The spec is still **MVP Profile 0.3** (18 November 2026).

| Site | URL | Result |
| --- | --- | --- |
| FixRight (submission) | https://fixright-rho.vercel.app/ | PASS |
| Copper Pipe Plumbing | https://fixright-plumber.vercel.app/ | PASS |
| Riverbend Plumbing and Drain | https://fixright-plumber2.vercel.app/ | PASS |
| CoolBreeze Heating and Air | https://fixright-hvac.vercel.app/ | PASS |
| Northwind Climate Control | https://fixright-hvac2.vercel.app/ | PASS |
| BrightSpark Electric | https://fixright-electrician.vercel.app/ | PASS |

## Every check, per site

| Check | rho | plumber | plumber2 | hvac | hvac2 | electrician |
| --- | --- | --- | --- | --- | --- | --- |
| S1 site.url | PASS | PASS | PASS | PASS | PASS | PASS |
| S2 site.https | PASS | PASS | PASS | PASS | PASS | PASS |
| M1 manifest.read | PASS | PASS | PASS | PASS | PASS | PASS |
| M2 manifest.cors | PASS | PASS | PASS | PASS | PASS | PASS |
| M3 manifest.networks | PASS | PASS | PASS | PASS | PASS | PASS |
| M4 manifest.router | PASS | PASS | PASS | PASS | PASS | PASS |
| M5 manifest.peer_policy | PASS | PASS | PASS | PASS | PASS | PASS |
| L1 links.read | PASS | PASS | PASS | PASS | PASS | PASS |
| N1 network.read | PASS | PASS | PASS | PASS | PASS | PASS |
| N2 network.cors | PASS | PASS | PASS | PASS | PASS | PASS |
| N3 network.parse | PASS | PASS | PASS | PASS | PASS | PASS |
| N4 network.data_only | PASS | PASS | PASS | PASS | PASS | PASS |
| N5 network.agents | PASS | PASS | PASS | PASS | PASS | PASS |
| N6 network.front_agent | PASS | PASS | PASS | PASS | PASS | PASS |
| N7 network.model | PASS | PASS | PASS | PASS | PASS | PASS |
| N8 network.references | PASS | PASS | PASS | PASS | PASS | PASS |
| N9 network.peers | PASS | PASS | PASS | PASS | PASS | PASS |
| N10 network.grounded | PASS | PASS | PASS | PASS | PASS | PASS |
| N11 network.private_context | PASS | PASS | PASS | PASS | PASS | PASS |
| N12 network.coded_tools | PASS | PASS | PASS | PASS | PASS | PASS |
| F1 files.secrets | PASS | PASS | PASS | PASS | PASS | PASS |
| R1 runtime.reference | PASS | PASS | PASS | PASS | PASS | PASS |
| P1 page.runs | PASS | PASS | PASS | PASS | PASS | PASS |
| P2 page.model | PASS | PASS | PASS | PASS | PASS | PASS |
| P3 page.grounded | WARN | PASS | PASS | PASS | PASS | PASS |
| P4 page.asks | INFO | WARN | WARN | WARN | WARN | WARN |
| P5 page.partner | PASS | PASS | PASS | PASS | PASS | PASS |
| P6 page.key | PASS | PASS | PASS | PASS | PASS | PASS |

## Warnings, and why they stay

- **P3 on FixRight (WARN).** The check never contacts partner sites, so it can only say that
  FixRight offers a partner tool, which counts. The contractors' own checks show their actions
  being called (P3 PASS).
- **P4 on the five contractors (WARN).** The booking action is marked irreversible. The check
  calls it with made-up values (a slot called "Stage 1 check", a made-up service id). The site's
  own pre-check refuses values that are not a real free slot, and it does so before it opens the
  confirmation dialog, so the check "saw nothing either way" and nothing was sent. No write
  happened. Opening a "confirm this booking" dialog for a booking that cannot be made would be
  worse for real visitors, so this is left as it is. It is a WARN, and the result is PASS.
- The check says it does not fail a site for what the reference runtime needs, and none of
  these warnings is a runtime or spec problem.

## Notes

- The check calls the actions a site offers, including irreversible ones, with made-up values.
  The contractors' booking backend refuses them (not a free slot), so no test bookings are
  created.
- The check sends one real model request per run to the site's own router
  (`openai/gpt-oss-120b`, answered 200). Run it sparingly: it uses the free daily model quota.
- Re-run before submitting: `node conformance/check_site.mjs https://fixright-rho.vercel.app/`.
