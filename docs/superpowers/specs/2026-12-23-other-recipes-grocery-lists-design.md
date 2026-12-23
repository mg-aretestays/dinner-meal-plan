# Other Recipes on the grocery lists

## Request
Each Other Recipes detail page gets checkboxes for the Cycle A and Cycle B grocery lists.
At rotation, A's checks clear and B's checks become A's. Ingredients merge with the dinner
items and are priced (option 2, chosen 2026-12-23).

## Picks and rotation
- Picks are stored per 14-day period (`mp_orPicks_<period>`), the same way grocery check-offs
  are. Rotation needs no migration: B's period becomes A, and the old A is no longer read.
- Picks sync through Firebase as `orPicks`, keyed by period.
- A pick adds 1 batch.

## Ingredient matching
Each ingredient line is 1 of 3 things:
- `item` + `qty` (purchase units): merged with dinner quantities, rounded up, priced.
- `item: null`: left off (water, sourdough starter, tools, salt, pepper, small dried spices).
- no `item` property: listed as written under the recipe's name, with no price. Nothing is
  dropped without someone choosing to drop it.

Built-in recipes ship matched. A saved copy of a built-in (tag edit, text edit) inherits
matches from the built-in by line text. "Match grocery items" on the detail page changes any
match, including for user-added recipes, and can create a new grocery item.

## Checked items
If adding a recipe raises the quantity of an item already checked off on that list, the item
is unchecked, because there is now more to buy.

## Not included
Serving multipliers for Other Recipes.
