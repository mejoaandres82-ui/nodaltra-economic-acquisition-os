import {normalizeEntityInput,normalizeResourceInput,validateImportBatch} from "./network-domain.mjs";

const ADMIN=new Set(["owner","admin"]);
const WRITE=new Set(["owner","admin","operator"]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bad=message=>({error:message});
const SOURCES=[
 {code:"SEDEA_QRO",name:"Secretaría de Desarrollo Agropecuario de Querétaro",url:"https://www.queretaro.gob.mx/",kind:"institutional",use:"Vinculación territorial, programas, extensionismo y oficinas regionales.",caveat:"Confirmar oficina, responsable y cobertura antes de formalizar una relación."},
 {code:"SADER_QRO",name:"Representación AGRICULTURA Querétaro",url:"https://www.gob.mx/agricultura/queretaro/es",kind:"institutional",use:"Vinculación federal, distritos de desarrollo y programas.",caveat:"La ficha pública es un punto de partida; comprobar teléfonos y responsables."},
 {code:"PROCURADURIA_AGRARIA_QRO",name:"Procuraduría Agraria — Representación Querétaro",url:"https://www.gob.mx/pa/documentos/representacion-queretaro",kind:"institutional",use:"Orientación y organización agraria.",caveat:"Confirmar vigencia y datos de atención antes de usar."},
 {code:"INEGI_CA2022_QRO",name:"INEGI — Censo Agropecuario 2022, Querétaro",url:"https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2023/CA_Def/CA_Def2022_Qro.pdf",kind:"official_statistics",use:"Línea base territorial y estructural del sector.",caveat:"Referencia 2022; no representa inventario ni disponibilidad actuales."},
 {code:"SIAP_AGRICULTURE",name:"SIAP — Datos abiertos agrícolas",url:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php",kind:"official_statistics",use:"Cultivos, superficie, producción, rendimiento y valor.",caveat:"Cierres estadísticos históricos; no son contactos ni oferta actual."},
 {code:"SIAP_LIVESTOCK",name:"SIAP — Cierre pecuario",url:"https://nube.agricultura.gob.mx/cierre_pecuario/",kind:"official_statistics",use:"Producción pecuaria por especie y producto.",caveat:"Datos agregados; no equivalen a inventarios individuales."},
 {code:"SNIIM",name:"Secretaría de Economía — SNIIM",url:"https://www.economia-sniim.gob.mx/analisis/Precios.asp",kind:"market_reference",use:"Referencias de precios mayoristas.",caveat:"No sustituye precio en origen ni cotización pactada."}
];
const requireWrite=(identity,send,res)=>{if(!WRITE.has(identity.role)){send(res,403,bad("Se requiere rol owner, admin u operator."));return false;}return true;};
const requireAdmin=(identity,send,res)=>{if(!ADMIN.has(identity.role)){send(res,403,bad("Se requiere rol owner o admin."));return false;}return true;};
async function audit(client,identity,action,type,id,details={}){
 await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
  [identity.tenantId,identity.userId,action,type,id||null,JSON.stringify(details)]);
}
async function queueFollowup(client,identity,entityId,title,days=2,relationshipId=null){
 await client.query("INSERT INTO network_followups(tenant_id,entity_id,relationship_id,title,channel,priority,due_at,created_by) "+
  "VALUES($1,$2,$3,$4,'call','normal',now()+($5::integer*interval '1 day'),$6)",
  [identity.tenantId,entityId,relationshipId,title,days,identity.userId]);
}
async function insertEntity(client,identity,e,followup=true){
 if(e.producerId){
  const x=await client.query("SELECT id FROM producers WHERE tenant_id=$1 AND id=$2",[identity.tenantId,e.producerId]);
  if(!x.rows[0])throw new Error("El productor vinculado no pertenece a este workspace.");
 }
 if(e.buyerId){
  const x=await client.query("SELECT id FROM buyers WHERE tenant_id=$1 AND id=$2",[identity.tenantId,e.buyerId]);
  if(!x.rows[0])throw new Error("El comprador vinculado no pertenece a este workspace.");
 }
 const {rows}=await client.query(
  "INSERT INTO network_entities(tenant_id,entity_type,producer_id,buyer_id,display_name,legal_name,website,state,municipality,locality,size_band,sector_focus,commodities,description,origin_type,source_name,source_url,visibility,contact_visibility,notes,created_by) "+
  "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *",
  [identity.tenantId,e.entityType,e.producerId,e.buyerId,e.displayName,e.legalName,e.website,e.state,e.municipality,e.locality,e.sizeBand,e.sectorFocus,e.commodities,e.description,e.originType,e.sourceName,e.sourceUrl,e.visibility,e.contactVisibility,e.notes,identity.userId]
 );
 await client.query("INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) VALUES($1,$2,$3,$4,$5)",[identity.tenantId,rows[0].id,e.contactName,e.email,e.phone]);
 if(followup)await queueFollowup(client,identity,rows[0].id,"Validar perfil y establecer primer contacto con "+e.displayName,2);
 await audit(client,identity,"network.entity.created","network_entity",rows[0].id,{entityType:e.entityType,municipality:e.municipality,originType:e.originType});
 return rows[0];
}


async function syncExistingWorkspaceActors(client,tenantId){
 await client.query(
  "INSERT INTO network_entities(tenant_id,entity_type,producer_id,display_name,legal_name,state,municipality,locality,verification_status,visibility,contact_visibility,origin_type,created_at,updated_at) "+
  "SELECT p.tenant_id,CASE p.producer_type WHEN 'livestock' THEN 'livestock_producer' WHEN 'mixed' THEN 'mixed_producer' ELSE 'producer' END,"+
  "p.id,p.display_name,p.legal_name,p.state,p.municipality,p.locality,p.verification_status,'private','request_only','manual',p.created_at,p.updated_at "+
  "FROM producers p WHERE p.tenant_id=$1 ON CONFLICT(tenant_id,producer_id) WHERE producer_id IS NOT NULL DO NOTHING",
  [tenantId]
 );
 await client.query(
  "INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) "+
  "SELECT p.tenant_id,n.id,NULL,p.email,p.phone FROM producers p JOIN network_entities n ON n.tenant_id=p.tenant_id AND n.producer_id=p.id "+
  "WHERE p.tenant_id=$1 ON CONFLICT(tenant_id,entity_id) DO UPDATE SET email=EXCLUDED.email,phone=EXCLUDED.phone,updated_at=now()",
  [tenantId]
 );
 await client.query(
  "INSERT INTO network_entities(tenant_id,entity_type,buyer_id,display_name,legal_name,state,municipality,verification_status,visibility,contact_visibility,origin_type,created_at,updated_at) "+
  "SELECT b.tenant_id,'buyer',b.id,b.display_name,b.legal_name,b.state,b.municipality,b.verification_status,'private','request_only','manual',b.created_at,b.updated_at "+
  "FROM buyers b WHERE b.tenant_id=$1 ON CONFLICT(tenant_id,buyer_id) WHERE buyer_id IS NOT NULL DO NOTHING",
  [tenantId]
 );
 await client.query(
  "INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) "+
  "SELECT b.tenant_id,n.id,b.contact_name,b.email,b.phone FROM buyers b JOIN network_entities n ON n.tenant_id=b.tenant_id AND n.buyer_id=b.id "+
  "WHERE b.tenant_id=$1 ON CONFLICT(tenant_id,entity_id) DO UPDATE SET contact_name=EXCLUDED.contact_name,email=EXCLUDED.email,phone=EXCLUDED.phone,updated_at=now()",
  [tenantId]
 );
}

export async function handleNetworkApi({method,path,url,client,identity,readBody,send,res,req}){
 if(!path.startsWith("/api/v1/network/"))return false;
 const tenantId=identity.tenantId;
 if(method==="GET"&&path==="/api/v1/network/catalog"){
  const {rows}=await client.query("SELECT municipality,region_code,region_label,sort_order FROM network_municipalities ORDER BY sort_order");
  return send(res,200,{municipalities:rows,sources:SOURCES});
 }
 if(method==="GET"&&path==="/api/v1/network/overview"){
  await syncExistingWorkspaceActors(client,tenantId);
  const [counts,coverage]=await Promise.all([
   client.query("SELECT "+
    "(SELECT count(*) FROM network_entities WHERE tenant_id=$1)::int AS own_entities,"+
    "(SELECT count(*) FROM network_entities WHERE tenant_id<>$1)::int AS shared_entities,"+
    "(SELECT count(*) FROM network_entities WHERE tenant_id=$1 AND verification_status IN ('unverified','pending'))::int AS pending_review,"+
    "(SELECT count(*) FROM network_needs WHERE tenant_id=$1 AND status='open')::int AS open_needs,"+
    "(SELECT count(*) FROM network_capabilities WHERE tenant_id=$1 AND status='active')::int AS active_capabilities,"+
    "(SELECT count(*) FROM network_relationships WHERE tenant_id=$1 AND status IN ('prospect','contacted','connected'))::int AS active_relationships,"+
    "(SELECT count(*) FROM network_followups WHERE tenant_id=$1 AND status IN ('open','in_progress'))::int AS open_followups,"+
    "(SELECT count(*) FROM network_followups WHERE tenant_id=$1 AND status IN ('open','in_progress') AND due_at<now())::int AS overdue_followups",[tenantId]),
   client.query("SELECT m.municipality,m.region_code,m.region_label,"+
    "count(e.id) FILTER(WHERE e.tenant_id=$1)::int AS own_entities,"+
    "count(e.id) FILTER(WHERE e.tenant_id<>$1)::int AS shared_entities "+
    "FROM network_municipalities m LEFT JOIN network_entities e ON lower(e.municipality)=lower(m.municipality) "+
    "AND lower(e.state) IN ('querétaro','queretaro') GROUP BY m.municipality,m.region_code,m.region_label,m.sort_order ORDER BY m.sort_order",[tenantId])
  ]);
  return send(res,200,{overview:counts.rows[0],coverage:coverage.rows});
 }
 if(method==="GET"&&path==="/api/v1/network/entities"){
  await syncExistingWorkspaceActors(client,tenantId);
  const q=String(url.searchParams.get("q")||"").trim().slice(0,120);
  const type=String(url.searchParams.get("entityType")||"").trim();
  const municipality=String(url.searchParams.get("municipality")||"").trim();
  const {rows}=await client.query(
   "SELECT e.id,e.tenant_id,e.entity_type,e.display_name,e.legal_name,"+
   "c.email,c.phone,c.contact_name,"+
   "e.website,e.state,e.municipality,e.locality,e.size_band,e.sector_focus,e.commodities,e.description,e.origin_type,e.source_name,e.source_url,"+
   "e.verification_status,e.visibility,e.contact_visibility,e.producer_id,e.buyer_id,e.created_at,(e.tenant_id=$1) AS is_own "+
   "FROM network_entities e LEFT JOIN network_entity_contacts c ON c.tenant_id=e.tenant_id AND c.entity_id=e.id WHERE ($2='' OR e.entity_type=$2) AND ($3='' OR lower(e.municipality)=lower($3)) "+
   "AND ($4='' OR concat_ws(' ',e.display_name,e.legal_name,array_to_string(e.commodities,' '),array_to_string(e.sector_focus,' '),e.description,e.locality) ILIKE '%'||$4||'%') "+
   "ORDER BY (e.tenant_id=$1) DESC,e.updated_at DESC LIMIT 300",[tenantId,type,municipality,q]);
  return send(res,200,{entities:rows});
 }
 if(method==="POST"&&path==="/api/v1/network/entities"){
  if(!requireWrite(identity,send,res))return true;
  const raw=await readBody(req);
  const e=normalizeEntityInput(raw);
  if((e.visibility!=="private"||["network","public"].includes(e.contactVisibility))&&raw.shareConsent!==true)return send(res,400,bad("Confirma la autorización para compartir perfil o contacto."));
  const entity=await insertEntity(client,identity,e,true);
  return send(res,201,{entity});
 }
 if(method==="POST"&&path==="/api/v1/network/import"){
  if(!requireWrite(identity,send,res))return true;
  const input=await readBody(req);
  const records=validateImportBatch(input.records);
  let imported=0,duplicates=0;
  const errors=[];
  for(let i=0;i<records.length;i++){
   const savepoint="network_import_"+i;
   await client.query("SAVEPOINT "+savepoint);
   try{
    const e=normalizeEntityInput({...records[i],originType:records[i].originType||"operator_import",
     sourceName:records[i].sourceName||input.sourceName||"Importación CSV",visibility:"private",contactVisibility:"request_only",
     producerId:null,buyerId:null});
    const existing=await client.query("SELECT id FROM network_entities WHERE tenant_id=$1 AND lower(display_name)=lower($2) AND lower(municipality)=lower($3) LIMIT 1",
     [tenantId,e.displayName,e.municipality]);
    if(existing.rows[0]){duplicates++;await client.query("RELEASE SAVEPOINT "+savepoint);continue;}
    await insertEntity(client,identity,e,true);imported++;
    await client.query("RELEASE SAVEPOINT "+savepoint);
   }catch(error){await client.query("ROLLBACK TO SAVEPOINT "+savepoint);await client.query("RELEASE SAVEPOINT "+savepoint);errors.push({row:i+1,error:error.message});}
  }
  await audit(client,identity,"network.entities.imported","network_entity",null,{imported,duplicates,errors:errors.length});
  return send(res,200,{imported,duplicates,errors});
 }
 const verify=path.match(/^\/api\/v1\/network\/entities\/([0-9a-f-]+)\/verify$/);
 if(method==="POST"&&verify){
  if(!requireAdmin(identity,send,res))return true;
  if(!UUID.test(verify[1]))return send(res,400,bad("ID de participante inválido."));
  const input=await readBody(req);
  if(input.evidenceConfirmed!==true||!input.evidenceUrl||!/^https:\/\//i.test(String(input.evidenceUrl)))return send(res,400,bad("La verificación exige revisión humana confirmada y evidencia HTTPS."));
  const {rows}=await client.query("UPDATE network_entities SET verification_status='verified',source_url=$2,source_checked_at=now(),verified_by=$3,verified_at=now(),updated_at=now() WHERE id=$1 AND tenant_id=$4 RETURNING id,display_name,verification_status,verified_at",
   [verify[1],String(input.evidenceUrl).slice(0,1000),identity.userId,tenantId]);
  if(!rows[0])return send(res,404,bad("Participante no encontrado en este workspace."));
  await audit(client,identity,"network.entity.verified","network_entity",verify[1],{evidenceUrl:input.evidenceUrl});
  return send(res,200,{entity:rows[0]});
 }
 const visibility=path.match(/^\/api\/v1\/network\/entities\/([0-9a-f-]+)\/visibility$/);
 if(method==="PATCH"&&visibility){
  if(!requireWrite(identity,send,res))return true;
  if(!UUID.test(visibility[1]))return send(res,400,bad("ID de participante inválido."));
  const input=await readBody(req),v=String(input.visibility||"private"),c=String(input.contactVisibility||"request_only");
  if(!["private","network","public"].includes(v)||!["private","request_only","network","public"].includes(c))return send(res,400,bad("Configuración de visibilidad no válida."));
  if((v!=="private"||["network","public"].includes(c))&&input.shareConsent!==true)return send(res,400,bad("Confirma la autorización para compartir perfil o contacto."));
  const {rows}=await client.query("UPDATE network_entities SET visibility=$2,contact_visibility=$3,updated_at=now() WHERE id=$1 AND tenant_id=$4 RETURNING id,display_name,visibility,contact_visibility",
   [visibility[1],v,c,tenantId]);
  if(!rows[0])return send(res,404,bad("Participante no encontrado en este workspace."));
  await audit(client,identity,"network.entity.visibility_changed","network_entity",visibility[1],{visibility:v,contactVisibility:c});
  return send(res,200,{entity:rows[0]});
 }
 if(method==="POST"&&path==="/api/v1/network/capabilities"){
  if(!requireWrite(identity,send,res))return true;
  const input=normalizeResourceInput(await readBody(req),"capability");
  const owns=await client.query("SELECT id,visibility FROM network_entities WHERE id=$1 AND tenant_id=$2",[input.entityId,tenantId]);
  if(!owns.rows[0])return send(res,404,bad("La capacidad debe pertenecer a un participante del workspace."));
  if(input.shareScope!=="private"&&!["network","public"].includes(owns.rows[0].visibility))return send(res,409,bad("Comparte primero el perfil del participante antes de publicar su capacidad."));
  const {rows}=await client.query("INSERT INTO network_capabilities(tenant_id,entity_id,category,title,commodity,description,capacity_quantity,unit,municipality,service_area,share_scope) "+
   "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
   [tenantId,input.entityId,input.category,input.title,input.commodity,input.description,input.capacityQuantity,input.unit,input.municipality,input.serviceArea,input.shareScope]);
  await queueFollowup(client,identity,input.entityId,"Confirmar capacidad y disponibilidad: "+input.title,3);
  await audit(client,identity,"network.capability.created","network_capability",rows[0].id,{category:input.category,shareScope:input.shareScope});
  return send(res,201,{capability:rows[0]});
 }
 if(method==="GET"&&path==="/api/v1/network/capabilities"){
  const {rows}=await client.query("SELECT c.*,e.display_name AS entity_name,e.entity_type,e.municipality AS entity_municipality,(c.tenant_id=$1) AS is_own "+
   "FROM network_capabilities c JOIN network_entities e ON e.id=c.entity_id ORDER BY (c.tenant_id=$1) DESC,c.updated_at DESC LIMIT 300",[tenantId]);
  return send(res,200,{capabilities:rows});
 }
 if(method==="POST"&&path==="/api/v1/network/needs"){
  if(!requireWrite(identity,send,res))return true;
  const input=normalizeResourceInput(await readBody(req),"need");
  const owns=await client.query("SELECT id,visibility FROM network_entities WHERE id=$1 AND tenant_id=$2",[input.entityId,tenantId]);
  if(!owns.rows[0])return send(res,404,bad("La necesidad debe pertenecer a un participante del workspace."));
  if(input.shareScope!=="private"&&!["network","public"].includes(owns.rows[0].visibility))return send(res,409,bad("Comparte primero el perfil del participante antes de publicar su necesidad."));
  const {rows}=await client.query("INSERT INTO network_needs(tenant_id,entity_id,category,title,commodity,description,quantity,unit,municipality,urgency,share_scope) "+
   "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
   [tenantId,input.entityId,input.category,input.title,input.commodity,input.description,input.quantity,input.unit,input.municipality,input.urgency,input.shareScope]);
  await queueFollowup(client,identity,input.entityId,"Dar seguimiento a la necesidad: "+input.title,2);
  await audit(client,identity,"network.need.created","network_need",rows[0].id,{category:input.category,shareScope:input.shareScope});
  return send(res,201,{need:rows[0]});
 }
 if(method==="GET"&&path==="/api/v1/network/needs"){
  const {rows}=await client.query("SELECT n.*,e.display_name AS entity_name,e.entity_type,e.municipality AS entity_municipality,(n.tenant_id=$1) AS is_own "+
   "FROM network_needs n JOIN network_entities e ON e.id=n.entity_id ORDER BY (n.tenant_id=$1) DESC,n.updated_at DESC LIMIT 300",[tenantId]);
  return send(res,200,{needs:rows});
 }
 if(method==="GET"&&path==="/api/v1/network/matches"){
  const {rows}=await client.query(
   "SELECT n.id AS need_id,n.entity_id AS requester_entity_id,ne.display_name AS requester_name,n.title AS need_title,n.category,n.commodity,n.quantity,n.unit,n.municipality,n.urgency,"+
   "c.id AS capability_id,c.entity_id AS provider_entity_id,ce.display_name AS provider_name,c.title AS capability_title,c.capacity_quantity,c.unit AS capacity_unit,c.municipality AS provider_municipality,"+
   "(n.tenant_id=$1) AS need_is_own,(c.tenant_id=$1) AS capability_is_own,"+
   "CASE WHEN n.municipality IS NOT NULL AND c.municipality=n.municipality THEN 100 WHEN n.municipality IS NOT NULL AND c.service_area @> ARRAY[n.municipality]::text[] THEN 90 ELSE 70 END AS match_score,"+
   "CASE WHEN n.quantity IS NULL OR c.capacity_quantity IS NULL THEN 'unconfirmed' WHEN c.capacity_quantity>=n.quantity THEN 'sufficient' ELSE 'partial' END AS capacity_fit "+
   "FROM network_needs n JOIN network_capabilities c ON c.category=n.category AND (n.commodity IS NULL OR c.commodity IS NULL OR lower(n.commodity)=lower(c.commodity)) "+
   "JOIN network_entities ne ON ne.id=n.entity_id JOIN network_entities ce ON ce.id=c.entity_id "+
   "WHERE n.status='open' AND c.status='active' AND n.entity_id<>c.entity_id "+
   "AND (n.municipality IS NULL OR c.municipality=n.municipality OR c.service_area @> ARRAY[n.municipality]::text[] OR (c.municipality IS NULL AND cardinality(c.service_area)=0)) "+
   "ORDER BY match_score DESC,CASE n.urgency WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END DESC,n.created_at DESC LIMIT 150",[tenantId]);
  return send(res,200,{matches:rows});
 }
 if(method==="POST"&&path==="/api/v1/network/relationships"){
  if(!requireWrite(identity,send,res))return true;
  const input=await readBody(req);
  if(!UUID.test(String(input.sourceEntityId||""))||!UUID.test(String(input.targetEntityId||"")))return send(res,400,bad("Selecciona los dos participantes de la conexión."));
  if(input.sourceEntityId===input.targetEntityId)return send(res,400,bad("Un participante no puede conectarse consigo mismo."));
  const type=String(input.relationshipType||"other");
  if(!["producer_of","supplier_to","buys_from","advises","transports_for","stores_for","member_of","cooperates_with","refers_to","other"].includes(type))return send(res,400,bad("Tipo de relación no permitido."));
  const [source,target]=await Promise.all([
   client.query("SELECT id FROM network_entities WHERE id=$1 AND tenant_id=$2",[input.sourceEntityId,tenantId]),
   client.query("SELECT id,tenant_id,display_name FROM network_entities WHERE id=$1",[input.targetEntityId])
  ]);
  if(!source.rows[0])return send(res,404,bad("El participante de origen no pertenece al workspace."));
  if(!target.rows[0])return send(res,404,bad("El perfil destino no está compartido con la red o no existe."));
  const existing=await client.query("SELECT id FROM network_relationships WHERE tenant_id=$1 AND source_entity_id=$2 AND target_entity_id=$3 AND relationship_type=$4 AND status<>'inactive' LIMIT 1",
   [tenantId,input.sourceEntityId,input.targetEntityId,type]);
  if(existing.rows[0])return send(res,409,bad("Esta conexión ya existe en el pipeline."));
  const {rows}=await client.query("INSERT INTO network_relationships(tenant_id,source_entity_id,target_entity_id,target_tenant_id,target_name_snapshot,relationship_type,notes,created_by) "+
   "VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
   [tenantId,input.sourceEntityId,input.targetEntityId,target.rows[0].tenant_id,target.rows[0].display_name,String(input.notes||"").slice(0,1200)||null,identity.userId]);
  await queueFollowup(client,identity,input.sourceEntityId,"Contactar a "+target.rows[0].display_name,3,rows[0].id);
  await audit(client,identity,"network.relationship.created","network_relationship",rows[0].id,{targetEntityId:input.targetEntityId,relationshipType:type});
  return send(res,201,{relationship:rows[0]});
 }
 if(method==="GET"&&path==="/api/v1/network/relationships"){
  const {rows}=await client.query("SELECT r.*,s.display_name AS source_name,r.target_name_snapshot AS target_name FROM network_relationships r "+
   "JOIN network_entities s ON s.id=r.source_entity_id ORDER BY r.updated_at DESC LIMIT 300");
  return send(res,200,{relationships:rows});
 }
 const rel=path.match(/^\/api\/v1\/network\/relationships\/([0-9a-f-]+)$/);
 if(method==="PATCH"&&rel){
  if(!requireWrite(identity,send,res))return true;
  if(!UUID.test(rel[1]))return send(res,400,bad("ID de conexión no válido."));
  const input=await readBody(req);
  if(!["prospect","contacted","connected","declined","inactive"].includes(input.status))return send(res,400,bad("Estado de conexión no válido."));
  const {rows}=await client.query("UPDATE network_relationships SET status=$2,last_contacted_at=CASE WHEN $2 IN ('contacted','connected') THEN now() ELSE last_contacted_at END,updated_at=now() "+
   "WHERE id=$1 AND tenant_id=$3 RETURNING *",[rel[1],input.status,tenantId]);
  if(!rows[0])return send(res,404,bad("Conexión no encontrada."));
  await audit(client,identity,"network.relationship.status_changed","network_relationship",rel[1],{status:input.status});
  return send(res,200,{relationship:rows[0]});
 }
 if(method==="POST"&&path==="/api/v1/network/followups"){
  if(!requireWrite(identity,send,res))return true;
  const input=await readBody(req),title=String(input.title||"").trim().slice(0,180);
  if(title.length<2)return send(res,400,bad("Escribe el objetivo del seguimiento."));
  const entityId=input.entityId?String(input.entityId):null;
  if(entityId&&!UUID.test(entityId))return send(res,400,bad("Entidad del seguimiento no válida."));
  if(entityId){const owns=await client.query("SELECT id FROM network_entities WHERE id=$1 AND tenant_id=$2",[entityId,tenantId]);if(!owns.rows[0])return send(res,404,bad("La entidad debe pertenecer al workspace."));}
  const channel=String(input.channel||"call"),priority=String(input.priority||"normal");
  if(!["call","whatsapp","email","visit","meeting","other"].includes(channel))return send(res,400,bad("Canal no válido."));
  if(!["low","normal","high","urgent"].includes(priority))return send(res,400,bad("Prioridad no válida."));
  const dueAt=input.dueAt?new Date(input.dueAt):null;
  if(dueAt&&Number.isNaN(dueAt.getTime()))return send(res,400,bad("Fecha límite no válida."));
  const {rows}=await client.query("INSERT INTO network_followups(tenant_id,entity_id,title,channel,priority,due_at,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
   [tenantId,entityId,title,channel,priority,dueAt,String(input.notes||"").slice(0,1200)||null,identity.userId]);
  return send(res,201,{followup:rows[0]});
 }
 if(method==="GET"&&path==="/api/v1/network/followups"){
  const {rows}=await client.query("SELECT f.*,e.display_name AS entity_name FROM network_followups f LEFT JOIN network_entities e ON e.id=f.entity_id "+
   "WHERE f.status IN ('open','in_progress') ORDER BY f.due_at ASC NULLS LAST,f.created_at DESC LIMIT 300");
  return send(res,200,{followups:rows});
 }
 const followup=path.match(/^\/api\/v1\/network\/followups\/([0-9a-f-]+)$/);
 if(method==="PATCH"&&followup){
  if(!requireWrite(identity,send,res))return true;
  if(!UUID.test(followup[1]))return send(res,400,bad("ID de seguimiento no válido."));
  const input=await readBody(req);
  if(!["open","in_progress","done","cancelled"].includes(input.status))return send(res,400,bad("Estado de seguimiento no válido."));
  const {rows}=await client.query("UPDATE network_followups SET status=$2,outcome=COALESCE($3,outcome),completed_by=CASE WHEN $2='done' THEN $4 ELSE completed_by END,"+
   "completed_at=CASE WHEN $2='done' THEN now() WHEN $2='open' THEN NULL ELSE completed_at END,updated_at=now() WHERE id=$1 AND tenant_id=$5 RETURNING *",
   [followup[1],input.status,String(input.outcome||"").slice(0,1200)||null,identity.userId,tenantId]);
  if(!rows[0])return send(res,404,bad("Seguimiento no encontrado."));
  return send(res,200,{followup:rows[0]});
 }
 return send(res,404,bad("Ruta Network OS no encontrada."));
}
