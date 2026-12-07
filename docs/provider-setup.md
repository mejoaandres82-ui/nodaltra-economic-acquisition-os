# Provider setup

## Google Places API (New)
1. Create/select a Google Cloud project.
2. Enable Places API (New) and configure billing.
3. Create an API key restricted to Places API (New); keep it server-side.
4. Set `GOOGLE_MAPS_API_KEY`.
5. Set quotas and budget alerts in Google Cloud.

The connector uses Text Search (New), a narrow field mask and a maximum of 20 results per request. Google Places content is not bulk-exported or stored as a lead database. Only Place IDs are persisted; business details must be independently verified and entered by the operator or obtained from a source with suitable rights. Show required Google attribution when displaying Places content.

Official references:
- https://developers.google.com/maps/documentation/places/web-service/text-search
- https://developers.google.com/maps/documentation/places/web-service/policies
- https://developers.google.com/maps/documentation/places/web-service/usage-and-billing

## Gemini
1. Create an API key in Google AI Studio.
2. Set `GEMINI_API_KEY`.
3. Optionally set `GEMINI_MODEL`.
4. Restrict key usage and monitor quota/cost.

The screening prompt uses the Interactions API structured-output schema and requests evidence, missing information and confidence. Google recommends Interactions for new builds; generateContent is now considered legacy. Never treat a score as a purchase prediction or send outreach without human approval.

## Instagram / Meta
This repository intentionally does not scrape Instagram. To enable official Business Discovery:
1. Create a Meta developer app and configure the required Instagram Graph API product/use case.
2. Connect an eligible Instagram professional account and associated Meta assets.
3. Obtain the necessary permissions, app review and long-lived access token for the intended use.
4. Set `META_ACCESS_TOKEN`, `META_GRAPH_VERSION` and `INSTAGRAM_BUSINESS_ACCOUNT_ID`.
5. Verify the target-account eligibility and current API field/permission requirements before each production rollout.

Business Discovery is not a general-purpose endpoint for arbitrary private or personal accounts. Do not collect DMs, credentials, cookies or sensitive personal data.
