import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,readFile,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  downloadSiapAgriculturalHistory,siapAnnualCsvUrl,siapDictionaryUrl,
  validateSiapCsvBytes,validateSiapXlsxBytes
} from "../scripts/download-siap-agricultural-history.mjs";

const sampleRows=Array.from({length:20},(_,i)=>`2025;Querétaro;Amealco de Bonfil;Maíz grano;${3.1+i/100}`);
const sampleCsv=Buffer.from(["Anio;Estado;Municipio;Cultivo;Rendimiento",...sampleRows].join("\n")+"\n","utf8");
const sampleXlsx=Buffer.from([0x50,0x4b,0x03,0x04,...Array(2048).fill(0x00)]);
const batch=resolve("scripts/import-siap-history.mjs");

test("SIAP annual URLs are restricted to the official municipal history window",()=>{
  assert.match(siapAnnualCsvUrl(2025),/ANIO=2025/);
  assert.match(siapAnnualCsvUrl(2003),/ANIO=2003/);
  assert.match(siapDictionaryUrl(),/view=/);
  assert.throws(()=>siapAnnualCsvUrl(2002),/between 2003 and 2025/);
});
test("SIAP source validators reject HTML masquerading as CSV/XLSX",()=>{
  assert.equal(validateSiapCsvBytes(sampleCsv).headers.length,5);
  assert.throws(()=>validateSiapCsvBytes(Buffer.from("<html>login</html>".padEnd(800," "),"utf8"),"text/html"),/HTML/);
  assert.equal(validateSiapXlsxBytes(sampleXlsx).format,"xlsx");
  assert.throws(()=>validateSiapXlsxBytes(Buffer.from("not an xlsx".padEnd(2048," "))),/ZIP-based XLSX/);
});
test("SIAP downloader saves annual CSV, official dictionary and provenance hashes",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"nodaltra-siap-download-"));
  let calls=0;
  const fetchImpl=async(url)=>{
    calls++;
    const isDictionary=new URL(url).searchParams.get("view")==="5D24F995-E734D711-1EA6F8D2-9D1387D7";
    const bytes=isDictionary?sampleXlsx:sampleCsv;
    return {
      ok:true,status:200,url:String(url),
      headers:{get:name=>name==="content-type"?(isDictionary?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"text/csv"):null},
      arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
    };
  };
  try{
    const result=await downloadSiapAgriculturalHistory({
      fromYear:2025,toYear:2025,outDir:directory,fetchImpl,
      now:new Date("2026-12-23T12:00:00Z")
    });
    assert.equal(result.status,"complete");
    assert.equal(result.yearsAvailable,1);
    assert.equal(calls,2);
    const manifest=JSON.parse(await readFile(join(directory,"manifest.json"),"utf8"));
    assert.equal(manifest.annualFiles[0].sha256.length,64);
    assert.equal(manifest.dictionary.sha256.length,64);
    const saved=await readFile(join(directory,"siap-agricola-2025.csv"));
    assert.ok(saved.length>0);
    const cached=await downloadSiapAgriculturalHistory({
      fromYear:2025,toYear:2025,outDir:directory,
      fetchImpl:async()=>{throw new Error("Cached files should not be fetched again.");}
    });
    assert.equal(cached.status,"complete");
    assert.equal(cached.manifest.annualFiles[0].status,"cached");
  }finally{await rm(directory,{recursive:true,force:true});}
});
test("SIAP batch dry-run reports a missing annual file and never claims an import",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"nodaltra-siap-batch-"));
  const mappingPath=join(directory,"mapping.json");
  await writeFile(mappingPath,JSON.stringify({
    sourceCode:"SIAP_AGRICULTURA",
    datasetVersionTemplate:"SIAP cierre {year}",
    sourceUrlTemplate:"https://nube.agricultura.gob.mx/index.php?ANIO={year}&view=10AE434F-A2158368-A120BC5A-EDF4AFAA",
    productionKind:"crop",dictionaryVerified:false,
    columns:{referenceYear:"Anio",commodityName:"Cultivo"}
  }));
  try{
    const result=spawnSync(process.execPath,[batch,"--dir",directory,"--mapping",mappingPath,
      "--from","2025","--to","2025","--dry-run"],{encoding:"utf8"});
    assert.notEqual(result.status,0);
    const report=JSON.parse(result.stdout);
    assert.equal(report.databaseWrites,false);
    assert.deepEqual(report.yearsFailed,[2025]);
    assert.deepEqual(report.yearsCompleted,[]);
  }finally{await rm(directory,{recursive:true,force:true});}
});
