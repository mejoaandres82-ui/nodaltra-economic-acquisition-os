export const config = {
  port: Number(process.env.PORT || 3030),
  host: process.env.HOST || "127.0.0.1",
  databaseUrl: process.env.DATABASE_URL || "",
  adminToken: process.env.ADMIN_TOKEN || "",
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "",
  placesUrl: process.env.GOOGLE_PLACES_TEXT_SEARCH_URL || "https://places.googleapis.com/v1/places:searchText",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",
  metaAccessToken: process.env.META_ACCESS_TOKEN || "",
  metaGraphVersion: process.env.META_GRAPH_VERSION || "v22.0",
  instagramBusinessAccountId: process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID || "",
  maxPlacesResults: Math.min(20, Math.max(1, Number(process.env.MAX_PLACES_RESULTS_PER_QUERY || 20))),
  maxDiscoveryQueries: Math.min(10, Math.max(1, Number(process.env.MAX_DISCOVERY_QUERIES_PER_RUN || 10)))
};

export function readiness() {
  return {
    database: Boolean(config.databaseUrl),
    googlePlaces: Boolean(config.googleMapsApiKey),
    gemini: Boolean(config.geminiApiKey),
    instagramGraph: Boolean(config.metaAccessToken && config.instagramBusinessAccountId),
    adminAuth: Boolean(config.adminToken)
  };
}
