import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function isoDate(value) {
  if(value instanceof Date) {
    if(!Number.isFinite(value.getTime())) throw new Error("A valid accounting date is required.");
    return value.toISOString().slice(0,10);
  }
  const raw=String(value??"").trim();
  if(raw.length===10 && raw[4]==="-" && raw[7]==="-" && [...raw].every((ch,i)=>[4,7].includes(i)||/[0-9]/.test(ch))) {
    const parsedDate=new Date(raw+"T00:00:00.000Z");
    if(!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0,10)!==raw) throw new Error("A valid accounting date is required.");
    return raw;
  }
  const parsed=new Date(raw);
  if(!Number.isFinite(parsed.getTime())) throw new Error("A valid accounting date is required.");
  return parsed.toISOString().slice(0,10);
}

function encryptionKey(value=process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY) {
  const raw=String(value||"").trim();
  if(!raw) throw new Error("ACCOUNTING_CONNECTOR_ENCRYPTION_KEY is not configured.");
  const key=Buffer.from(raw,"base64");
  if(key.length!==32 || key.toString("base64").replace(/=+$/,"")!==raw.replace(/=+$/,"")) {
    throw new Error("ACCOUNTING_CONNECTOR_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}

export function encryptAccountingToken(token,keyValue=process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY) {
  const value=String(token||"").trim();
  if(!/^[a-f0-9]{64}$/i.test(value)) throw new Error("Accountant integration token must be 64 hexadecimal characters.");
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",encryptionKey(keyValue),iv);
  const ciphertext=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
  return {ciphertext,nonce:iv,authTag:cipher.getAuthTag()};
}

export function decryptAccountingToken(record,keyValue=process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY) {
  const decipher=createDecipheriv("aes-256-gcm",encryptionKey(keyValue),Buffer.from(record.token_nonce));
  decipher.setAuthTag(Buffer.from(record.token_auth_tag));
  return Buffer.concat([decipher.update(Buffer.from(record.token_ciphertext)),decipher.final()]).toString("utf8");
}

export function accountantEventsUrl(baseUrl=process.env.ACCOUNTANT_API_BASE_URL) {
  if(!baseUrl) throw new Error("ACCOUNTANT_API_BASE_URL is not configured.");
  const url=new URL(baseUrl);
  const local=url.hostname==="localhost" || url.hostname==="127.0.0.1";
  if(url.username || url.password || url.search || url.hash || url.pathname!=="/" ||
     (url.protocol!=="https:" && !(process.env.NODE_ENV!=="production" && local && url.protocol==="http:"))) {
    throw new Error("ACCOUNTANT_API_BASE_URL must be an HTTPS origin (HTTP localhost is development-only).");
  }
  return new URL("/api/v1/integrations/nodaltra-agro/events",url.origin).toString();
}

export function accountantStatusUrl(sourceTenantId,baseUrl=process.env.ACCOUNTANT_API_BASE_URL) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(sourceTenantId))) {
    throw new Error("A valid Agro tenant UUID is required for connection verification.");
  }
  const eventsUrl=accountantEventsUrl(baseUrl);
  const url=new URL(eventsUrl);
  url.pathname="/api/v1/integrations/nodaltra-agro/status";
  url.searchParams.set("sourceTenantId",sourceTenantId);
  return url.toString();
}

export async function enqueueAccountingEvent(client,input,tenantId) {
  const amount=Number(input.amountMxn);
  const transactionDate=isoDate(input.transactionDate??input.occurredAt);
  if(!Number.isFinite(amount)||amount<=0) return null;
  if(!input.sourceEventKey || !input.sourceType || !input.sourceRecordId || !input.eventType ||
     !input.description || !input.occurredAt) throw new Error("Accounting outbox event is missing its source identity.");
  const metadata=input.metadata && typeof input.metadata==="object" && !Array.isArray(input.metadata)?input.metadata:{};
  const {rows}=await client.query(
    "INSERT INTO accounting_export_outbox(tenant_id,source_event_key,source_type,source_record_id,event_type,occurred_at,description,transaction_date,currency_code,amount_mxn,metadata) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,'MXN',$9,$10::jsonb) "+
    "ON CONFLICT(tenant_id,source_event_key) DO NOTHING RETURNING id",
    [tenantId,input.sourceEventKey,input.sourceType,input.sourceRecordId,input.eventType,
      input.occurredAt,input.description,transactionDate,
      amount,JSON.stringify(metadata)]
  );
  return rows[0]?.id||null;
}

