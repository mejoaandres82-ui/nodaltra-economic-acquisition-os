import { config } from "../config.mjs";

/**
 * Optional official Meta Graph API connector.
 * Business Discovery is limited to eligible public professional accounts and approved permissions.
 * Never use passwords, cookies, private messages or scraping.
 */
export async function businessDiscovery(username) {
  if (!config.metaAccessToken || !config.instagramBusinessAccountId) {
    throw new Error("Meta Graph API is not configured. Set META_ACCESS_TOKEN and INSTAGRAM_BUSINESS_ACCOUNT_ID after completing Meta app setup and permissions.");
  }
  const fields = "business_discovery.username(" + encodeURIComponent(username.replace(/^@/, "")) + "){username,name,biography,website,followers_count,media_count}";
  const url = new URL(`https://graph.facebook.com/${config.metaGraphVersion}/${config.instagramBusinessAccountId}`);
  url.searchParams.set("fields", fields);
  url.searchParams.set("access_token", config.metaAccessToken);
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Meta Graph API failed: ${response.status}`);
  return data.business_discovery || null;
}
