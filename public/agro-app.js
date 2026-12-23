const $=id=>document.getElementById(id);
let token="",user=null,tenant=null,role=null,timer=null;
let predictiveMunicipalities=[],predictiveRuns=[];
const S={producers:[],sites:[],lots:[],seasons:[],buyers:[],requirements:[],offers:[],matches:[],orders:[],shipments:[],settlements:[],animals:[],lossAlerts:[],lossIncidents:[],market:[],official:[],documents:[],accountingConnection:null,dashboard:{},publicOffers:[],publicDemands:[],crossMatches:{buyerSide:[],sellerSide:[]},crossOrders:[],crossShipments:[],crossSettlements:[],carriers:[]};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=(v,d=2)=>v===null||v===undefined||v===""?"—":Number.isFinite(Number(v))?new Intl.NumberFormat("es-MX",{maximumFractionDigits:d}).format(Number(v)):esc(v);
const dt=v=>{if(!v)return"—";const d=new Date(v);return isNaN(d.getTime())?esc(v):d.toLocaleDateString("es-MX");};
const label=v=>({verified:"Verificado",unverified:"No verificado",pending:"Pendiente",rejected:"Rechazado",planned:"Planeado",ready:"Listo",harvested:"Cosechado",stored:"Almacenado",partially_reserved:"Parcialmente reservado",sold:"Vendido",lost:"Pérdida",requested:"Solicitada",accepted:"Aceptada",confirmed:"Confirmada",in_transit:"En tránsito",delivered:"Entregada",incident:"Incidente",published:"Publicada",paid:"Pagada",partially_paid:"Pago parcial",critical:"Crítico",high:"Alto",moderate:"Moderado",low:"Bajo",exploratory_regional:"Exploratorio regional",limited_data:"Datos limitados",validated_experimental:"Validado experimental",not_promoted:"No promovido",insufficient_data:"Datos insuficientes",available:"Disponible",not_configured:"No configurado",unavailable:"No disponible",evidence_available:"Con evidencia",no_published_signal:"Sin señal publicada",scenario_required:"Escenario por evaluar",data_collection_required:"Requiere más datos"}[v]||String(v??"—").replaceAll("_"," "));
function chip(v){let c=["verified","ready","paid","delivered"].includes(v)?"good":["critical","high","incident","rejected","disputed"].includes(v)?"danger":["pending","unverified","requested","partially_paid"].includes(v)?"warning":"";return'<span class="chip '+c+'">'+esc(label(v))+"</span>";}
function notify(msg,kind){const n=$("toast");n.className="toast visible "+(kind||"");n.textContent=msg;clearTimeout(timer);timer=setTimeout(()=>n.className="toast",4200);}
async function api(path,opts){opts=opts||{};const res=await fetch(path,{...opts,credentials:"same-origin",headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(opts.headers||{})}});const txt=await res.text();let data={};try{data=txt?JSON.parse(txt):{};}catch{data={error:txt};}if(!res.ok)throw new Error(data.error||("HTTP "+res.status));return data;}
async function publicPost(path,p){const r=await fetch(path,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("HTTP "+r.status));return d;}
function formData(f){const p=Object.fromEntries(new FormData(f).entries());Object.keys(p).forEach(k=>{if(typeof p[k]==="string")p[k]=p[k].trim();});return p;}
function toNum(p,keys){keys.forEach(k=>{if(p[k]===""||p[k]===undefined||p[k]===null)delete p[k];else if(Number.isFinite(Number(p[k])))p[k]=Number(p[k]);});return p;}
function setOpts(id,list,text,empty){const el=$(id);if(!el)return;const old=el.value;el.innerHTML='<option value="">'+esc(empty||"Selecciona")+"</option>"+list.map(x=>'<option value="'+esc(x.id)+'">'+esc(text(x))+"</option>").join("");if(list.some(x=>x.id===old))el.value=old;}
function table(id,data,render,empty){const el=$(id);if(el)el.innerHTML=data.length?data.map(render).join(""):'<tr><td colspan="12" class="empty">'+esc(empty||"Sin registros.")+"</td></tr>";}
function lotName(l){return(l.lot_code||"Lote")+" · "+l.commodity+" · "+fmt(l.available_quantity)+" "+l.unit;}
function selectors(){
 setOpts("site-producer-select",S.producers,p=>p.display_name);
 setOpts("season-producer-select",S.producers,p=>p.display_name);
 setOpts("lot-producer-select",S.producers,p=>p.display_name);
 setOpts("animal-producer-select",S.producers,p=>p.display_name);
 setOpts("season-site-select",S.sites,s=>s.name+" · "+s.municipality);
 setOpts("lot-site-select",S.sites,s=>s.name,"Sin predio");
 setOpts("demand-buyer-select",S.buyers.filter(x=>x.verification_status==="verified"),b=>b.display_name);
 setOpts("shipment-order-select",S.orders.filter(x=>["accepted","confirmed"].includes(x.status)),o=>o.id.slice(0,8)+" · "+o.commodity);
 setOpts("settlement-order-select",S.orders.filter(x=>["accepted","confirmed","in_transit","delivered"].includes(x.status)),o=>o.id.slice(0,8)+" · "+o.commodity);
 setOpts("settlement-select",S.settlements.filter(x=>["pending","partially_paid"].includes(x.status)),x=>x.id.slice(0,8)+" · saldo "+fmt(Number(x.net_amount_mxn)-Number(x.paid_amount_mxn)));
 setOpts("shipment-select",S.shipments.filter(x=>!["delivered","cancelled"].includes(x.status)),x=>x.id.slice(0,8)+" · "+label(x.status));
 ["harvest-lot-select","risk-lot-select","loss-lot-select","trace-lot-select"].forEach(id=>setOpts(id,S.lots,lotName));
 setOpts("offer-lot-select",S.lots.filter(x=>["ready","harvested","stored"].includes(x.status)),lotName);
 setOpts("animal-lot-select",S.lots.filter(x=>["livestock","animal_product"].includes(x.production_kind)),lotName,"Sin lote");
 setOpts("health-animal-select",S.animals,x=>(x.official_identifier||x.id.slice(0,8))+" · "+x.species);
 setOpts("marketplace-own-offer-select",S.offers.filter(x=>x.status==="published"||x.status==="reserved"),x=>x.commodity+" · "+x.id.slice(0,8));
 setOpts("marketplace-own-demand-select",S.requirements.filter(x=>x.status==="open"),x=>x.commodity+" · "+fmt(x.quantity)+" "+x.unit+" · "+x.buyer_name,"Selecciona requerimiento");
 setOpts("marketplace-public-offer-select",S.publicOffers.filter(x=>!x.is_own),x=>x.producer_display_name+" · "+x.commodity+" · "+fmt(x.available_quantity)+" "+x.unit);
 setOpts("marketplace-buyer-select",S.buyers.filter(x=>x.verification_status==="verified"),x=>x.display_name);
 setOpts("marketplace-buyer-requirement-select",S.requirements.filter(x=>x.status==="open"),x=>x.commodity+" · "+fmt(x.quantity)+" "+x.unit,"Sin requerimiento vinculado");
 setOpts("marketplace-shipment-order-select",S.crossOrders.filter(x=>x.is_seller&&x.status==="confirmed"),x=>x.id.slice(0,8)+" · "+x.commodity);
 setOpts("marketplace-shipment-select",S.crossShipments.filter(x=>!["delivered","cancelled"].includes(x.status)),x=>x.id.slice(0,8)+" · "+x.commodity+" · "+label(x.status));
 setOpts("marketplace-settlement-order-select",S.crossOrders.filter(x=>x.is_seller&&x.status==="delivered"&&x.inventory_reconciled_at),x=>x.id.slice(0,8)+" · "+x.commodity);
 setOpts("marketplace-settlement-select",S.crossSettlements.filter(x=>!x.is_seller&&["pending","partially_paid"].includes(x.status)),x=>x.id.slice(0,8)+" · saldo "+fmt(Number(x.net_amount_mxn)-Number(x.paid_amount_mxn)));
 setOpts("marketplace-carrier-select",S.carriers.filter(x=>x.verification_status==="verified"),x=>x.business_name,"Sin transportista vinculado");
 setOpts("predictive-season-select",S.seasons.filter(x=>x.status!=="cancelled"),x=>x.crop+" · "+x.season_code+" · "+fmt(x.area_hectares)+" ha","Solo análisis municipal");
}
function render(){
 table("producer-rows",S.producers,p=>'<tr><td><strong>'+esc(p.display_name)+'</strong><small>'+esc(p.legal_name)+'</small></td><td>'+esc(label(p.producer_type))+'</td><td>'+esc(p.municipality)+", "+esc(p.state)+'</td><td>'+chip(p.verification_status)+'</td><td>'+(p.verification_status==="verified"?"—":'<button class="table-action" data-verify-producer="'+esc(p.id)+'">Verificar</button>')+"</td></tr>");
 table("site-rows",S.sites,x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.producer_name)+'</td><td>'+esc(label(x.site_type))+'</td><td>'+esc(x.municipality)+", "+esc(x.state)+"</td></tr>");
 table("lot-rows",S.lots,x=>'<tr><td><strong>'+esc(x.lot_code)+'</strong><small>'+esc(x.commodity)+'</small></td><td>'+esc(x.producer_name||"—")+'</td><td>'+chip(x.status)+'</td><td>'+fmt(x.available_quantity)+'</td><td>'+fmt(x.reserved_quantity)+'</td><td>'+esc(x.unit)+'</td><td>'+(["planned","in_production"].includes(x.status)?'<button class="table-action" data-ready-lot="'+esc(x.id)+'">Marcar listo</button>':"—")+"</td></tr>");
 table("season-rows",S.seasons,x=>'<tr><td>'+esc(x.season_code)+'</td><td>'+esc(x.crop)+'</td><td>'+fmt(x.area_hectares)+' ha</td><td>'+chip(x.status)+'</td><td><button class="table-action" data-forecast="'+esc(x.id)+'">Baseline</button></td></tr>');
 table("risk-rows",S.lossAlerts,x=>'<tr><td>'+esc(x.lot_code)+'<small>'+esc(x.commodity)+'</small></td><td>'+esc(x.producer_name)+'</td><td>'+chip(x.risk_level)+'</td><td>'+fmt(x.risk_score,0)+'/100</td><td>'+fmt(x.exposed_quantity)+'</td><td>'+dt(x.assessed_at)+"</td></tr>");
 table("loss-rows",S.lossIncidents,x=>'<tr><td>'+esc(x.commodity)+'</td><td>'+esc(label(x.stage))+'</td><td>'+esc(label(x.cause_category))+'</td><td>'+fmt(x.quantity_lost)+" "+esc(x.unit)+'</td><td>'+esc(label(x.disposition))+'</td><td>'+dt(x.occurred_at)+"</td></tr>");
 table("buyer-rows",S.buyers,x=>'<tr><td><strong>'+esc(x.display_name)+'</strong><small>'+esc(x.legal_name)+'</small></td><td>'+esc(label(x.buyer_type))+'</td><td>'+esc(x.municipality)+", "+esc(x.state)+'</td><td>'+chip(x.verification_status)+'</td><td>'+(x.verification_status==="verified"?"—":'<button class="table-action" data-verify-buyer="'+esc(x.id)+'">Verificar</button>')+"</td></tr>");
 table("demand-rows",S.requirements,x=>'<tr><td>'+esc(x.buyer_name)+'</td><td>'+esc(x.commodity)+'</td><td>'+fmt(x.quantity)+'</td><td>'+esc(x.unit)+'</td><td>'+esc(x.destination_municipality)+'</td><td>'+chip(x.status)+"</td></tr>");
 table("offer-rows",S.offers,x=>'<tr><td>'+esc(x.commodity||"")+'</td><td>'+fmt(x.quantity)+" "+esc(x.unit||"")+'</td><td>'+fmt(x.unit_price_mxn)+" MXN</td><td>"+chip(x.status)+'</td><td>'+dt(x.available_from)+" – "+dt(x.available_until)+"</td></tr>");
 table("order-rows",S.orders,x=>'<tr><td>'+esc(x.commodity)+'</td><td>'+esc(x.buyer_name)+'</td><td>'+fmt(x.quantity)+" "+esc(x.unit)+'</td><td>'+chip(x.status)+'</td><td>'+(x.status==="requested"?'<button class="table-action" data-accept-order="'+esc(x.id)+'">Aceptar y reservar</button>':"—")+"</td></tr>");
 table("shipment-rows",S.shipments,x=>'<tr><td>'+esc(x.id.slice(0,8))+'</td><td>'+chip(x.status)+'</td><td>'+dt(x.estimated_arrival_at)+'</td><td>'+(x.cold_chain_required?"Requerida":"No")+"</td></tr>");
 table("settlement-rows",S.settlements,x=>'<tr><td>'+esc(x.buyer_name)+'</td><td>'+fmt(x.gross_amount_mxn)+" MXN</td><td>"+fmt(x.paid_amount_mxn)+" MXN</td><td>"+fmt(x.net_amount_mxn)+" MXN</td><td>"+chip(x.status)+"</td></tr>");
 table("animal-rows",S.animals,x=>'<tr><td>'+esc(x.official_identifier||x.id.slice(0,8))+'</td><td>'+esc(x.species)+'</td><td>'+esc(x.producer_name)+'</td><td>'+esc(x.breed||"—")+'</td><td>'+fmt(x.weight_kg)+" kg</td><td>"+chip(x.status)+"</td></tr>");
 table("official-rows",S.official,x=>'<tr><td>'+fmt(x.reference_year,0)+'</td><td>'+esc(x.commodity_name)+'</td><td>'+esc(x.municipality_name||x.state_name||"Nacional")+'</td><td>'+fmt(x.production_volume)+" "+esc(x.production_unit||"")+'</td><td>'+fmt(x.yield_value)+" "+esc(x.yield_unit||"")+'</td><td>'+fmt(x.producer_price_mxn)+'</td><td>'+esc(x.source_code)+"</td></tr>");
 table("market-rows",S.market,x=>'<tr><td>'+esc(x.commodity)+'</td><td>'+esc(x.source_code)+'</td><td>'+dt(x.observed_on)+'</td><td>'+fmt(x.price_typical_mxn)+" MXN</td><td>"+esc(x.unit)+'</td><td>'+esc(x.market_name||x.state||"—")+"</td></tr>");
 table("document-rows",S.documents,x=>'<tr><td>'+esc(label(x.document_type))+'</td><td>'+esc(x.entity_type)+'</td><td>'+esc(x.external_reference||"—")+'</td><td>'+dt(x.valid_until)+'</td><td>'+chip(x.verification_status)+'</td><td>'+(x.verification_status==="pending"?'<button class="table-action" data-review-document="'+esc(x.id)+'">Revisar</button>':"—")+"</td></tr>");
 const matches=$("match-rows");if(matches)matches.innerHTML=S.matches.length?S.matches.map(x=>'<div class="match-card"><div><strong>'+esc(x.buyer_name||"Comprador")+'</strong><small>'+fmt(x.availableQuantity)+" "+esc(x.unit)+" · "+fmt(x.matchScore,0)+"/100</small><small>"+(x.priceCheckRequired?"Precio pendiente":fmt(x.unitPriceMxn)+" MXN")+'</small></div><button class="table-action" data-create-order="'+esc(x.offerId)+'" data-buyer="'+esc(x.buyerId)+'" data-quantity="'+esc(x.requestedQuantity)+'">Solicitar orden</button></div>').join(""):'<div class="empty-state">Sin coincidencias. Se requieren ofertas publicadas y compradores verificados.</div>';

 table("marketplace-public-offer-rows",S.publicOffers.filter(x=>!x.is_own),x=>'<tr><td>'+esc(x.producer_display_name)+'</td><td>'+esc(x.commodity)+'<small>'+esc(label(x.production_kind))+'</small></td><td>'+fmt(x.available_quantity)+' '+esc(x.unit)+'</td><td>'+fmt(x.quality_grade||x.minimum_quality,0)+'</td><td>'+fmt(x.unit_price_mxn)+' MXN / '+esc(x.unit)+'</td><td>'+esc(x.municipality||"—")+', '+esc(x.state||"—")+'</td></tr>',"No hay ofertas externas publicadas.");
 table("marketplace-public-demand-rows",S.publicDemands.filter(x=>!x.is_own),x=>'<tr><td>'+esc(x.buyer_display_name)+'</td><td>'+esc(x.commodity)+'<small>'+esc(label(x.production_kind))+'</small></td><td>'+fmt(x.quantity)+' '+esc(x.unit)+'</td><td>'+fmt(x.minimum_quality,0)+'</td><td>'+fmt(x.target_price_mxn)+' MXN</td><td>'+esc(x.destination_municipality)+', '+esc(x.destination_state)+'</td></tr>',"No hay demanda externa publicada.");
 const networkMatches=$("marketplace-match-rows");
 if(networkMatches){
  const buyerSide=Array.isArray(S.crossMatches?.buyerSide)?S.crossMatches.buyerSide:[];
  const sellerSide=Array.isArray(S.crossMatches?.sellerSide)?S.crossMatches.sellerSide:[];
  const buyerCards=buyerSide.map(x=>'<div class="match-card"><div><strong>Comprar · '+esc(x.commodity||"Producto")+'</strong><small>'+esc(x.producerDisplayName||"Productor")+' · '+fmt(x.requestedQuantity)+' '+esc(x.unit)+'</small><small>'+esc(x.municipality||"")+', '+esc(x.state||"")+' · '+(x.priceCheckRequired?"Precio por confirmar":fmt(x.unitPriceMxn)+' MXN / '+esc(x.unit))+'</small></div><button class="table-action" data-market-match-order="'+esc(x.publicOfferId)+'" data-market-match-buyer="'+esc(x.buyerId)+'" data-market-match-requirement="'+esc(x.requirementId||"")+'" data-market-match-quantity="'+esc(x.requestedQuantity)+'">Solicitar compra</button></div>').join("");
  const sellerCards=sellerSide.map(x=>'<div class="match-card"><div><strong>Vender · '+esc(x.commodity||"Producto")+'</strong><small>Tu oferta · '+fmt(x.requestedQuantity)+' '+esc(x.unit)+'</small><small>Demanda de '+esc(x.buyerName||"otra empresa")+' · '+(x.priceCheckRequired?"Precio por confirmar":"Precio dentro del objetivo")+'</small></div><span class="chip">El comprador inicia</span></div>').join("");
  networkMatches.innerHTML=(buyerCards||sellerCards)?buyerCards+sellerCards:'<div class="empty-state">Sin coincidencias externas. Publica una oferta o demanda y mantén verificadas las contrapartes.</div>';
 }
 table("marketplace-order-rows",S.crossOrders,x=>{
  const party=x.is_seller?"Vendedor":"Comprador";
  let action="—";
  if(x.is_seller&&x.status==="requested")action='<button class="table-action" data-market-order-accept="'+esc(x.id)+'">Aceptar y reservar</button> <button class="table-action" data-market-order-cancel="'+esc(x.id)+'">Rechazar</button>';
  else if(x.is_buyer&&x.status==="accepted")action='<button class="table-action" data-market-order-confirm="'+esc(x.id)+'">Confirmar orden</button>';
  else if(x.is_buyer&&x.status==="requested")action='<button class="table-action" data-market-order-cancel="'+esc(x.id)+'">Cancelar</button>';
  else if(x.is_seller&&["accepted","confirmed"].includes(x.status))action='<button class="table-action" data-market-order-cancel="'+esc(x.id)+'">Cancelar</button>';
  else if(x.is_buyer&&x.status==="cancelled"&&x.cancellation_initiated_by==="seller"&&!x.cancellation_acknowledged_at)action='<button class="table-action" data-market-order-ack-cancel="'+esc(x.id)+'">Acusar cancelación</button>';
  else if(x.is_buyer&&["accepted","confirmed","in_transit"].includes(x.status))action='<button class="table-action" data-market-order-dispute="'+esc(x.id)+'">Abrir disputa</button>';
  return '<tr><td>'+party+'<small>'+esc(x.is_seller?x.buyer_display_name:x.seller_display_name)+'</small></td><td>'+esc(x.commodity)+'</td><td>'+fmt(x.quantity)+' '+esc(x.unit)+'</td><td>'+fmt(x.unit_price_mxn)+' MXN</td><td>'+chip(x.status)+'</td><td>'+action+'</td></tr>';
 },"Todavía no existen órdenes entre empresas.");
 table("marketplace-shipment-rows",S.crossShipments,x=>{
  const party=x.is_seller?"Vendedor":"Comprador";
  const reconcile=x.is_seller&&x.order_status==="in_transit"&&x.receipt_disposition==="accepted"&&x.status!=="delivered"
   ?'<button class="table-action" data-market-reconcile="'+esc(x.id)+'">Conciliar inventario</button>':"—";
  return '<tr><td>'+esc(x.commodity)+'<small>'+esc(x.id.slice(0,8))+'</small></td><td>'+party+'</td><td>'+chip(x.status)+'</td><td>'+dt(x.estimated_arrival_at)+'</td><td>'+(x.cold_chain_required?"Requerida":"No")+'</td><td>'+reconcile+'</td></tr>';
 },"Sin embarques multiempresa.");
 table("marketplace-settlement-rows",S.crossSettlements,x=>{
  const party=x.is_seller?"Vendedor":"Comprador";
  return '<tr><td>'+esc(x.commodity||"Orden")+'<small>'+esc(x.id.slice(0,8))+'</small></td><td>'+party+'</td><td>'+fmt(x.gross_amount_mxn)+' MXN</td><td>'+fmt(x.paid_amount_mxn||0)+' MXN</td><td>'+fmt(x.net_amount_mxn)+' MXN</td><td>'+chip(x.status)+'</td></tr>';
 },"Sin liquidaciones multiempresa.");

 const alert=$("overview-alerts");if(alert)alert.innerHTML=S.lossAlerts.length?S.lossAlerts.slice(0,5).map(x=>'<div class="alert-row"><div><strong>'+esc(x.commodity)+" · "+esc(x.lot_code)+'</strong><small>'+esc(x.producer_name)+" · "+fmt(x.exposed_quantity)+'</small></div>'+chip(x.risk_level)+'</div>').join(""):'<div class="empty-state">No hay alertas de riesgo alto registradas. Esto no significa riesgo cero.</div>';
 const src=$("overview-sources");if(src)src.innerHTML=[["SIAP","Histórico anual · no inventario actual"],["SNIIM","Referencia mayorista · no cotización productor"],["INEGI","Inflación · requiere token e IDs"],["Productor / comprador","Cotización directa con evidencia"]].map(x=>'<div class="source-item"><span class="source-indicator"></span><div><strong>'+esc(x[0])+'</strong><small>'+esc(x[1])+"</small></div></div>").join("");
 const d=S.dashboard||{};$("metric-producers").textContent=fmt(d.producers,0);$("metric-lots").textContent=fmt(d.activeLots,0);$("metric-volume").textContent=fmt(d.availableQuantity);$("metric-buyers").textContent=fmt(d.buyers,0);$("metric-offers").textContent=fmt(d.publishedOffers,0);$("metric-orders").textContent=fmt(d.openOrders,0);$("metric-shipments").textContent=fmt(d.activeShipments,0);$("metric-risk").textContent=fmt(d.highRiskLotsRecent,0);
 selectors();
}
async function refreshAccountingConnection(){
 try {
  const result=await api("/api/v1/accounting/connection");
  S.accountingConnection=result.connection||null;
  const status=$("accounting-connection-status");
  if(status)status.textContent=S.accountingConnection
   ? "Conectado a la organización "+S.accountingConnection.accountant_organization_id+" · entidad "+S.accountingConnection.accountant_legal_entity_id+" · "+label(S.accountingConnection.status)
   : "Sin conexión a Accountant.";
  const queue=result.queue||{};
  if($("accounting-pending-count"))$("accounting-pending-count").textContent=fmt(queue.pending,0);
  if($("accounting-delivered-count"))$("accounting-delivered-count").textContent=fmt(queue.delivered,0);
  if($("accounting-failed-count"))$("accounting-failed-count").textContent=fmt(queue.failed,0);
 } catch(error) {
  if($("accounting-connection-status"))$("accounting-connection-status").textContent=error.message;
 }
}
function predictiveSelect(id,rows,valueFn,labelFn,placeholder){
 const el=$(id);if(!el)return;
 const old=el.value;
 el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+
  rows.map(row=>'<option value="'+esc(valueFn(row))+'">'+esc(labelFn(row))+'</option>').join("");
 if(rows.some(row=>String(valueFn(row))===old))el.value=old;
}
function cycleCaption(value){
 const v=String(value||"").toLowerCase();
 if(v==="pv"||v==="spring_summer"||v.includes("primavera"))return "Primavera–verano";
 if(v==="oi"||v==="autumn_winter"||v.includes("otono")||v.includes("otoño"))return "Otoño–invierno";
 if(v==="perennial"||v.includes("perenne"))return "Perenne";
 return value||"Sin ciclo";
}
function waterCaption(value){
 const v=String(value||"").toLowerCase();
 if(v==="rainfed"||v==="temporal")return "Temporal";
 if(v==="irrigated"||v==="riego"||v==="irrigado")return "Riego";
 return value||"Sin modalidad";
}
function populatePredictiveCycles(){
 const crop=$("predictive-crop-select")?.value||"";
 const rows=predictiveCohorts.filter(x=>x.crop===crop);
 const unique=[...new Map(rows.map(x=>[String(x.crop_cycle||""),x.crop_cycle])).values()].filter(Boolean);
 predictiveSelect("predictive-cycle-select",unique,v=>v,cycleCaption,"Selecciona ciclo agrícola");
 populatePredictiveWater();
}
function populatePredictiveWater(){
 const crop=$("predictive-crop-select")?.value||"";
 const cycle=$("predictive-cycle-select")?.value||"";
 const rows=predictiveCohorts.filter(x=>x.crop===crop&&String(x.crop_cycle||"")===cycle);
 const unique=[...new Map(rows.map(x=>[String(x.water_modality||""),x.water_modality])).values()].filter(Boolean);
 predictiveSelect("predictive-water-select",unique,v=>v,waterCaption,"Selecciona temporal o riego");
}
async function loadPredictiveCropCatalog(municipality){
 predictiveCohorts=[];
 predictiveSelect("predictive-crop-select",[],x=>x,x=>x,"Cargando cultivos SIAP...");
 predictiveSelect("predictive-cycle-select",[],x=>x,x=>x,"Selecciona cultivo primero");
 predictiveSelect("predictive-water-select",[],x=>x,x=>x,"Selecciona ciclo primero");
 if(!municipality){
  predictiveSelect("predictive-crop-select",[],x=>x,x=>x,"Selecciona municipio primero");
  return;
 }
 try{
  const result=await api("/api/v1/predictive/crop-catalog?municipality="+encodeURIComponent(municipality));
  predictiveCohorts=result.cohorts||[];
  const unique=[...new Map(predictiveCohorts.map(x=>[x.crop,x])).values()];
  predictiveSelect("predictive-crop-select",unique,x=>x.crop,x=>x.crop,
    unique.length?"Selecciona cultivo con rendimiento oficial":"Sin cultivos SIAP importados para este municipio");
  populatePredictiveCycles();
 }catch(error){
  predictiveSelect("predictive-crop-select",[],x=>x,x=>x,"Catálogo SIAP no disponible");
  notify("No se pudo cargar el catálogo SIAP: "+error.message,"error");
 }
}
async function loadPredictiveMunicipalities(){
 try{
  const result=await api("/api/v1/predictive/municipalities");
  predictiveMunicipalities=result.municipalities||[];
  const select=$("predictive-municipality-select");
  if(select){
   const old=select.value;
   select.innerHTML='<option value="">Selecciona municipio</option>'+predictiveMunicipalities.map(x=>'<option value="'+esc(x.municipality)+'">'+esc(x.municipality)+' · '+esc(x.operationalZone)+'</option>').join("");
   if(predictiveMunicipalities.some(x=>x.municipality===old))select.value=old;
  }
  if(select?.value)await loadPredictiveCropCatalog(select.value);
 }catch(error){notify("No se pudo cargar el catálogo territorial predictivo: "+error.message,"error");}
}
function renderPredictiveRuns(){
 table("predictive-run-rows",predictiveRuns,x=>'<tr><td>'+dt(x.created_at)+'</td><td>'+esc(x.municipality)+'</td><td>'+esc(x.crop||"—")+'</td><td>'+esc(x.model_version)+'</td><td>'+chip(x.status)+'</td></tr>',"Aún no hay evaluaciones en este workspace.");
}
async function loadPredictiveRuns(){
 try{
  const result=await api("/api/v1/predictive/runs?limit=25");
  predictiveRuns=result.runs||[];
  renderPredictiveRuns();
 }catch(error){
  const el=$("predictive-run-rows");
  if(el)el.innerHTML='<tr><td colspan="5" class="empty">'+esc(error.message)+'</td></tr>';
 }
}
function renderPredictiveAssessment(response){
 const model=response.model||{};
 const recent=model.recent90||{};
 const rainy=model.rainySeason||{};
 const yieldResult=model.yieldModel?.result||null;
 const local=model.fieldSeasonContext?.localHarvestBaseline||null;
 const recommendations=model.recommendations||[];
 const cards=recommendations.map((item,index)=>{
  const refs=(item.evidenceRefs||[]).map(ref=>ref.url
   ?'<a class="predictive-source" href="'+esc(ref.url)+'" target="_blank" rel="noopener noreferrer">'+esc(ref.code)+'</a>'
   :'<span class="predictive-source">'+esc(ref.code)+'</span>').join("");
  return '<article class="predictive-recommendation"><div class="predictive-rec-head"><span class="predictive-index">'+(index+1)+'</span><div><strong>'+esc(item.title)+'</strong><small>'+esc(label(item.priority))+' · '+esc(label(item.status))+'</small></div></div><p class="predictive-observation">'+esc(item.observation)+'</p><div class="predictive-action"><strong>Acción recomendada</strong><p>'+esc(item.action)+'</p></div><p class="predictive-rationale">'+esc(item.rationale)+'</p><div class="predictive-sources">'+refs+'</div></article>';
 }).join("");
 let yieldHtml='<div class="notice warning">No se calculó un rendimiento municipal: falta histórico SIAP/SIACON suficiente o el modelo no superó la validación cronológica.</div>';
 if(yieldResult?.status==="validated_experimental"&&yieldResult.prediction){
  yieldHtml='<div class="predictive-yield"><div><small>ESCENARIO MUNICIPAL · '+esc(model.yieldModel.crop||"Cultivo")+'</small><strong>'+fmt(yieldResult.prediction.expectedYieldKgHa,0)+' kg/ha</strong><span>Rango de error observado: '+fmt(yieldResult.prediction.lowerYieldKgHa,0)+'–'+fmt(yieldResult.prediction.upperYieldKgHa,0)+' kg/ha</span></div><div class="predictive-yield-meta"><span>MAE holdout: '+fmt(yieldResult.metrics.maeKgHa,0)+' kg/ha</span><span>R²: '+fmt(yieldResult.metrics.r2,3)+'</span><span>Sesgo absoluto: '+fmt(yieldResult.metrics.meanBiasPct,1)+'%</span><span>Filas: '+fmt(yieldResult.trainingRows,0)+' · Años: '+fmt(yieldResult.distinctYears,0)+'</span></div><p>'+esc(yieldResult.reason)+'</p></div>';
 }else if(yieldResult){
  const cohorts=yieldResult.availableCohorts||{};
  const cycleText=(cohorts.cropCycles||[]).join(", ");
  const modalityText=(cohorts.waterModalities||[]).join(", ");
  const cohortText=[cycleText?"Ciclos encontrados: "+cycleText:"",modalityText?"Modalidades encontradas: "+modalityText:""].filter(Boolean).join(" · ");
  yieldHtml='<div class="notice warning"><strong>'+esc(label(yieldResult.status))+'</strong><p>'+esc(yieldResult.reason||"La validación no autorizó la publicación del rendimiento.")+'</p>'+(cohortText?'<p><strong>Cohortes SIAP:</strong> '+esc(cohortText)+'</p>':"")+'<small>Observaciones SIAP válidas encontradas: '+fmt(model.yieldModel.officialRows,0)+'</small></div>';
 }
 let localHtml="";
 if(local){
  localHtml='<article class="panel predictive-subpanel"><div class="eyebrow">HISTORIAL PRIVADO DE ESTA EMPRESA</div><h3>Baseline de cosecha por temporadas comparables</h3><p>'+esc(local.explanation||"")+'</p><div class="predictive-inline-metrics"><span>Temporadas: <strong>'+fmt(local.availableCycles??local.sampleCycles,0)+'</strong></span><span>Estado: <strong>'+esc(label(local.status))+'</strong></span>'+(local.expectedQuantityKg!==undefined&&local.expectedQuantityKg!==null?'<span>Mediana: <strong>'+fmt(local.expectedQuantityKg,0)+' kg</strong></span>':"")+'</div></article>';
 }
 const demand=model.marketDemandSignals||{};
 const demandRows=demand.signals||[];
 const demandTable=demandRows.length
  ?'<div class="table-wrap"><table><thead><tr><th>Producto / destino</th><th>Demanda publicada</th><th>Compradores</th><th>Precio objetivo</th><th>Ventana</th></tr></thead><tbody>'+demandRows.map(row=>'<tr><td>'+esc(row.commodity)+'<small>'+esc(label(row.production_kind))+' · '+esc(row.destination_municipality)+'</small></td><td>'+fmt(row.requested_quantity)+' '+esc(row.unit)+'<small>'+fmt(row.requirement_count,0)+' requerimientos</small></td><td>'+fmt(row.buyer_workspace_count,0)+' espacios</td><td>'+((row.target_price_min_mxn!==null&&row.target_price_min_mxn!==undefined)?fmt(row.target_price_min_mxn)+'–'+fmt(row.target_price_max_mxn)+' MXN / '+esc(row.unit):"No indicado")+'</td><td>'+dt(row.first_needed_from)+' – '+dt(row.last_needed_until)+'</td></tr>').join("")+'</tbody></table></div>'
  :'<div class="empty-state">No hay requerimientos publicados y vigentes para este destino. Esto no equivale a demanda cero.</div>';
 const demandHtml='<article class="panel"><div class="panel-heading"><div><div class="eyebrow">LIVE B2B DEMAND SIGNAL</div><h2>Requerimientos publicados del marketplace</h2><p class="muted">Agregado por producto, unidad y municipio; '+fmt(demand.count||0,0)+' grupos. '+esc(demand.caveat||"")+'</p></div></div>'+demandTable+'</article>';
 const forecast=model.shortRangeForecast||{};
 const forecastDays=forecast.forecastDays||[];
 const forecastRows=forecastDays.map(day=>'<tr><td>'+dt(day.date)+'</td><td>'+fmt(day.minTemperatureC,1)+' / '+fmt(day.maxTemperatureC,1)+' °C</td><td>'+fmt(day.precipitationMm,1)+' mm</td><td>'+fmt(day.precipitationProbabilityPct,0)+'%</td><td>'+fmt(day.maximumWindGustMs,1)+' m/s</td><td>'+((day.alerts||[]).map(a=>esc(a.code)).join(", ")||"—")+'</td></tr>').join("");
 const forecastTable=forecast.status==="available"&&forecastRows
  ?'<div class="table-wrap"><table><thead><tr><th>Fecha local</th><th>Temperatura mín./máx.</th><th>Precipitación</th><th>Prob. lluvia</th><th>Ráfaga máx.</th><th>Señales</th></tr></thead><tbody>'+forecastRows+'</tbody></table></div>'
  :'<div class="notice warning">'+esc(forecast.reason||"Pronóstico no disponible. Configura METNO_CONTACT_EMAIL para habilitarlo.")+'</div>';
 const forecastTable=forecast.status==="available"&&forecastRows
  ?'<div class="table-wrap"><table><thead><tr><th>Fecha local</th><th>Temperatura mín./máx.</th><th>Lluvia</th><th>Prob. lluvia</th><th>Ráfaga máx.</th><th>Señales</th></tr></thead><tbody>'+forecastRows+'</tbody></table></div>'
  :'<div class="notice warning">'+esc(forecast.reason||"Pronóstico no disponible. Configura METNO_CONTACT_EMAIL para habilitarlo.")+'</div>';
 const forecastHtml='<article class="panel"><div class="panel-heading"><div><div class="eyebrow">SHORT-RANGE WEATHER · 9 DAYS</div><h2>Pronóstico meteorológico operativo</h2><p class="muted">'+(forecast.status==="available"?"MET Norway · "+esc(forecast.forecastStart||"")+" a "+esc(forecast.forecastEnd||"")+" · "+(forecast.location?.coordinateType==="production_site"?"coordenada de predio":"punto municipal"):"Proveedor "+esc(forecast.status||"no disponible"))+'</p></div>'+chip(forecast.status||"unavailable")+'</div>'+forecastTable+(forecast.source?.attribution?'<p class="predictive-footnote">'+esc(forecast.source.attribution)+' · <a class="predictive-source" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p>':"")+'</article>';
 const freshness=model.dataFreshness||{};
 const dataWarnings=(model.dataQuality||[]).map(x=>'<li>'+esc(x)+'</li>').join("");
 const html='<div class="panel predictive-hero"><div class="panel-heading"><div><div class="eyebrow">ASSESSMENT · '+esc(model.modelVersion||"")+'</div><h2>'+esc(model.location?.municipality||"Querétaro")+'</h2><p class="muted">Periodo: '+esc(model.period?.startDate||"—")+' a '+esc(model.period?.endDate||"—")+' · '+fmt(model.period?.completeRainySeasons,0)+' temporadas de temporal completas</p></div>'+chip(model.status)+'</div><div class="predictive-inline-metrics"><span>Lluvia 90 días <strong>'+fmt(recent.precipitationMm,1)+' mm</strong></span><span>ET0 90 días <strong>'+fmt(recent.referenceEt0Mm,1)+' mm</strong></span><span>Relación lluvia/ET0 <strong>'+fmt(recent.atmosphericWaterRatio,2)+'</strong></span><span>Demanda atmosférica no cubierta <strong>'+fmt(recent.referenceDemandGapMm,1)+' mm</strong></span><span>Lluvia media may–oct <strong>'+fmt(rainy.meanRainMm,1)+' mm</strong></span><span>ET0 media may–oct <strong>'+fmt(rainy.meanEt0Mm,1)+' mm</strong></span></div><div class="predictive-footnote">NASA POWER · cierre mensual '+esc(model.period?.endDate||"")+' · '+(freshness.cacheHit?"Caché":"Consulta reciente")+(freshness.staleCache?" · caché desactualizada":"")+' · '+(freshness.geography==="production_site"?"Punto de predio registrado":"Cabecera municipal")+' · Altitud: '+esc(model.location?.elevationSource||"referencia municipal")+'.</div></div><article class="panel"><div class="panel-heading"><div><div class="eyebrow">EVIDENCE-BASED GUIDANCE</div><h2>Recomendaciones agronómicas y comerciales</h2><p class="muted">Cada recomendación contiene observación, acción, justificación y referencias.</p></div></div><div class="predictive-recommendations">'+cards+'</div></article><article class="panel"><div class="panel-heading"><div><div class="eyebrow">YIELD MODEL GOVERNANCE</div><h2>Estimación de rendimiento</h2></div></div>'+yieldHtml+'</article>'+forecastHtml+demandHtml+localHtml+(dataWarnings?'<article class="panel"><div class="eyebrow">DATA QUALITY</div><h3>Limitaciones detectadas</h3><ul class="predictive-warnings">'+dataWarnings+'</ul></article>':"")+'<div class="predictive-run-id">Ejecución '+esc(response.runId||"—")+' · '+dt(response.createdAt)+'</div>';
 const container=$("predictive-result");
 if(container){container.innerHTML=html;container.classList.remove("hidden");}
}
async function runPredictiveAssessment(event){
 event.preventDefault();
 const form=event.currentTarget,button=form.querySelector("button");
 button.disabled=true;
 try{
  const input=formData(form);
  if(!input.crop)delete input.crop;
  if(!input.fieldSeasonId)delete input.fieldSeasonId;
  if(!input.cropCycle)delete input.cropCycle;
  if(!input.waterModality)delete input.waterModality;
  const result=await api("/api/v1/predictive/assess",{method:"POST",body:JSON.stringify(input)});
  renderPredictiveAssessment(result);
  await loadPredictiveRuns();
  notify("Evaluación agroclimática guardada.");
 }catch(error){notify(error.message,"error");}
 finally{button.disabled=false;}
}
async function loadAll(){
 const jobs=[["dashboard","/api/v1/dashboard","dashboard"],["producers","/api/v1/producers","producers"],["sites","/api/v1/sites","sites"],["lots","/api/v1/lots","lots"],["seasons","/api/v1/field-seasons","seasons"],["lossAlerts","/api/v1/loss-alerts","alerts"],["lossIncidents","/api/v1/loss-incidents","incidents"],["buyers","/api/v1/buyers","buyers"],["requirements","/api/v1/buyer-requirements","requirements"],["offers","/api/v1/offers","offers"],["matches","/api/v1/matches","matches"],["orders","/api/v1/orders","orders"],["shipments","/api/v1/shipments","shipments"],["settlements","/api/v1/settlements","settlements"],["animals","/api/v1/animals","animals"],["market","/api/v1/market-observations","observations"],["official","/api/v1/market-intelligence/official-production","statistics"],["documents","/api/v1/regulatory-documents","documents"],["publicOffers","/api/v1/marketplace/offers","offers"],["publicDemands","/api/v1/marketplace/demands","demands"],["crossMatches","/api/v1/marketplace/matches","matches"],["crossOrders","/api/v1/marketplace/orders","orders"],["crossShipments","/api/v1/marketplace/shipments","shipments"],["crossSettlements","/api/v1/marketplace/settlements","settlements"],["carriers","/api/v1/carriers","carriers"]];
 const results=await Promise.all(jobs.map(async j=>{try{return[j[0],await api(j[1]),null];}catch(e){return[j[0],null,e];}}));
 results.forEach(r=>{if(!r[1])return;if(r[0]==="dashboard"){S.dashboard=r[1].dashboard;return;}if(r[0]==="crossMatches"){S.crossMatches=r[1].matches||{buyerSide:[],sellerSide:[]};return;}const job=jobs.find(j=>j[0]===r[0]);S[r[0]]=r[1][job[2]]||[];});
 render();$("connection-status").textContent="API SaaS disponible";
}
function submit(id,path,transform){
 const f=$(id);if(!f)return;f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{let p=formData(f);if(transform)p=transform(p);await api(path,{method:"POST",body:JSON.stringify(p)});f.reset();notify("Registro guardado.");await loadAll();}catch(err){notify(err.message,"error");}finally{b.disabled=false;}});
}
const num=(fields)=>p=>toNum(p,fields);
submit("producer-form","/api/v1/producers");
submit("site-form","/api/v1/production-sites",num(["latitude","longitude","elevationM","storageCapacity"]));
submit("season-form","/api/v1/field-seasons",num(["areaHectares"]));
submit("lot-form","/api/v1/lots",p=>{toNum(p,["plannedQuantity","actualQuantity","availableQuantity","qualityGrade"]);if(!p.siteId)delete p.siteId;return p;});
submit("harvest-form","/api/v1/harvest-events",num(["grossQuantity","saleableQuantity","rejectedQuantity","lostQuantity","crewSize","labourCostMxn"]));
submit("loss-form","/api/v1/loss-incidents",num(["quantityLost","estimatedValueLostMxn"]));
submit("animal-form","/api/v1/animals",p=>{toNum(p,["weightKg"]);if(!p.productionLotId)delete p.productionLotId;return p;});
submit("buyer-form","/api/v1/buyers");
submit("demand-form","/api/v1/demand",num(["quantity","minimumQuality","targetPriceMxn"]));
submit("offer-form","/api/v1/offers",num(["quantity","unitPriceMxn","minimumQuality"]));
submit("carrier-form","/api/v1/carriers",p=>{p.coldChainCapable=p.coldChainCapable==="true";p.vehicleTypes=(p.vehicleTypesText||"").split(",").map(x=>x.trim()).filter(Boolean);p.serviceRegions=(p.regionsText||"").split(",").map(x=>x.trim()).filter(Boolean);delete p.vehicleTypesText;delete p.regionsText;return p;});
submit("shipment-form","/api/v1/shipments",p=>{toNum(p,["minTemperatureC","maxTemperatureC"]);p.coldChainRequired=p.coldChainRequired==="true";p.origin={};p.destination={};return p;});
submit("settlement-form","/api/v1/settlements",num(["grossAmountMxn","deductionsMxn","logisticsAmountMxn"]));
submit("payment-form","/api/v1/settlement-payments",num(["amountMxn"]));
submit("market-form","/api/v1/market-observations",num(["priceMinMxn","priceTypicalMxn","priceMaxMxn"]));
$("predictive-form").addEventListener("submit",runPredictiveAssessment);
$("predictive-refresh-runs").addEventListener("click",loadPredictiveRuns);
$("predictive-municipality-select").addEventListener("change",e=>loadPredictiveCropCatalog(e.target.value));
$("predictive-crop-select").addEventListener("change",populatePredictiveCycles);
$("predictive-cycle-select").addEventListener("change",populatePredictiveWater);
submit("document-form","/api/v1/regulatory-documents");

