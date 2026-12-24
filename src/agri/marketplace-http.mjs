import {
  publishMarketplaceOffer, withdrawMarketplaceOffer, publishMarketplaceDemand, withdrawMarketplaceDemand,
  listMarketplaceOffers, listMarketplaceDemands, listMarketplaceMatches, createMarketplaceOrder, listMarketplaceOrders,
  transitionMarketplaceOrder, acknowledgeMarketplaceCancellation, createMarketplaceShipment, listMarketplaceShipments,
  recordMarketplaceShipmentEvent, reconcileMarketplaceDelivery,
  createMarketplaceSettlement, recordMarketplaceSettlementPayment, listMarketplaceSettlements
} from "./marketplace.mjs";

const writeRoles=new Set(["owner","admin","operator"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bad=(send,res,status,message)=>send(res,status,{error:message});
function allow(identity,send,res) {
  if(!writeRoles.has(identity.role)){bad(send,res,403,"Insufficient tenant role.");return false;}
  return true;
}

export async function handleMarketplaceApi({method,path,url,client,identity,readBody,req,send,res}) {
  if(method==="GET" && path==="/api/v1/marketplace/offers") {
    return send(res,200,{offers:await listMarketplaceOffers(client,{
      commodity:url.searchParams.get("commodity")||undefined,
      productionKind:url.searchParams.get("productionKind")||undefined,
      state:url.searchParams.get("state")||undefined,
      limit:url.searchParams.get("limit")||100
    })});
  }
  if(method==="POST" && path==="/api/v1/marketplace/offers") {
    if(!allow(identity,send,res))return true;
    const input=await readBody(req);
    return send(res,201,{offer:await publishMarketplaceOffer(client,input.offerId,identity.tenantId,identity.userId,identity.role)});
  }
  const withdrawOffer=path.match(/^\/api\/v1\/marketplace\/offers\/([0-9a-f-]+)\/withdraw$/);
  if(method==="PATCH" && withdrawOffer) {
    if(!allow(identity,send,res))return true;
    if(!uuid.test(withdrawOffer[1]))return bad(send,res,400,"Invalid public offer ID."),true;
    return send(res,200,{offer:await withdrawMarketplaceOffer(client,withdrawOffer[1],identity.tenantId,identity.userId,identity.role)});
  }

  if(method==="GET" && path==="/api/v1/marketplace/demands") {
    return send(res,200,{demands:await listMarketplaceDemands(client,{
      commodity:url.searchParams.get("commodity")||undefined,
      productionKind:url.searchParams.get("productionKind")||undefined,
      state:url.searchParams.get("state")||undefined,
      limit:url.searchParams.get("limit")||100
    })});
  }
  if(method==="POST" && path==="/api/v1/marketplace/demands") {
    if(!allow(identity,send,res))return true;
    const input=await readBody(req);
    return send(res,201,{demand:await publishMarketplaceDemand(client,input.requirementId,identity.tenantId,identity.userId,identity.role)});
  }
  const withdrawDemand=path.match(/^\/api\/v1\/marketplace\/demands\/([0-9a-f-]+)\/withdraw$/);
  if(method==="PATCH" && withdrawDemand) {
    if(!allow(identity,send,res))return true;
    if(!uuid.test(withdrawDemand[1]))return bad(send,res,400,"Invalid public demand ID."),true;
    return send(res,200,{demand:await withdrawMarketplaceDemand(client,withdrawDemand[1],identity.tenantId,identity.userId,identity.role)});
  }

  if(method==="GET" && path==="/api/v1/marketplace/matches") {
    return send(res,200,{matches:await listMarketplaceMatches(client,identity.tenantId)});
  }

  if(method==="GET" && path==="/api/v1/marketplace/orders") {
    return send(res,200,{orders:await listMarketplaceOrders(client,identity.tenantId,{
      status:url.searchParams.get("status")||undefined,
      limit:url.searchParams.get("limit")||200
    })});
  }
  if(method==="POST" && path==="/api/v1/marketplace/orders") {
    if(!allow(identity,send,res))return true;
    const input=await readBody(req);
    const order=await createMarketplaceOrder(client,input,identity.tenantId,identity.userId,identity.role);
    return send(res,201,{order});
  }
  const acknowledgeCancel=path.match(/^\/api\/v1\/marketplace\/orders\/([0-9a-f-]+)\/acknowledge-cancellation$/);
  if(method==="POST" && acknowledgeCancel) {
    if(!allow(identity,send,res))return true;
    if(!uuid.test(acknowledgeCancel[1]))return bad(send,res,400,"Invalid marketplace order ID."),true;
    const order=await acknowledgeMarketplaceCancellation(client,acknowledgeCancel[1],identity.tenantId,identity.userId,identity.role);
    return send(res,200,{order});
  }

  const orderTransition=path.match(/^\/api\/v1\/marketplace\/orders\/([0-9a-f-]+)$/);
  if(method==="PATCH" && orderTransition) {
    if(!allow(identity,send,res))return true;
    if(!uuid.test(orderTransition[1]))return bad(send,res,400,"Invalid marketplace order ID."),true;
    const input=await readBody(req);
    const order=await transitionMarketplaceOrder(client,orderTransition[1],input.status,identity.tenantId,identity.userId,identity.role);
    return send(res,200,{order});
  }

  if(method==="GET" && path==="/api/v1/marketplace/shipments") {
    return send(res,200,{shipments:await listMarketplaceShipments(client,identity.tenantId)});
  }
  if(method==="POST" && path==="/api/v1/marketplace/shipments") {
    if(!allow(identity,send,res))return true;
    const shipment=await createMarketplaceShipment(client,await readBody(req),identity.tenantId,identity.userId,identity.role);
    return send(res,201,{shipment});
  }
  const shipmentEvent=path.match(/^\/api\/v1\/marketplace\/shipments\/([0-9a-f-]+)\/events$/);
  if(method==="POST" && shipmentEvent) {
    if(!allow(identity,send,res))return true;
    if(!uuid.test(shipmentEvent[1]))return bad(send,res,400,"Invalid marketplace shipment ID."),true;
    const result=await recordMarketplaceShipmentEvent(client,shipmentEvent[1],await readBody(req),identity.tenantId,identity.userId,identity.role);
    return send(res,201,result);
  }
  const reconcile=path.match(/^\/api\/v1\/marketplace\/shipments\/([0-9a-f-]+)\/reconcile-delivery$/);
  if(method==="POST" && reconcile) {
    if(!allow(identity,send,res))return true;
    if(!uuid.test(reconcile[1]))return bad(send,res,400,"Invalid marketplace shipment ID."),true;
    return send(res,200,await reconcileMarketplaceDelivery(client,reconcile[1],identity.tenantId,identity.userId,identity.role));
  }

  if(method==="GET" && path==="/api/v1/marketplace/settlements") {
    return send(res,200,{settlements:await listMarketplaceSettlements(client,identity.tenantId)});
  }
  if(method==="POST" && path==="/api/v1/marketplace/settlements") {
    if(!allow(identity,send,res))return true;
    return send(res,201,{settlement:await createMarketplaceSettlement(client,await readBody(req),identity.tenantId,identity.userId,identity.role)});
  }
  if(method==="POST" && path==="/api/v1/marketplace/settlement-payments") {
    if(!allow(identity,send,res))return true;
    return send(res,201,await recordMarketplaceSettlementPayment(client,await readBody(req),identity.tenantId,identity.userId,identity.role));
  }
  return false;
}
