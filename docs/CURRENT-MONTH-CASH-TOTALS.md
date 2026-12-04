# Current-month home and lifetime report totals

Home's Collections, Expenses, Transferred In and Transferred Out tiles show the current India-calendar month. Actual available cash and Staff custody balances carry forward. The four lifetime fields in shopCash are already atomically maintained by cash transactions; Admin reports read those saved values separately as All-time recorded totals. No duplicate lifetime counters or cash entries are created.

The Admin-only getCashDashboardMonth callable runs database SUM queries for payments.cashSyncedAmount (affectsShopCash=true), cashExpenses.amount, and shopTransfers.amount for each direction. Timestamp and canonical ISO createdAt values are included. All four results share a read-only transaction snapshot. It downloads no source history and performs no financial writes. Purchases and EMI remain cash expenses in the dashboard; purchases are still excluded from the separate invoice-profit calculation.

Validation: two backend emulator cases cover India-month/year boundaries, Timestamp/ISO dates, edits/deletions, shop isolation and denied Staff/inactive/anonymous access. Six Cashapp privacy/accounting tests and the production build passed. An isolated actual-component browser check verified monthly values differ from lifetime counters, colon notes, and mobile overflow.

See DEVELOPMENT.md for the main-only release guard and development branch workflow.
