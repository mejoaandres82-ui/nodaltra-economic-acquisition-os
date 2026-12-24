// Planning estimates only; all inputs are supplied by the producer.
export function evaluateHarvest(input) {
  const keys=["areaHa","yieldKgHa","lossPct","priceKg","costPerHa","fixedCost","handlingKg"];
  const v={};
  for(const k of keys){
    if(input[k]===undefined||input[k]===null||String(input[k]).trim()==="") throw new Error("Completa todos los campos.");
    const n=Number(input[k]); if(!Number.isFinite(n)||n<0) throw new Error("Usa valores numéricos no negativos.");
    v[k]=n;
  }
  if(v.areaHa<=0||v.lossPct>100) throw new Error("La superficie debe ser positiva y la merma no puede superar 100%.");
  const grossKg=v.areaHa*v.yieldKgHa, lostKg=grossKg*v.lossPct/100, saleableKg=grossKg-lostKg;
  const productionCost=v.areaHa*v.costPerHa+v.fixedCost;
  const handlingCost=saleableKg*v.handlingKg, totalCost=productionCost+handlingCost;
  const revenue=saleableKg*v.priceKg, margin=revenue-totalCost;
  const breakEvenPrice=saleableKg>0?totalCost/saleableKg:null;
  const results={grossKg,lostKg,saleableKg,productionCost,handlingCost,totalCost,revenue,margin,breakEvenPrice};
  if(Object.values(results).some(x=>x!==null&&!Number.isFinite(x))) throw new Error("Los valores exceden el rango admitido.");
  return results;
}
