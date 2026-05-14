# Greenroom Case Study Memo: Settlement Read for Vs Deals

> "We are winning on completeness and losing on craft. Settlement is where we are most clearly failing. Eighteen percent of our customer base actively uses the in-app settlement tool. The other 82% — including most of our largest accounts — default to spreadsheets."
> — Pri Shankar, CEO, January 2026 all-hands memo

## Summary

I chose the tightly coupled slice of **Vs-deal calculation + pre-review explanation**. The prototype turns Greenroom's dead-end "unsupported deal" state into an auditable settlement worksheet for the deal type Mariana uses most often, then adds an AI-style review panel that calls out assumptions, likely dispute triggers, and what to show the tour manager before sign-off.

This is not an attempt to solve all settlement workflows. It is an opinionated wedge: make the most common unsupported deal legible enough that Mariana can trust Greenroom at 2am and Diego can pre-review the math without needing to reverse-engineer a spreadsheet.

## Why This Slice

The brief says about 62% of Crescent deals fall outside the current calculator, and Mariana says roughly 70% of her deals are Vs deals. That is the primary reason she abandoned the in-app tool. Fixing generic polish would not change behavior if the product still cannot settle the deals she actually signs.

I did not pick post-show agent communication, dispute resolution, or a broad audit trail first because those workflows depend on trustworthy settlement math. If the source calculation is still opaque or unsupported, sharing it earlier only exposes a weak artifact faster. Vs support is the leverage point that unlocks the rest: pre-review, sign-off, dispute prevention, and agent-facing summaries.

The user research confirmed this independently from two directions. Diego (tour manager, ~200 shows) said: "I'd love to be able to pull up the venue's settlement on my phone before I sit down. If I could pre-review and we could just discuss the line items I'm confused about, the conversation would be 10 minutes instead of 45." Sarah Kim (WME agent) said it from the agency side: "If I could see the settlement before my tour manager signed off on it — like, get a preview while they're at the table — I'd be a faster signoff and there'd be fewer next-day disputes." Both independently named the same gap: the settlement is a surprise artifact, not a shared review. That is only fixable if the underlying math is trustworthy enough to share in advance — which it is not for Vs deals today.

## What I Built

The prototype adds support for standard Vs deals: guarantee versus a percentage of net after fees and passed-through expenses, whichever is greater. It respects expense caps, keeps the guarantee floor visible, evaluates structured bonuses, and handles tier ratchets when capacity data is available.

On supported settlements, the page now includes an **AI settlement read**. It summarizes the winning arm, artist share, and final number; lists assumptions Mariana should show; and flags terms likely to create a Monday dispute, such as recoups, ratchets, walkout pots, expense-cap overages, and prior dispute history.

The key product choice is that the "AI" does not merely produce a number. It behaves like a senior settlement reviewer: it shows its read, names ambiguity, and gives Mariana a short checklist before sending the settlement to the artist team.

## Design Choices

I kept the existing settlement worksheet pattern rather than introducing a new surface. Mariana is already in this route at settlement time, so the co-pilot belongs beside the math, not in a separate chat panel.

I made deal notes the practical source of truth in the review language because the brief explicitly says structured fields drift. The prototype still uses structured fields for calculation where available, but the review panel reminds the user when the prose needs human confirmation.

I separated "math support" from "dispute risk." A deal can calculate cleanly and still deserve a warning. Coastal Spell is the motivating example: the math was straightforward once you chose an interpretation, but the interpretation itself was ambiguous.

## What I Cut

I did not build full agent collaboration, e-signature, receipt upload, or a complete audit-log system. Those are valuable, but they broaden the surface area too much for this case study and would hide the sharper question: can Greenroom earn trust on the settlement number itself?

I also did not claim fully autonomous natural-language deal parsing. The prototype uses deterministic heuristics over the existing notes and structured data. In production, I would use an LLM to extract candidate terms and ambiguity labels, but I would keep human confirmation before money moves.

## Validation Plan

First, I would test on historical Crescent Vs deals and compare calculated outputs to logged settlement totals, especially cases with ratchets, walkout pots, and recoups. The success metric is not just formula accuracy; it is whether the worksheet makes the same assumptions Mariana made in the room.

Second, I would run five moderated walkthroughs with Mariana, Diego-like tour managers, and one agent. I would ask them to use the settlement read to predict objections before the 2am conversation. The core qualitative signal is whether they find the flagged assumptions useful rather than noisy.

Third, I would instrument adoption: percentage of Vs deals settled in-app, time from show end to sign-off, number of post-show dispute threads, and agent follow-up rate after receiving the summary.

## What I Would Ship Next

Next I would add a pre-show "deal clarity check" that runs when a deal is advanced, not after the show. It would flag phrases like "marketing recoup against gross" and ask the agent to choose "inside cap" or "outside cap" before Friday night.

After that, I would add an artist-team preview link with the same worksheet, read-only source rows, and explicit acknowledgement on flagged assumptions. That turns settlement from a surprise conversation into a shared review artifact.
