import {
  getAccountingConnectionStatus,
  upsertAccountingConnection,
  revokeAccountingConnection,
  syncAccountingOutbox,
  accountantEventsUrl,
  accountantStatusUrl
} from "./accounting-connector.mjs";

const adminRoles=new Set(["owner","admin"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const send=(res,status,body)=>{res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.end(JSON.stringify(body));return true;};

function allowed(identity,res) {
  if(!adminRoles.has(identity.role)){send(res,403,{error:"Only workspace owners and administrators can manage the Accountant connection."});return false;}
  return true;
}

export async function handleAccountingConnectorApi({method,path,client,identity,readBody,req,res}) {
  if(method==="GET" && path==="/api/v1/accounting/connection") {
    if(!allowed(identity,res)) return true;
    const status=await getAccountingConnectionStatus(client,identity.tenantId);
    return send(res,200,status);
  }

  if(method==="POST" && path==="/api/v1/accounting/connection") {
    if(!allowed(identity,res)) return true;
    const input=await readBody(req);
    const organizationId=String(input.accountantOrganizationId||"").trim();
    const legalEntityId=String(input.accountantLegalEntityId||"").trim();
    const integrationToken=String(input.integrationToken||"").trim();
    if(!uuid.test(organizationId)||!uuid.test(legalEntityId)) {
      return send(res,400,{error:"Accountant organization and legal entity must be valid UUIDs."});
    }
    if(!/^[a-f0-9]{64}$/i.test(integrationToken)) {
      return send(res,400,{error:"Paste the one-time 64-character Accountant integration token."});
    }
    try {
      accountantEventsUrl();
      const verification=await fetch(accountantStatusUrl(identity.tenantId),{
        method:"GET",redirect:"error",signal:AbortSignal.timeout(8000),
        headers:{"Authorization":"Bearer "+integrationToken}
      });
      if(!verification.ok) throw new Error("Accountant rejected the token or its Agro tenant mapping (HTTP "+verification.status+").");
      const mapped=await verification.json();
      if(mapped.sourceTenantId!==identity.tenantId ||
         mapped.organizationId!==organizationId ||
         mapped.legalEntityId!==legalEntityId) {
        throw new Error("The Accountant token is mapped to a different Agro tenant, organization or legal entity.");
      }
      const connection=await upsertAccountingConnection(client,identity.tenantId,{
        accountantOrganizationId:organizationId,
        accountantLegalEntityId:legalEntityId,
        integrationToken
      });
      await client.query(
        "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) "+
        "VALUES($1,$2,'accountant_connection_saved','accounting_connector',$1,$3::jsonb)",
        [identity.tenantId,identity.userId,JSON.stringify({accountantOrganizationId:organizationId,accountantLegalEntityId:legalEntityId})]
      );
      return send(res,201,{connected:true,connection,credentialStored:"encrypted",tokenReturned:false});
    } catch(error) {
      return send(res,400,{error:error.message||"Unable to save Accountant connection."});
    }
  }

  if(method==="POST" && path==="/api/v1/accounting/connection/revoke") {
    if(!allowed(identity,res)) return true;
    const revoked=await revokeAccountingConnection(client,identity.tenantId);
    if(!revoked) return send(res,404,{error:"No Accountant connection exists for this workspace."});
    await client.query(
      "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) "+
      "VALUES($1,$2,'accountant_connection_revoked','accounting_connector',$1,'{}'::jsonb)",
      [identity.tenantId,identity.userId]
    );
    return send(res,200,{revoked:true});
  }

  if(method==="POST" && path==="/api/v1/accounting/sync") {
    if(!allowed(identity,res)) return true;
    try {
      const result=await syncAccountingOutbox(client,identity.tenantId);
      const status=await getAccountingConnectionStatus(client,identity.tenantId);
      return send(res,200,{...result,queue:status.queue,accountingSystem:"NODALTRA Accountant",posting:"draft_only"});
    } catch(error) {
      return send(res,503,{error:error.message||"Accountant synchronization is unavailable."});
    }
  }
  return false;
}
