import test from "node:test";
import assert from "node:assert/strict";
import { detectDelimiter,parseDelimited,rowsToObjects,parseLocaleNumber } from "../src/agri/csv.mjs";

test("detects comma, semicolon and tab delimiters outside quotes",()=>{
  assert.equal(detectDelimiter('a,b\n"c,d",e'),",");
  assert.equal(detectDelimiter("a;b\nc;d"),";");
  assert.equal(detectDelimiter("a\tb\nc\td"),"\t");
});

test("parses quotes, escaped quotes and newlines",()=>{
  const rows=parseDelimited('name;note\r\n"Farm 1";"line 1\nline 2"\r\n"Farm ""A""";ok',";");
  assert.equal(rows.length,3);
  assert.equal(rows[1][1],"line 1\nline 2");
  assert.equal(rows[2][0],'Farm "A"');
});

test("converts SIAP locale numbers only under an explicit decimal convention",()=>{
  assert.equal(parseLocaleNumber("1.234,56",{decimalSeparator:",",thousandsSeparator:"."}),1234.56);
  assert.equal(parseLocaleNumber("1,234.56"),1234.56);
  assert.equal(parseLocaleNumber(""),null);
  assert.throws(()=>parseLocaleNumber("1,2,3"),/Invalid numeric value/);
});

test("rows become objects with source row numbers",()=>{
  const {headers,records}=rowsToObjects([["Municipio","Volumen"],["Querétaro","100"],["El Marqués","200"]]);
  assert.deepEqual(headers,["Municipio","Volumen"]);
  assert.equal(records[1].__rowNumber,3);
  assert.equal(records[1].Volumen,"200");
});
