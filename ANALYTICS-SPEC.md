# Local reliability diagnostics — AI Neural Reader 1.1.2

## Store-build privacy boundary

The extension does not create a product-event log and does not record timestamps, visited AI services, URLs, page titles, chat names, selected voices, message text or user identifiers. It has no analytics endpoint, analytics SDK or telemetry upload.

Version 1.0.9 removes the legacy `analytics` and `localUsageCounters` keys during extension initialization so an upgrade does not retain the 1.0.8 event history.

## Extension counters

`chrome.storage.local` contains only the numeric object `localReliabilityCounters`:

- `requests` — attempted synthesis requests;
- `successes` — successful synthesis responses;
- `failures` — failed synthesis responses, excluding user cancellation;
- `cacheHits` — responses served by the local helper cache.

These aggregates measure reliability of the disclosed speech feature. They contain no per-event records and cannot reconstruct when or on which site the extension was used. The user can clear them from Settings.

## Helper `/stats`

The optional `GET /stats` endpoint is token-protected and available only through the loopback helper at `127.0.0.1:8765`. It returns the same four in-memory aggregate totals for the current helper process: requests, successes, failures and cache hits.

The endpoint stores no timestamps, text, URLs, site categories, character counts, languages, voices, backends or identifiers. Its counters and bounded audio cache are cleared when the helper restarts. A request without the 6-character Helper token returns HTTP 401.

## Chrome Web Store Dashboard

After publication, use the Store's own reports for installs, uninstalls, impressions, weekly users, versions, ratings and reviews. No additional analytics SDK is included in the extension.

Chrome Web Store Limited Use permits data necessary for a disclosed single purpose and related reliability measurement, while collection or use of browsing activity is prohibited unless required for a prominent user-facing feature. The 1.0.9 diagnostic design deliberately avoids browsing-activity logging.

Official references:

- [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use)
- [User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
- [Analyze your store listing metrics](https://developer.chrome.com/docs/webstore/metrics)
