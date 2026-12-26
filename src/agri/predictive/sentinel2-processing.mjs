const finite = value => Number.isFinite(Number(value));

export const SENTINEL2_PROCESSING_VERSION = "nodaltra-sentinel2-l2a-index-v1.0.0";
export const SENTINEL2_CLEAR_SCL_CLASSES = Object.freeze([4,5]);
export const SENTINEL2_REFLECTANCE_QUANTIFICATION = 10000;
export const SENTINEL2_OFFSET_BASELINE = "04.00";
export const SENTINEL2_BOA_OFFSET_DN = -1000;

export function parseSentinel2Baseline(value) {
  const match=String(value??"").trim().match(/^(\d{1,2})\.(\d{1,2})$/);
  if(!match)return null;
  return {major:Number(match[1]),minor:Number(match[2]),text:match[1].padStart(2,"0")+"."+match[2].padStart(2,"0")};
}
export function sentinel2ReflectanceOffsetDn(baseline) {
  const parsed=typeof baseline==="string"?parseSentinel2Baseline(baseline):baseline;
  if(!parsed)return null;
  return parsed.major>=4?SENTINEL2_BOA_OFFSET_DN:0;
}
export function sentinel2DnToReflectance(dn,baseline) {
  const offset=sentinel2ReflectanceOffsetDn(baseline);
  if(offset===null||!finite(dn)||Number(dn)===0)return null;
  const reflectance=(Number(dn)+offset)/SENTINEL2_REFLECTANCE_QUANTIFICATION;
  return Number.isFinite(reflectance)?reflectance:null;
}
export function isSentinel2ClearScl(value) {
  return SENTINEL2_CLEAR_SCL_CLASSES.includes(Number(value));
}
function ratio(numerator,denominator) {
  if(!Number.isFinite(numerator)||!Number.isFinite(denominator)||Math.abs(denominator)<1e-8)return null;
  const value=numerator/denominator;
  return Number.isFinite(value)?value:null;
}
export function calculateSentinel2Indices({blue,green,red,nir,redEdge,narrowNir}) {
  const ndvi=ratio(nir-red,nir+red);
  const evi=ratio(2.5*(nir-red),nir+6*red-7.5*blue+1);
  const ndwi=ratio(green-nir,green+nir);
  const ndre=ratio(narrowNir-redEdge,narrowNir+redEdge);
  return {ndvi,evi,ndwi,ndre};
}
export function pointInRing(point,ring) {
  const [x,y]=point;
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    const dx=xj-xi,dy=yj-yi;
    const cross=(x-xi)*dy-(y-yi)*dx;
    if(Math.abs(cross)<1e-8&&x>=Math.min(xi,xj)-1e-8&&x<=Math.max(xi,xj)+1e-8&&
      y>=Math.min(yi,yj)-1e-8&&y<=Math.max(yi,yj)+1e-8)return true;
    const intersects=((yi>y)!==(yj>y))&&(x<(dx*(y-yi))/(dy||1e-30)+xi);
    if(intersects)inside=!inside;
  }
  return inside;
}
export function pointInGeoJsonGeometry(point,geometry) {
  if(!geometry||!["Polygon","MultiPolygon"].includes(geometry.type))return false;
  const polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
  return polygons.some(polygon=>{
    if(!Array.isArray(polygon)||!polygon.length||!pointInRing(point,polygon[0]))return false;
    for(let i=1;i<polygon.length;i++)if(pointInRing(point,polygon[i]))return false;
    return true;
  });
}
export function affineInverse(transform,x,y) {
  if(!Array.isArray(transform)||transform.length!==6||!transform.every(finite))throw new Error("GeoTIFF affine transform must contain six finite values.");
  const [a,b,c,d,e,f]=transform;
  const determinant=a*e-b*d;
  if(Math.abs(determinant)<1e-12)throw new Error("GeoTIFF affine transform is not invertible.");
  const dx=x-c,dy=y-f;
  return [(e*dx-b*dy)/determinant,(-d*dx+a*dy)/determinant];
}
export function affinePixelCenter(transform,column,row) {
  const [a,b,c,d,e,f]=transform;
  const col=column+0.5,r=row+0.5;
  return [a*col+b*r+c,d*col+e*r+f];
}
export function calculateGeoTiffWindow({geometryProjected,transform,shape,maxPixels=1000000}) {
  if(!Array.isArray(shape)||shape.length!==2||!shape.every(value=>Number.isInteger(value)&&value>0))throw new Error("STAC proj:shape must be [height,width].");
  const positions=[];
  const visit=coordinates=>{
    if(!Array.isArray(coordinates))return;
    if(coordinates.length>=2&&finite(coordinates[0])&&finite(coordinates[1])){
      positions.push(affineInverse(transform,Number(coordinates[0]),Number(coordinates[1])));
      return;
    }
    for(const child of coordinates)visit(child);
  };
  visit(geometryProjected.coordinates);
  if(!positions.length)throw new Error("Projected parcel geometry has no coordinates.");
  const minColumn=Math.min(...positions.map(item=>item[0]));
  const maxColumn=Math.max(...positions.map(item=>item[0]));
  const minRow=Math.min(...positions.map(item=>item[1]));
  const maxRow=Math.max(...positions.map(item=>item[1]));
  const left=Math.max(0,Math.floor(minColumn)-1);
  const top=Math.max(0,Math.floor(minRow)-1);
  const right=Math.min(shape[1],Math.ceil(maxColumn)+1);
  const bottom=Math.min(shape[0],Math.ceil(maxRow)+1);
  if(right<=left||bottom<=top)return null;
  const pixels=(right-left)*(bottom-top);
  if(pixels>maxPixels)throw new Error("Parcel raster window exceeds "+maxPixels+" pixels; use a smaller validated boundary or a coarser processing grid.");
  return {window:[left,top,right,bottom],width:right-left,height:bottom-top,pixels};
}
export function median(values) {
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
}
export function summarizeSentinel2Rasters({bands,projectedGeometry,baseline,maxPixels=1000000}) {
  const required=["B02","B03","B04","B05","B08","B8A","SCL"];
  for(const key of required)if(!bands[key])throw new Error("Missing Sentinel-2 raster band "+key+".");
  const base=bands.B04,window=base.window,transform=base.transform;
  const totalIndices={ndvi:[],evi:[],ndwi:[],ndre:[]};
  let polygonPixels=0,clearPixels=0;
  for(let row=0;row<base.height;row++){
    for(let column=0;column<base.width;column++){
      const world=affinePixelCenter(transform,window[0]+column,window[1]+row);
      if(!pointInGeoJsonGeometry(world,projectedGeometry))continue;
      polygonPixels++;
      const valueAt=(band)=>{
        const [col,rowIndex]=affineInverse(band.transform,world[0],world[1]);
        const sampleCol=Math.floor(col)-band.window[0],sampleRow=Math.floor(rowIndex)-band.window[1];
        if(sampleCol<0||sampleRow<0||sampleCol>=band.width||sampleRow>=band.height)return null;
        return Number(band.data[sampleRow*band.width+sampleCol]);
      };
      const scl=valueAt(bands.SCL);
      if(scl===null||!isSentinel2ClearScl(scl))continue;
      const dn={
        blue:valueAt(bands.B02),green:valueAt(bands.B03),red:valueAt(bands.B04),
        nir:valueAt(bands.B08),redEdge:valueAt(bands.B05),narrowNir:valueAt(bands.B8A)
      };
      if(Object.values(dn).some(value=>value===null||!Number.isFinite(value)||value===0))continue;
      const reflectance=Object.fromEntries(Object.entries(dn).map(([key,value])=>[key,sentinel2DnToReflectance(value,baseline)]));
      if(Object.values(reflectance).some(value=>value===null))continue;
      clearPixels++;
      const indices=calculateSentinel2Indices(reflectance);
      for(const [key,value] of Object.entries(indices))if(Number.isFinite(value))totalIndices[key].push(value);
      if(clearPixels>maxPixels)throw new Error("Valid parcel pixels exceed the configured processing limit.");
    }
  }
  if(polygonPixels===0)return {
    polygonPixels:0,clearPixels:0,validPixelPct:0,ndviMean:null,ndviMedian:null,eviMean:null,ndreMean:null,ndwiMean:null
  };
  const mean=values=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
  return {
    polygonPixels,clearPixels,validPixelPct:clearPixels/polygonPixels*100,
    ndviMean:mean(totalIndices.ndvi),ndviMedian:median(totalIndices.ndvi),
    eviMean:mean(totalIndices.evi),ndreMean:mean(totalIndices.ndre),ndwiMean:mean(totalIndices.ndwi),
    indexPixelCounts:Object.fromEntries(Object.entries(totalIndices).map(([key,value])=>[key,value.length]))
  };
}
