import { getPool } from "../db.mjs";

export async function withTenant(identity, callback) {
  if (!identity?.tenantId || !identity?.userId) throw new Error("Tenant identity is required.");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true), set_config('app.user_id',$2,true)",
      [identity.tenantId,identity.userId]
    );
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
