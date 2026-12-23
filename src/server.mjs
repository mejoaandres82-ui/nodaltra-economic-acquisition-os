import "dotenv/config";
import { createServer } from "node:http";
import { URL } from "node:url";
import { config } from "./config.mjs";
import { handleAgriApi } from "./agri/http.mjs";
import { readFile } from "node:fs/promises";

const mime = {
  ".html":"text/html; charset=utf-8",
  ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8",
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
    return send(res,200,{
      status:"ok",
      product:"NODALTRA Agro & Livestock OS",
      apiVersion:"v1",
      databaseConfigured:Boolean(config.databaseUrl),
      saasConfigured:Boolean(process.env.SAAS_JWT_SECRET&&process.env.SAAS_JWT_SECRET.length>=32),
      tenantRegistrationEnabled:Boolean(process.env.SAAS_TENANT_REGISTRATION_SECRET)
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
      const filePath=pathname==="/" ? "/index.html" : pathname;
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
  if (!process.env.SAAS_JWT_SECRET || process.env.SAAS_JWT_SECRET.length<32) throw new Error("SAAS_JWT_SECRET (32+ chars) is required in production.");
  if (!process.env.SAAS_BOOTSTRAP_SECRET || process.env.SAAS_BOOTSTRAP_SECRET.length<32) throw new Error("SAAS_BOOTSTRAP_SECRET (32+ chars) is required in production.");
}
createServer(handler).listen(config.port,config.host,()=>{
  process.stdout.write("NODALTRA Agro & Livestock OS listening on http://"+config.host+":"+config.port+"\n");
});
