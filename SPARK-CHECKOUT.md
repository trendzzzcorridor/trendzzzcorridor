# Spark checkout (development only)

- Firebase Spark is sufficient. No Cloud Functions invocation or deployment is needed.
- Original advanced implementation: branch `archive/cloud-functions-orders-2026-12-07`, commit `71db4bffb8f0025a2c018c9deaee48ef10a90406`. The `functions/` directory is unchanged. Do not deploy it for Spark checkout.
- New current cart collection: `devSparkCarts/{uid}`. No legacy cart or order collection is read, imported or deleted. A current cart persists across devices using Firestore transactions and realtime listeners. It is kept after WhatsApp navigation so the admin can see it; users can remove items themselves.
- Verified customers may read/write only their own cart. Admins may read carts; stock rules remain admin-only. A cart is an untrusted enquiry, not a reservation or order. Validate availability, price, delivery and payment manually; opening WhatsApp does not send the message or confirm the order.
- WhatsApp number: +919657866233. Place order opens WhatsApp with product name/ID, colour, size, quantity and total pieces, without amounts or customer personal data. Customer taps Send.
- No online order history, automatic stock deductions, payment tracking or cancellation automation. Google Sheets and manual admin inventory remain unchanged.

## Activation
1. Before publishing rules, copy currently published Firestore rules from the Firebase console for project `trendzzz-corridor`. Compare with the repository; production shares the project. Add only the new `match /devSparkCarts/{uid}` block to existing rules inside `match /databases/{database}/documents` if other current rules are different. Do not overwrite unrelated production rules. Do not deploy functions.
2. Test owner access, other-customer denial, unauthenticated denial, unverified denial, admin list, malformed writes and customer stock-write denial in the Firestore emulator/rules testing before publishing. The added rules are not yet deployed or emulator-verified.
3. Local: `git switch dev && git pull --ff-only origin dev`; `node --test tests/spark-cart.test.mjs`. Run existing regression checks; some pre-existing sample/localStorage tests may not match the current Firebase code. Verify Cloudflare dev deploy and test two customer sessions plus admin before using live data.
4. Test add/update/remove, reload and another device, simultaneous edit conflict, empty cart, unavailable stock, admin manual inventory, WhatsApp mobile/desktop and no monetary amounts in message. Confirm production has not changed.

Admin customer directory loads profiles once per refresh. Each expanded customer subscribes to their current devSparkCarts document; closing or signing out stops that listener. Active bag count is an aggregate at refresh. No 200-cart display cap. No historical cart data or prices are shown in the customer bag.
