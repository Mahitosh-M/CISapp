# CIS Dispatch: simple onboarding guide (Maps version)

**Who this is for:** shop staff, shop managers, Dispatch Admins and drivers.

## The simple idea

Think of Dispatch like getting a parcel from a shop to a customer:

1. A shop saves an invoice and says, “This needs delivery.”
2. Dispatch puts that delivery on a route.
3. A manager checks the plan. An Admin can arrange the vehicle and driver.
4. The driver delivers the parcel and reports any money collected.
5. A manager checks the money report and, if it is correct, posts the receipt into CISapp.

```mermaid
flowchart LR
    A[Staff: save invoice] --> B[Staff: add delivery details and map pin]
    B --> C[Manager/Admin: plan route]
    C --> D[Admin: assign vehicle and driver]
    D --> E[Driver: follow map and record each stop]
    E --> F[Driver: submit collection report]
    F --> G[Manager/Admin: check and post receipt]
    E --> H[Manager/Admin: review route report]
```

**Important:** saying a parcel is ready to deliver does not change the invoice or count as a payment. A driver's money report is not a receipt. A manager has to approve and post it.

## How many roles and users?

There are **three built-in Dispatch role types**:

| Role | In simple words | Usual access |
|---|---|---|
| **Manager** | Runs deliveries and checks collections for their shop or shops. | Sees allowed shop work; can manage dispatch, approve collections, review expenses and reconcile cash. |
| **Admin** | Looks after the whole Dispatch setup. | Both shops; can manage users, roles, vehicles, settings and route setup, as well as operational work. |
| **Driver** | Does assigned delivery work and reports collections. | Sees assigned work; records deliveries and collection reports. Cannot release a route or approve their own collection. |

There is also a **CISapp Staff account**. When it connects to Dispatch, the backend treats it as a **Manager** and limits it to the staff member's configured shop. So, in everyday terms, people often say “staff, manager, admin, driver”; in Dispatch permissions, staff uses the Manager role. There are no fixed user-count limits described here: an Admin can approve multiple accounts. Each person should use their own login.

An Admin may make a **custom role** based on Manager or Driver and turn on only permissions allowed for that base role. The protected Admin role cannot be customized. Custom roles are still one of the three role types above; they are not a fourth kind of user.

Drivers use a separate delivery-project login. An Admin must approve and link that login before it can access Dispatch. Being a CISapp Staff member does not automatically make someone a driver.

## Who does what?

### Shop Staff (CISapp Staff / Manager access)

**Your job:** make correct delivery requests from saved invoices and help keep customer details accurate.

1. Sign in to CISapp with your own active Staff account.
2. Open the invoice and save it first.
3. Choose **Mark for delivery** (or **Edit delivery** for an existing request).
4. Check the delivery address, contact, number of packages and date. Choose a weekly route and stop if one applies.
5. Save. Open **Deliveries & collections** and refresh if needed.
6. Check that the request shows as ready or in a daily draft. If it says **Needs review**, read the issue and fix the source invoice or delivery details with the right person.

**Example:** A customer orders three boxes. Save the invoice, mark it for delivery, enter the right address and three packages, then choose the Tuesday route if that is the agreed day.

**Do not:** mark an opening balance for delivery, treat a delivery request as proof of payment, or change a route that is already assigned without reviewing it through Dispatch.

**Map pin tip:** if the delivery map asks for a location, check that the pin is on the right shop/customer place before saving. A wrong pin can send the driver to the wrong place. A saved customer pin may be suggested, but check it for this delivery.

### Shop Manager

**Your job:** keep your shop's plan sensible, check exceptions and make careful decisions about driver collection reports.

1. Sign in with your own Manager-enabled account.
2. Open **Deliveries & collections** and select **Refresh**.
3. Review active requests, route drafts and items marked **Needs review**.
4. Open a daily draft, check its date and stop order, move stops if needed, and save the order. The app protects locked stops.
5. Assign the vehicle and driver, review the planned route, then release it if the trip starts at a shop in your authorised shop list. An Admin can work across both shops. Drivers cannot release routes.
6. For each pending collection, select **Review latest balances & approve**.
7. Check customer, amount, mode, reference and note. Review current invoice balances. Add a clear decision note.
8. For UPI/bank or another digital mode, independently verify the destination/account transaction and tick the verification box. A screenshot alone is not enough.
9. Approve and post a receipt, authorise an unpaid Credit delivery, or reject the report. Check the result and any unallocated amount.

**Example:** A driver reports ₹1,200 cash. The customer has ₹500 opening balance and an older invoice with ₹900 outstanding. The default allocation puts ₹500 to the opening balance and ₹700 to the older invoice. ₹0 remains unallocated. Recheck the displayed balances before posting.

