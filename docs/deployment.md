# Deployment checklist

This service requires Node.js 22+, PostgreSQL and HTTPS in production.

## Required secrets
- `DATABASE_URL`
- `ADMIN_TOKEN`
- `GOOGLE_MAPS_API_KEY`
- `GEMINI_API_KEY`

Optional Meta secrets:
- `META_ACCESS_TOKEN`
- `META_GRAPH_VERSION`
- `INSTAGRAM_BUSINESS_ACCOUNT_ID`

## Deploy
1. Provision PostgreSQL and create a dedicated least-privilege database user.
2. Deploy the repository to a Node.js host (Render, Railway, Fly.io or equivalent).
3. Configure environment variables in the host secret manager; never commit `.env`.
4. Run `npm install` and `npm run db:migrate` as a release/pre-deploy command.
5. Start with `npm start`.
6. Put the app behind HTTPS and an access-control layer; restrict network access and rotate `ADMIN_TOKEN`.
7. Configure Google API key restrictions, quotas and billing alerts.
8. Configure backups, logs, uptime monitoring and database retention before importing real records.

## Not yet configured
No hosting provider, database instance, domain, Google Cloud project, Meta app or API keys have been connected by this repository change. Deployment is not claimed until a live environment is provisioned and health-checked.
