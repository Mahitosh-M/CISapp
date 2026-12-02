# Monthly Cashapp expenses and break-even

Cashapp records stock purchases in Purchases, loan instalments in EMI, and running costs in Expenses. Reports show ASHOKA, SMPA and combined totals separately. Purchases, operating expenses and EMI remain separate categories.

In CISapp Analytics → Breakeven Analysis, the main position is invoice gross profit minus recorded operating expenses minus EMI. Purchases are not subtracted a second time: invoice gross profit already includes the cost of goods sold. EMI includes any principal paid, so the displayed position is after that cash deduction rather than an audited accounting net-profit measure. The existing estimated credit capital cost is shown as a further, separately labelled estimate.

The report follows the selected shop and exact date range, including partial months. Expense dates use Asia/Kolkata and the Cashapp posting date. When a Customer/Medical filter is selected, the UI explicitly identifies shop expenses as shared; choose Both for the complete business position. Estimated fixed monthly costs from Settings are not added again in this break-even panel. Other analytics sections retain their existing fixed-cost estimates.

## Shared summaries

Both apps use the CISapp default Firestore database and the Admin-only `getMonthlyCashExpenses` callable. No new cross-project identity, password or IAM grant is required. A summary at `cashExpenseMonths/{YYYY-MM}` contains both shops and daily buckets. Combined values are computed from the two shops; no duplicated combined posting is created.

Missing historical summaries are built on first Admin request. Subsequent views read saved monthly documents. A `cashExpenses` trigger rebuilds affected months when an expense is created, changed, moved or deleted. Description-only edits do not rescan expenses. Refresh explicitly rebuilds the selected months. Reconciliation reads current source records in a Firestore transaction, so retries and out-of-order events do not accumulate duplicate expenses. There is no month-end cron or requirement for somebody to open the app on the last day. Previous months remain available, including later corrections.

The server never changes source expenses, cash balances, invoices, payments or transfers. Transfers and Admin cash adjustments are excluded. Unknown legacy expense categories count as operating expenses. Invalid amounts/shops or an oversized month stop publication instead of silently reporting zero. Staff and inactive Admins cannot call the report. Each request supports up to 24 months; each rebuilt month is limited to 10,000 expense records. Timestamp and legacy ISO-string dates are supported.

## Validation

Shared calculation tests cover shop totals, EMI separation/deduction, avoiding duplicate purchase deductions, losses, paise, India month boundaries, exact partial periods and invalid data. Firestore emulator verification covers historical creation, repeated rebuilds, edits, deletion, moving shop/month, source immutability and active Admin authorization. Browser previews use local mocked data and check totals, shop filters, refresh/error states and mobile overflow. No demo production financial records were created.
