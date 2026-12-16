# add-recipe reference

Everything here comes from how the app and earlier recipe sessions actually work. If this file and the code disagree, trust the code and fix this file.

## Where recipes live in index.html

| What | Where | Notes |
|---|---|---|
| Other Recipes | `OR_BUILTIN` | Never enters the rotation or grocery lists |
| Other Recipes tabs | `OR_DEFAULT_CATS` | `{id, name}`. Users can also add tabs in the app; those live in saved data, not code |
| Dinner recipes | `R` | The rotation pool is `allRecipeKeys()` |
| Dinner tags | `REC_DEFAULT_CATS` | `{id, name}` |
| Grocery catalog | `GITEMS` | Purchasable items, grouped by `sec` |
| Staples | `STAPLE_DEFAULTS` | Items linked by `staple:"key"` on a `GITEMS` entry |

## Other Recipes entry

```js
"dessert-some-recipe":{cats:["dessert"], title:"Some Recipe", serves:"12", src:"example.com", url:"https://example.com/some-recipe/",
  ing:[{heading:"", rows:[
    {text:"2 cups flour"},
    {text:"1 tsp salt"}]}],
  steps:[
    "Step one in plain words.",
    "Step two."],
  note:"Free text. Use \n\n between paragraphs."},
```

- Key: lowercase kebab-case, starts with the main tag id, unique across `OR_BUILTIN`.
- `cats`: tag ids. More than one is fine (garlic bread is in Sourdough and Appetizers). At least one is required.
- `ing`: groups of `{heading, rows:[{text}]}`. Use an empty heading when the source has no sections. Use real headings when it does (Levain, Dough, Glaze).
- `src` is the site's domain. `url` is the original link.
- `note`: where the entry differs from the source, source contradictions, tips and storage that the source gives, and any How-To links as `**Label:** https://...` on their own lines.
- A new tag means appending `{id:"x",name:"X"}` to `OR_DEFAULT_CATS`. The id is a lowercase slug.
- Strings are JS strings. Escape double quotes, and keep the file's curly or straight punctuation consistent with its neighbors.

## Rotation entry

```js
salmonbites:{title:"Honey Garlic Salmon Bites", serves:"4", src:"reciyo.com", url:"https://...", cats:["seafood"],
  ing:[{heading:"", rows:[
    {text:"1.5 lbs fresh salmon fillets, skinless", item:"Salmon", qty:1.5},
    {text:"1 Tbsp olive oil", item:"Olive oil", qty:0.05},
    {text:"Salt and black pepper, to taste", item:null, qty:0}]}],
  steps:["..."]},
```

- Key: short, lowercase, no hyphens, unique across `R`.
- `cats`: ids from `REC_DEFAULT_CATS`. Several are fine.
- Each row has `text` (as written for the cook), `item` (a `GITEMS` name, spelled exactly, or `null`), and `qty`.
- `qty` is in the purchase unit of the item, not the recipe unit. 1.5 lb of salmon is `1.5` when the unit is `lb`. 1 Tbsp of olive oil is about `0.05` of a bottle. Amounts of items bought by the package are summed across planned meals and rounded up to whole packages. Items with `divisible:true` (meat by the lb) stay fractional.
- Pantry basics and spices the user does not buy per recipe: `item:null, qty:0`.
- Look for an existing `GITEMS` entry first (search by name and by obvious synonyms). Reuse it. Never add a near-duplicate.
- New `GITEMS` entry: `{n:"Name", sec:"<an existing sec string, copied exactly>", price:0.00, unit:"lb", divisible:true}`. Add `staple:"key"` instead of `price` only when it truly is one of the `STAPLE_DEFAULTS`. Insert it inside its section group.
- The price is an estimate. Say so in the report, per item.
- Every new `GITEMS` entry must be referenced by at least one recipe row. Orphans were cleaned out before; do not add any.
- Dinner `R` entries have no free-text `note` field in the older entries; check a neighbor before adding one.

## Judgment calls

- Anything the user calls "dinner", "rotation" or "meal plan" and then picks Rotation for goes in `R`. The user's first question answer decides. Do not second-guess it.
- A recipe that is a technique guide with no real quantities (a steak guide, a tallow how-to) still goes in Other Recipes. For Rotation it cannot work without quantities. Tell the user it needs real numbers instead of inventing them.
- Serving counts that look wrong (a card that says 1 serving for 6 potatoes) are left blank and flagged.
- Do not touch Firebase, `localStorage` data, `recipeEdits`, or saved cycles. Recipes added through the app's own form are stored separately and are not your concern.
