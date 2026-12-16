# Meal Plan App — Product Architecture & Roadmap Design

Date: 2026-12-16
Status: Approved section by section in brainstorming; awaiting written-spec review.
Scope: Turning the single-file family meal planner (`index.html` in this repo) into a
commercial, multi-user subscription app — web first, then iOS and Android from the
same code.

This document is the umbrella design. It fixes the architecture, data model,
paywall rules, build order, costs, testing, and error handling for the whole
product. Each build step (Section 4) still gets its own implementation plan, and
steps 1, 2, 4, 5 and 6 get a short screen-level spec before their plan.

---

## 1. Decisions

| # | Topic | Decision |
|---|---|---|
| D1 | Platform | Web app first; App Store + Google Play later from the same codebase. |
| D2 | Who builds | The owner with Claude Code, plus paid professionals for a pre-launch security review and (optionally) App Store submission help. |
| D3 | Billing unit | Two plans: **Individual** (household of 1) and **Family** (household of up to 6, each with their own login). |
| D4 | Free tier | Free accounts can add friends and fully use group events they are invited to. Only a subscriber can **create** an event. Free members get the full event experience, including recipe import (capped, paid by the host). |
| D5 | New-user library | Starts empty with a guided import. No shared starter library (copyright). |
| D6 | Planning model | Auto-fill from "Include in meal plan" recipes, plus pinned recurring meals (every week / every other week), leftover nights, everything editable; auto-fill can be turned off. |
| D7 | Store connections | **None.** Prices are typed in or scanned from receipts. The organic / lowest-cost / cost-per-ounce feature is dropped. |
| D8 | Receipt scanning | Added: photo of a receipt → prices tied to items at that store. |
| D9 | Stack | **Expo** (React Native + web, TypeScript) + **Supabase** (Postgres, Auth, Storage, Edge Functions) + **Stripe**; **RevenueCat** added when store apps ship. |
| D10 | Pricing | Individual $5.99/mo or $49/yr; Family $8.99/mo or $79/yr; 14-day free trial. |
| D11 | Lapsed event host | Events the host created stay fully usable until 7 days after the event date; the host can't create new events. |
| D12 | Build order | Price book moves into Foundation; public web launch after Subscriptions. |
| D13 | Recipe import | Link, photo, **and video**; source links kept (editable, removable); import validation test runs during Setup. |

---

## 2. Architecture

```
            ┌──────────────── Expo app (TypeScript, one codebase) ────────────────┐
            │  Web build (launch)        iOS build (step 6)     Android build (6)  │
            └───────────────┬─────────────────────────────────────────────────────┘
                            │ Supabase client (user's session token)
            ┌───────────────▼──────────────── Supabase ───────────────────────────┐
            │ Auth: email+password, Google, Apple                                 │
            │ Postgres: all app data, Row Level Security on every table           │
            │ Storage: recipe photos (kept), receipt photos (30 days), uploads    │
            │ Realtime: live updates to household plans, lists, events            │
            │ Edge Functions (server code; holds all secrets):                    │
            │   import-recipe · scan-receipt · stripe-webhook · send-invite       │
            └──────┬───────────────────────┬─────────────────────┬────────────────┘
                   │                       │                     │
            Claude API              Stripe (Checkout,       Speech-to-text
            (vision + text          Billing, Customer       service (video
             extraction)            Portal, Tax)            imports only)
                                           │
                                    RevenueCat (step 6: merges Apple/Google/Stripe
                                    into one entitlement per household)
```

