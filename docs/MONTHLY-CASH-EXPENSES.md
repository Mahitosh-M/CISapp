# Month-end expense close

The linked expense and break-even report closes the previous calendar month at 00:10 Asia/Kolkata on the first of each month. The scheduled close creates cashExpenseClosings/{month} once. Repeated execution returns the saved close. Later expense corrections do not alter it.

Opening either app or reloading the report only reads saved summaries; it never scans or recalculates source expenses. Current months and missing closes show Not closed and are excluded from closed-period profit. Existing historical cashExpenseMonths snapshots can appear as Earlier snapshot without rebuilding source data. The former syncMonthlyCashExpenses write trigger is removed during release. Cashapp expense entry and ordinary cash reports continue normally.

ASHOKA, SMPA and combined views use the app colors with interactive shop illustrations and money-flow maps. Selecting a shop, month or flow node reuses loaded data.

CISapp subtracts operating expenses and EMI separately from invoice gross profit. Stock purchases remain visible as cash outflow and are not deducted again from gross profit. Estimated credit cost remains separate.

The callable requires an active Admin and accepts 1–24 months. Only the scheduled close queries source expenses, with a 10,000-record transaction limit. Emulator tests cover authorization, concurrent immutable closing, later source changes, current-month rejection and read-only report loading. Browser checks cover mobile layouts, pending-month exclusion and local-only visual interactions.
