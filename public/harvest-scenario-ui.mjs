import {evaluateHarvest} from "./harvest-scenario.mjs";

const form=document.getElementById("scenario");
const out=document.getElementById("result");
const saved=document.getElementById("saved-scenarios");
const seasonSelect=document.getElementById("seasonId");
const authNotice=document.getElementById("auth-notice");
const submitButton=document.getElementById("save-scenario");
const money=n=>new Intl.NumberFormat("es-MX",{style:"currency",currency:"MXN",maximumFractionDigits:2}).format(n);
const number=n=>new Intl.NumberFormat("es-MX",{maximumFractionDigits:2}).format(n);
const date=value=>new Intl.DateTimeFormat("es-MX",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));

async function api(path,options={}) {
  const response=await fetch(path,{
    ...options,
    credentials:"same-origin",
    headers:{"Content-Type":"application/json",...(options.headers||{})}
  });
  const body=await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===401){
      authNotice.classList.remove("hidden");
      authNotice.textContent="Inicia sesión en NODALTRA Agro OS para guardar y consultar escenarios.";
    }
    throw new Error(body.error||("HTTP "+response.status));
  }
  return body;
}

function definitionList(rows) {
  const list=document.createElement("dl");
  for(const [label,value] of rows){
    const term=document.createElement("dt");
    const detail=document.createElement("dd");
    term.textContent=label;
    detail.textContent=value;
    list.append(term,detail);
  }
  return list;
}

function renderResult(results,title="Resultado estimado") {
  out.replaceChildren();
  const heading=document.createElement("h2");
  heading.textContent=title;
  out.append(heading,definitionList([
    ["Producción bruta",number(results.grossKg)+" kg"],
    ["Merma estimada",number(results.lostKg)+" kg"],
    ["Volumen comercializable",number(results.saleableKg)+" kg"],
    ["Costo de producción",money(results.productionCost)],
    ["Empaque y transporte",money(results.handlingCost)],
    ["Costo total",money(results.totalCost)],
    ["Ingreso estimado",money(results.revenue)],
    ["Margen estimado",money(results.margin)],
    ["Precio de equilibrio",results.breakEvenPrice===null?"No calculable":money(results.breakEvenPrice)+" / kg"]
  ]));
}

function renderSaved(rows) {
  saved.replaceChildren();
  if(!rows.length){
    const empty=document.createElement("p");
    empty.className="muted";
    empty.textContent="Todavía no hay escenarios guardados en este workspace.";
    saved.append(empty);
    return;
  }
  for(const scenario of rows){
    const card=document.createElement("article");
    card.className="panel";
    const heading=document.createElement("h3");
    heading.textContent=scenario.scenario_name;
    const meta=document.createElement("p");
    meta.className="micro";
    meta.textContent=(scenario.season_id?"Vinculado a una temporada":"Sin temporada vinculada")+" · "+date(scenario.created_at);
    card.append(heading,meta,definitionList([
      ["Volumen comercializable",number(scenario.results.saleableKg)+" kg"],
      ["Costo total",money(scenario.results.totalCost)],
      ["Ingreso estimado",money(scenario.results.revenue)],
      ["Margen estimado",money(scenario.results.margin)],
      ["Punto de equilibrio",scenario.results.breakEvenPrice===null?"No calculable":money(scenario.results.breakEvenPrice)+" / kg"]
    ]));
    saved.append(card);
  }
}

async function loadWorkspaceData() {
  try {
    const [seasonData,scenarioData]=await Promise.all([
      api("/api/v1/field-seasons"),
      api("/api/v1/harvest-scenarios")
    ]);
    const current=seasonSelect.value;
    seasonSelect.replaceChildren();
    const noSeason=document.createElement("option");
    noSeason.value="";
    noSeason.textContent="Sin vincular";
    seasonSelect.append(noSeason);
    for(const season of seasonData.seasons||[]){
      const option=document.createElement("option");
      option.value=season.id;
      option.textContent=[season.crop,season.season_code,season.site_name].filter(Boolean).join(" · ");
      seasonSelect.append(option);
    }
    if((seasonData.seasons||[]).some(x=>x.id===current))seasonSelect.value=current;
    renderSaved(scenarioData.scenarios||[]);
  } catch(error) {
    saved.textContent=error.message;
  }
}

form.addEventListener("submit",async event=>{
  event.preventDefault();
  submitButton.disabled=true;
  try{
    const formValues=Object.fromEntries(new FormData(form));
    const scenarioName=String(formValues.scenarioName||"").trim();
    const seasonId=formValues.seasonId||null;
    const inputs={
      areaHa:Number(formValues.areaHa),
      yieldKgHa:Number(formValues.yieldKgHa),
      lossPct:Number(formValues.lossPct),
      priceKg:Number(formValues.priceKg),
      costPerHa:Number(formValues.costPerHa),
      fixedCost:Number(formValues.fixedCost),
      handlingKg:Number(formValues.handlingKg)
    };
    const estimate=evaluateHarvest(inputs);
    renderResult(estimate,"Estimación calculada");
    const savedScenario=await api("/api/v1/harvest-scenarios",{
      method:"POST",
      body:JSON.stringify({scenarioName,seasonId,...inputs})
    });
    renderResult(savedScenario.scenario.results,"Escenario guardado · "+savedScenario.scenario.scenario_name);
    await loadWorkspaceData();
  }catch(error){
    const message=document.createElement("p");
    message.className="error-text";
    message.textContent=error.message;
    out.append(message);
  }finally{
    submitButton.disabled=false;
  }
});

form.addEventListener("input",()=>{
  out.replaceChildren();
});

loadWorkspaceData();
