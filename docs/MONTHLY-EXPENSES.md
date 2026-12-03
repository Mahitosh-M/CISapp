
## Historical closes restored — 3 December 2026

The monthly close schedule was installed after the prior month boundary, so no historical close existed. A one-time consistent-snapshot backfill created only missing cashExpenseClosings documents for August through November 2026 (50, 66, 68 and 63 expense records respectively), using the canonical monthly expense calculator and create-only preconditions. No source expenses, balances, transfers or adjustments were changed. December remains open until 1 January 2027 at 00:10 IST. Transfers and manual cash corrections use separate source collections and do not enter operating expenses or the CISapp profit deduction.

CISapp break-even now labels the result Profit after expenses and removes obsolete fixed-cost computations from its monthly row preparation. Primary profit is gross invoice profit minus Cashapp operating expenses and EMI, excluding purchases. Nine Analytics/expense tests and seven Cashapp accounting/expense tests passed; production TypeScript/Vite build passed.
