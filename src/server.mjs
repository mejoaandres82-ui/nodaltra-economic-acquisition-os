import "dotenv/config";
import { createServer } from "node:http";
import { URL } from "node:url";
import { config, readiness } from "./config.mjs";
import { getPool, closePool } from "./db.mjs";
import { handleAgriApi } from "./agri/http.mjs";
import { readFile } from "node:fs/promises";

const mime = {
  ".html":"text/html; charset=utf-8",
  ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8",
  ".svg":"image/svg+xml",
  ".json":"application/json; charset=utf-8",
  ".webmanifest":"application/manifest+json"
};
function send(res,status,body,type="application/json; charset=utf-8") {
  res.writeHead(status,{
    "Content-Type":type,
    "Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"strict-origin-when-cross-origin",
    "X-Frame-Options":"DENY",
    "Permissions-Policy":"camera=(), microphone=(), geolocation=()"
  });
  res.end(type.startsWith("application/json")?JSON.stringify(body):body);
}
async function readBody(req) {
  let raw="";
  for await (const chunk of req) {
    raw+=chunk;
    if (Buffer.byteLength(raw)>1_000_000) throw new Error("Request too large. Maximum body size is 1 MB.");
  }
  if (!raw) return {};
  try { return JSON.parse(raw); }
  catch { throw new Error("Request body must contain valid JSON."); }
}
async function handler(req,res) {
  const url=new URL(req.url,"http://"+(req.headers.host||"localhost"));
  if (req.method==="GET" && url.pathname==="/api/health") {
    const settings=readiness();
    let databaseConnected=false;
    if (settings.databaseConfigured) {
      try {
        await getPool().query("SELECT 1");
        databaseConnected=true;
      } catch {
        databaseConnected=false;
      }
    }
    const ready=databaseConnected&&settings.saasConfigured;
    return send(res,ready?200:503,{
      status:ready?"ok":"degraded",
      product:"NODALTRA Agro & Livestock OS",
      apiVersion:"v1",
      databaseConfigured:settings.databaseConfigured,
      databaseConnected,
      saasConfigured:settings.saasConfigured,
      bootstrapConfigured:settings.bootstrapConfigured,
      tenantRegistrationEnabled:settings.tenantRegistrationEnabled,
      inegiConfigured:settings.inegiConfigured,
      denueConfigured:settings.denueConfigured
    });
  }
  try {
    if (url.pathname.startsWith("/api/v1/")) {
      const handled=await handleAgriApi({req,res,url,readBody,send});
      if (handled!==false) return;
    }
    if (url.pathname.startsWith("/api/")) {
      return send(res,410,{error:"This legacy endpoint is disabled. Use the Agro & Livestock API v1."});
    }
    if (req.method==="GET" || req.method==="HEAD") {
      let pathname;
      try { pathname=decodeURIComponent(url.pathname); }
      catch { return send(res,400,{error:"Invalid URL path."}); }
      if (pathname.includes("..") || pathname.includes("\\\\")) return send(res,400,{error:"Invalid URL path."});
      const filePath=pathname==="/" ? "/agro.html" : pathname;
      const extension=filePath.slice(filePath.lastIndexOf("."));
      try {
        const file=await readFile(new URL("../public"+filePath,import.meta.url));
        res.writeHead(200,{
          "Content-Type":mime[extension]||"application/octet-stream",
          "Cache-Control":extension===".html"?"no-cache":"public, max-age=3600",
          "X-Content-Type-Options":"nosniff",
          "Referrer-Policy":"strict-origin-when-cross-origin",
          "X-Frame-Options":"DENY"
        });
        return res.end(req.method==="HEAD"?undefined:file);
      } catch {
        return send(res,404,{error:"Not found."});
      }
    }
    return send(res,405,{error:"Method not allowed."});
  } catch (error) {
    const status=error?.code ? 500 : 400;
    const message=status===500 ? "Internal server error. Check server logs." : (error.message||"Request failed.");
    process.stderr.write("["+new Date().toISOString()+"] "+req.method+" "+url.pathname+": "+(error?.stack||error)+"\n");
    return send(res,status,{error:message});
  }
}

if (process.env.NODE_ENV==="production") {
  if (!config.databaseUrl) throw new Error("DATABASE_URL for the least-privilege runtime role is required in production.");
  if (!process.env.SAAS_JWT_SECRET || process.env.SAAS_JWT_SECRET.length<32) throw new Error("SAAS_JWT_SECRET (32+ chars) is required in production.");
  if (!process.env.SAAS_BOOTSTRAP_SECRET || process.env.SAAS_BOOTSTRAP_SECRET.length<32) throw new Error("SAAS_BOOTSTRAP_SECRET (32+ chars) is required in production.");
}
const server=createServer(handler);
server.listen(config.port,config.host,()=>{
  process.stdout.write("NODALTRA Agro & Livestock OS listening on http://"+config.host+":"+config.port+"\n");
});

for (const signal of ["SIGINT","SIGTERM"]) {
  process.once(signal,()=>{
    server.close(async()=>{
      await closePool().catch(error=>{
        process.stderr.write("Database pool shutdown failed: "+(error.message||error)+"\n");
      });
    });
  });
}
