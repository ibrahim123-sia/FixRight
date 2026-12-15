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
    are unused leftovers and can be deleted.
