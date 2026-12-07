import { config } from "../config.mjs";

/**
 * Google Places API (New) Text Search connector.
 * Results are transient: persist Place IDs only unless independent rights permit storing other fields.
 * A narrow field mask limits SKU exposure and unnecessary data.
 */
export async function searchPlaces({ query, pageSize = 10 }) {
  if (!config.googleMapsApiKey) throw new Error("GOOGLE_MAPS_API_KEY is not configured.");
  const response = await fetch(config.placesUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": config.googleMapsApiKey,
      "X-Goog-FieldMask": "places.id,places.displayName,places.primaryType,places.googleMapsUri,nextPageToken"
    },
    body: JSON.stringify({
      textQuery: query,
      pageSize: Math.min(config.maxPlacesResults, Math.max(1, pageSize)),
      languageCode: "es",
      regionCode: "MX"
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Google Places request failed: ${response.status}`);
  return {
    provider: "google_places_new",
    attributionRequired: true,
    results: (data.places || []).map(place => ({
      placeId: place.id,
      displayName: place.displayName?.text || null,
      primaryType: place.primaryType || null,
      mapsUrl: place.googleMapsUri || null
    })),
    nextPageToken: data.nextPageToken || null
  };
}
