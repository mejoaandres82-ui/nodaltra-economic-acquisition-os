const $=id=>document.getElementById(id);
const S={municipalities:[],sources:[],overview:{},coverage:[],entities:[],allEntities:[],ownEntities:[],needs:[],capabilities:[],matches:[],relationships:[],followups:[],csvRecords:[],role:null,user:null,tenant:null};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=v=>v===null||v===undefined||v===""?"—":new Intl.NumberFormat("es-MX",{maximumFractionDigits:2}).format(Number(v));
const label=v=>({
 producer:"Productor agrícola",livestock_producer:"Productor pecuario",mixed_producer:"Productor mixto",cooperative:"Cooperativa",ejido:"Ejido / núcleo agrario",association:"Asociación",supplier:"Proveedor",buyer:"Comprador",processor:"Procesador",distributor:"Distribuidor",wholesaler:"Mayorista",logistics_provider:"Logística / transporte",storage_provider:"Almacén / acopio",technical_advisor:"Asistencia técnica",veterinary_service:"Servicio veterinario",research_center:"Universidad / investigación",institution:"Institución",financial_service:"Servicio financiero",machinery_provider:"Maquinaria",other:"Otro",
 prospect:"Prospecto",contacted:"Contactado",connected:"Conectado",declined:"Declinado",inactive:"Inactivo",private:"Privado",network:"Red",public:"Público",unverified:"No verificado",pending:"Pendiente",verified:"Verificado",rejected:"Rechazado",open:"Abierto",in_progress:"En curso",done:"Completado",urgent:"Urgente",high:"Alta",normal:"Normal",low:"Baja"
}[v]||String(v??"—").replaceAll("_"," "));
const chip=v=>'<span class="chip '+esc(v)+'">'+esc(label(v))+'</span>';
function notify(message,type="success"){const el=$("alert");el.textContent=message;el.className="notice "+type;setTimeout(()=>el.classList.add("hidden"),5500);}
async function api(path,options={}){
 const response=await fetch(path,{...options,credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{};}catch{data={error:raw};}
 if(!response.ok)throw new Error(data.error||("HTTP "+response.status));
 return data;
}
function formData(form){const result=Object.fromEntries(new FormData(form).entries());for(const key of Object.keys(result))if(typeof result[key]==="string")result[key]=result[key].trim();return result;}
function options(id,items,text,placeholder="Selecciona"){
 const el=$(id);if(!el)return;const old=el.value;
 el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+items.map(x=>'<option value="'+esc(x.id)+'">'+esc(text(x))+'</option>').join("");
 if(items.some(x=>x.id===old))el.value=old;
}
const regionOrder=["QRO","SJR","CAD","JAL"];
function renderCoverage(){
 const groups=new Map();
 for(const row of S.coverage){if(!groups.has(row.region_code))groups.set(row.region_code,{label:row.region_label,rows:[]});groups.get(row.region_code).rows.push(row);}
 $("coverage").innerHTML=regionOrder.map(code=>{
  const group=groups.get(code);if(!group)return "";
  return '<article class="region"><h3>'+esc(group.label)+'</h3>'+group.rows.map(row=>{
   const count=Number(row.own_entities||0)+Number(row.shared_entities||0);
   const pct=Math.min(100,count*12);
   return '<div class="municipality"><span>'+esc(row.municipality)+'</span><small>'+fmt(row.own_entities||0)+' propios · '+fmt(row.shared_entities||0)+' red</small><div class="bar"><i style="width:'+pct+'%"></i></div></div>';
  }).join("")+'</article>';
 }).join("");
}
function renderMetrics(){
 const o=S.overview||{};
 $("kpi-own").textContent=fmt(o.own_entities||0);
 $("kpi-shared").textContent=fmt(o.shared_entities||0);
 $("kpi-needs").textContent=fmt(o.open_needs||0);
 $("kpi-capabilities").textContent=fmt(o.active_capabilities||0);
 $("kpi-relations").textContent=fmt(o.active_relationships||0);
 $("kpi-followups").textContent=fmt(o.open_followups||0);
 $("kpi-overdue").textContent="Vencidos: "+fmt(o.overdue_followups||0);
}
function renderSources(){
 $("sources").innerHTML=S.sources.map(x=>'<div class="source"><div><strong>'+esc(x.name)+'</strong><small>'+esc(x.use)+'<br>'+esc(x.caveat)+'</small></div><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a></div>').join("");
}
function renderEntities(){
 const rows=S.entities;
 $("entity-rows").innerHTML=rows.length?rows.map(e=>{
  let actions="";
  if(e.is_own){
   if(S.role==="owner"||S.role==="admin")actions+='<button class="table-action" data-verify="'+esc(e.id)+'">Verificar</button> ';
   actions+='<button class="table-action" data-share="'+esc(e.id)+'" data-visibility="'+esc(e.visibility)+'">'+(e.visibility==="private"?"Compartir":"Retirar")+'</button>';
  }else{
   actions+='<button class="table-action" data-connect="'+esc(e.id)+'">Conectar</button>';
  }
  const products=Array.isArray(e.commodities)?e.commodities.join(", "):"";
  return '<tr><td><strong>'+esc(e.display_name)+'</strong><small>'+(e.is_own?"Tu workspace":"Red compartida")+(e.contact_name?" · "+esc(e.contact_name):"")+(e.phone?" · "+esc(e.phone):"")+(e.email?" · "+esc(e.email):"")+'</small></td>'+
   '<td>'+esc(label(e.entity_type))+'<small>'+esc(products)+'</small></td><td>'+esc(e.municipality)+(e.locality?"<small>"+esc(e.locality)+"</small>":"")+'</td>'+
   '<td>'+chip(e.verification_status)+'</td><td>'+chip(e.visibility)+'</td><td>'+actions+'</td></tr>';
 }).join(""):'<tr><td colspan="6" class="empty">No hay participantes con estos filtros.</td></tr>';
 const own=S.allEntities.filter(x=>x.is_own);S.ownEntities=own;
 options("cap-entity",own,x=>x.display_name,"Participante propio");
 options("need-entity",own,x=>x.display_name,"Participante propio");
 options("rel-source",own,x=>x.display_name,"Participante de origen");
 options("rel-target",S.allEntities,x=>x.display_name,"Participante destino");
}
function renderMatches(){
 $("match-list").innerHTML=S.matches.length?S.matches.map(m=>{
  const ownNeed=Boolean(m.need_is_own),ownCapability=Boolean(m.capability_is_own);
  const caption=ownNeed?"Puede atender esta necesidad":"Hay una necesidad que podría atender este participante";
  let action="";
  if(ownNeed&&!ownCapability)action='<button class="table-action" data-match-connect="'+esc(m.provider_entity_id)+'" data-source="'+esc(m.requester_entity_id)+'">Crear conexión</button>';
  else if(!ownNeed&&ownCapability)action='<button class="table-action" data-match-connect="'+esc(m.requester_entity_id)+'" data-source="'+esc(m.provider_entity_id)+'">Crear conexión</button>';
  return '<div class="match-item"><div><strong>'+esc(m.need_title)+' ↔ '+esc(m.capability_title)+'</strong><small>'+esc(caption)+' · '+esc(m.requester_name)+' / '+esc(m.provider_name)+'</small><small>'+esc(m.municipality||"Municipio no especificado")+' · '+fmt(m.match_score)+'/100 coincidencia geográfica</small><small>'+esc(m.category)+(m.commodity?" · "+esc(m.commodity):"")+(m.quantity?" · "+fmt(m.quantity)+" "+esc(m.unit||""):"")+" · capacidad "+(m.capacity_fit==="sufficient"?"suficiente":m.capacity_fit==="partial"?"parcial":"por confirmar")+'</small></div>'+action+'</div>';
 }).join(""):'<div class="empty">Todavía no hay coincidencias visibles. Comparte necesidades y capacidades para descubrir conexiones.</div>';
}
function renderRelationships(){
 $("relationship-list").innerHTML=S.relationships.length?S.relationships.slice(0,50).map(r=>'<div class="stack-item"><div><strong>'+esc(r.source_name)+' ↔ '+esc(r.target_name_snapshot)+'</strong><small>'+esc(label(r.relationship_type))+' · '+chip(r.status)+'</small></div><select aria-label="Estado de conexión" data-rel-status="'+esc(r.id)+'"><option value="prospect" '+(r.status==="prospect"?"selected":"")+'>Prospecto</option><option value="contacted" '+(r.status==="contacted"?"selected":"")+'>Contactado</option><option value="connected" '+(r.status==="connected"?"selected":"")+'>Conectado</option><option value="declined" '+(r.status==="declined"?"selected":"")+'>Declinado</option><option value="inactive" '+(r.status==="inactive"?"selected":"")+'>Inactivo</option></select></div>').join(""):'<div class="empty">Aún no tienes conexiones registradas.</div>';
}
function renderFollowups(){
 $("followup-rows").innerHTML=S.followups.length?S.followups.map(f=>'<tr><td><strong>'+esc(f.entity_name||"General")+'</strong></td><td>'+esc(f.title)+'</td><td>'+esc(label(f.channel))+'</td><td>'+chip(f.priority)+'</td><td>'+ (f.due_at?new Date(f.due_at).toLocaleDateString("es-MX"):"—")+'</td><td>'+chip(f.status)+'</td><td><button class="table-action" data-followup-done="'+esc(f.id)+'">Completar</button></td></tr>').join(""):'<tr><td colspan="7" class="empty">No hay tareas pendientes.</td></tr>';
}
function fillMunicipalities(){
 const list=S.municipalities;
 const opts=list.map(m=>'<option value="'+esc(m.municipality)+'">'+esc(m.municipality)+' · '+esc(m.region_label)+'</option>').join("");
 for(const id of ["entity-municipality","cap-municipality","need-municipality"]){if($(id))$(id).innerHTML='<option value="">Selecciona municipio</option>'+opts;}
 $("filter-municipality").innerHTML='<option value="">Todos los municipios</option>'+opts;
}
async function loadAll(){
 const [catalog,overview,entities,needs,capabilities,matches,relationships,followups]=await Promise.all([
  api("/api/v1/network/catalog"),api("/api/v1/network/overview"),api("/api/v1/network/entities"),
  api("/api/v1/network/needs"),api("/api/v1/network/capabilities"),api("/api/v1/network/matches"),
  api("/api/v1/network/relationships"),api("/api/v1/network/followups")
 ]);
 S.municipalities=catalog.municipalities||[];S.sources=catalog.sources||[];
 S.overview=overview.overview||{};S.coverage=overview.coverage||[];
 S.entities=entities.entities||[];S.allEntities=S.entities;S.needs=needs.needs||[];S.capabilities=capabilities.capabilities||[];
 S.matches=matches.matches||[];S.relationships=relationships.relationships||[];S.followups=followups.followups||[];
 fillMunicipalities();renderCoverage();renderMetrics();renderSources();renderEntities();renderMatches();renderRelationships();renderFollowups();
}
async function searchEntities(){
 const q=new FormData($("filter-form"));
 const params=new URLSearchParams();
 for(const [key,value] of q.entries())if(value)params.set(key,value);
 const result=await api("/api/v1/network/entities?"+params.toString());
 S.entities=result.entities||[];renderEntities();
}
$("entity-form").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,p=formData(form);p.shareConsent=$("consent-share").checked;
 if((p.visibility!=="private"||["network","public"].includes(p.contactVisibility))&&!p.shareConsent){notify("Confirma que tienes autorización antes de compartir el perfil o sus contactos.","error");return;}
 try{await api("/api/v1/network/entities",{method:"POST",body:JSON.stringify(p)});form.reset();$("consent-share").checked=false;notify("Participante registrado. Se creó una tarea de validación y primer contacto.");await loadAll();}
 catch(error){notify(error.message,"error");}
});
function submitResource(formId,path,kind){
 $(formId).addEventListener("submit",async e=>{
  e.preventDefault();const form=e.currentTarget,p=formData(form);
  for(const key of ["quantity","capacityQuantity"])if(p[key]==="")delete p[key];else if(p[key]!==undefined)p[key]=Number(p[key]);
  try{await api(path,{method:"POST",body:JSON.stringify(p)});form.reset();notify(kind==="need"?"Necesidad registrada; se añadió seguimiento.":"Capacidad registrada; se añadió seguimiento.");await loadAll();}
  catch(error){notify(error.message,"error");}
 });
}
submitResource("capability-form","/api/v1/network/capabilities","capability");
submitResource("need-form","/api/v1/network/needs","need");
$("filter-form").addEventListener("submit",async e=>{e.preventDefault();try{await searchEntities();}catch(error){notify(error.message,"error");}});
$("relationship-form").addEventListener("submit",async e=>{
 e.preventDefault();const form=e.currentTarget,p=formData(form);
 try{await api("/api/v1/network/relationships",{method:"POST",body:JSON.stringify(p)});form.reset();notify("Conexión registrada y tarea de contacto creada.");await loadAll();}
 catch(error){notify(error.message,"error");}
});
$("refresh-matches").addEventListener("click",async()=>{try{const x=await api("/api/v1/network/matches");S.matches=x.matches||[];renderMatches();}catch(error){notify(error.message,"error");}});
function parseCSV(text){
 const rows=[];let row=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i],next=text[i+1];
  if(quoted){if(ch==='"'&&next==='"'){field+='"';i++;}else if(ch==='"')quoted=false;else field+=ch;}
  else if(ch==='"')quoted=true;
  else if(ch===","){row.push(field);field="";}
  else if(ch==="\n"){row.push(field);if(row.some(v=>String(v).trim()))rows.push(row);row=[];field="";}
  else if(ch!=="\r")field+=ch;
 }
 row.push(field);if(row.some(v=>String(v).trim()))rows.push(row);
 if(quoted)throw new Error("CSV inválido: hay comillas sin cerrar.");
 if(rows.length<2)throw new Error("El CSV necesita encabezados y al menos un registro.");
 const header=rows.shift().map(v=>v.replace(/^\uFEFF/,"").trim());
 const normalize=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
 const aliases={
  displayname:["displayname","nombre","organizacion","razonsocial","unidadproductiva","productor"],
  entitytype:["entitytype","tipo","tipodeactor","tipoactor"],
  municipality:["municipality","municipio"],
  locality:["locality","localidad","comunidad"],
  contactname:["contactname","contacto","personacontacto","representante"],
  phone:["phone","telefono","celular"],
  email:["email","correo","correoelectronico"],
  commodities:["commodities","productos","cultivos","actividad","especies"],
  sectorfocus:["sectorfocus","sector","enfoque","rubro"],
  sourcename:["sourcename","fuente","directorio"],
  sourceurl:["sourceurl","urlfuente","enlacefuente"]
 };
 const positions={};header.forEach((h,i)=>positions[normalize(h)]=i);
 const records=rows.map(line=>{
  const out={};for(const [field,names] of Object.entries(aliases)){
   const index=names.map(n=>positions[n]).find(i=>i!==undefined);
   if(index!==undefined)out[field]=line[index]||"";
  }
  const typeValue=String(out.entitytype||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  const typeAliases={"productor":"producer","productor agricola":"producer","agricola":"producer","productor pecuario":"livestock_producer","ganadero":"livestock_producer","pecuario":"livestock_producer","cooperativa":"cooperative","ejido":"ejido","asociacion":"association","proveedor":"supplier","comprador":"buyer","procesador":"processor","empacadora":"processor","distribuidor":"distributor","mayorista":"wholesaler","transportista":"logistics_provider","tecnico":"technical_advisor","veterinario":"veterinary_service","institucion":"institution","universidad":"research_center","maquinaria":"machinery_provider"};
  out.entitytype=typeAliases[typeValue]||(["producer","livestock_producer","mixed_producer","cooperative","ejido","association","supplier","buyer","processor","distributor","wholesaler","logistics_provider","storage_provider","technical_advisor","veterinary_service","research_center","institution","financial_service","machinery_provider","other"].includes(typeValue)?typeValue:"other");
  return out;
 });
 return records;
}
$("csv-file").addEventListener("change",async e=>{
 $("import-csv").disabled=true;S.csvRecords=[];
 const file=e.target.files?.[0];if(!file){$("csv-preview").textContent="No hay archivo seleccionado.";return;}
 try{
  const records=parseCSV(await file.text());if(records.length>200)throw new Error("El archivo contiene "+records.length+" filas; divide la importación en lotes de 200.");
  S.csvRecords=records;$("csv-preview").textContent=records.length+" registros leídos. Primer registro: "+JSON.stringify(records[0],null,2);
  $("import-csv").disabled=false;
 }catch(error){$("csv-preview").textContent=error.message;notify(error.message,"error");}
});
$("import-csv").addEventListener("click",async()=>{
 if(!S.csvRecords.length)return;const button=$("import-csv");button.disabled=true;
 try{
  const result=await api("/api/v1/network/import",{method:"POST",body:JSON.stringify({sourceName:$("csv-file").files?.[0]?.name||"CSV",records:S.csvRecords})});
  $("import-result").textContent="Importados: "+result.imported+" · Duplicados: "+result.duplicates+" · Errores: "+result.errors.length+(result.errors.length?"\n"+result.errors.map(x=>"Fila "+x.row+": "+x.error).join("\n"):"");
  S.csvRecords=[];$("csv-file").value="";$("csv-preview").textContent="Importación terminada.";notify("Importación procesada. Los perfiles permanecen privados.");await loadAll();
 }catch(error){notify(error.message,"error");}finally{button.disabled=false;}
});
document.addEventListener("click",async e=>{
 const b=e.target.closest("button");if(!b)return;
 try{
  if(b.dataset.share){
   const current=b.dataset.visibility||"private",next=current==="private"?"network":"private";
   let contactVisibility="request_only";
   if(next==="network"&&confirm("¿También deseas mostrar los datos de contacto a los miembros de la red?"))contactVisibility="network";
   if(next==="network"&&!confirm("Confirmas que tienes autorización para compartir el perfil con la red?"))return;
   await api("/api/v1/network/entities/"+b.dataset.share+"/visibility",{method:"PATCH",body:JSON.stringify({visibility:next,contactVisibility,shareConsent:next==="network"})});
   notify(next==="network"?"Perfil compartido con la red.":"Perfil retirado del directorio.");await loadAll();
  }else if(b.dataset.verify){
   const evidenceUrl=prompt("Pega la URL HTTPS de la evidencia original que ya revisaste:");
   if(!evidenceUrl)return;if(!confirm("¿Revisaste el documento o fuente original y confirmas que corresponde a este participante?"))return;
   await api("/api/v1/network/entities/"+b.dataset.verify+"/verify",{method:"POST",body:JSON.stringify({evidenceUrl,evidenceConfirmed:true})});
   notify("Verificación registrada con evidencia.");await loadAll();
  }else if(b.dataset.connect){
   const target=$("rel-target");target.value=b.dataset.connect;$("rel-target").scrollIntoView({behavior:"smooth",block:"center"});
  }else if(b.dataset.matchConnect){
   $("rel-source").value=b.dataset.source;$("rel-target").value=b.dataset.matchConnect;$("relationship-form").scrollIntoView({behavior:"smooth",block:"center"});
  }else if(b.dataset.followupDone){
   const outcome=prompt("Resultado del contacto (opcional):")||"";
   await api("/api/v1/network/followups/"+b.dataset.followupDone,{method:"PATCH",body:JSON.stringify({status:"done",outcome})});
   notify("Seguimiento completado.");await loadAll();
  }
 }catch(error){notify(error.message,"error");}
});
document.addEventListener("change",async e=>{
 const el=e.target;if(!el.matches("[data-rel-status]"))return;
 try{await api("/api/v1/network/relationships/"+el.dataset.relStatus,{method:"PATCH",body:JSON.stringify({status:el.value})});notify("Estado de la conexión actualizado.");await loadAll();}
 catch(error){notify(error.message,"error");}
});
$("reload").addEventListener("click",async()=>{try{await loadAll();notify("Red actualizada.");}catch(error){notify(error.message,"error");}});
async function boot(){
 try{
  const session=await api("/api/v1/auth/me");
  S.user=session.user;S.tenant=session.tenant;S.role=session.role;
  $("session-label").textContent=(session.tenant?.name||"Workspace")+" · "+label(session.role);
  await loadAll();
 }catch{
  $("session-label").textContent="Sesión requerida";
  notify("Inicia sesión en Agro OS para acceder a Network OS.","error");
  setTimeout(()=>location.assign("/"),1200);
 }
}
boot();
