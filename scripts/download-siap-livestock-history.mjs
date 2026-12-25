#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir,readFile,rename,writeFile } from "node:fs/promises";
import { basename,join,resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { detectDelimiter,parseDelimited } from "../src/agri/csv.mjs";

const SOURCE_BASE="https://nube.agricultura.gob.mx/index.php";
const CSV_VIEW="E370DEBE-390827E8-72838350-94616860";
const DICTIONARY_VIEW="97745C73-E8752154-CEC8E8CA-E1794BAA";
const USER_AGENT="NODALTRA-Agro-Livestock-Data-Ingestion/1.0 (SIAP public data)";
const MIN_CSV_BYTES=512,MIN_XLSX_BYTES=1024;
export function siapLivestockAnnualCsvUrl(year){
  if(!Number.isInteger(year)||year<2006||year>2025)throw new Error("SIAP livestock municipal CSV year must be within 2006–2025.");
  const url=new URL(SOURCE_BASE);
  url.searchParams.set("ANIO",String(year));
  url.searchParams.set("view",CSV_VIEW);
  return url.toString();
}
export function siapLivestockDictionaryUrl(){
  const url=new URL(SOURCE_BASE);url.searchParams.set("view",DICTIONARY_VIEW);return url.toString();
}
export function validateSiapLivestockCsvBytes(bytes,contentType=""){
  const buffer=Buffer.from(bytes);
  if(buffer.length<MIN_CSV_BYTES)throw new Error("Official SIAP livestock CSV response is unexpectedly small.");
  if(/text\/html/i.test(contentType))throw new Error("Official SIAP livestock CSV URL returned HTML.");
  const text=buffer.toString("utf8").replace(/^\uFEFF/,"");
  if(/^\s*<(?:!doctype|html|head|body)/i.test(text))throw new Error("SIAP livestock response appears to be HTML.");
  const firstLine=text.split(/\r?\n/,1)[0]||"";
  const delimiter=detectDelimiter(firstLine),headers=parseDelimited(firstLine,delimiter)[0]||[];
  if(headers.length<5||text.split(/\r?\n/).filter(Boolean).length<2)throw new Error("SIAP livestock CSV has no detectable tabular data.");
  return {delimiter:delimiter==="\t"?"TAB":delimiter,headers:headers.map(x=>String(x).trim())};
}
export function validateSiapLivestockXlsxBytes(bytes,contentType=""){
  const buffer=Buffer.from(bytes);
  if(buffer.length<MIN_XLSX_BYTES||/text\/html/i.test(contentType)||buffer[0]!==0x50||buffer[1]!==0x4b)throw new Error("Official SIAP livestock dictionary is not a valid XLSX file.");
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
      if(!response.ok)throw new Error("SIAP livestock download returned HTTP "+response.status+".");
      const bytes=Buffer.from(await response.arrayBuffer());
      const contentType=response.headers?.get?.("content-type")||"";
      const validation=kind==="csv"?validateSiapLivestockCsvBytes(bytes,contentType):validateSiapLivestockXlsxBytes(bytes,contentType);
      return {bytes,validation,finalUrl:response.url||url,contentType,sha256:createHash("sha256").update(bytes).digest("hex"),
        etag:response.headers?.get?.("etag")||null,lastModified:response.headers?.get?.("last-modified")||null};
    }catch(error){lastError=error;if(attempt<retries)await sleep(500*Math.pow(2,attempt));}
  }
  throw lastError||new Error("SIAP livestock download failed.");
}
async function saveAtomic(file,bytes){const temporary=file+".part";await writeFile(temporary,bytes);await rename(temporary,file);}
async function downloadOne({year,dir,fetchImpl,force}){
  const file=join(dir,"siap-pecuario-"+year+".csv");
  if(!force){
    try{
      const bytes=await readFile(file),validation=validateSiapLivestockCsvBytes(bytes);
      return {year,path:basename(file),status:"cached",bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),...validation};
    }catch(error){if(error.code!=="ENOENT")throw error;}
  }
  const result=await fetchVerified({url:siapLivestockAnnualCsvUrl(year),kind:"csv",fetchImpl});
  await saveAtomic(file,result.bytes);
  return {year,path:basename(file),status:"downloaded",bytes:result.bytes.length,sha256:result.sha256,
    finalUrl:result.finalUrl,contentType:result.contentType,etag:result.etag,lastModified:result.lastModified,
    delimiter:result.validation.delimiter,headers:result.validation.headers};
}
async function mapLimit(items,limit,worker){
  const results=new Array(items.length);let cursor=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{
    while(true){const index=cursor++;if(index>=items.length)return;
      try{results[index]=await worker(items[index]);}
      catch(error){results[index]={year:items[index],status:"failed",error:error.message};}
    }
  }));
  return results;
}
export async function downloadSiapLivestockHistory({
  fromYear=2006,toYear=2025,outDir="data/official/siap-pecuario-2006-2025",fetchImpl=fetch,force=false,concurrency=2,now=new Date()
}={}){
  if(!Number.isInteger(fromYear)||!Number.isInteger(toYear)||fromYear<2006||toYear>2025||fromYear>toYear)throw new Error("SIAP livestock download range must be within 2006–2025.");
  const dir=resolve(outDir);await mkdir(dir,{recursive:true});
  const years=Array.from({length:toYear-fromYear+1},(_,i)=>fromYear+i);
  const dictionaryFile=join(dir,"siap-pecuario-dictionary.xlsx");
  let dictionary;
  try{
    if(!force){
      const bytes=await readFile(dictionaryFile),validation=validateSiapLivestockXlsxBytes(bytes);
      dictionary={path:basename(dictionaryFile),status:"cached",bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),...validation};
    }else throw Object.assign(new Error("refresh requested"),{code:"ENOENT"});
  }catch(error){
    if(error.code!=="ENOENT")dictionary={path:basename(dictionaryFile),status:"failed",error:error.message};
    else try{
      const result=await fetchVerified({url:siapLivestockDictionaryUrl(),kind:"xlsx",fetchImpl});
      await saveAtomic(dictionaryFile,result.bytes);
      dictionary={path:basename(dictionaryFile),status:"downloaded",bytes:result.bytes.length,sha256:result.sha256,finalUrl:result.finalUrl,contentType:result.contentType};
    }catch(downloadError){dictionary={path:basename(dictionaryFile),status:"failed",error:downloadError.message};}
  }
  const annualFiles=await mapLimit(years,Math.max(1,Math.min(3,concurrency)),year=>downloadOne({year,dir,fetchImpl,force}));
  const manifest={
    source:"Servicio de Información Agroalimentaria y Pesquera (SIAP), DGSIAP",
    dataset:"Cierre de la producción pecuaria — nivel municipal",
    range:{fromYear,toYear},officialLandingPage:"https://nube.agricultura.gob.mx/datosAbiertos/Pecuario.php",
    dictionaryUrl:siapLivestockDictionaryUrl(),retrievedAt:now.toISOString(),dictionary,annualFiles
  };
  const manifestPath=join(dir,"manifest.json");
  await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n","utf8");
  const failedYears=annualFiles.filter(item=>item.status==="failed").map(item=>item.year);
  const successfulYears=annualFiles.filter(item=>item.status!=="failed").map(item=>item.year);
  return {outDir:dir,manifestPath,dictionaryStatus:dictionary.status,yearsRequested:years.length,yearsAvailable:successfulYears.length,
    successfulYears,failedYears,status:failedYears.length||dictionary.status==="failed"?"partial":"complete",manifest};
}
async function runCli(){
  const args={},argv=process.argv.slice(2);
  for(let i=0;i<argv.length;i++){if(!argv[i].startsWith("--"))continue;const key=argv[i].slice(2);const value=argv[i+1]&&!argv[i+1].startsWith("--")?argv[++i]:true;args[key]=value;}
  const numeric=(value,fallback)=>value===undefined?fallback:Number(value);
  const result=await downloadSiapLivestockHistory({
    fromYear:numeric(args.from,2006),toYear:numeric(args.to,2025),outDir:args["out-dir"]||"data/official/siap-pecuario-2006-2025",
    force:args.force===true,concurrency:args.concurrency===undefined?2:Math.max(1,Math.min(3,Number(args.concurrency)))
  });
  process.stdout.write(JSON.stringify(result,null,2)+"\n");
  if(result.status!=="complete")process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  runCli().catch(error=>{process.stderr.write("SIAP livestock download failed: "+error.message+"\n");process.exitCode=1;});
}
