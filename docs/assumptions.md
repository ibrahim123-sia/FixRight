# Assumptions and deviations

Where the spec was silent or the reference runtime differs from the build prompt, this is
what was assumed.

1. **Cross-site booking runs in the contractor's window.** The spec calls cross-site actions
   an extension. The reference runtime supports a partner's write by opening a window on the
   partner's origin, where the visitor confirms. FixRight follows that. The visitor types
   their name, phone and address there, so those never pass through FixRight, its router or
   any agent. FixRight's own "Review before sending" screen shows the destination and the
   exact non-private request (slot, service, ZIP, problem summary).
2. **`link_slots` instead of full URLs in `tools`.** The agentify skill advises naming
   partner URLs in `tools`. The build prompt asks for a `links.json` that maps symbolic
   names, which is the spec's own mechanism (section 3.3). FixRight therefore uses
   `link_slots` (`plumber`, `plumber2`, `hvac`, `hvac2`, `electrician`, `custom_1`,
   `custom_2`). The build prints a warning about it. All slots are bound by `links.json`
   or by the visitor, and an empty one answers "not linked" without prompting
   (`engine.onLinkRequired` returns nothing).
3. **Contractor answers are read from JSON in text.** A peer returns its answer as text.
   The contractors' front agents answer a `QUOTE_REQUEST` with one JSON object. FixRight
   parses it strictly and builds the cards from that, never from the model's wording.
4. **Request formats.** FixRight sends only `QUOTE_REQUEST trade; problem; zip; day; time`
   and `BOOKING_REQUEST slot_id; service_id; zip; problem`. These are conventions of this
   project, not spec text.
5. **Consent "always".** The runtime remembers "always allow" per host and then skips its
   consent hook. FixRight keeps its own per-visit approvals instead, so every request still
   passes its privacy check, and a booking is never allowed unless reviewed.
6. **Booking storage.** Bookings and booked slots are stored in Upstash Redis (free plan)
   through its REST API, added from the Vercel Marketplace. With no database the sites fail
   closed (HTTP 503) and nothing is reported as booked. The "Bookings received" page needs
   the demo PIN in `BOOKINGS_PIN`.
7. **Free router limits.** The router fixes the model, caps output and limits calls per
   visitor and per day. Without a shared database the counters work per server instance
   only. Provider free tiers are small (the Groq key allows about 100 requests a day and
   8,000 tokens a minute), so the router tries Gemini first and Groq after, and skips a
   provider for 45 seconds after it fails.
8. **Gemini tool-call signatures.** One chat can be answered by different providers from
   step to step. Gemini rejects tool calls it did not sign, so the router marks earlier tool
   calls with Gemini's documented skip marker, and removes the field for Groq.
9. **Model name.** The networks name `openai/gpt-oss-120b`, which the router publishes at
   `/models`. The router maps it to the model of whichever provider answers. A visitor who
   brings their own key uses the model they choose.
10. **Dates and time.** Contractors work in `America/Chicago`. Slots are two-hour arrival
    windows, never exact arrival times, and today's date comes from the clock, not the model.
11. **Safety.** A small list of phrases (gas smell, sparking, smoke, shock, carbon monoxide,
    flooding near power) is checked in code on every contractor and in the instructions. It
    is a prompt-level and keyword aid, not an emergency service.
12. **Fictional data.** Businesses, prices, phone numbers (555-01xx), ZIP service areas and
    emails (example domains) are invented for the demo. No real company names or marks are used.
13. **Static prefetch not used.** Manifests and network files are served with short HTTP
    cache headers, but FixRight never prefetches a contractor's files before consent, because
    the spec requires consent before a manifest fetch.
14. **Stale test artefacts.** Three early Vercel projects (`plumber`, `hvac`, `electrician`)
    are unused leftovers and can be deleted by the owner.

## Staying live from 11 to 18 January 2027

Checked on 18 December 2026. Items marked "verify" depend on a provider's current rules, which
I could not confirm from here. Check them in the provider's dashboard before 11 January.

15. **Vercel Git integration can empty a site.** On 15 December each project's GitHub link built
    the repository root, found no site files, and replaced the production deployment with an
    empty one. All five contractor sites then returned 404 until they were redeployed from their
    own folders with `vercel --prod` on 18 December. **Do not leave the Git link on.** In each
    project, Settings, Git, Disconnect (Vercel asks the owner to approve it), or set Root
    Directory to `sites/<name>`. Until then, every push to `main` can break the live sites
    again. After any push, run the checks in "Before and during judging" below.
16. **Vercel free (Hobby) plan.** The sites are small static files plus a few functions. They
    sit far under the plan's published limits, but verify the monthly bandwidth and function
    invocation limits and that the plan allows a contest demo. Production aliases
    (`fixright-*.vercel.app`) are public; only the long per-deployment URLs are behind Vercel
    Authentication, and nothing links to them.
17. **Upstash free database (verify).** Free Redis databases may be archived or paused after a
    period with no activity, and have monthly command and storage caps. The database is not
    connected yet (accepting the Upstash marketplace terms is the owner's step). When it is, make
    sure it has activity at least every few days before 11 January, for example by opening a
    contractor's `/api/taken` and the bookings page, and check the console for any
    inactivity notice. A free scheduled request from outside (for example a GitHub Actions
    schedule calling `https://fixright-plumber.vercel.app/api/taken` once a day) would also
    do it. It is only a suggestion; nothing was added.
18. **Router daily limits during judging.** The default router uses one free Groq key (about
    100 requests a day, 8,000 tokens a minute) and one free Gemini key. One quote flow uses
    about 9 model calls, so a few judges can use up a day. Our own caps are 30 per minute and
    400 per day per visitor, and 4,000 per day overall. When a provider is limited, FixRight
    shows a friendly message and a button to add the visitor's own free Groq or Gemini key.
    The official check also spends one real request per run.
19. **Booking data.** The conformance check calls the booking action with made-up values, but
    the site's own check refuses them, so it creates no bookings.

### Before and during judging

For all six sites, `/`, `/agent-manifest.json` and `/links.json` (FixRight) must return 200 with
`Access-Control-Allow-Origin: *` on the agent files, and
`node conformance/check_site.mjs https://fixright-rho.vercel.app/` must pass.
