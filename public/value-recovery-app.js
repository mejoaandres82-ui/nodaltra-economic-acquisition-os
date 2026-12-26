const $=id=>document.getElementById(id);
const S={me:null,producers:[],lots:[],losses:[],streams:[],assessments:[],products:[],leads:[],denueResults:[]};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=(v,d=2)=>v===null||v===undefined||v===""?"—":Number.isFinite(Number(v))?new Intl.NumberFormat("es-MX",{maximumFractionDigits:d}).format(Number(v)):esc(v);
const label=v=>({
 identified:"Identificado",assessed:"Evaluado",available:"Disponible",reserved:"Reservado",
 partially_sold:"Venta parcial",partially_processed:"Procesamiento parcial",sold:"Vendido",
 processed:"Procesado",recovered:"Recuperado",disposed:"Dispuesto",closed:"Cerrado",
 pending_review:"Pendiente de revisión",approved_food:"Revisión alimentaria aprobada",
 approved_feed:"Revisión de pienso aprobada",approved_industrial:"Revisión industrial aprobada",
 rejected:"Rechazado",approved:"Aprobado",candidate:"Candidato",requires_review:"Requiere revisión",
 executed:"Ejecutado",identified:"Identificado",researching:"Investigando",qualified:"Calificado",
 contacted:"Contactado",negotiating:"Negociando",onboarded:"Incorporado",stale:"Revisión vencida",
 unverified:"No verificado",verified:"Verificado",evidence_review:"Revisión de evidencia",
 producer_report:"Declarado por productor",operator_verified:"Verificado por operador",
 "food_grade_candidate":"Candidato alimentario","feed_grade_candidate":"Candidato a pienso",
 industrial_candidate:"Candidato industrial",non_food:"No alimentario",contaminated:"Contaminado",
 direct_food_sale:"Venta alimentaria",food_processing:"Procesamiento alimentario",
 animal_feed:"Alimento animal",industrial_ingredient:"Ingrediente industrial",
 compost_soil_amendment:"Compost / suelo",anaerobic_digestion:"Digestión anaerobia",
 bioenergy:"Bioenergía",material_recycling:"Reciclaje",controlled_disposal:"Disposición controlada"
}[v]||String(v??"—").replaceAll("_"," "));
const chip=v=>{const cls=["approved","approved_food","approved_feed","approved_industrial","verified","qualified","onboarded"].includes(v)?"good":["rejected","contaminated","stale"].includes(v)?"danger":["pending_review","requires_review","unverified","researching","identified"].includes(v)?"warning":"";return'<span class="chip '+cls+'">'+esc(label(v))+"</span>";};
function notify(message,kind=""){const el=$("toast");el.className="toast visible "+kind;el.textContent=message;clearTimeout(notify.timer);notify.timer=setTimeout(()=>el.className="toast",4500);}
async function api(path,options={}) {
 const response=await fetch(path,{...options,credentials:"same-origin",headers:{
   "Content-Type":"application/json",...(options.headers||{})
 }});
 const raw=await response.text();let data={};
 try{data=raw?JSON.parse(raw):{};}catch{data={error:raw};}
 if(!response.ok)throw new Error(data.error||("HTTP "+response.status));
 return data;
}
function payload(form,numberFields=[],booleanFields=[]) {
 const values=Object.fromEntries(new FormData(form).entries());
 for(const key of numberFields) {
  if(values[key]===""||values[key]===undefined)delete values[key];
  else values[key]=Number(values[key]);
 }
 for(const key of booleanFields)values[key]=values[key]==="on";
 for(const key of Object.keys(values))if(typeof values[key]==="string")values[key]=values[key].trim();
 return values;
}
function fillSelect(id,items,text,empty="Selecciona") {
 const el=$(id);if(!el)return;
 const previous=el.value;
 el.innerHTML='<option value="">'+esc(empty)+"</option>"+items.map(item=>'<option value="'+esc(item.id)+'">'+esc(text(item))+"</option>").join("");
 if(items.some(item=>String(item.id)===previous))el.value=previous;
}
function table(id,items,render,empty="Sin registros.") {
 const el=$(id);if(!el)return;
 el.innerHTML=items.length?items.map(render).join(""):'<tr><td colspan="8" class="empty">'+esc(empty)+"</td></tr>";
}
function unitSummary(value,unit){return fmt(value,3)+" "+esc(unit||"");}
function options() {
 fillSelect("stream-producer",S.producers,p=>p.display_name||p.legal_name);
 fillSelect("stream-lot",S.lots,l=>(l.lot_code||"Lote")+" · "+l.commodity,"Sin lote vinculado");
 fillSelect("stream-loss",S.losses.filter(x=>x.inventory_impact==="on_hand"),x=>(x.cause_category||"Merma")+" · "+fmt(x.quantity_lost,3)+" "+x.unit+" · "+(x.lot_code||x.production_lot_id),"Sin merma vinculada");
 fillSelect("assessment-stream",S.streams,s=>s.material_name+" · "+fmt(s.available_quantity,3)+" "+s.unit);
 fillSelect("safety-stream",S.streams,s=>s.material_name+" · "+label(s.safety_status));
 fillSelect("transform-stream",S.streams.filter(s=>Number(s.available_quantity)>0),s=>s.material_name+" · "+fmt(s.available_quantity,3)+" "+s.unit);
 const stream=$("transform-stream")?.value;
 const approved=S.assessments.filter(a=>a.suitability_status==="approved"&&(!stream||a.material_stream_id===stream));
 fillSelect("transform-assessment",approved,a=>a.route_code+" · "+(a.material_name||a.material_stream_id));
 const outputAssessments=S.assessments.filter(a=>["candidate","requires_review"].includes(a.suitability_status));
 fillSelect("route-review-select",outputAssessments,a=>(a.material_name||"Material")+" · "+label(a.route_code)+" · "+a.id.slice(0,8));
 const pendingProducts=S.products.filter(p=>p.review_status==="pending_review");
 fillSelect("product-review-lot",pendingProducts,p=>(p.lot_code||p.id.slice(0,8))+" · "+p.commodity);
 fillSelect("lead-review-select",S.leads.filter(l=>l.verification_status!=="verified"&&l.verification_status!=="rejected"),l=>l.company_name+" · "+l.country_code);
 fillSelect("lead-qualify-select",S.leads.filter(l=>l.verification_status==="verified"&&l.commercial_readiness!=="commercially_qualified"),l=>l.company_name+" · "+l.country_code);
}
function render() {
 $("metric-streams").textContent=fmt(S.streams.length,0);
 $("metric-available").textContent=fmt(S.streams.filter(x=>Number(x.available_quantity||0)>0).length,0);
 $("metric-recovered").textContent=fmt(S.products.length,0);
 $("metric-leads").textContent=fmt(S.leads.length,0);
 table("stream-rows",S.streams,s=>'<tr><td><strong>'+esc(s.material_name)+"</strong><br><small>"+esc(s.producer_name||"")+(s.source_lot_commodity?" · "+esc(s.source_lot_commodity):"")+"</small><br>"+chip(s.material_category)+"</td><td>"+unitSummary(s.quantity,s.unit)+"</td><td>"+unitSummary(s.available_quantity,s.unit)+"</td><td>"+chip(s.safety_status)+"<br><small>"+esc(label(s.reviewed_quality_class||s.quality_class||"unknown"))+"</small></td><td>"+chip(s.status)+"</td><td>"+(s.suggestedRoutes||[]).slice(0,4).map(x=>chip(x.routeCode)).join(" ")+"</td></tr>");
 table("assessment-rows",S.assessments,a=>'<tr><td>'+esc(a.material_name||"—")+"</td><td>"+esc(label(a.route_code))+"</td><td>"+(a.net_value_mxn===null||a.net_value_mxn===undefined?"—":fmt(a.net_value_mxn)+" MXN")+"</td><td>"+chip(a.suitability_status)+"</td><td>"+esc(a.rationale||"")+"</td></tr>");
 table("recovered-rows",S.products,p=>'<tr><td><strong>'+esc(p.lot_code)+" · "+esc(p.commodity)+"</strong><br><small>"+unitSummary(p.actual_quantity,p.unit)+"</small></td><td>"+esc(p.source_material||"—")+"</td><td>"+esc(label(p.intended_use))+"</td><td>"+chip(p.review_status)+(p.quality_class?" · "+esc(label(p.quality_class)):"")+"</td><td>"+unitSummary(p.available_quantity,p.unit)+"</td></tr>");
 table("denue-rows",S.denueResults,d=>`<tr><td><strong>${esc(d.companyName)}</strong><br><small>${esc(d.establishmentName)} · ID ${esc(d.sourceExternalId)}</small></td><td>${esc(d.industry||"—")}<br><small>${esc(d.employeeBand||"—")}</small></td><td>${esc([d.regionName,d.cityName,d.locationText].filter(Boolean).join(" · ")||"—")}</td><td>${esc(d.publicEmail||"—")}<br><small>${esc(d.publicPhone||"—")}</small></td><td><button class="button quiet" data-import-denue="${esc(d.sourceExternalId)}">Guardar prospecto</button></td></tr>`);
 const canConvert=["owner","admin"].includes(S.me?.role);
 table("lead-rows",S.leads,l=>'<tr><td><strong>'+esc(l.company_name)+"</strong><br><small>"+esc(l.website_url||l.source_url||"")+"</small></td><td>"+esc(l.country_name)+" ("+esc(l.country_code)+")</td><td>"+esc(label(l.buyer_segment))+"</td><td>"+chip(l.verification_status)+"</td><td>"+chip(l.commercial_readiness)+"</td><td>"+chip(l.effective_status||l.status)+"</td><td>"+(canConvert&&l.commercial_readiness==="commercially_qualified"&&!l.converted_buyer_id?'<button class="button quiet" data-convert-lead="'+esc(l.id)+'">Convertir a buyer</button>':l.converted_buyer_id?"Buyer "+esc(l.converted_buyer_id.slice(0,8)):"—")+"</td></tr>");
 options();
}
async function loadAll() {
 const results=await Promise.all([
  api("/api/v1/producers"),api("/api/v1/lots"),api("/api/v1/loss-incidents"),
  api("/api/v1/value-recovery/material-streams"),api("/api/v1/value-recovery/assessments"),
  api("/api/v1/value-recovery/recovered-products"),api("/api/v1/buyer-sourcing/leads")
 ]);
 S.producers=results[0].producers||[];S.lots=results[1].lots||[];
 S.losses=results[2].incidents||[];S.streams=results[3].streams||[];
 S.assessments=results[4].assessments||[];S.products=results[5].products||[];
 S.leads=results[6].leads||[];render();
}
async function submit(formId,request,{numberFields=[],booleanFields=[]}={}) {
 const form=$(formId);
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const button=form.querySelector("button[type=submit],button:not([type])");
  if(button)button.disabled=true;
  try {
   const body=payload(form,numberFields,booleanFields);
   const result=await request(body);
   form.reset();
   notify(result?.message||"Registro guardado.");
   await loadAll();
  } catch(error) {
   notify(error.message,"error");
  } finally {if(button)button.disabled=false;}
 });
}
function ensureAdminPanels() {
 const admin=["owner","admin"].includes(S.me?.role);
 document.querySelectorAll(".admin-only").forEach(el=>el.classList.toggle("hidden",!admin));
 const writer=["owner","admin","operator"].includes(S.me?.role);
 document.querySelectorAll(".writer-only").forEach(el=>el.classList.toggle("hidden",!writer));
 const source=$("stream-form").elements.sourceClass;
 if(!admin){source.innerHTML='<option value="producer_report">Reportado por productor</option>';}

}
function bindForms() {
 submit("stream-form",body=>{
  if(!body.productionLotId)delete body.productionLotId;
  if(!body.sourceLossIncidentId)delete body.sourceLossIncidentId;
  if(!body.expiresAt)delete body.expiresAt;
  else body.expiresAt=new Date(body.expiresAt).toISOString();
  body.commodities=undefined;
  return api("/api/v1/value-recovery/material-streams",{method:"POST",body:JSON.stringify(body)});
 },{numberFields:["quantity","availableQuantity","moisturePct","temperatureC"]});
 submit("assessment-form",body=>{
  const id=body.streamId;delete body.streamId;
  return api("/api/v1/value-recovery/material-streams/"+encodeURIComponent(id)+"/assessments",{
   method:"POST",body:JSON.stringify(body)
  });
 },{numberFields:["expectedOutputQuantity","grossValueMxn","processingCostMxn","packagingCostMxn","logisticsCostMxn","certificationCostMxn","otherCostMxn"]});
 submit("safety-form",body=>{
  const id=body.streamId;delete body.streamId;
  return api("/api/v1/value-recovery/material-streams/"+encodeURIComponent(id)+"/safety-review",{
   method:"PATCH",body:JSON.stringify(body)
  });
 },{booleanFields:["evidenceConfirmed"]});
 submit("route-review-form",body=>{
  const id=body.assessmentId;delete body.assessmentId;
  return api("/api/v1/value-recovery/assessments/"+encodeURIComponent(id)+"/review",{
   method:"PATCH",body:JSON.stringify(body)
  });
 },{booleanFields:["evidenceConfirmed"]});
 submit("transformation-form",body=>{
  const id=body.streamId;delete body.streamId;
  return api("/api/v1/value-recovery/material-streams/"+encodeURIComponent(id)+"/transformations",{
   method:"POST",body:JSON.stringify(body)
  });
 },{numberFields:["inputQuantity","addedInputsQuantity","outputQuantity","residualQuantity"]});
 submit("product-review-form",body=>{
  const id=body.lotId;delete body.lotId;
  return api("/api/v1/value-recovery/recovered-products/"+encodeURIComponent(id)+"/safety-review",{
   method:"PATCH",body:JSON.stringify(body)
  });
 },{booleanFields:["evidenceConfirmed"]});
 submit("lead-form",body=>{
  body.commodities=(body.commoditiesText||"").split(",").map(x=>x.trim()).filter(Boolean);
  if(!body.sourceExternalId)delete body.sourceExternalId;
  if(!body.sourceDataPeriod)delete body.sourceDataPeriod;
  if(!body.sourcePublishedOn)delete body.sourcePublishedOn;
  if(!body.sourceLicense)delete body.sourceLicense;
  body.hsCodes=(body.hsCodesText||"").split(",").map(x=>x.trim()).filter(Boolean);
  delete body.commoditiesText;delete body.hsCodesText;
  return api("/api/v1/buyer-sourcing/leads",{method:"POST",body:JSON.stringify(body)});
 });
 submit("lead-review-form",body=>{
  const id=body.leadId;delete body.leadId;
  return api("/api/v1/buyer-sourcing/leads/"+encodeURIComponent(id)+"/verify",{
   method:"PATCH",body:JSON.stringify(body)
  });
 },{booleanFields:["evidenceConfirmed"]});
 submit("lead-qualify-form",body=>{
  const id=body.leadId;delete body.leadId;body.status="qualified";
  return api("/api/v1/buyer-sourcing/leads/"+encodeURIComponent(id)+"/status",{
   method:"PATCH",body:JSON.stringify(body)
  });
 },{booleanFields:["evidenceConfirmed"]});

 $("denue-form").addEventListener("submit",async event=>{
  event.preventDefault();const p=payload(event.currentTarget,["from","to"]);
  const status=$("denue-status");status.textContent="Consultando el directorio oficial de INEGI...";
  $("denue-rows").innerHTML="";
  try {
   const query=new URLSearchParams({condition:p.condition,stateCode:p.stateCode,from:String(p.from),to:String(p.to)});
   const result=await api("/api/v1/buyer-sourcing/denue/search?"+query.toString());
   S.denueResults=result.results||[];
   status.textContent=result.resultCount+" establecimientos de DENUE · "+(result.cacheStatus==="fresh_cache"?"caché fresca":result.cacheStatus==="stale_fallback"?"respaldo antiguo":result.cacheStatus==="refreshed"?"consulta renovada":"sin caché")+" · consultado "+new Date(result.searchedAt).toLocaleString("es-MX")+". Prospectos no verificados, no compradores confirmados."+(result.upstreamError?" "+result.upstreamError:"");
   render();
  } catch(error) {
   S.denueResults=[];render();status.textContent=error.message;
  }
 });
 const yearInput=$("trade-form").elements.year;
 const latestCompletedYear=new Date().getUTCFullYear()-1;
 yearInput.max=String(latestCompletedYear);yearInput.value=String(latestCompletedYear);
 $("trade-form").addEventListener("submit",async event=>{
  event.preventDefault();const p=payload(event.currentTarget,["year"]);
  const box=$("trade-result");box.textContent="Consultando UN Comtrade...";
  try {
   const query=new URLSearchParams({country:p.country,hsCode:p.hsCode,year:String(p.year)});
   const result=await api("/api/v1/trade-intelligence/import-demand?"+query.toString());
   const x=result.signal;
   const isDomestic=x.destinationCountryCode==="MX";
   const originLabel=isDomestic?"ORIGEN MÉXICO COMO SOCIO":"IMPORTACIONES DESDE MÉXICO";
   const originValue=isDomestic?"No aplica":fmt(x.importsFromMexicoUsd,0)+" USD";
   const shareValue=isDomestic?"No aplica":fmt(x.mexicoSharePct,2)+"%";
   const weightLabel=isDomestic?"PESO NETO IMPORTADO POR MÉXICO":"PESO NETO DESDE MÉXICO";
   const weightValue=isDomestic?fmt(x.worldImportsNetWeightKg,0):fmt(x.importsFromMexicoNetWeightKg,0);
   box.innerHTML=`<div class="metric-grid">
    <article class="metric-card"><span>IMPORTACIONES DEL DESTINO / MUNDO</span><strong>${fmt(x.worldImportsUsd,0)} USD</strong><small>Año ${esc(x.year)}</small></article>
    <article class="metric-card"><span>${originLabel}</span><strong>${originValue}</strong><small>HS6 ${esc(x.hsCode)}</small></article>
    <article class="metric-card"><span>PARTICIPACIÓN MÉXICO</span><strong>${shareValue}</strong><small>${isDomestic?"No se calcula cuando México es el destino":"De las importaciones reportadas"}</small></article>
    <article class="metric-card"><span>${weightLabel}</span><strong>${weightValue} kg</strong><small>${esc(x.cacheStatus)}</small></article>
   </div><p class="micro">${esc(x.productDescription||"Descripción no devuelta")} · Fuente: ${esc(x.source)} · Consultado: ${esc(x.retrievedAt)}</p>
   <p class="muted">${esc(x.caveat)}</p>`;
  } catch(error){box.textContent=error.message;}
 });
 $("refresh-all").addEventListener("click",()=>loadAll().then(()=>notify("Información actualizada.")).catch(e=>notify(e.message,"error")));
 $("refresh-streams").addEventListener("click",()=>loadAll().then(()=>notify("Streams actualizados.")).catch(e=>notify(e.message,"error")));
 $("transform-stream").addEventListener("change",()=>{
  const selected=S.streams.find(x=>x.id===$("transform-stream").value);
  if(selected)$("transformation-form").elements.unit.value=selected.unit;
  options();
 });
 $("assessment-stream").addEventListener("change",options);
 $("stream-form").elements.quantity.addEventListener("input",()=>{
  const available=$("stream-form").elements.availableQuantity;
  if(!available.dataset.touched)available.value=$("stream-form").elements.quantity.value;
 });
 $("stream-form").elements.availableQuantity.addEventListener("input",e=>e.currentTarget.dataset.touched="true");
 document.addEventListener("click",async event=>{
  const importButton=event.target.closest("[data-import-denue]");
  if(importButton) {
   importButton.disabled=true;
   try {
    const result=await api("/api/v1/buyer-sourcing/denue/import",{method:"POST",body:JSON.stringify({establishmentId:importButton.dataset.importDenue})});
    notify(result.alreadyImported?"Establecimiento ya registrado como prospecto.":"Prospecto DENUE guardado; permanece pendiente de verificación.");
    await loadAll();
   } catch(error){notify(error.message,"error");importButton.disabled=false;}
   return;
  }
  const button=event.target.closest("[data-convert-lead]");
  if(!button)return;
  button.disabled=true;
  try {
   const result=await api("/api/v1/buyer-sourcing/leads/"+encodeURIComponent(button.dataset.convertLead)+"/convert",{method:"POST",body:"{}"});
   notify(result.alreadyConverted?"Lead ya convertido.":"Buyer creado en el workspace.");
   await loadAll();
  } catch(error){notify(error.message,"error");button.disabled=false;}
 });
}
async function init() {
 try {
  const me=await api("/api/v1/auth/me");
  S.me=me;
  $("workspace-label").textContent=(me.tenant?.name||"Workspace")+" · "+(me.role||"");
  $("page-content").classList.remove("hidden");
  ensureAdminPanels();
  bindForms();
  await loadAll();
 } catch(error) {
  $("page-error").classList.remove("hidden");
  $("page-error").textContent="No se pudo validar la sesión: "+error.message+". Inicia sesión desde Agro OS.";
  $("workspace-label").textContent="Sesión no disponible";
 }
}
init();
