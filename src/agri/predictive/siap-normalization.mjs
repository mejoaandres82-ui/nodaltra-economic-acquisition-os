export function deriveYieldUnitFromProductionUnit(value) {
  const unit=String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  if(["toneladas","tonelada","ton","tons"].includes(unit))return "t/ha";
  if(["kilogramos","kilogramo","kg","kgs"].includes(unit))return "kg/ha";
  return null;
}
