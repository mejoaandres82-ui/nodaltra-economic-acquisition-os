const ENTITY_TYPES=new Set([
 "producer","livestock_producer","mixed_producer","cooperative","ejido","association","supplier","buyer",
 "processor","distributor","wholesaler","logistics_provider","storage_provider","technical_advisor",
 "veterinary_service","research_center","institution","financial_service","machinery_provider","other"
]);
const CATEGORIES=new Set([
 "production","inputs","machinery","technical_assistance","veterinary","storage","packing","processing",
 "transport","financing","market_access","water_irrigation","labor","training","other"
]);
const SHARING=new Set(["private","network","public"]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const clean=(v,max=500)=>String(v??"").trim().slice(0,max);
const optional=(v,max=500)=>clean(v,max)||null;
const tags=v=>(Array.isArray(v)?v:clean(v,2000).split(/[,;|]/)).map(x=>clean(x,100)).filter(Boolean).slice(0,30);

export function normalizeEntityInput(input={}){
 const displayName=clean(input.displayName||input.name,180);
 const municipality=clean(input.municipality,100);
 const entityType=clean(input.entityType||"other",40);
 const visibility=clean(input.visibility||"private",20);
 const contactVisibility=clean(input.contactVisibility||"request_only",20);
 const originType=clean(input.originType||"manual",30);
 if(displayName.length<2)throw new Error("El nombre debe tener al menos 2 caracteres.");
 if(!municipality)throw new Error("El municipio es obligatorio.");
 if(!ENTITY_TYPES.has(entityType))throw new Error("Tipo de participante no permitido.");
 if(!SHARING.has(visibility))throw new Error("Visibilidad de perfil no válida.");
 if(!new Set(["private","request_only","network","public"]).has(contactVisibility))throw new Error("Visibilidad de contacto no válida.");
 if(!new Set(["manual","referral","public_directory","operator_import","self_registration"]).has(originType))throw new Error("Origen de registro no válido.");
 const sourceUrl=optional(input.sourceUrl,1000);
 if(sourceUrl){let u;try{u=new URL(sourceUrl);}catch{throw new Error("La fuente debe ser una URL HTTPS válida.");}if(u.protocol!=="https:")throw new Error("La fuente debe usar HTTPS.");}
 const email=optional(input.email,180);
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error("Correo electrónico no válido.");
 const producerId=optional(input.producerId,50),buyerId=optional(input.buyerId,50);
 if(producerId&&!UUID.test(producerId))throw new Error("Productor vinculado no válido.");
 if(buyerId&&!UUID.test(buyerId))throw new Error("Comprador vinculado no válido.");
 if(producerId&&buyerId)throw new Error("Vincula un productor o un comprador, no ambos.");
 return {
  entityType,displayName,legalName:optional(input.legalName,180),contactName:optional(input.contactName,160),
  email,phone:optional(input.phone,60),website:optional(input.website,300),
  state:clean(input.state||"Querétaro",100),municipality,locality:optional(input.locality,120),
  sizeBand:new Set(["micro","small","medium","large","collective","public","unknown"]).has(input.sizeBand)?input.sizeBand:"unknown",
  sectorFocus:tags(input.sectorFocus),commodities:tags(input.commodities),description:optional(input.description,1200),
  notes:optional(input.notes,2000),originType,sourceName:optional(input.sourceName,180),sourceUrl,
  visibility,contactVisibility,producerId,buyerId
 };
}

export function normalizeResourceInput(input={},kind="need"){
 const entityId=clean(input.entityId,50),title=clean(input.title,180),category=clean(input.category,40);
 if(!UUID.test(entityId))throw new Error("Selecciona una entidad válida del workspace.");
 if(title.length<2)throw new Error("El título debe tener al menos 2 caracteres.");
 if(!CATEGORIES.has(category))throw new Error("Categoría no permitida.");
 const shareScope=clean(input.shareScope||"private",20);
 if(!SHARING.has(shareScope))throw new Error("El alcance de publicación no es válido.");
 const quantity=input.quantity===""||input.quantity===undefined||input.quantity===null?null:Number(input.quantity);
 if(quantity!==null&&(!Number.isFinite(quantity)||quantity<=0))throw new Error("La cantidad debe ser mayor que cero.");
 const capacity=input.capacityQuantity===""||input.capacityQuantity===undefined||input.capacityQuantity===null?null:Number(input.capacityQuantity);
 if(kind==="capability"&&capacity!==null&&(!Number.isFinite(capacity)||capacity<0))throw new Error("La capacidad no puede ser negativa.");
 const urgency=clean(input.urgency||"normal",20);
 if(!new Set(["low","normal","high","urgent"]).has(urgency))throw new Error("Prioridad de necesidad no válida.");
 return {
  entityId,title,category,commodity:optional(input.commodity,140),description:optional(input.description,1200),
  quantity,capacityQuantity:capacity,unit:optional(input.unit,40),municipality:optional(input.municipality,100),
  serviceArea:tags(input.serviceArea),urgency,shareScope
 };
}
export function validateImportBatch(records){
 if(!Array.isArray(records)||records.length===0)throw new Error("El archivo no contiene registros.");
 if(records.length>200)throw new Error("Cada importación admite un máximo de 200 registros.");
 return records;
}
export {ENTITY_TYPES,CATEGORIES};