**Hosting**
- Web app: EAS Hosting (Expo's hosting).
- Back end: Supabase, two projects: **staging** (test data) and **production**.
- Code: a new **private** GitHub repository, created at Setup. (This repo is public
  and stays as-is for the current app until it is retired.)

**Rules**
- The app never holds a secret. Claude, Stripe-secret and Supabase service-role
  keys exist only as Edge Function environment variables.
- All AI calls go through Edge Functions, which enforce caps and log spend.

---

## 3. Login and security

**Login**
- Supabase Auth: email + password, Sign in with Google, Sign in with Apple
  (required by Apple when the iOS app offers Google sign-in).
- Email verification and password reset built in.
- Passwords are stored only as salted hashes by Supabase; the app and its owner
  never see them.

**Data protection**
- Row Level Security (RLS) on every table, deny-by-default. A household's rows are
  visible only to its members; an event's rows only to its members.
- The paywall (Section 6) is enforced by RLS policies and Edge Function checks, not
  only by hiding screens.
- Payment cards go directly to Stripe-hosted Checkout; card data never touches the
  app or the database.
- Daily backups (Supabase Pro).
- Rate limits and per-household / per-event caps on AI endpoints.

**Before public launch (step 3)**
- Paid security review of RLS policies, Edge Functions, and the Stripe webhook.
- Privacy policy and terms of service (terms state imports are for personal use).
- In-app account deletion (also an Apple requirement).

---

## 4. Build order

Each step: short spec (where noted) → implementation plan → build → household use.

| Step | Name | Contents | Ships to |
|---|---|---|---|
| 0 | **Setup + import test** | Private repo; Supabase staging + production; Expo app shell with web build; GitHub Actions CI; Stripe test mode; the **recipe-import validation test** (Section 8.4). | Owner only |
| 1 | **Foundation** | Sign-up/login; households and family invites; recipe library (manual add/edit/delete, include toggle, source link); planner (auto-fill, pins, leftover nights, 1x–4x); grocery list with print/PDF; typed-in price book; migration of the current app's data into the owner's household. | Owner's household (first testers) |
| 2 | **Recipe import** | Link, photo and video import with the review screen. | Owner's household |
| 3 | **Subscriptions + paywall** | Stripe Checkout, trial, plans, Customer Portal, entitlement rules, grace period; security review; legal pages; **public web launch**. | Public |
| 4 | **Friends + group events** | Usernames, friend requests, events, invites, votes, claims, per-person lists, block and report. | Public (update) |
| 5 | **Receipt scanning** | Receipt photo → prices in the price book. | Public (update) |
| 6 | **App Store + Google Play** | EAS builds, RevenueCat, Sign in with Apple, store listings and review. | Public |

The current app (`index.html`) stays live and unchanged until step 1 is in use, then
is retired.

Until step 3 ships billing, a feature flag treats every household as entitled, so
the owner's household can use everything during steps 1–2.

---

## 5. Data model

All tables carry `id`, `created_at`, `updated_at`. Names are indicative; step 1's
spec fixes exact columns.

**People and households**
- `profiles` — user id (from Auth), display name, unique username, avatar.
- `households` — name, `plan` (`none` | `individual` | `family`), entitlement
  fields (Section 6), owner user id.
- `household_members` — household, user, role (`owner` | `member`). Every user
  belongs to exactly one household; a free user has a household with `plan = none`.
- `household_invites` — household, email, token, expiry, status.

**Recipes and catalog** (household-owned)
- `items` — grocery catalog: name, category, unit, package size.
- `recipes` — title, servings, steps, notes, photo, `source_url` / source text
  (e.g. cookbook name), `include_in_plan` (bool), import method
  (`manual` | `link` | `photo` | `video`).
- `recipe_ingredients` — recipe, group heading, display text, linked item (or
  null), quantity. (Same shape as the current app's `{text, item, qty}` rows.)

**Planning** (household-owned)
- `plan_settings` — week start day (default Sunday), dinner nights, leftover
  nights, horizon (1 or 2 weeks), auto-fill on/off.
- `pins` — recipe, weekday, cadence (`weekly` | `biweekly`), anchor date (the
  first date it applies; biweekly repeats every 14 days from it).
- `planned_meals` — date, kind (`recipe` | `leftovers` | `empty`), recipe,
  scale (1 | 2 | 3 | 4), `source` (`auto` | `pin` | `manual`).
- `grocery_lists` — date range (one plan period); `grocery_list_extras` — extra
  items; `grocery_checks` — checked item ids.

**Prices** (household-owned)
- `stores` — any store name the household uses.
- `prices` — item, store, price, unit basis (`package` | `per_lb`), date,
  origin (`typed` | `receipt`). The latest price per item+store is used.
- `receipts` — store, purchase date, photo path, status, extracted lines.
- `store_item_aliases` — store, receipt text (e.g. `KS ORG EGGS 24CT`), item.

**Social and events**
- `friendships` — requester, addressee, status (`pending` | `accepted`).
- `blocks` — blocker, blocked user.
- `reports` — reporter, target type and id, reason, status.
- `events` — host user, host household, title, date, status.
- `event_members` — event, user, role (`host` | `member`).
- `event_recipes` — event, recipe snapshot (title, ingredients, steps, source),
  suggested by, claimed by, scale.
- `event_votes` — event recipe, user.
- `event_import_usage` — event, count (cap 20).

**Billing and usage**
- `subscriptions` — household, provider (`stripe` | `revenuecat`), external ids,
  plan, status, trial end, current period end, grace end.
- `ai_usage` — household or event, kind (`link` | `photo` | `video` | `receipt`),
  model, tokens, cost, timestamp. Feeds caps and the spend alert.

---

## 6. Plans, pricing and paywall rules

**Prices** (set in Stripe; changeable without code; existing subscribers keep their
price)

| Plan | Monthly | Yearly | Members |
|---|---|---|---|
| Individual | $5.99 | $49 | 1 |
| Family | $8.99 | $79 | up to 6 |

**Trial**
- 14 days, one per person, started from a "Start free trial" button (not
  automatically at sign-up, so people who join only for an event stay free).
- No card required to start. During the trial the household has `plan = family`
  and subscription status `trialing` (full Family-level access). At the end the
  household picks a plan and pays, or reverts to free (`plan = none`). Picking
  Individual follows the downgrade rule below.

**Free account can**
- Create an account and profile; add, accept and remove friends; block and report.
- Join events by invite and use everything inside them: suggest recipes (typed or
  imported), vote, claim dishes, scale, view and print their own grocery list.

**Subscription required to**
- Use the household recipe library, planner, grocery lists, and price book.
- Import recipes outside events; scan receipts.
- Create events; invite household members (Family).

**Rules**
- Entitlement is per household: active when the subscription status is
  `trialing`, `active`, or within the grace window.
- Failed payment: Stripe retries and emails the user; **7-day grace period**, then
  paid features lock.
- Locked households keep all data. Recipes stay viewable; planning, lists, imports
  and price book are locked. Resubscribing restores everything. Data is deleted only
  when the user deletes their account.
- Event imports: **20 per event**, counted against the host household's AI usage.
- Lapsed host: events they created stay fully usable until **7 days after the
  event date**; no new events.
- Family → Individual downgrade is allowed only once the household has one member.

---

## 7. Features

### 7.1 Recipe library (step 1)
- Add manually, edit, delete (with confirmation; deleting removes future planned
  dinners that use it and shows which dates were affected).
- **Include in meal plan / Not included** toggle on every recipe; auto-fill only
  draws from included recipes.
- Source line ("From: alexandracooks.com" or a cookbook name), editable and
  removable. Importing a link already in the library prompts "You already have this
  recipe."

### 7.2 Planner (step 1)
- Horizon: 1 or 2 weeks, starting on the household's week start day.
- Fill order for each new period:
  1. Pins place their recipe on matching dates (weekly, or every 14 days from the
     anchor date).
  2. Leftover nights are marked `leftovers`.
  3. If auto-fill is on, remaining dinner nights are filled from included recipes,
     skipping any recipe served in the previous 14 days when enough others exist
     (the current app's no-repeat rule), falling back to the least-recently-used.
- Manual changes (swap, move, clear, set scale) are never overwritten by auto-fill.
  A "Re-fill" action redraws only `auto` nights.
- Scale per dinner: 1x, 2x, 3x, 4x.

### 7.3 Grocery list (step 1)
- One list per plan period (weekly with a 1-week horizon, two-weekly with 2),
  built from that period's dinners: ingredient quantities × scale, summed per
  item, rounded up to whole packages, grouped by category.
- Check-offs, extra items, per-store total using the price book (store picker).
  Items with no price at the chosen store are listed as "no price yet" and left out
  of the total.
- Print view (web) and shareable PDF (phones). Works offline (Section 12).

### 7.4 Price book (step 1)
- Household-defined stores; a price per item per store, with date and origin.
- Typed in by hand in step 1; also filled by receipt scanning in step 5.

### 7.5 Friends and events (step 4)
- Find people by username or email; request → accept; remove; block; report.
- Event: title, date (required — the lapsed-host rule counts from it), host,
  members. Invite friends in-app, or send a link to
  someone not yet on the app (they sign up free to join).
- Members suggest recipes (typed or imported, cap 20 imports per event), vote, and
  claim "I'm bringing this" with a scale. Each member gets a grocery list for the
  dishes they claimed, printable.
- Event recipes are snapshots, so later edits to someone's library don't change the
  event. Content is visible only to event members.
- Block and report exist because Apple requires them for apps where users see each
  other's content (App Store guideline 1.2).

### 7.6 Receipt scanning (step 5)
1. User photographs a receipt.
2. AI extracts store, date, line items, prices; applies coupon/discount lines to
   the item they follow; reads weighed produce as price per lb.
3. Lines are matched to household items using that store's saved aliases first,
   then AI suggestions. Unmatched or uncertain lines are shown for confirmation.
4. Confirmed matches become `store_item_aliases`; prices are written to the price
   book with `origin = receipt`.
5. Receipt photos are deleted after 30 days.

---

## 8. Recipe import (step 2; validated in step 0)

All imports end on the same **review screen**: title, servings, ingredients (each
with its matched item, or "new item"), steps, source. Nothing is saved until the
user approves it.

### 8.1 Link
1. Edge Function fetches only the URL the user pasted, once, like a browser.
2. Read the page's embedded schema.org `Recipe` data (JSON-LD) when present.
3. If absent or incomplete, Claude extracts the recipe from the page text.
4. Ingredient lines are parsed into amount, unit, item and matched to the
   household's catalog.
5. Known failures (paywalled or bot-blocking sites) show the fallbacks: paste the
   recipe text, or upload a screenshot.

### 8.2 Photo
- 1–4 images (cookbook pages, handwritten cards, screenshots), read by Claude
  vision. Photos are stored privately with the recipe.

### 8.3 Video
1. **Link pasted:** read what the platform officially allows — for YouTube, the
   video description via the YouTube Data API. If it contains a recipe, use it; if
   it links to the creator's site, run link import on that URL.
2. **Otherwise:** ask the user to upload the video file (saved or screen-recorded).
   The app never downloads videos from TikTok, Instagram or YouTube.
3. Server pipeline: speech-to-text transcript + text read from sampled frames →
   Claude builds the recipe. Amounts the cook didn't state are flagged as estimates.
4. The uploaded video is deleted after processing.

### 8.4 Import validation test (runs in step 0)
- **Test set:** ~50 links (Allrecipes, Food Network, Serious Eats, Budget Bytes,
  personal blogs such as Alexandra Cooks, Pinterest-linked blogs, 2+ paywalled
  sites, TikTok and Instagram links), ~20 photos (including the owner's recipe
  cards), ~15 videos (YouTube, TikTok, Instagram).
- **Method:** build only the extraction Edge Function (no app screens); run every
  case on Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5; score each result correct /
  small fix / failed; record cost and time.
- **Pass bar:** ≥90% of links, ≥80% of photos, ≥80% of videos correct or small-fix;
  under ~10 s per link or photo; average cost under ~5¢ per link or photo and
  ~10¢ per video.
- **Outcome:** picks the model per import type. If the bar isn't met, fix the
  extraction before step 1 continues.
- The test set is kept as a regression suite (Section 11).

---

## 9. Updates and releases

- Every change: branch → pull request → automated tests → preview link.
- Merge → deploys to staging → owner checks → promoted to production.
- Database changes are versioned migration files, applied to staging first, then
  production. Production data is never edited by hand.
- Feature flags let a feature ship switched off, then turn on for the owner or a
  few testers, then everyone.
- Phone apps (step 6+): JavaScript-only changes ship over the air with EAS Update
  (no store review); native changes need a new store build and review (~1–2 days).
- Rollback: redeploy the previous web version; republish the previous EAS Update.

---

## 10. Costs

Planning ranges, not quotes. Prices checked December 2026; re-check at Setup.

### 10.1 Upfront

| Item | Lean | Comfortable |
|---|---|---|
| Owner time (Claude Code, ~10–15 hrs/week) | ~4–7 months through step 6; launch at roughly the midpoint | same |
| Security review (step 3) | $1,500 | $5,000 |
| App Store submission help (optional, step 6) | $0 | $2,000 |
| Logo and app icon | $0 | $1,500 |
| Privacy policy and terms | $0–200 | $1,500 |
| Business entity (if not using an existing one) | $0 | $500 |
| Apple Developer ($99/yr) + Google Play ($25 once) | $124 | $124 |
| Import test AI spend, domain | ~$50 | ~$50 |
| **Cash total** | **~$1,700–2,000** | **~$10,700** |

### 10.2 Monthly fixed
- While building: $0–50 (free tiers).
- After launch: ~$75–150 — Supabase Pro + second project (~$35), web hosting
  ($0–20), transactional email ($0–20), error monitoring ($0–26), EAS Starter once
  store apps ship ($19), domain and Apple fee averaged (~$10).

### 10.3 Per subscriber
- Stripe processing + Billing (0.7%): ~6–9% of revenue.
- AI: ~30–55¢ per subscriber per month (Sonnet-class pricing; set by the import
  test).
- Stripe Tax: 0.5% where collecting. Software subscriptions are taxable in some
  states; collect in the home state from launch and in other states once their
  thresholds are reached. Confirm with an accountant before step 3.
- After step 6: Apple/Google 15% on in-app subscriptions (small-business
  programs); RevenueCat free to $2,500/mo tracked revenue, then 1%.

### 10.4 Illustration (web subscriptions, ~$5.50 average per subscriber)

| Subscribers | Revenue/mo | Costs/mo | Kept/mo |
|---|---|---|---|
| 100 | ~$550 | ~$160 | ~$390 |
| 1,000 | ~$5,500 | ~$1,000 | ~$4,500 |
| 5,000 | ~$27,500 | ~$4,500 | ~$23,000 |

---

## 11. Testing

All automated suites below run in GitHub Actions on every pull request and must
pass before merge, except the import regression suite.

- **Logic unit tests:** auto-fill uses only included recipes; weekly and biweekly
  pins land on the right dates; leftover nights; no-repeat rule; scaling; grocery
  summing and package rounding; per-store totals; entitlement rules (trial, grace,
  lapsed host, event import cap).
- **Parity check (step 1):** the owner's migrated recipes and a fixed plan produce
  the same grocery quantities in the new app as in `index.html`.
- **RLS tests:** as user A, attempt to read and write household B's and a foreign
  event's rows — all must fail. Free user: cannot create recipes or events; can use
  an invited event fully.
- **End-to-end (browser):** sign up → add recipe → plan a week → grocery list →
  print; subscribe with a Stripe test card; two-user event invite flow.
- **Stripe:** test mode with replayed webhooks — payment succeeded, failed,
  subscription canceled, trial ending.
- **Import regression suite:** the Section 8.4 set, run nightly and whenever the
  prompt or model changes (costs real money, so not per PR). Per-PR tests use a
  mocked AI response.
- **People:** the owner's household uses each step first; a short manual release
  checklist before each production deploy.

---

## 12. Error handling

- **Import fails or times out:** plain message plus fallbacks (paste text, upload
  photo, upload video). Nothing is saved without review-screen approval.
- **Import cap reached:** message stating the cap and what still works.
- **Offline:** the current plan and grocery list are cached on the device and usable
  without signal; check-offs queue locally and sync when back online.
- **Concurrent edits:** Supabase Realtime pushes changes to all household members;
  the same field edited twice resolves last-write-wins.
- **Payment failure:** Stripe Smart Retries + email; 7-day grace; then lock
  (Section 6). Data is never deleted for billing reasons.
- **Monitoring:** error tracking in the app and Edge Functions; alert when the
  Stripe webhook fails; monthly AI spend cap with an email warning at 80%.
- **Account deletion:** removes the user's data. A household owner must transfer
  ownership or delete the household first.

---

## 13. Out of scope

- Store connections of any kind (Kroger, Walmart, Amazon/Whole Foods, Aldi, Costco,
  Sam's Club, Instacart). Research (Dec 2026): only Kroger offers public price and
  cart APIs; Walmart is read-only affiliate data; Amazon requires an active
  affiliate with recent sales; Aldi, Costco and Sam's Club have no public API;
  Instacart's platform can't target a store or return prices and reportedly isn't
  accepting applications.
- Organic / lowest cost / lowest cost-per-ounce selection.
- A shared starter recipe library.
- Downloading videos from social platforms.

---

## 14. Open items (each has a step that must resolve it)

| Item | Resolve by |
|---|---|
| App name and domain | Before step 3 (launch) |
| Speech-to-text vendor and its price | Step 0 (import test) |
| TikTok's terms for reading a video's caption via its embed API | Step 0 |
| Current Supabase, EAS, Stripe Billing/Tax prices | Step 0 |
| Sales-tax obligations (accountant) | Before step 3 |
| Status of Apple's commission on US external payment links (Supreme Court case pending) | Before step 6 |

---

## 15. Next step

Write the implementation plan for **step 0 (Setup + import validation test)**.
Step 1 (Foundation) then gets its screen-level spec and its own plan.