export async function getAccountingConnectionStatus(client,tenantId) {
  const connection=await client.query(
    "SELECT accountant_organization_id,accountant_legal_entity_id,status,created_at,updated_at,last_sync_at "+
    "FROM accounting_connector_connections WHERE tenant_id=$1",[tenantId]);
  const pending=await client.query(
    "SELECT COUNT(*) FILTER (WHERE status IN ('pending','failed'))::int AS pending,"+
    "COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,"+
    "COUNT(*) FILTER (WHERE status='failed')::int AS failed "+
    "FROM accounting_export_outbox WHERE tenant_id=$1",[tenantId]);
  return {connected:Boolean(connection.rows[0]&&connection.rows[0].status==="active"),
    connection:connection.rows[0]||null,queue:pending.rows[0]||{pending:0,delivered:0,failed:0}};
}

export async function upsertAccountingConnection(client,tenantId,input) {
  const organizationId=String(input.accountantOrganizationId||"").trim();
  const legalEntityId=String(input.accountantLegalEntityId||"").trim();
  const encrypted=encryptAccountingToken(input.integrationToken);
  const {rows}=await client.query(
    "INSERT INTO accounting_connector_connections(tenant_id,accountant_organization_id,accountant_legal_entity_id,token_ciphertext,token_nonce,token_auth_tag,status) "+
    "VALUES($1,$2,$3,$4,$5,$6,'active') "+
    "ON CONFLICT(tenant_id) DO UPDATE SET accountant_organization_id=EXCLUDED.accountant_organization_id,"+
    "accountant_legal_entity_id=EXCLUDED.accountant_legal_entity_id,token_ciphertext=EXCLUDED.token_ciphertext,"+
    "token_nonce=EXCLUDED.token_nonce,token_auth_tag=EXCLUDED.token_auth_tag,status='active',updated_at=now(),last_sync_at=NULL "+
    "RETURNING accountant_organization_id,accountant_legal_entity_id,status,created_at,updated_at",
    [tenantId,organizationId,legalEntityId,encrypted.ciphertext,encrypted.nonce,encrypted.authTag]
  );
  return rows[0];
}

export async function revokeAccountingConnection(client,tenantId) {
  const {rows}=await client.query(
    "UPDATE accounting_connector_connections SET status='revoked',token_ciphertext=NULL,token_nonce=NULL,token_auth_tag=NULL,updated_at=now() "+
    "WHERE tenant_id=$1 RETURNING tenant_id,status,updated_at",[tenantId]);
  return rows[0]||null;
}

export async function syncAccountingOutbox(client,tenantId) {
  const connection=await client.query(
    "SELECT * FROM accounting_connector_connections WHERE tenant_id=$1 AND status='active' FOR UPDATE",[tenantId]);
  if(!connection.rows[0]) throw new Error("No active Accountant connection is configured for this Agro tenant.");
  const accountantUrl=accountantEventsUrl();
  const bearer=decryptAccountingToken(connection.rows[0]);
  const pending=await client.query(
    "SELECT * FROM accounting_export_outbox WHERE tenant_id=$1 AND status IN ('pending','failed') AND attempt_count<12 "+
    "ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 10",[tenantId]);
  const result={attempted:pending.rows.length,delivered:0,failed:0,duplicates:0};
  for(const event of pending.rows) {
    await client.query(
      "UPDATE accounting_export_outbox SET attempt_count=attempt_count+1,last_attempt_at=now(),updated_at=now() WHERE id=$1 AND tenant_id=$2",
      [event.id,tenantId]);
    try {
      const response=await fetch(accountantUrl,{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
        headers:{"Authorization":"Bearer "+bearer,"Content-Type":"application/json"},
        body:JSON.stringify({
          sourceTenantId:tenantId,externalEventId:event.id,eventType:event.event_type,
          occurredAt:new Date(event.occurred_at).toISOString(),description:event.description,
          transaction:{date:String(event.transaction_date).slice(0,10),currencyCode:"MXN",amountMxn:String(event.amount_mxn)},
          metadata:event.metadata
        })
      });
      if(!response.ok) throw new Error("Accountant HTTP "+response.status);
      const body=await response.json();
      if(body?.accepted!==true) throw new Error("Accountant did not acknowledge the financial event.");
      await client.query(
        "UPDATE accounting_export_outbox SET status='delivered',delivered_at=now(),last_error=NULL,"+
        "accountant_inbox_event_id=$1,accountant_economic_event_id=$2,accountant_transaction_id=$3,updated_at=now() "+
        "WHERE id=$4 AND tenant_id=$5",
        [body.inboxEventId||null,body.economicEventId||null,body.transactionId||null,event.id,tenantId]);
      result.delivered++;
      if(body.duplicate===true) result.duplicates++;
    } catch(error) {
      const message=String(error?.message||"Delivery failed").slice(0,240);
      await client.query(
        "UPDATE accounting_export_outbox SET status='failed',last_error=$1,updated_at=now() WHERE id=$2 AND tenant_id=$3",
        [message,event.id,tenantId]);
      result.failed++;
    }
  }
  await client.query("UPDATE accounting_connector_connections SET last_sync_at=now(),updated_at=now() WHERE tenant_id=$1",[tenantId]);
  return result;
}
