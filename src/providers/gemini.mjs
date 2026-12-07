import { config } from "../config.mjs";
const screeningSchema = {
  type: "object",
  properties: {
    score: { type: "integer", minimum: 0, maximum: 100 },
    fitLabel: { type: "string" },
    rationale: { type: "string" },
    evidence: { type: "array", items: { type: "string" } },
    missingInformation: { type: "array", items: { type: "string" } },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    recommendedNextStep: { type: "string" }
  },
  required: ["score","fitLabel","rationale","evidence","missingInformation","confidence","recommendedNextStep"],
  additionalProperties: false
};
export async function screenBusiness(input) {
  if (!config.geminiApiKey) throw new Error("GEMINI_API_KEY is not configured.");
  const prompt = [
    "Eres analista B2B de NODALTRA para Querétaro, México.",
    "Evalúa si la organización puede ser restaurante/comprador, productor, proveedor o aliado.",
    "Usa solo la información proporcionada. No inventes datos ni afirmes capacidad, demanda o intención no demostradas.",
    "La puntuación es prioridad de investigación, no probabilidad de compra. Toda salida requiere revisión humana.",
    JSON.stringify(input)
  ].join("\n\n");
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiApiKey },
    body: JSON.stringify({
      model: config.geminiModel,
      input: prompt,
      response_format: { type: "text", mime_type: "application/json", schema: screeningSchema }
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Gemini Interactions API failed: ${response.status}`);
  const output = data.output_text || data.output?.map(item => item.text || "").join("") || "";
  if (!output) throw new Error("Gemini returned an empty structured response.");
  return JSON.parse(output);
}
