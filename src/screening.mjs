export const SEGMENTS = ["restaurants", "producers", "suppliers", "allies"];

export function validateOrganization(input) {
  const name = String(input.name || "").trim();
  const segment = String(input.segment || "").trim();
  if (!name) throw new Error("Organization name is required.");
  if (!SEGMENTS.includes(segment)) throw new Error("Invalid segment.");
  return {
    name,
    segment,
    city: String(input.city || "Querétaro").trim(),
    state: String(input.state || "Querétaro").trim(),
    country: "MX",
    website: input.website ? String(input.website).trim() : null,
    instagramHandle: input.instagramHandle ? String(input.instagramHandle).replace(/^@/, "").trim() : null,
    publicEmail: input.publicEmail ? String(input.publicEmail).trim() : null,
    publicPhone: input.publicPhone ? String(input.publicPhone).trim() : null,
    source: String(input.source || "operator").trim(),
    sourceUrl: input.sourceUrl ? String(input.sourceUrl).trim() : null,
    notes: input.notes ? String(input.notes).trim() : null
  };
}

export function normalizeScreening(result) {
  const score = Math.max(0, Math.min(100, Math.round(Number(result.score) || 0)));
  return {
    score,
    fitLabel: String(result.fitLabel || "requires_review").slice(0, 80),
    rationale: String(result.rationale || "Insufficient evidence.").slice(0, 2000),
    evidence: Array.isArray(result.evidence) ? result.evidence.slice(0, 20) : [],
    missingInformation: Array.isArray(result.missingInformation) ? result.missingInformation.slice(0, 20) : [],
    confidence: Math.max(0, Math.min(1, Number(result.confidence) || 0)),
    recommendedNextStep: String(result.recommendedNextStep || "Human verification").slice(0, 500),
    humanReviewRequired: true
  };
}
