# Submission Checklist

## Deliverables

- Working prototype: implemented in the Next.js app.
- Memo: `CASE_STUDY_MEMO.md`.
- Loom script: `LOOM_SCRIPT.md`.
- README/setup instructions: updated in `README.md`.

## Recommended Demo Flow

1. Open `/context` to frame the case-study slice.
2. Open `/shows/show_0468/settle` for a clean standard Vs deal.
3. Open `/shows/show_0182/settle` for ratchet and dispute-history flags.
4. Open `/shows/show_coastal_spell_dispute/settle` for the marketing-recoup ambiguity.
5. Open `/shows/show_0007/settle` to see the stale-dispute detection: status shows Disputed but TM signoff reads "Looks good" — the AI panel now flags this contradiction specifically.
6. Walk through `CASE_STUDY_MEMO.md` using `LOOM_SCRIPT.md`.

## Verification Completed

- `npm run lint`
- `npx tsc --noEmit`
- `npm run build`
- Browser smoke test for `/shows`, `/context`, and the three demo settlement routes.
- Mobile viewport smoke test for the main app navigation and show list.
- DB-to-calculation smoke test for the three demo settlements.

## Submission Steps

1. Confirm Git is installed with `git --version`.
2. Fork `https://github.com/samay-cbh/greenroom-starter` into your GitHub account.
3. Copy or commit this completed project into your fork.
4. Push a branch with the prototype changes.
5. Record a 5-10 minute Loom using `LOOM_SCRIPT.md`.
6. Send the hiring contact:
   - Forked repo URL
   - Memo link or PDF
   - Loom link

## Known External Dependency

Git is not available in this local environment until Apple Command Line Tools finishes installing. The codebase itself is ready; the GitHub fork/push step needs that system install or another machine with Git available.
