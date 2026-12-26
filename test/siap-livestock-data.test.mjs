import test from "node:test";
import assert from "node:assert/strict";
import {
  siapLivestockAnnualCsvUrl,
  siapLivestockDictionaryUrl,
  validateSiapLivestockCsvBytes,
  validateSiapLivestockXlsxBytes
} from "../scripts/download-siap-livestock-history.mjs";

test("SIAP livestock annual URL stays within the published municipal history",()=>{
  const url=new URL(siapLivestockAnnualCsvUrl(2025));
  assert.equal(url.searchParams.get("ANIO"),"2025");
  assert.equal(url.searchParams.get("view"),"E370DEBE-390827E8-72838350-94616860");
  assert.throws(()=>siapLivestockAnnualCsvUrl(2005),/2006/);
  assert.throws(()=>siapLivestockAnnualCsvUrl(2026),/2025/);
});

test("SIAP livestock dictionary URL is explicit and versionable",()=>{
  const url=new URL(siapLivestockDictionaryUrl());
  assert.equal(url.searchParams.get("view"),"97745C73-E8752154-CEC8E8CA-E1794BAA");
});

test("SIAP livestock CSV rejects HTML and accepts delimited tabular rows",()=>{
  assert.throws(()=>validateSiapLivestockCsvBytes(Buffer.from("<html>"+ "x".repeat(600)),"text/html"),/HTML/);
  const csv=Buffer.from("Estado,Municipio,Año,Producto,Volumen\nQuerétaro,Querétaro,2025,Bovino,10\n"+"x".repeat(600));
  const result=validateSiapLivestockCsvBytes(csv,"text/csv");
  assert.ok(result.headers.includes("Producto"));
});

test("SIAP livestock XLSX must be a ZIP-based workbook",()=>{
  assert.throws(()=>validateSiapLivestockXlsxBytes(Buffer.from("not xlsx")),/XLSX/);
  const bytes=Buffer.concat([Buffer.from([0x50,0x4b,0x03,0x04]),Buffer.alloc(1200)]);
  assert.equal(validateSiapLivestockXlsxBytes(bytes).format,"xlsx");
});