submit("marketplace-publish-offer-form","/api/v1/marketplace/offers");
submit("marketplace-publish-demand-form","/api/v1/marketplace/demands");
submit("marketplace-order-form","/api/v1/marketplace/orders",p=>{toNum(p,["quantity"]);if(!p.buyerRequirementId)delete p.buyerRequirementId;return p;});
submit("marketplace-shipment-form","/api/v1/marketplace/shipments",p=>{toNum(p,["minTemperatureC","maxTemperatureC"]);p.coldChainRequired=p.coldChainRequired==="true";p.origin={};p.destination={};if(!p.carrierId)delete p.carrierId;return p;});
submit("marketplace-settlement-form","/api/v1/marketplace/settlements",num(["grossAmountMxn","deductionsMxn","logisticsAmountMxn"]));
submit("marketplace-payment-form","/api/v1/marketplace/settlement-payments",num(["amountMxn"]));
$("marketplace-shipment-event-form").addEventListener("submit",async e=>{
  e.preventDefault();const f=e.currentTarget,p=formData(f),id=p.shipmentId;delete p.shipmentId;toNum(p,["temperatureC"]);
  if(!p.qualityDisposition)delete p.qualityDisposition;
  try{await api("/api/v1/marketplace/shipments/"+encodeURIComponent(id)+"/events",{method:"POST",body:JSON.stringify(p)});f.reset();notify("Evento multiempresa guardado.");await loadAll();}
  catch(err){notify(err.message,"error");}
});