**Example: extra money:** If the driver reports ₹1,500 but only ₹1,300 can be applied, the remaining ₹200 stays unallocated for follow-up. It does not automatically become an advance.

**Example: digital payment:** A driver says ₹2,000 was paid by UPI. Confirm the transaction in the receiving account using its reference, enter a note, tick independent verification, then approve. If you cannot confirm it, ask for clarification or reject; do not post it as verified.

**Plan a mapped trip:** open **Route planner**, choose **Plan route**, select the day and weekly route, then add the eligible delivery jobs. Assign a vehicle and driver. Review the map and stop order. Check that map pins are confirmed and that any marked fixed stops stay in place. Save and release the draft if it starts at a shop in your authorised shop list. If the app says a location or source detail needs review, fix it and refresh before release.

**Read a route report:** open **Route profitability** to review assigned/completed invoice value, approved fuel spending and clearly labelled estimates. Use it as an operations report, not a new accounting entry. It does not create expenses or receipts. Drivers do not get these financial figures.

### Dispatch Admin

**Your job:** set up access and dispatch resources, keep route settings accurate, and oversee the full operation.

1. Sign in with your own Admin account. Admin access covers both configured shops.
2. In Dispatch Administration, create or approve users, assign their role and authorised shop(s), and keep each account active only while access is needed.
3. Give drivers their separate delivery-project login and approve/link that exact login as a Driver. Assign a driver only to the shops and trips they are authorised to work on.
4. Maintain shops, vehicles, weekly routes, route stops and settings. Check route days and stop names before staff use them.
5. In the daily route draft, review the date and stop order. Use **Assign vehicle and driver in Dispatch** to do the assignment in the Dispatch application.
6. Confirm the right vehicle, driver, departure shop and deliveries before release. Do not release a route with missing or changed delivery details.
7. Review account changes and operational exceptions. Ask a Manager to review day-to-day collections where appropriate; Admin has the authority to review them too.
8. When a person leaves or changes duties, deactivate or update their access and reassign any active trips first.

**Example:** A new driver joins. First create/provision their driver login in the delivery project. Then approve that login in CIS Dispatch, select Driver and the correct shop(s), save, and assign them only to a suitable trip. A CISapp Staff login alone is not a driver login.

**Example: new route day:** Update the weekly route template and confirm the route's shops, ordered stops and weekdays. Requests created later can use it. Existing delivery records keep their saved route snapshot, so check those individually if they need a change.

**Set up a mapped route:** open **Route Management**. Review the route endpoints, weekday schedule, shop access and ordered waypoints. Add/check the coordinates for shop, transit and customer stops. Keep unresolved locations as drafts; confirm all needed pins before activating/releasing a route. Route history keeps earlier versions for review. A route imported from a link still needs a human to check any unresolved pins.

### Driver

**Your job:** do the assigned work, record what really happened and report collected money honestly.

1. Sign in using your approved driver login. If assigned work is missing, stop and contact your dispatcher; do not use another person's login.
2. Open your assigned trip and check the date, vehicle, departure shop and stops.
3. Before leaving, follow the local loading and handover procedure and report a mismatch to the manager. Dispatch route assignment and physical cash handover are separate records.
4. Open **Route & navigation**. Read the next destination and its instructions. The map shows saved route/customer places and the numbered itinerary. You can choose **Start foreground GPS** while the screen is open; this is optional, can be stopped, and is not saved as continuous location history.
5. If needed, tap the external Google Maps link to open navigation to that one place. Dispatch does not provide turn-by-turn driving directions or live traffic ETA. Follow road signs and safe-driving rules.
6. At each stop, record the actual outcome: delivered, partly delivered, failed, or reschedule requested, as appropriate. Add the required note or evidence when the app asks. Confirm required loading/transit waypoints when prompted.
7. While safely stopped, you may enter a manual arrival estimate. If the estimate meets the reminder threshold, choose **Show manual arrival reminder**. Acknowledge or dismiss it when appropriate. Do not use the phone while driving; reminders are not automatic traffic predictions.
8. If you collect money, submit the correct customer, amount, payment mode, reference and note against the trip. Submit it once and wait for acknowledgement.
9. Keep physical cash safe and follow your shop's handover process. A submitted claim is only a report; it is not a customer receipt.
10. At the end of the trip, follow the local return/closure and cash handover steps. Tell the manager about shortages, extra cash, failed deliveries or other exceptions.
11. Do not approve your own collection, release a trip, or promise that a receipt has been posted. A manager must review it.

