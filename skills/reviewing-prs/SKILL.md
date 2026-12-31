---
name: reviewing-prs
description: Review a pull request or branch of inpageedit-next against The Art of IPE and give the maintainer a merge verdict. Use when asked to review, triage or "过一遍" PRs, or before merging a contributor's or an agent's work.
---

# Reviewing pull requests

The maintainer reads your verdict, not the diff. Catch what they would catch: a wrong root cause,
a heavier request than needed, a public API that cannot be taken back, a 100-line fix for a 5-line
problem. AI-written PRs arrive fast, look finished and say "tested"; judge the code, not the
description.

The rules are **The Art of IPE**: `website/development/art-of-ipe.md`. Read it in full before the
first review of a session.

## Steps

1. **Read the whole context.** `gh pr view N`, `gh pr diff N`, every linked issue with its
   comments, and the code the diff touches as it stands on `master`, not just the hunks. Search the
   issues and PRs that mention this one or its topic (`gh search issues --repo inpageedit/inpageedit-next <terms>`):
   the maintainer may already have endorsed or declined the direction there. For a stacked PR,
   note its base. Done when you can state the problem in one sentence without the PR's wording,
   and you know the maintainer's prior position if there is one.
2. **Judge the problem before the patch.** Does the PR fix the cause or a symptom? Should IPE do
   this at all (MediaWiki parity, scope of core)? A PR that solves the wrong problem well still
   gets rework or close.
3. **Apply every section of The Art of IPE.** Each finding: `file:line`, the concrete failure or
   cost (inputs → wrong result, or N extra requests), and the rule it breaks. Done when every
   section has been checked against the diff, including those with no findings.
4. **Verify claims yourself.** Check out the PR in a temporary `git worktree` and remove it after.
   - Code: run the affected packages' typecheck and tests; a regression test must fail on
     `master`'s code (swap the fixed file back) and pass with the fix.
   - CSS-only: compile the stylesheet (`npx sass`) and compare the new selectors' specificity with
     the rules for the other layouts; build a fixture page with the editor DOM shapes listed in The
     Art of IPE when a browser check is needed.
   - Any visible change: look at it. Open the screenshots in the PR, or run the branch (`pnpm dev`) and
     take them, before and after. What looks wrong is a finding like any other.
   - "Tested on a mock" is not tested on a wiki: name the paths nobody has run.

   Read-only on GitHub unless asked: no comments, approvals or merges.

5. **Report** in the format below. Done when each PR has one of the four verdicts, each finding
   names its rule, and every product decision is a question with your recommendation.

## Report format

```
### #N <title> (fixes #M | no linked issue)
**Verdict:** merge | merge after small fixes | needs rework | close (superseded / not planned)

Problem: <one sentence, in your words; say if the PR targets a symptom>
Findings:
- <rule> — file:line — <failure or cost>
Verified: <what you ran; what nobody has run>
Screenshots: <no visible change | where the maintainer has seen them | attached here>
```

A PR that changes the interface gets **merge** only once the maintainer has seen it: in the PR, in the
chat group, or in screenshots you took from the branch and put in this report. Until then the verdict
is **merge after small fixes**, with the missing screenshots as the finding.

For a batch, start with a table (PR, issue, verdict, one-line reason). Collect every decision for
the maintainer in one numbered list at the end, at most three per round, each as a question with
your recommendation and a one-line reason.
