#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir,readFile,rename,writeFile } from "node:fs/promises";
import { basename,join,resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { detectDelimiter,parseDelimited } from "../src/agri/csv.mjs";

const SOURCE_BASE="https://nube.agricultura.gob.mx/index.php";
const CSV_VIEW="10AE434F-A2158368-A120BC5A-EDF4AFAA";
const DICTIONARY_VIEW="5D24F995-E734D711-1EA6F8D2-9D1387D7";
const USER_AGENT="NODALTRA-Agro-Data-Ingestion/1.0 (SIAP public data)";
const MIN_CSV_BYTES=512;
const MIN_XLSX_BYTES=1024;

export function siapAnnualCsvUrl(year){
  if(!Number.isInteger(year)||year<2003||year>2025)throw new Error("SIAP municipal CSV year must be between 2003 and 2025.");
  const url=new URL(SOURCE_BASE);
  url.searchParams.set("ANIO",String(year));
  url.searchParams.set("view",CSV_VIEW);
  return url.toString();
}
export function siapDictionaryUrl(){
  const url=new URL(SOURCE_BASE);
  url.searchParams.set("view",DICTIONARY_VIEW);
  return url.toString();
}
export function validateSiapCsvBytes(bytes,contentType=""){
  const buffer=Buffer.from(bytes);
  if(/text\/html/i.test(contentType))throw new Error("Official SIAP CSV URL returned HTML instead of a CSV file.");
  if(buffer.length<MIN_CSV_BYTES)throw new Error("Official SIAP CSV response is unexpectedly small.");
  const text=buffer.toString("utf8").replace(/^\uFEFF/,"");
  if(/^\s*<(?:!doctype|html|head|body)/i.test(text))throw new Error("Official SIAP CSV response appears to be an HTML page.");
  const firstLine=text.split(/\r?\n/,1)[0]||"";
  const delimiter=detectDelimiter(firstLine);
  const headers=parseDelimited(firstLine,delimiter)[0]||[];
  if(headers.length<5)throw new Error("Official SIAP CSV has fewer than five detectable columns.");
  if(text.split(/\r?\n/).filter(Boolean).length<2)throw new Error("Official SIAP CSV contains no data rows.");
  return {delimiter:delimiter==="\t"?"TAB":delimiter,headers:headers.map(x=>String(x).trim())};
}
export function validateSiapXlsxBytes(bytes,contentType=""){
  const buffer=Buffer.from(bytes);
  if(buffer.length<MIN_XLSX_BYTES)throw new Error("Official SIAP dictionary XLSX response is unexpectedly small.");
  if(/text\/html/i.test(contentType))throw new Error("Official SIAP dictionary URL returned HTML instead of XLSX.");
  if(buffer[0]!==0x50||buffer[1]!==0x4b)throw new Error("Official SIAP dictionary response is not a ZIP-based XLSX file.");
  return {format:"xlsx",bytes:buffer.length};
}
const sleep=ms=>new Promise(resolveSleep=>setTimeout(resolveSleep,ms));
async function fetchVerified({url,kind,fetchImpl=fetch,timeoutMs=90000,retries=2}){
  let lastError;
  for(let attempt=0;attempt<=retries;attempt++){
    try{
      const response=await fetchImpl(url,{
        redirect:"follow",
        headers:{accept:kind==="csv"?"text/csv,application/octet-stream;q=0.9,*/*;q=0.8":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream;q=0.9,*/*;q=0.8","User-Agent":USER_AGENT},
        signal:AbortSignal.timeout(timeoutMs)
      });
      if(!response.ok)throw new Error("SIAP download returned HTTP "+response.status+".");
      const bytes=Buffer.from(await response.arrayBuffer());
      const contentType=response.headers?.get?.("content-type")||"";
      const validated=kind==="csv"?validateSiapCsvBytes(bytes,contentType):validateSiapXlsxBytes(bytes,contentType);
      return {
        bytes,validated,requestedUrl:url,finalUrl:response.url||url,contentType,
        etag:response.headers?.get?.("etag")||null,
        lastModified:response.headers?.get?.("last-modified")||null,
        expires:response.headers?.get?.("expires")||null,
        sha256:createHash("sha256").update(bytes).digest("hex")
      };
    }catch(error){
      lastError=error;
      if(attempt<retries)await sleep(500*Math.pow(2,attempt));
    }
  }
  throw lastError||new Error("SIAP download failed.");
}
async function saveAtomic(path,bytes){
  const temporary=path+".part";
  await writeFile(temporary,bytes);
  await rename(temporary,path);
}
async function downloadOne({year,dir,fetchImpl,force}){
  const path=join(dir,"siap-agricola-"+year+".csv");
  if(!force){
    try{
      const bytes=await readFile(path);
      const validated=validateSiapCsvBytes(bytes);
      return {year,path:basename(path),status:"cached",bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),...validated};
    }catch(error){if(error.code!=="ENOENT")throw error;}
  }
  const downloaded=await fetchVerified({url:siapAnnualCsvUrl(year),kind:"csv",fetchImpl});
  await saveAtomic(path,downloaded.bytes);
  return {
    year,path:basename(path),status:"downloaded",bytes:downloaded.bytes.length,
    sha256:downloaded.sha256,finalUrl:downloaded.finalUrl,contentType:downloaded.contentType,
    etag:downloaded.etag,lastModified:downloaded.lastModified,expires:downloaded.expires,
    delimiter:downloaded.validated.delimiter,headers:downloaded.validated.headers
  };
}
async function mapLimit(items,limit,worker){
  const results=new Array(items.length);
  let cursor=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(true){
      const index=cursor++;
      if(index>=items.length)return;
      try{results[index]=await worker(items[index]);}
      catch(error){results[index]={year:items[index],status:"failed",error:error.message};}
    }
  }));
  return results;
}
export async function downloadSiapAgriculturalHistory({
  fromYear=2003,toYear=2025,outDir="data/official/siap-agricola-2003-2025",
  fetchImpl=fetch,force=false,concurrency=2,now=new Date()
}={}){
  if(!Number.isInteger(fromYear)||!Number.isInteger(toYear)||fromYear<2003||toYear>2025||fromYear>toYear) {
    throw new Error("SIAP download range must be within 2003–2025.");
  }
  const dir=resolve(outDir);
  await mkdir(dir,{recursive:true});
  const years=Array.from({length:toYear-fromYear+1},(_,i)=>fromYear+i);
  const dictionaryPath=join(dir,"siap-agricola-dictionary.xlsx");
  let dictionary;
  try{
    if(!force){
      const bytes=await readFile(dictionaryPath);
      const validated=validateSiapXlsxBytes(bytes);
      dictionary={path:basename(dictionaryPath),status:"cached",bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),...validated};
    }else throw Object.assign(new Error("refresh requested"),{code:"ENOENT"});
  }catch(error){
    if(error.code!=="ENOENT")dictionary={path:basename(dictionaryPath),status:"failed",error:error.message};
    else{
      try{
        const downloaded=await fetchVerified({url:siapDictionaryUrl(),kind:"xlsx",fetchImpl});
        await saveAtomic(dictionaryPath,downloaded.bytes);
        dictionary={path:basename(dictionaryPath),status:"downloaded",bytes:downloaded.bytes.length,sha256:downloaded.sha256,finalUrl:downloaded.finalUrl,contentType:downloaded.contentType};
      }catch(downloadError){dictionary={path:basename(dictionaryPath),status:"failed",error:downloadError.message};}
    }
  }
  const annualFiles=await mapLimit(years,Math.max(1,Math.min(3,concurrency)),year=>downloadOne({year,dir,fetchImpl,force}));
  const manifest={
    source:"Servicio de Información Agroalimentaria y Pesquera (SIAP), DGSIAP",
    dataset:"Cierre de la producción agrícola — nivel municipal",
    range:{fromYear,toYear},
    officialLandingPage:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php",
    dictionaryUrl:siapDictionaryUrl(),
    retrievedAt:now.toISOString(),dictionary,annualFiles
  };
  const manifestPath=join(dir,"manifest.json");
  await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n","utf8");
  const failedYears=annualFiles.filter(item=>item.status==="failed").map(item=>item.year);
  const successfulYears=annualFiles.filter(item=>item.status!=="failed").map(item=>item.year);
  return {
    outDir:dir,manifestPath,dictionaryStatus:dictionary.status,
    yearsRequested:years.length,yearsAvailable:successfulYears.length,
    successfulYears,failedYears,
    status:failedYears.length||dictionary.status==="failed"?"partial":"complete",
    manifest
  };
}
async function runCli(){
  const args={};
  const argv=process.argv.slice(2);
  for(let i=0;i<argv.length;i++){
    if(!argv[i].startsWith("--"))continue;
    const key=argv[i].slice(2);
    const value=argv[i+1]&&!argv[i+1].startsWith("--")?argv[++i]:true;
    args[key]=value;
  }
  const year=(value,fallback)=>value===undefined?fallback:Number(value);
  const result=await downloadSiapAgriculturalHistory({
    fromYear:year(args.from,2003),toYear:year(args.to,2025),
    outDir:args["out-dir"]||"data/official/siap-agricola-2003-2025",
    force:args.force===true,
    concurrency:args.concurrency===undefined?2:Math.max(1,Math.min(3,Number(args.concurrency)))
  });
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
  if(result.status!=="complete")process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  runCli().catch(error=>{process.stderr.write("SIAP download failed: "+error.message+"\n");process.exitCode=1;});
}
