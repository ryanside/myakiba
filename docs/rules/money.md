# Money

## Spend

- Every page computes Spend and Unpaid Costs from `apps/server/src/lib/order-money.ts`. Paid is the Order's alone and covers its items and fees: a Paid Order's whole Order Total is Spend and an Unpaid Order's is Unpaid Costs, so Spend plus Unpaid Costs is always the Order Total and every Order is Paid or Unpaid.
- Collection Spend counts an Owned Collection Item's price when the item is outside an Order or its Order is Paid, so no price is both Spend and Unpaid Costs.
- Unpaid Costs is what is still owed: it counts every Unpaid Order on the Dashboard's Overview tab and on Expenses, where a Shop filter narrows it and a date range does not. On the Orders page it counts only the Unpaid Orders that the page's filters list, date filters included, and on the Dashboard's Monthly tab and the Calendar it counts only the Unpaid Orders whose Order Release Date falls in the month shown.
- A Calendar month's Order Total and Unpaid Costs match the Orders page filtered to that release month and Paid value, and Wishlist releases add nothing to them.
- No production server file decides paid or unpaid money from a status, and none writes its own `paid` test.

Enforced by: `apps/server/src/routers/unpaid-agreement.test.ts`, which reads the Dashboard, the Orders page, the Calendar, Expenses, the Collection page and Analytics through their routes. A new reader that writes its own paid test is judgment.

## Fields

- Amounts are stored times 100 in every currency.
- A money field opens with the text `moneyDraft` or `priceDraft` in `apps/web/src/lib/money-input.ts` makes from the stored amount and its currency: a whole amount in a currency written without decimals, such as yen or won, opens without them, and a stored fraction opens as it is, so the field shows the exact amount it saves. Every field takes and shows up to two decimals. It saves the amount it shows.
- `apps/web/src/lib/money-text.ts` reads every edit and paste, and is the only place that decides what a separator means.
- In text the field wrote, the locale's separators mean what the locale says and the currency symbol holds none, so Backspace on `$1,234` leaves `$123`. A dot typed in a currency that writes its decimals with one starts them for sure, and a third digit is ignored: `12.999` dollars is 12.99. Any other typed separator starts the decimals until a third digit after it shows that it groups: `12,50` is 12.50 and `1,234` is 1,234, in dollars and in euros. In a currency without decimals only its own decimal separator does that and the other one only groups, so `50,000` and `50.000` are both 50,000 dong.
- A paste is read from its whole text, in every currency: the last of two different separators starts the decimals, a repeated one groups, and a single one before exactly three digits groups, unless only zeros stand before it. Any other single one starts the decimals, but in a currency without decimals only its own does.
- The field's value holds the amount. `apps/web/src/components/ui/mask-input.tsx` keeps two facts beside it: that the decimals on show began at a separator that may group, until any other edit, a blur, or a value or currency set from outside, and the raw text of an input method while it composes. An amount set from outside always wins.
- The browser check runs with `bun run e2e` in `apps/web` and needs Playwright's Chromium, Firefox and WebKit.

Enforced by: `apps/web/src/components/whole-amounts.test.tsx` covers the inline cell, typed key by key, the fees popover, Edit Item and the Collection's Price filter, `apps/web/src/components/typed-amounts.test.tsx` covers amounts typed, pasted, edited and composed, in every currency, `apps/web/src/lib/money-input.test.ts` covers the opening text, and `apps/web/e2e/money-field.e2e.test.ts`, which neither `bun run test` nor CI runs, covers real browsers. A new money field that opens another way or skips the mask is judgment.
