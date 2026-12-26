export const config = {
  port: Number(process.env.PORT || 3030),
  host: process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
  databaseUrl: process.env.DATABASE_URL || ""
};

export function readiness() {
  const jwtConfigured = Boolean(process.env.SAAS_JWT_SECRET && process.env.SAAS_JWT_SECRET.length >= 32);
  const bootstrapConfigured = Boolean(process.env.SAAS_BOOTSTRAP_SECRET && process.env.SAAS_BOOTSTRAP_SECRET.length >= 32);
  return {
    databaseConfigured: Boolean(config.databaseUrl),
    jwtConfigured,
    bootstrapConfigured,
    saasConfigured: jwtConfigured && bootstrapConfigured,
    tenantRegistrationEnabled: Boolean(process.env.SAAS_TENANT_REGISTRATION_SECRET),
    inegiConfigured: Boolean(process.env.INEGI_API_TOKEN),
    denueConfigured: Boolean(process.env.DENUE_API_TOKEN),
    accountingConnectorConfigured: Boolean(process.env.ACCOUNTANT_API_BASE_URL && process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY)
  };
}
