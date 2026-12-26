import test from "node:test";
import assert from "node:assert/strict";
import {
  SENTINEL2_PROCESSING_VERSION,
  SENTINEL2_CLEAR_SCL_CLASSES,
  parseSentinel2Baseline,
  sentinel2ReflectanceOffsetDn,
  sentinel2DnToReflectance,
  isSentinel2ClearScl,
  calculateSentinel2Indices,
  pointInRing,
  pointInGeoJsonGeometry,
  affineInverse,
  affinePixelCenter,
  calculateGeoTiffWindow,
  summarizeSentinel2Rasters
} from "../src/agri/predictive/sentinel2-processing.mjs";

const polygon={type:"Polygon",coordinates:[[[0,0],[20,0],[20,20],[0,20],[0,0]]]};

test("Sentinel-2 baseline parser applies the operational radiometric offset only from PB 04.00",()=>{
  assert.equal(parseSentinel2Baseline("03.09").text,"03.09");
  assert.equal(sentinel2ReflectanceOffsetDn("03.09"),0);
  assert.equal(sentinel2ReflectanceOffsetDn("04.00"),-1000);
  assert.equal(sentinel2ReflectanceOffsetDn("05.10"),-1000);
  assert.equal(sentinel2ReflectanceOffsetDn("unknown"),null);
  assert.equal(sentinel2DnToReflectance(0,"05.10"),null);
  assert.equal(sentinel2DnToReflectance(10000,"03.09"),1);
  assert.equal(sentinel2DnToReflectance(10000,"05.10"),0.9);
  assert.equal(SENTINEL2_PROCESSING_VERSION,"nodaltra-sentinel2-l2a-index-v1.0.0");
});

test("Sentinel-2 SCL keeps vegetation and non-vegetated land only",()=>{
  assert.deepEqual(SENTINEL2_CLEAR_SCL_CLASSES,[4,5]);
  assert.equal(isSentinel2ClearScl(4),true);
  assert.equal(isSentinel2ClearScl(5),true);
  for(const value of [0,1,2,3,6,7,8,9,10,11])assert.equal(isSentinel2ClearScl(value),false);
});

test("spectral index formulas return stable NDVI, EVI, NDWI and NDRE",()=>{
  const indices=calculateSentinel2Indices({blue:0.1,green:0.2,red:0.2,nir:0.6,redEdge:0.3,narrowNir:0.6});
  assert.ok(Math.abs(indices.ndvi-0.5)<1e-12);
  assert.ok(Math.abs(indices.evi-(2.5*0.4/(0.6+1.2-0.75+1)))<1e-12);
  assert.ok(Math.abs(indices.ndwi+0.5)<1e-12);
  assert.ok(Math.abs(indices.ndre-(0.3/0.9))<1e-12);
});

test("point-in-ring and point-in-GeoJSON respect holes and multipolygons",()=>{
  assert.equal(pointInRing([5,5],polygon.coordinates[0]),true);
  const withHole={type:"Polygon",coordinates:[
    [[0,0],[20,0],[20,20],[0,20],[0,0]],
    [[5,5],[15,5],[15,15],[5,15],[5,5]]
  ]};
  assert.equal(pointInGeoJsonGeometry([2,2],withHole),true);
  assert.equal(pointInGeoJsonGeometry([10,10],withHole),false);
  const multi={type:"MultiPolygon",coordinates:[polygon.coordinates,[[[30,30],[40,30],[40,40],[30,40],[30,30]]]]};
  assert.equal(pointInGeoJsonGeometry([35,35],multi),true);
  assert.equal(pointInGeoJsonGeometry([25,25],multi),false);
});

test("GeoTIFF affine transforms invert and pixel centres are correctly located",()=>{
  const transform=[10,0,100,0,-10,200];
  assert.deepEqual(affinePixelCenter(transform,0,0),[105,195]);
  const pixel=affineInverse(transform,105,195);
  assert.ok(Math.abs(pixel[0]-0.5)<1e-12);
  assert.ok(Math.abs(pixel[1]-0.5)<1e-12);
});

test("GeoTIFF windows include the projected parcel and remain inside raster dimensions",()=>{
  const window=calculateGeoTiffWindow({
    geometryProjected:polygon,transform:[10,0,0,0,-10,20],shape:[2,2]
  });
  assert.deepEqual(window.window,[0,0,2,2]);
  assert.equal(window.pixels,4);
  assert.equal(calculateGeoTiffWindow({
    geometryProjected:{type:"Polygon",coordinates:[[[100,100],[110,100],[110,110],[100,110],[100,100]]]},
    transform:[10,0,0,0,-10,20],shape:[2,2]
  }),null);
  assert.throws(()=>calculateGeoTiffWindow({
    geometryProjected:polygon,transform:[10,0,0,0,-10,20],shape:[2,2],maxPixels:2
  }),/exceeds/);
});

test("parcel aggregation masks clouds, shadows, water and no-data pixels and computes area coverage",()=>{
  const make=(data,transform,window,gsd)=>({
    data:Uint16Array.from(data),transform,window,left:window[0],top:window[1],
    width:window[2]-window[0],height:window[3]-window[1],gsd
  });
  const parcel={type:"Polygon",coordinates:[[[0,0],[40,0],[40,40],[0,40],[0,0]]]};
  const bands={
    B02:make(Array(16).fill(2000),[10,0,0,0,-10,40],[0,0,4,4],10),
    B03:make(Array(16).fill(3000),[10,0,0,0,-10,40],[0,0,4,4],10),
    B04:make(Array(16).fill(3000),[10,0,0,0,-10,40],[0,0,4,4],10),
    B08:make(Array(16).fill(7000),[10,0,0,0,-10,40],[0,0,4,4],10),
    B05:make([4000,4000,4000,4000],[20,0,0,0,-20,40],[0,0,2,2],20),
    B8A:make([7000,7000,7000,7000],[20,0,0,0,-20,40],[0,0,2,2],20),
    SCL:make([4,9,3,5],[20,0,0,0,-20,40],[0,0,2,2],20)
  };
  const result=summarizeSentinel2Rasters({bands,projectedGeometry:parcel,baseline:"05.10"});
  assert.equal(result.polygonPixels,16);
  assert.equal(result.clearPixels,8);
  assert.equal(result.validPixelPct,50);
  assert.ok(Math.abs(result.ndviMean-0.5)<1e-12);
  assert.ok(Math.abs(result.ndwiMean+0.5)<1e-12);
});