**Example:** You collect ₹800 cash at a stop. Enter ₹800, choose Cash, select the correct customer/invoice reference if requested, add a short note, and submit. Give the cash to the authorised person using the shop handover process. The manager later checks and posts the receipt.

**Example: customer pays by bank transfer:** Record the reported amount, mode, reference and note accurately. Do not mark it independently verified yourself. The manager checks the receiving account and decides whether to post it.

**Map screen at a stop:** the app shows the next authorised destination and may offer a customer call link and an external map link. Confirm you are going to the right stop. If the address and pin disagree, stop and contact the manager instead of guessing.

```mermaid
flowchart TD
    A[Open assigned trip] --> B[Open Route & navigation]
    B --> C{Pin and address match?}
    C -- No --> D[Stop and ask Manager/Admin]
    C -- Yes --> E[View next stop on map]
    E --> F[Optional foreground GPS]
    E --> G[Optional external map link]
    F --> H[Reach stop safely]
    G --> H
    H --> I[Record delivery result]
    I --> J{Money collected?}
    J -- Yes --> K[Submit collection report]
    J -- No --> L[Continue to next stop]
    K --> L
    L --> M[Manager reviews and posts receipt]
```

## Common situations

| Situation | What to do |
|---|---|
| Invoice is not saved yet | Save it first. Delivery marking is a separate step after invoice save. |
| It is an opening balance | Do not make a delivery request for it. Opening balances cannot be dispatched. |
| Address or package count is wrong before assignment | Staff/Manager corrects the delivery details from the invoice workflow, then refreshes Dispatch. |
| Request says **Needs review** | Read the message. Manager/Staff checks whether the invoice was deleted, cancelled, reassigned or changed; resolve the source issue before planning it again. |
| Route draft has stops in the wrong order | Manager/Admin edits the draft order and saves it. Locked stops cannot be moved. |
| Delivery is already assigned and must change | Tell the dispatcher/Manager. Review or cancel the trip through Dispatch before changing the assigned request. |
| Driver cannot see a trip | Admin checks that the correct driver login is approved, active, assigned to the right shop, and assigned to that trip. |
| Collection amount or customer is wrong | Do not approve it as-is. Manager asks for clarification or rejects it with a note; driver and manager follow the shop's cash reconciliation process. |
| Customer has no outstanding invoices | Do not force a receipt or create an advance automatically. Manager reviews the claim and decides the next step under the shop's process. |
| Digital payment cannot be verified | Leave it unapproved or reject it with a note until it can be checked. |
| Map pin is missing or looks wrong | Do not guess. Staff/Manager checks the saved customer/invoice location; Admin checks route waypoint pins. Correct and confirm the location, refresh and review the route again. |
| GPS is unavailable | GPS is optional. Use the written address and approved external map link, or contact the manager if the destination is unclear. |
| Route map shows a line that differs from the road | The map uses saved points and geographic suggestions. It does not promise road routing, traffic-aware timing or turn-by-turn directions. Use a safe external navigation option and the real road conditions. |
| App/backend is unavailable | Do not assume a save or posting succeeded. Keep the local source information, tell the manager, and retry/refresh when service is available. Check the status before submitting again. |

## Quick rules everyone should remember

- Use your own login. Never share passwords.
- Check the customer, shop, date and amount before saving.
- A delivery request is not a receipt.
- A driver collection report is not a receipt.
- Only an authorised Manager/Admin approves and posts collections.
- Keep physical money handover separate from the app's receipt posting.
- If details do not match, pause and ask the Manager/Admin to review them.

## Map limits and live version note

The live Dispatch app includes **Route Management**, **Route planner**, **Route & navigation**, OpenStreetMap map tiles, optional foreground GPS, manual arrival reminders and **Route profitability**. The route/cost report is for Managers/Admins; Drivers do not receive invoice-cost/profit projections. The CISapp **Deliveries & collections** page is the connected invoice/collection view; drivers use the separate Dispatch app and driver login.

The map uses saved places and coordinates. It does not have address geocoding, live traffic routing, road-optimised automatic directions, guaranteed ETA, native turn-by-turn navigation or continuous/background driver tracking. GPS is only used on the open screen when the driver starts it. Arrival reminders use a driver's manual estimate.

Live status checked **22 December 2026**: Firebase Hosting reports the CISapp site `cisapp-236ab.web.app` last released on 4 December 2026 and the separate Dispatch site `delivery-28165.web.app` last released on 8 November 2026. The live Dispatch JavaScript bundle contains the map, route planner, navigation, reminder and profitability UI. The prior repository note saying this map extension was undeployed is out of date. The demo role switcher is not a secure login or a real permission check.