$("health-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,p=formData(f),id=p.animalId;delete p.animalId;toNum(p,["withdrawalDays"]);try{await api("/api/v1/animals/"+encodeURIComponent(id)+"/health-events",{method:"POST",body:JSON.stringify(p)});f.reset();notify("Evento sanitario guardado.");await loadAll();}catch(err){notify(err.message,"error");}});
$("risk-form").addEventListener("submit",async e=>{e.preventDefault();const p=formData(e.currentTarget),id=p.lotId;delete p.lotId;toNum(p,["daysToExpiry","storageCoverageRatio","committedDemandRatio","transportDelayDays","feedCoverDays","mortality30dPct"]);try{const r=await api("/api/v1/lots/"+encodeURIComponent(id)+"/risk",{method:"POST",body:JSON.stringify(p)});$("risk-result").innerHTML='<div class="risk-display"><strong>'+fmt(r.assessment.risk_score,0)+'/100 · '+esc(label(r.assessment.risk_level))+'</strong><small>Expuesto: '+fmt(r.assessment.exposed_quantity)+'</small><p>'+esc(r.interpretation)+'</p></div>';notify("Evaluación registrada.");await loadAll();}catch(err){notify(err.message,"error");}});
$("shipment-event-form").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,p=formData(f),id=p.shipmentId;delete p.shipmentId;toNum(p,["temperatureC"]);try{await api("/api/v1/shipments/"+encodeURIComponent(id)+"/events",{method:"POST",body:JSON.stringify(p)});f.reset();notify("Evento logístico registrado.");await loadAll();}catch(err){notify(err.message,"error");}});
$("trace-form").addEventListener("submit",async e=>{e.preventDefault();const id=new FormData(e.currentTarget).get("lotId");try{const r=await api("/api/v1/lots/"+encodeURIComponent(id)+"/trace");$("trace-events").innerHTML=r.events.length?r.events.map(x=>'<div class="timeline-item"><span></span><div><strong>'+esc(label(x.event_type))+'</strong><small>'+dt(x.occurred_at)+'</small><pre>'+esc(JSON.stringify(x.payload,null,2))+"</pre></div></div>").join(""):'<div class="empty-state">No hay eventos.</div>';}catch(err){notify(err.message,"error");}});
document.addEventListener("click",async e=>{
 const b=e.target.closest("button");if(!b)return;
 try{
  if(b.dataset.verifyProducer||b.dataset.verifyBuyer){const isP=Boolean(b.dataset.verifyProducer),id=isP?b.dataset.verifyProducer:b.dataset.verifyBuyer;const url=prompt("URL HTTPS de evidencia original:");if(!url||!confirm("¿Ya revisaste el documento original?"))return;await api((isP?"/api/v1/producers/":"/api/v1/buyers/")+id+"/verify",{method:"POST",body:JSON.stringify({evidenceUrl:url,evidenceConfirmed:true})});notify("Contraparte verificada.");await loadAll();}
  else if(b.dataset.readyLot){const x=S.lots.find(l=>l.id===b.dataset.readyLot);if(!x||!confirm("¿Confirmas físicamente la disponibilidad y marcar como listo?"))return;await api("/api/v1/lots/"+x.id+"/production-update",{method:"POST",body:JSON.stringify({actualQuantity:Number(x.actual_quantity),availableQuantity:Number(x.available_quantity),status:"ready"})});notify("Lote listo.");await loadAll();}
  else if(b.dataset.forecast){const x=await api("/api/v1/field-seasons/"+b.dataset.forecast+"/forecast",{method:"POST",body:"{}"});notify("Baseline: "+label(x.forecast.forecastStatus));await loadAll();}
  else if(b.dataset.createOrder){await api("/api/v1/orders",{method:"POST",body:JSON.stringify({offerId:b.dataset.createOrder,buyerId:b.dataset.buyer,quantity:Number(b.dataset.quantity)})});notify("Solicitud de orden creada.");await loadAll();}
  else if(b.dataset.acceptOrder){await api("/api/v1/orders/"+b.dataset.acceptOrder,{method:"PATCH",body:JSON.stringify({status:"accepted"})});notify("Orden aceptada e inventario reservado.");await loadAll();}
  else if(b.dataset.reviewDocument){const note=prompt("Nota de revisión (opcional):")||"";if(!confirm("¿Comprobaste el documento contra el emisor oficial?"))return;await api("/api/v1/regulatory-documents/"+b.dataset.reviewDocument+"/review",{method:"PATCH",body:JSON.stringify({status:"verified",evidenceConfirmed:true,reviewNote:note})});notify("Documento revisado.");await loadAll();}
  else if(b.dataset.marketMatchOrder){
    await api("/api/v1/marketplace/orders",{method:"POST",body:JSON.stringify({
      publicOfferId:b.dataset.marketMatchOrder,buyerId:b.dataset.marketMatchBuyer,
      buyerRequirementId:b.dataset.marketMatchRequirement,quantity:Number(b.dataset.marketMatchQuantity)
    })});notify("Solicitud de compra enviada al vendedor.");await loadAll();
  } else if(b.dataset.marketOrderAccept){
    await api("/api/v1/marketplace/orders/"+b.dataset.marketOrderAccept,{method:"PATCH",body:JSON.stringify({status:"accepted"})});notify("Orden aceptada; inventario reservado.");await loadAll();
  } else if(b.dataset.marketOrderConfirm){
    await api("/api/v1/marketplace/orders/"+b.dataset.marketOrderConfirm,{method:"PATCH",body:JSON.stringify({status:"confirmed"})});notify("Orden confirmada.");await loadAll();
  } else if(b.dataset.marketOrderCancel){
    if(!confirm("¿Confirmas cancelar esta orden? Si ya fue aceptada, el vendedor liberará su reserva y el comprador deberá acusar la cancelación."))return;
    await api("/api/v1/marketplace/orders/"+b.dataset.marketOrderCancel,{method:"PATCH",body:JSON.stringify({status:"cancelled"})});notify("Orden cancelada.");await loadAll();
  } else if(b.dataset.marketOrderAckCancel){
    await api("/api/v1/marketplace/orders/"+b.dataset.marketOrderAckCancel+"/acknowledge-cancellation",{method:"POST",body:"{}"});notify("Cancelación acusada y requerimiento liberado.");await loadAll();
  } else if(b.dataset.marketOrderDispute){
    if(!confirm("¿Confirmas abrir una disputa para esta orden? La orden quedará bloqueada para conciliación normal."))return;
    await api("/api/v1/marketplace/orders/"+b.dataset.marketOrderDispute,{method:"PATCH",body:JSON.stringify({status:"disputed"})});notify("Disputa abierta; se requiere revisión bilateral.");await loadAll();
  } else if(b.dataset.marketReconcile){
    if(!confirm("¿Comprobaste el acuse de entrega del comprador y la calidad aceptada? Se descontará el inventario reservado."))return;
    await api("/api/v1/marketplace/shipments/"+b.dataset.marketReconcile+"/reconcile-delivery",{method:"POST",body:"{}"});notify("Recepción conciliada e inventario actualizado.");await loadAll();
  }
    else if(b.dataset.refresh){await loadAll();notify("Datos actualizados.");}
 }catch(err){notify(err.message,"error");}
});
$("refresh-inegi").addEventListener("click",async()=>{const el=$("inegi-status");el.textContent="Consultando series...";try{const d=await api("/api/v1/market-intelligence/inegi");el.innerHTML=d.indicators.map(x=>'<div class="source-item"><span class="source-indicator"></span><div><strong>'+esc(x.label)+' · '+esc(label(x.status))+'</strong><small>'+esc(x.reason||x.series?.period||"Serie configurada")+"</small></div></div>").join("");}catch(e){el.textContent=e.message;}});
$("import-inegi").addEventListener("click",async()=>{try{const d=await api("/api/v1/market-intelligence/inegi/import",{method:"POST",body:"{}"});$("inegi-import-result").textContent="Importadas: "+d.importedCount+". "+d.connectorStatus.map(x=>x.label+": "+x.status).join(" · ");await loadAll();}catch(e){notify(e.message,"error");}});
$("accounting-connection-form").addEventListener("submit",async e=>{
 e.preventDefault();
 const form=e.currentTarget,button=form.querySelector("button");
 button.disabled=true;
 try{
  const payload=formData(form);
  await api("/api/v1/accounting/connection",{method:"POST",body:JSON.stringify(payload)});
  form.reset();
  $("accounting-sync-result").textContent="Conexión guardada. La credencial quedó cifrada y no se vuelve a mostrar.";
  notify("NODALTRA Accountant conectado.");
  await refreshAccountingConnection();
 }catch(error){notify(error.message,"error");}
 finally{button.disabled=false;}
});
$("accounting-sync-button").addEventListener("click",async()=>{
 const button=$("accounting-sync-button");button.disabled=true;
 try{
  const result=await api("/api/v1/accounting/sync",{method:"POST",body:"{}"});
  $("accounting-sync-result").textContent="Intentados: "+fmt(result.attempted,0)+
   " · Entregados: "+fmt(result.delivered,0)+" · Duplicados: "+fmt(result.duplicates,0)+
   " · Fallidos: "+fmt(result.failed,0)+". Los aceptados permanecen como borradores contables.";
  notify("Sincronización completada.");
  await refreshAccountingConnection();
 }catch(error){$("accounting-sync-result").textContent=error.message;notify(error.message,"error");}
 finally{button.disabled=false;}
});
$("accounting-revoke-button").addEventListener("click",async()=>{
 if(!confirm("¿Revocar la conexión con Accountant? Se borrará la credencial cifrada y la cola pendiente permanecerá sin enviar."))return;
 try{
  await api("/api/v1/accounting/connection/revoke",{method:"POST",body:"{}"});
  $("accounting-sync-result").textContent="Conexión revocada. Los eventos pendientes permanecen en la cola de este workspace.";
  await refreshAccountingConnection();
 }catch(error){notify(error.message,"error");}
});
const viewMeta={predictive:["11 / PREDICTIVE AGRO INTELLIGENCE","Agroclima predictivo","Modelos regionales, escenarios productivos y recomendaciones respaldadas por evidencia."],overview:["CONTROL ROOM / AGROECONOMÍA","Resumen operativo","Visibilidad sobre producción, riesgo, demanda y cumplimiento."],producers:["01 / SUPPLY NETWORK","Productores y predios","Registra unidades productivas, sitios y evidencia."],production:["02 / PRODUCTION INTELLIGENCE","Producción e inventario","Temporadas, lotes, cosechas y disponibilidad."],losses:["03 / LOSS PREVENTION","Mermas y riesgos","Separa señales de riesgo, pérdida física y disposición."],livestock:["04 / LIVESTOCK TRACE","Pecuario","Hato, animales, eventos sanitarios y trazabilidad."],buyers:["05 / BUYER NETWORK","Compradores","Captura demanda estructurada y valida contrapartes."],market:["06 / B2B COMMERCE","Mercado B2B","Ofertas, matching, órdenes y reservas."],logistics:["07 / LOGISTICS CONTROL","Logística y cobro","Transportistas, embarques, recepción y liquidaciones."],economy:["08 / ECONOMIC INTELLIGENCE","Inteligencia económica","Precios de referencia, cotizaciones y estadísticas."],compliance:["09 / TRACEABILITY & COMPLIANCE","Documentos y trazabilidad","Referencias documentales y eventos por lote."],accounting:["10 / ACCOUNTING BRIDGE","Accountant OS","Conecta el ledger de eventos Agro con los borradores contables de NODALTRA Accountant."]};
document.querySelectorAll("button.nav-link").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".nav-link").forEach(n=>n.classList.toggle("active",n===b));document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+b.dataset.view));const m=viewMeta[b.dataset.view];$("view-kicker").textContent=m[0];$("view-title").textContent=m[1];$("view-subtitle").textContent=m[2];}));
async function startSession(d){user=d.user;tenant=d.tenant;role=d.role;$("tenant-name").textContent=tenant?.name||"Workspace";$("tenant-role").textContent=label(role);$("user-avatar").textContent=(user?.displayName||user?.email||"N").slice(0,1).toUpperCase();$("auth-shell").classList.add("hidden");$("app-shell").classList.remove("hidden");await loadAll();await loadPredictiveMunicipalities();await loadPredictiveRuns();}
$("login-form").addEventListener("submit",async e=>{e.preventDefault();const b=e.currentTarget.querySelector("button");b.disabled=true;try{await startSession(await publicPost("/api/v1/auth/login",formData(e.currentTarget)));}catch(err){$("auth-error").textContent=err.message;}finally{b.disabled=false;}});
$("bootstrap-form").addEventListener("submit",async e=>{e.preventDefault();const b=e.currentTarget.querySelector("button");b.disabled=true;try{await startSession(await publicPost("/api/v1/auth/bootstrap",formData(e.currentTarget)));}catch(err){$("auth-error").textContent=err.message;}finally{b.disabled=false;}});
$("register-form").addEventListener("submit",async e=>{e.preventDefault();const b=e.currentTarget.querySelector("button");b.disabled=true;try{await startSession(await publicPost("/api/v1/tenants/register",formData(e.currentTarget)));}catch(err){$("auth-error").textContent=err.message;}finally{b.disabled=false;}});
$("logout-button").addEventListener("click",async()=>{try{await api("/api/v1/auth/logout",{method:"POST",body:"{}"});}catch{}token="";$("app-shell").classList.add("hidden");$("auth-shell").classList.remove("hidden");notify("Sesión cerrada.");});
async function boot(){
 try{const s=await fetch("/api/v1/platform/setup").then(r=>r.json());if(s.initialBootstrapAvailable)$("bootstrap-details").classList.remove("hidden");if(s.tenantRegistrationEnabled)$("register-details").classList.remove("hidden");$("setup-notice").textContent=s.initialBootstrapAvailable?"La base está lista para crear el primer workspace.":s.tenantRegistrationEnabled?"Inicia sesión o registra otra empresa.":"Elige tu workspace e inicia sesión.";}catch{$("setup-notice").textContent="No se pudo verificar la configuración de API.";}
 try{await startSession(await api("/api/v1/auth/me"));return;}catch{token="";}
 $("auth-shell").classList.remove("hidden");$("app-shell").classList.add("hidden");
}
boot();
