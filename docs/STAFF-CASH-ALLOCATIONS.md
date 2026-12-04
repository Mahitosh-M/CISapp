# Staff cash allocations

Admin Staff balances hide inactive or previous-assignment accounts only when their balance is zero. Their stored history is retained, and nonzero balances remain visible. All accounts still contribute to the unassigned balance calculation.

Assign negative balance to Staff attributes an existing unassigned deficit to an active Staff member of that shop. Enter a positive whole-rupee amount no larger than the deficit and a note. The Staff balance is reduced, unassigned cash increases toward zero, and aggregate shop cash stays unchanged. This records custody of existing Staff-paid spending, not another expense or inter-shop transfer. It does not automatically reimburse Staff.

A server transaction creates one allocation operation and its deterministic personal ledger entry. Replayed operation IDs return the existing result; mismatched reuse is rejected. Concurrent assignments validate the latest unassigned cash. The client retains the pending request ID for identical retries across same-tab refreshes and disables submission while saving.

Recent allocations starts with the latest three operations for the selected shop. Load 5 more fetches the next five using a cursor and deduplicates operation IDs. Only the recent head is subscribed live. Notes use a dash separator. Backend emulator validation: 18 passed, including duplicate requests, conflicting replays, concurrent positive/negative allocation, unchanged shop totals and no duplicate source expenses/transfers. Frontend and Functions production builds passed.

Compact layout browser checks passed at 390px and 850px widths: no horizontal overflow, a 304px allocation form, history expansion 3 → 8 → 13, inactive zero balances hidden, and one negative-assignment request. The form only offers active Staff for new allocations; former Staff with nonzero balances remain available for cash returns.
