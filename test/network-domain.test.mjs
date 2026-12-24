import test from "node:test";
import assert from "node:assert/strict";
import {normalizeEntityInput,normalizeResourceInput,validateImportBatch} from "../src/agri/network-domain.mjs";
const id="a1b2c3d4-e5f6-4789-8123-123456789abc";

test("new network profiles default to private and contact-request-only",()=>{
 const x=normalizeEntityInput({displayName:"Productores El Encino",municipality:"Amealco de Bonfil"});
 assert.equal(x.visibility,"private");assert.equal(x.contactVisibility,"request_only");assert.equal(x.state,"Querétaro");
});
test("entity validates actor type, email, source URL and linked IDs",()=>{
 assert.throws(()=>normalizeEntityInput({displayName:"Rancho Uno",municipality:"Colón",entityType:"restaurant"}),/Tipo/);
 assert.throws(()=>normalizeEntityInput({displayName:"Rancho Uno",municipality:"Colón",email:"bad"}),/Correo/);
 assert.throws(()=>normalizeEntityInput({displayName:"Rancho Uno",municipality:"Colón",sourceUrl:"http://example.org"}),/HTTPS/);
 assert.throws(()=>normalizeEntityInput({displayName:"Rancho Uno",municipality:"Colón",producerId:"bad"}),/Productor/);
});
test("entity normalizes sectors and commodities",()=>{
 const x=normalizeEntityInput({displayName:"Cooperativa",municipality:"Colón",sectorFocus:"granos, hortalizas",commodities:["maíz","frijol"]});
 assert.deepEqual(x.sectorFocus,["granos","hortalizas"]);assert.deepEqual(x.commodities,["maíz","frijol"]);
});
test("network resource requires an entity UUID, valid category and title",()=>{
 const x=normalizeResourceInput({entityId:id,title:"Transporte de cosecha",category:"transport",shareScope:"network",serviceArea:"Querétaro, El Marqués"},"capability");
 assert.equal(x.entityId,id);assert.deepEqual(x.serviceArea,["Querétaro","El Marqués"]);
 assert.throws(()=>normalizeResourceInput({entityId:"bad",title:"Semilla",category:"inputs"},"need"),/entidad/);
 assert.throws(()=>normalizeResourceInput({entityId:id,title:"Semilla",category:"unknown"},"need"),/Categoría/);
});
test("needs must be positive and capability capacity cannot be negative",()=>{
 assert.throws(()=>normalizeResourceInput({entityId:id,title:"Semilla",category:"inputs",quantity:0},"need"),/mayor que cero/);
 assert.equal(normalizeResourceInput({entityId:id,title:"Maquinaria",category:"machinery",capacityQuantity:0},"capability").capacityQuantity,0);
 assert.throws(()=>normalizeResourceInput({entityId:id,title:"Maquinaria",category:"machinery",capacityQuantity:-1},"capability"),/negativa/);
});
test("batch import cannot be empty or exceed 200 records",()=>{
 assert.throws(()=>validateImportBatch([]),/no contiene/);
 assert.throws(()=>validateImportBatch(Array.from({length:201},()=>({}))),/200/);
 assert.equal(validateImportBatch([{}]).length,1);
});
