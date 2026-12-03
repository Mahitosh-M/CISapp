# Daily calling snapshot

CISapp builds a consistent frozen Collections summary at 11:58 AM Asia/Kolkata. The noon copier reads that saved generation only; no raw financial scans run on login or Staff responses. Four previous per-change summary triggers are removed. Daily source scans coalesce busy-day changes; quiet-day read savings versus event-driven processing depend on source history size.

The noon copy preserves shared Staff responses, promise amounts, notes and revisions. Unreachable holds expire at the next noon. Promises are view only until their date. Missed promises sort first with a CRITICAL flag. A positive cash receipt created after the promise resets to normal Call now if overdue remains; advance application and cash discount alone do not count as a new receipt. Zero overdue hides the active calling row. All Staff use the same customer document.

Payments after the 11:58 snapshot appear at the following noon. A successful daily generation is immutable and retries skip it. The copier retries when the generation is not ready; incomplete source generations are never published.

Validation: backend TypeScript build; three emulator tests covering frozen values, earliest unpaid due date, Staff field preservation, positive receipt transitions, and noon-only source access. Sales validation is recorded in its repository.
