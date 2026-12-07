# NODALTRA Economic Acquisition OS

Commercial intelligence and acquisition infrastructure for discovering, screening, qualifying and onboarding restaurants, producers, suppliers and strategic allies in Querétaro, Mexico.

## Current scope
- Campaign: Querétaro municipality
- Target: 1,000 researched organizations (target only; no seeded or fabricated leads)
- Segments: restaurants, producers, suppliers, allies
- Runtime: Node.js 22+, native ESM and HTTP server
- Storage: PostgreSQL
- Providers: Google Places API (New), Gemini API, optional Instagram Graph API Business Discovery
- CRM: first-party organization, screening, campaign and activity records

## Quick start
1. Copy `.env.example` to `.env` and fill credentials.
2. Create a PostgreSQL database and run `npm run db:migrate`.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open http://localhost:3030.

Without credentials, the dashboard and CRM operate in setup mode. Provider calls fail clearly; no mock search results are generated.

## Required configuration
- `DATABASE_URL`: PostgreSQL connection string.
- `ADMIN_TOKEN`: long random secret used by the API.
- `GOOGLE_MAPS_API_KEY`: Google Cloud key with Places API (New) enabled and billing configured.
- `GEMINI_API_KEY`: Google AI Studio / Gemini API key for AI screening.

Optional:
- `GEMINI_MODEL`: defaults to `gemini-2.5-flash`.
- `META_ACCESS_TOKEN`, `META_GRAPH_VERSION`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`: only for authorized Instagram Graph API access to eligible professional accounts. This does not enable arbitrary Instagram scraping.

## Important data policy
Google Maps Platform content is not bulk-exported into the CRM. The Places connector returns transient search results to the operator and only persists exempt Place IDs plus operator-entered/independently verified business facts. Review Google's current Places policies before production use. Instagram collection uses official Meta Graph API only where permissions and account eligibility allow it. No passwords, browser cookies, private messages or scraped personal profiles are collected.

## API
- `GET /api/health`
- `GET /api/config`
- `GET /api/leads`
- `POST /api/discovery/places`
- `POST /api/leads`
- `POST /api/leads/:id/screen`
- `PATCH /api/leads/:id`
- `POST /api/leads/:id/activities`

All API routes except health require `Authorization: Bearer <ADMIN_TOKEN>`.

## Development
- `npm test` runs unit tests.
- `npm run db:migrate` applies SQL schema.
- `npm run dev` starts the local server.

## Roadmap
1. Google Places live discovery with quota and field-mask controls.
2. Human verification and first-party CRM records.
3. Gemini structured screening with evidence and confidence.
4. Authorized Instagram Business Discovery connector.
5. Website enrichment, deduplication and matching.
6. Consent-aware demo, affiliation and follow-up workflows.
7. Campaign analytics and controlled expansion beyond Querétaro.


## NODALTRA Commerce OS (separate domain module)
The commerce supplier and product validation workflow is maintained under commerce/. It has its own supplier prospect register, product candidate register, supplier outreach template, product scoring, settled-funds order release gate and domain tests.

Run the domain tests with Node.js 22+:

    node --test test/commerce.test.mjs

The commerce module is intentionally separate from restaurant/supplier lead acquisition. No supplier in the prospect register is approved until documentary checks and an operational test are complete.
