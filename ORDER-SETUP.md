# Dev order system — activation and acceptance
This branch uses **devCarts, devOrders, devInventory, devSkuAvailability, devSkuRemaining and devStoreConfig** in the existing trendzzz-corridor Firebase project. Production inventory, skuAvailability and skuRemaining remain unchanged. Dev stock starts from the currently published dev catalogue ceilings, not copied live overrides. Existing Auth/customer profiles are shared; use a dedicated test account and do not publish actual customer orders from dev.
 
## Activate
1. Back up the currently deployed rules, then compare them with the complete root firestore.rules. If the console has changed since the provided rules, merge the additive dev matches rather than overwriting unrelated changes. Paste the entire file at Firebase Console → Firestore Database → Rules → Publish.
2. Cloud Functions require Blaze billing and a suitably authorized project account. Clone the repo locally, switch to dev, then run from the repository root:
```sh
git switch dev
git pull --ff-only origin dev
npm install --prefix functions
npx firebase-tools login
npx firebase-tools deploy --only functions:tzc-dev-orders --project trendzzz-corridor
```
The functions codebase is isolated and uses callable endpoints tzcDevMutateCart, tzcDevPlaceOrder, tzcDevOrderStatus and tzcDevCheckoutSettings in us-central1. The predeploy hook copies the current inventory/profile validation modules. No service account keys are needed in GitHub. Cloud Functions must be able to fetch the trusted fixed dev catalogue URL. Do not change CORS or URL to allow arbitrary customer-provided sources. Deploy rules separately; do not delete existing functions or change live collections. The Cloudflare static build remains unchanged.
3. On the dev admin dashboard, sign in with your existing admin custom claim, enter the correct business WhatsApp number with country code, save it. No number has been guessed. Until configured, Place order fails closed and retains the bag.
4. Open dev in a separate test browser/account. Verify email and profile. Add an item, inspect the admin cart and another browser session, change quantity, remove, add again, review checkout and place a test order. The order is saved and bag cleared atomically before WhatsApp opens. The WhatsApp text contains product name, colour, size, quantity, order ID, name and piece count, never a price or amount. Customer must tap Send. If navigation fails, My Account shows the saved request and WhatsApp link.
5. Confirm only test orders. Verify exact SKU quantity deduction, repeated action no-op, cancel before dispatch restores once, shipped/delivered cannot be cancelled automatically, manual refund required for paid cancellation. Check two competing requests for last unit; only one can confirm. Test customer cannot read another customer or write orders/stock. Confirm rules reject unauthorized client writes. Use Firebase Emulator Suite / integration tests before accepting real orders.

## Design decisions
- Server cart per verified UID, revision-based concurrent edits; legacy local browser bags not automatically migrated because ownership is unknown. Existing localStorage is untouched. Saved cart prices are estimates; checkout revalidates exact unit prices and stock from the trusted dev catalogue and transactionally reads current dev overrides. No stock is reserved before admin confirmation.
- A deterministic UID+cart revision order document prevents duplicate submissions, including retry after an uncertain response. Orders and clearing the cart commit together. Store amount as integer paise. No payment gateway, no refund automation, no shipping fee calculation. Shipped orders require a separate return workflow (not automatic cancellation).
- Confirm/cancel stock and status in one server transaction. A changed or missing SKU identity/ceiling blocks an unsafe restoration until the admin reviews physical stock. Catalogue publication itself is external to Firestore; do not republish or manually correct stock while processing a sale. The admin inventory editor remains an authorized manual correction mechanism; do not use it to deduct a confirmed order a second time.
- Dashboard lists newest 200 orders and carts with live listeners; metrics based on those windows except profile count. Customer history shows their own orders. Admin cart amounts are last saved estimates. No marketing messages to abandoned carts; customer contact is for service/order requests. 
- No production promotion without a separate review of data namespace, functions endpoint, trusted catalogue URL, config and rules. 
- Source-level focused tests are in tests/order-core.test.mjs. Real Auth, rules emulator, concurrent Firestore transactions, billing, functions deployment and Cloudflare browser end-to-end test require the owner's environment.

Run `node --test tests/order-core.test.mjs tests/order-handlers.test.mjs` for focused tests. Handler tests use a serialized in-memory transaction adapter, not a Firestore emulator. Monotonic cart versions guard against stale responses.
