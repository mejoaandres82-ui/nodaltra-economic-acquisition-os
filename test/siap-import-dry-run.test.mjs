import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,resolve } from "node:path";
import { spawnSync } from "node:child_process";

const importer=resolve("scripts/import-siap-csv.mjs");
async function fixture(){
  const directory=await mkdtemp(join(tmpdir(),"nodaltra-siap-dry-run-"));
  const csvPath=join(directory,"siap.csv");
  const mappingPath=join(directory,"mapping.json");
  const csv=[
    "Anio;Estado;Municipio;Clave cultivo;Cultivo;Variedad;Ciclo;Modalidad;Rendimiento;Unidad",
    "2025;Querétaro;Amealco de Bonfil;001;Maíz grano;Blanco;PV;Temporal;3.2;t/ha",
    "2024;Querétaro;Amealco de Bonfil;001;Maíz grano;Blanco;PV;Temporal;3.1;t/ha"
  ].join("\n");
  const mapping={
    sourceCode:"SIAP_AGRICULTURA",
    datasetVersion:"fixture-only",
    sourceUrl:"https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php",
    productionKind:"crop",
    delimiter:"auto",
    decimalSeparator:".",
    thousandsSeparator:",",
    dictionaryVerified:false,
    columns:{
      referenceYear:"Anio",stateName:"Estado",municipalityName:"Municipio",
      commodityCode:"Clave cultivo",commodityName:"Cultivo",varietyOrSpecies:"Variedad",
      cropCycle:"Ciclo",waterModality:"Modalidad",yieldValue:"Rendimiento",yieldUnit:"Unidad"
    },
    constants:{geographyLevel:"municipality",productionKind:"crop"}
  };
  await writeFile(csvPath,csv,"utf8");
  await writeFile(mappingPath,JSON.stringify(mapping,null,2),"utf8");
  return {directory,csvPath,mappingPath};
}
test("SIAP dry-run validates headers, units and cohort coverage without database credentials or writes",async()=>{
  const f=await fixture();
  try{
    const result=spawnSync(process.execPath,[importer,"--file",f.csvPath,"--mapping",f.mappingPath,"--dry-run"],{
      encoding:"utf8",env:{...process.env,DATABASE_URL:""}
    });
    assert.equal(result.status,0,result.stderr);
    const output=JSON.parse(result.stdout);
    assert.equal(output.dryRun,true);
    assert.equal(output.databaseWrites,false);
    assert.equal(output.recordCount,2);
    assert.equal(output.validRows,2);
    assert.equal(output.queretaroMunicipalityRows,2);
    assert.equal(output.predictiveReadyRows,2);
    assert.equal(output.distinctPredictiveCohorts,1);
    assert.deepEqual(output.distinctReferenceYears,[2024,2025]);
    assert.equal(output.dictionaryVerified,false);
    assert.ok(output.warnings.some(value=>value.includes("diccionario XLSX")));
    assert.match(output.fileSha256,/^[a-f0-9]{64}$/);
  }finally{
    await rm(f.directory,{recursive:true,force:true});
  }
});
test("real SIAP agricultural import is blocked until dictionary verification is explicit",async()=>{
  const f=await fixture();
  try{
    const result=spawnSync(process.execPath,[importer,"--file",f.csvPath,"--mapping",f.mappingPath],{
      encoding:"utf8",env:{...process.env,DATABASE_URL:""}
    });
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/dictionaryVerified=true/);
  }finally{
    await rm(f.directory,{recursive:true,force:true});
  }
});
