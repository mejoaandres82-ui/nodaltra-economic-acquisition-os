import test from "node:test";
import assert from "node:assert/strict";
import {
  itemBaseline,
  projectCoordinate,
  projectGeometry,
  signedAssetHref
} from "../scripts/ingest-sentinel2-field-evidence.mjs";

const geometry={
  type:"Polygon",
  coordinates:[[[-100.4,20.7],[-100.39,20.7],[-100.39,20.71],[-100.4,20.71],[-100.4,20.7]]]
};

test("Sentinel-2 ingestion module can be imported without network calls or writes",()=>{
  assert.equal(typeof itemBaseline,"function");
  assert.equal(typeof projectCoordinate,"function");
  assert.equal(typeof projectGeometry,"function");
  assert.equal(typeof signedAssetHref,"function");
});

test("Sentinel-2 STAC baseline is parsed only from an explicit processing baseline",()=>{
  assert.deepEqual(itemBaseline({properties:{"s2:processing_baseline":"05.11"}}),{major:5,minor:11,text:"05.11"});
  assert.deepEqual(itemBaseline({properties:{"processing:version":"03.09"}}),{major:3,minor:9,text:"03.09"});
  assert.equal(itemBaseline({properties:{}}),null);
});

test("Querétaro WGS84 field geometry projects to UTM zone 14N and rejects out-of-zone inputs",()=>{
  const projected=projectGeometry(geometry);
  assert.equal(projected.type,"Polygon");
  assert.ok(projected.coordinates[0][0][0]>100000);
  assert.ok(projected.coordinates[0][0][0]<900000);
  assert.ok(projected.coordinates[0][0][1]>0);
  assert.throws(()=>projectCoordinate([-110,20]),/UTM zone 14N/);
});

test("Microsoft Planetary Computer SAS is appended only to approved Azure Blob asset URLs",()=>{
  const signed=signedAssetHref("https://sentinel2l2a01.blob.core.windows.net/path/scene.tif","?sv=2026&sig=example");
  assert.match(signed,/sv=2026/);
  assert.match(signed,/sig=example/);
  assert.throws(()=>signedAssetHref("https://example.org/scene.tif","token"),/Azure Blob asset/);
});
