#!/usr/bin/env node
import { mkdtemp,readFile,rm,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,resolve } from "node:path";
import { spawnSync } from "node:child_process";

const args={};
const argv=process.argv.slice(2);
for(let i=0;i<argv.length;i++){
  if(!argv[i].startsWith("--"))continue;
  const key=argv[i].slice(2);
  const value=argv[i+1]&&!argv[i+1].startsWith("--")?argv[++i]:true;
  args[key]=value;
}
const fromYear=Number(args.from??2003),toYear=Number(args.to??2025);
const directory=resolve(args.dir||"data/official/siap-agricola-2003-2025");
const mappingPath=resolve(args.mapping||"config/siap-agricola-2025.mapping.json");
const dryRun=args["dry-run"]===true;
const manifestPath=join(directory,"manifest.json");
const importer=resolve("scripts/import-siap-csv.mjs");
if(!Number.isInteger(fromYear)||!Number.isInteger(toYear)||fromYear<2003||toYear>2025||fromYear>toYear)throw new Error("History import range must be within 2003–2025.");
const originalMapping=JSON.parse(await readFile(mappingPath,"utf8"));
if(!dryRun&&originalMapping.dictionaryVerified!==true)throw new Error("Real SIAP history import is blocked until the official XLSX dictionary has been verified and dictionaryVerified=true.");
let manifest=null;
try{manifest=JSON.parse(await readFile(manifestPath,"utf8"));}catch{}
const tempDir=await mkdtemp(join(tmpdir(),"nodaltra-siap-history-"));
const results=[];
try{
  for(let year=fromYear;year<=toYear;year++){
    const csvPath=join(directory,"siap-agricola-"+year+".csv");
    const yearMapping={
      ...originalMapping,
      datasetVersion:String(originalMapping.datasetVersionTemplate||originalMapping.datasetVersion||"SIAP Cierre agrícola {year}").replaceAll("{year}",String(year)),
      sourceUrl:String(originalMapping.sourceUrlTemplate||originalMapping.sourceUrl||"").replaceAll("{year}",String(year)).replace(/([?&]ANIO=)\d{4}/,"$1"+year)
    };
    const tempMapping=join(tempDir,"mapping-"+year+".json");
    await writeFile(tempMapping,JSON.stringify(yearMapping,null,2),"utf8");
    const childArgs=[importer,"--file",csvPath,"--mapping",tempMapping];
    if(dryRun)childArgs.push("--dry-run");
    const child=spawnSync(process.execPath,childArgs,{encoding:"utf8",env:process.env,maxBuffer:10*1024*1024});
    let payload=null;
    try{payload=JSON.parse(child.stdout||"");}catch{}
    const result={year,status:child.status===0?"completed":"failed",exitCode:child.status,signal:child.signal||null,importerResult:payload,stderr:child.stderr||null};
    if(dryRun&&child.status===0&&Array.isArray(payload?.distinctReferenceYears)&&
       (payload.distinctReferenceYears.length!==1||payload.distinctReferenceYears[0]!==year)){
      result.status="failed";
      result.stderr=(result.stderr||"")+"Annual file content does not match expected reference year "+year+".";
    }
    results.push(result);
    if(result.status==="failed"&&!dryRun)break;
  }
}finally{await rm(tempDir,{recursive:true,force:true});}
const completedYears=results.filter(item=>item.status==="completed").map(item=>item.year);
const failedYears=results.filter(item=>item.status==="failed").map(item=>item.year);
const availableYears=(manifest?.annualFiles||[]).filter(item=>item.status!=="failed").map(item=>item.year).filter(year=>year>=fromYear&&year<=toYear).sort((a,b)=>a-b);
const output={
  status:failedYears.length?"partial":"complete",mode:dryRun?"dry_run":"import",
  databaseWrites:!dryRun,requestedYears:{from:fromYear,to:toYear},
  yearsCompleted:completedYears,yearsFailed:failedYears,
  yearsNotProcessed:Array.from({length:toYear-fromYear+1},(_,i)=>fromYear+i).filter(year=>!results.some(item=>item.year===year)),
  totalRecords:results.reduce((sum,item)=>sum+Number(item.importerResult?.recordCount||0),0),
  totalValidRows:results.reduce((sum,item)=>sum+Number(item.importerResult?.validRows??item.importerResult?.imported??0),0),
  totalPredictiveReadyRows:results.reduce((sum,item)=>sum+Number(item.importerResult?.predictiveReadyRows||0),0),
  availableYearsInOfficialFiles:availableYears,results
};
process.stdout.write(JSON.stringify(output,null,2)+"\n");
if(output.status!=="complete")process.exitCode=1;
