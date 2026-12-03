# Saved Collections push to Salesapp

CISapp maintains salesCollectionSummaries/{customerId} on relevant customer, invoice, payment and credit-day policy changes. Each refresh rereads only the affected customer's current records in a transaction, making duplicate or out-of-order trigger delivery safe. Source financial records are never modified. Summaries contain customer details, total pending, unpaid totals grouped by due date, last payment date and normal order dates.

Date buckets exactly follow the Collections page rule: total customer outstanding minus unpaid invoices due today or later. They naturally age into overdue balances without daily history scans. Summary calculations use the same financial mappers, due-date, payment allocation, discount and late-charge helpers as Collections. Settings changes prevent publication until the stored policy keys match.

copyCisCollectionsToSales checks Salesapp state and Check requests every five minutes. It reads CISapp saved summaries only at noon IST, initial startup, or a queued Admin/Staff Check. The copy never queries original customers, invoices or payments. Daily reads are one summary per customer plus initialization and policy documents. Incremental maintenance still reads affected customer records when changes occur.

The copy preserves promises, promised amounts, notes, revision counters and dismissed order follow-ups. Confirmed zero balances remove calling records. Staff continue reading Salesapp only. A transaction lease prevents overlapping copies.

The user explicitly approved cis-sales-copy@cisapp-236ab.iam.gserviceaccount.com with roles/datastore.viewer on CISapp and roles/datastore.user on Salesapp, each conditioned to the default database. These database-wide data grants are broader than calling collections; application code limits writes to calling queues, order follow-ups, sync state. No private key, password, project-admin grant or Authentication management is used. The incremental source triggers use CISapp's existing runtime identity. The retired GitHub password worker must not run concurrently.

One-time initialization builds current customer summaries after deploying triggers and records collectionSummaryState/current.initialized. Browser clients cannot read or modify these server-only derived collections under the existing deny-by-default rules.

Validation: frontend/Functions builds passed; four emulator cases cover canonical calculations, date rollover, legacy payment links, source deletion, credit-policy changes, promise preservation, full-payment removal, next-noon payment confirmation and a guard that throws if the daily copier reads raw source collections.

Deployment verified on 2 December 2026: all four summary triggers and the push worker are ACTIVE. Initialization produced 96 saved customer summaries. A live worker run successfully copied and verified all 59 overdue customers using 98 source summary/state/policy documents, with no invoice or payment history scan. Cloud Scheduler is enabled in Asia/Kolkata. The scheduler now runs only at noon; there are no manual requests. The password-based GitHub schedule is removed from Salesapp main.

## Superseding daily snapshot release — 3 December 2026

Source summaries now rebuild only at 11:58 AM IST, using a frozen per-day generation. The four earlier per-change triggers have been removed from production. The noon copier reads that generation and retries if it is not ready. See DAILY-CALLING-SNAPSHOT.md for shared promise and critical-payment behavior. Both deployed schedules and functions were verified ACTIVE/ENABLED; no manual source scan was run for release verification.
