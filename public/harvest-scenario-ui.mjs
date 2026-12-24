import {evaluateHarvest} from "./harvest-scenario.mjs";
const form=document.getElementById("scenario"),out=document.getElementById("result");
const money=n=>new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN"}).format(n);
const num=n=>new Intl.NumberFormat("es-MX",{maximumFractionDigits:2}).format(n);
form.addEventListener("submit",e=>{
 e.preventDefault();
 try{
  const r=evaluateHarvest(Object.fromEntries(new FormData(form)));
  out.replaceChildren();
  const h=document.createElement("h2");h.textContent="Resultado estimado";out.append(h);
  const list=document.createElement("dl");
  for(const [label,value] of [["Producción bruta",num(r.grossKg)+" kg"],["Merma estimada",num(r.lostKg)+" kg"],["Volumen vendible",num(r.saleableKg)+" kg"],["Costo total",money(r.totalCost)],["Ingreso estimado",money(r.revenue)],["Margen estimado",money(r.margin)],["Precio de equilibrio",r.breakEvenPrice===null?"No calculable":money(r.breakEvenPrice)+"/kg"]]){
   const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=value;list.append(dt,dd);
  }out.append(list);
 }catch(err){out.textContent=err.message;}
});
form.addEventListener("input",()=>out.replaceChildren());
