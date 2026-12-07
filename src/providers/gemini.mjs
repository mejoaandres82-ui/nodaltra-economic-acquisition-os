import { config } from "../config.mjs";

export async function screenBusiness(input) {
  if (!config.geminiApiKey) throw new Error("GEMINI_API_KEY is not configured.");
  const prompt = [
    "Eres analista B2B de NODALTRA para Querétaro, México.",
    "Evalúa si la organización puede ser restaurante/comprador, productor, proveedor o aliado.",
    "Usa solo la información proporcionada. No inventes datos ni afirmes capacidad, demanda o intención no demostradas.",
    "Devuelve JSON válido con score (0-100), fitLabel, rationale, evidence (array), missingInformation (array), confidence (0-1), recommendedNextStep.",
    "La puntuación es prioridad de investigación, no probabilidad de compra. Requiere revisión humana.",
    JSON.stringify(input)
  ].join("\n\n");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
    })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Gemini request failed: ${response.status}`);
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  if (!text) throw new Error("Gemini returned an empty response.");
  return JSON.parse(text);
}
