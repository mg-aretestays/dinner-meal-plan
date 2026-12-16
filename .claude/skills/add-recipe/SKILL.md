---
name: add-recipe
description: Add a recipe to the dinner meal plan app. Use when the user gives a recipe link, pasted recipe text, or says "add this recipe", "add to other recipes", or "put it in the rotation". Handles both destinations (Other Recipes tabs and the dinner rotation), verifies the page, opens a PR, and merges it.
---

# Add a recipe to the meal plan

The app is one file, `index.html`, served from `main` by GitHub Pages. A recipe goes into one of two places. Details for both are in `reference.md` in this folder. Read it before editing.

The user does not want to manage this conversation. Ask the two questions below, then run every step through to the merge without further prompting.

## Step 1: Ask the questions

Skip any question the user already answered in their message. Ask whatever is left in ONE message, then wait for the reply.

1. **Rotation or Other Recipes?**
   - Other Recipes: kept out of the meal plan and grocery lists. Plain-text ingredients.
   - Rotation: enters the 14-day dinner shuffle and the grocery math. Needs structured ingredients.
2. **What tags?** Print the current list as a numbered list, read from the code at that moment:
   - Other Recipes: `OR_DEFAULT_CATS` (grep for it in `index.html`).
   - Rotation: `REC_DEFAULT_CATS`.
   - Tell the user they can pick several, and can name a new tag (only Other Recipes tags can be created from here; see reference.md).

Also get the recipe source (URL or pasted text) if the message did not include one. Do not ask anything else up front. Do not ask what the recipe is for.

Any tweaks the user included ("switch 1/4 fries to 1/8") are instructions, not questions. Apply them.

## Step 2: Get the recipe

- Fetch URLs with the `web-fetch` agent. Do not use curl; some sites block it.
- Apple News, Pinterest, Instagram, TikTok and YouTube links often do not lead to a recipe. If the page is not a recipe, or its title does not match what the user described, use what is really there and say so in the final report. If there is nothing usable, ask for the original URL or pasted text and stop.
- Quantities, temperatures and times are copied exactly.
- Steps are paraphrased in plain words. Direct quotes stay under 125 characters.
- Never invent a number. If the source has no serving count or amount, leave `serves` as `""` or leave the amount out, and say so in the note.
- Record every place the source contradicts itself (for example one temperature in a step and another in a chart). Keep both in the note. Do not pick silently.
- Record every user tweak in the note, with the source's original value.

## Step 3: Edit index.html

Start from current main: `git fetch origin main`, and if the working branch has no unpushed work, reset it to `origin/main`.

- Check the recipe is not already in `OR_BUILTIN` or `R` (title and URL). If it is a replacement for an existing recipe, say so in the final report and stop. Replacing or removing recipes is a separate job.
- Follow the schema and rules in `reference.md` for the chosen destination.
- Match the file's existing style. Append new Other Recipes entries at the end of `OR_BUILTIN`. Touch nothing else.

## Step 4: Verify

```bash
node .claude/skills/add-recipe/verify.cjs --mode other --key <key>
node .claude/skills/add-recipe/verify.cjs --mode rotation --key <key>
```

The script loads the page with Firebase blocked, so it cannot write to the user's live data. Never load the app in a browser any other way without blocking Firebase. If the script fails, fix the entry and rerun. If it cannot be made to pass, do not merge; report why.

## Step 5: Ship

1. One commit: `Add <title> to Other Recipes (<Tab> tab)` or `Add <title> to the dinner rotation`. End it with the attribution lines the session gives.
2. Push the session branch and open a ready PR into `main`.
3. Merge it right away, as a merge commit, once verification passed. `gh pr merge` is refused here, so use the API:
   ```bash
   gh api -X PUT repos/mg-aretestays/dinner-meal-plan/pulls/<n>/merge -f merge_method=merge
   ```
4. Do not subscribe to the PR or watch CI. The repo is low stakes and the user does not want monitoring.

## Step 6: Report

Short and plain. No cheerleading, no em dashes, no trailing questions. Include:

- What was added, which tab or the rotation, and the PR link (merged).
- A "Check these" list, only if needed: source contradictions, blank fields, estimated prices, mismatched links, anything paraphrased that the user may want to compare.
- One line: hard-refresh if the app does not show it yet, because the home-screen app caches.
- Rotation adds only: one line saying the recipe is in the pool but will not land on a day until a cycle that has not been generated yet. The saved cycles live in Firebase. Never edit live data.
