# Google Analytics 4
Measurement ID: G-5HQ9PDL828. Google tag loader follows the supplied gtm.js installation. A single shared script is included immediately after head on the ten public storefront pages. Firebase Authentication and Firestore are unchanged. Private account, admin and tracking pages and the living-home preview are excluded.

## Development test
1. In GA4 keep Enhanced measurement disabled for now, particularly outbound links and form interactions, because WhatsApp URLs may contain order information. Verify that only the intended GA destination is connected and Google signals/advertising features are disabled.
2. Open https://trendzzzcorridor-dev.trendzzzcorridor.workers.dev/?analytics_test=1 in the same tab used for testing. Accept analytics.
3. Check Tag Assistant and GA4 DebugView for page_view. Use the GA4 Developer traffic filter if desired to exclude debug events from ordinary reporting (configure and verify before testing; otherwise debug events can enter reports). This uses the existing property, not a separate test property.
4. Check another storefront page, decline in Analytics preferences, verify that no new GA requests occur after reloading, then accept again. Test admin/account pages and normal dev visits for no tag. To exit test mode open the dev URL with ?analytics_test=0 or close the tab.
5. Inspect network payloads to confirm no personal data; page_location and referrer are sanitized and private routes excluded. Product ID and colour are allowed on detail pages; other query parameters, including UTM values, are omitted deliberately from the explicit page_location value for this initial privacy-oriented setup.
6. After validation, owner merges dev into main. Production domain activates after consent, with no test flag. Standard page measurement only; e-commerce events are not implemented in this commit.
7. Keep this note and the privacy policy in sync with actual analytics settings. Live deployment and GA event receipt need verification.
