# Direct Collections copy to Salesapp

The Collections page and server worker share `src/utils/collectionRows.ts` and the same document mappers, due-date settings, payment allocation, discounts and late-charge handling. Salesapp receives the resulting amounts and does not recalculate them.

The proposed `copyCisCollectionsToSales` worker runs in CISapp. Every five minutes it checks only Salesapp state and Check requests. It reads CISapp once after noon IST, on initial setup, or when an Admin or Staff requests Check. Customer queues and order follow-ups are stored in Salesapp. Copying preserves promises, notes, revision counters and dismissed order follow-ups. A confirmed zero total removes the customer from the calling queue. The source read is a bounded consistent read-only transaction.

Deployment is pending explicit approval for a dedicated keyless service identity: `cis-sales-copy@cisapp-236ab.iam.gserviceaccount.com`. Its proposed access is `roles/datastore.viewer` on CISapp and `roles/datastore.user` on Salesapp, each conditioned to the `(default)` database. It receives no project administration, Authentication management, private keys or passwords. Firestore server IAM applies at database scope, so its data permissions are broader than individual calling collections; application code restricts its writes to calling queues, order follow-ups, sync state and check requests.

Automatic approval review rejected this permanent access change because the data-copy request did not explicitly approve the cross-project security-boundary change. No identity or IAM grant was created and the worker was not deployed.

On 2 December 2026 an authorized one-time copy used the existing signed-in operator, with no IAM changes or source writes. It verified 59 overdue customers (23 MASKI / ASHOKA, 36 SINDHANUR / SMPA). This is a snapshot, not a running automatic sync.

Validation: frontend and Functions builds passed. Firestore emulator verifies matching overdue calculations, same-day invoice exclusion, promise/note preservation, preserved dismissed follow-ups, full-payment removal, no source writes, no source reads between scheduled slots, and manual Check processing.

After approval: grant the database-conditioned roles, deploy the worker, retire the password-based GitHub schedule, then verify a scheduled tick and an explicit Check request. Do not enable both workers concurrently.
