const DAY_MS = 86400000;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const average = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
const quantile = (values, q) => {
  if (!values.length) return null;
  const sorted=[...values].sort((a,b)=>a-b);
  const position=(sorted.length-1)*q;
  const lower=Math.floor(position), upper=Math.ceil(position);
  return lower===upper?sorted[lower]:sorted[lower]+(sorted[upper]-sorted[lower])*(position-lower);
};
const validNumber = value => Number.isFinite(Number(value)) && value !== null && value !== undefined;
const toUtcDate = value => new Date(String(value)+"T00:00:00Z");
const dayOfYear = date => Math.floor((Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())-Date.UTC(date.getUTCFullYear(),0,0))/DAY_MS);

function saturationVapourPressure(tempC) {
  return 0.6108*Math.exp((17.27*tempC)/(tempC+237.3));
}

function extraterrestrialRadiation(latitudeDegrees, day) {
  const latitude=latitudeDegrees*Math.PI/180;
  const inverseDistance=1+0.033*Math.cos(2*Math.PI*day/365);
  const solarDeclination=0.409*Math.sin(2*Math.PI*day/365-1.39);
  const sunsetAngle=Math.acos(clamp(-Math.tan(latitude)*Math.tan(solarDeclination),-1,1));
  const gsc=0.0820;
  return (24*60/Math.PI)*gsc*inverseDistance*(
    sunsetAngle*Math.sin(latitude)*Math.sin(solarDeclination)+
    Math.cos(latitude)*Math.cos(solarDeclination)*Math.sin(sunsetAngle)
  );
}

/**
 * FAO-56 Penman-Monteith reference ET0.
 * NASA POWER daily radiation is MJ m-2 day-1; wind speed is m s-1.
 * This is a regional atmospheric-demand estimate, not a field soil-water balance.
 */
export function calculateFao56Et0(day, latitude, elevationM) {
  const tmax=Number(day.temperatureMaxC), tmin=Number(day.temperatureMinC);
  const tmean=validNumber(day.temperatureMeanC)?Number(day.temperatureMeanC):(tmax+tmin)/2;
  const rh=Number(day.relativeHumidityPct), wind=Number(day.windSpeed2mMs);
  const rs=Number(day.solarRadiationMjm2);
  if (![tmax,tmin,tmean,rh,wind,rs,latitude,elevationM].every(Number.isFinite)) return null;
  if (tmax<tmin || rh<0 || rh>100 || wind<0 || rs<0) return null;

  const pressure=101.3*Math.pow((293-0.0065*elevationM)/293,5.26);
  const psychrometric=0.000665*pressure;
  const es=(saturationVapourPressure(tmax)+saturationVapourPressure(tmin))/2;
  const ea=es*rh/100;
  const delta=4098*saturationVapourPressure(tmean)/Math.pow(tmean+237.3,2);
  const ra=extraterrestrialRadiation(latitude,dayOfYear(toUtcDate(day.date)));
  const rso=(0.75+2e-5*elevationM)*ra;
  const rns=0.77*rs;
  const cloudFactor=rso>0?clamp(1.35*rs/rso-0.35,0.05,1):0.05;
  const sigma=4.903e-9;
  const tmaxK=tmax+273.16, tminK=tmin+273.16;
  const rnl=sigma*((Math.pow(tmaxK,4)+Math.pow(tminK,4))/2)*
    (0.34-0.14*Math.sqrt(Math.max(ea,0)))*cloudFactor;
  const rn=rns-rnl;
  const numerator=0.408*delta*rn+psychrometric*(900/(tmean+273))*wind*(es-ea);
  const denominator=delta+psychrometric*(1+0.34*wind);
  const result=numerator/denominator;
  return Number.isFinite(result)?Math.max(0,result):null;
}

function deriveDaily(record, location) {
  const date=toUtcDate(record.date);
  if (Number.isNaN(date.getTime())) return null;
  const rain=validNumber(record.precipitationMm)?Number(record.precipitationMm):null;
  const tmax=validNumber(record.temperatureMaxC)?Number(record.temperatureMaxC):null;
  const tmin=validNumber(record.temperatureMinC)?Number(record.temperatureMinC):null;
  const tmean=validNumber(record.temperatureMeanC)?Number(record.temperatureMeanC):
    tmax!==null&&tmin!==null?(tmax+tmin)/2:null;
  const eto=calculateFao56Et0(record,location.latitude,location.elevationM);
  return {
    date:record.date,year:date.getUTCFullYear(),month:date.getUTCMonth()+1,
    precipitationMm:rain,temperatureMeanC:tmean,temperatureMaxC:tmax,temperatureMinC:tmin,
    et0Mm:eto,gddBase10:tmean===null?null:Math.max(0,tmean-10),
    hotDay35:tmax===null?null:tmax>=35,
    frostDay0:tmin===null?null:tmin<=0
  };
}

export function deriveRegionalClimateRows(records,location) {
  if(!Array.isArray(records))throw new Error("records must be an array.");
  if(!location||!Number.isFinite(Number(location.latitude))||!Number.isFinite(Number(location.elevationM))) {
    throw new Error("A valid climate location with latitude and elevation is required.");
  }
  return records.map(record=>deriveDaily(record,location)).filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date));
}

function summarizeWindow(rows) {
  const rain=rows.map(x=>x.precipitationMm).filter(Number.isFinite);
  const et0=rows.map(x=>x.et0Mm).filter(Number.isFinite);
  const gdd=rows.map(x=>x.gddBase10).filter(Number.isFinite);
  const maxTempDays=rows.filter(x=>Number.isFinite(x.temperatureMaxC)).length;
  const minTempDays=rows.filter(x=>Number.isFinite(x.temperatureMinC)).length;
  const hot=rows.filter(x=>x.hotDay35===true).length;
  const frost=rows.filter(x=>x.frostDay0===true).length;
  const rainCoveragePct=rows.length?rain.length/rows.length*100:0;
  const et0CoveragePct=rows.length?et0.length/rows.length*100:0;
  const gddCoveragePct=rows.length?gdd.length/rows.length*100:0;
  const maxTempCoveragePct=rows.length?maxTempDays/rows.length*100:0;
  const minTempCoveragePct=rows.length?minTempDays/rows.length*100:0;
  const precipitationMm=rainCoveragePct>=80?rain.reduce((a,b)=>a+b,0):null;
  const referenceEt0Mm=et0CoveragePct>=80?et0.reduce((a,b)=>a+b,0):null;
  return {
    days:rows.length,
    rainCoveragePct:Number(rainCoveragePct.toFixed(1)),
    et0CoveragePct:Number(et0CoveragePct.toFixed(1)),
    gddCoveragePct:Number(gddCoveragePct.toFixed(1)),
    precipitationMm:precipitationMm===null?null:Number(precipitationMm.toFixed(1)),
    referenceEt0Mm:referenceEt0Mm===null?null:Number(referenceEt0Mm.toFixed(1)),
    atmosphericWaterRatio:referenceEt0Mm!==null&&referenceEt0Mm>0&&precipitationMm!==null
      ?Number((precipitationMm/referenceEt0Mm).toFixed(3)):null,
    referenceDemandGapMm:referenceEt0Mm!==null&&precipitationMm!==null
      ?Number(Math.max(0,referenceEt0Mm-precipitationMm).toFixed(1)):null,
    growingDegreeDaysBase10:gddCoveragePct>=80?Math.round(gdd.reduce((a,b)=>a+b,0)):null,
    daysAtOrAbove35C:maxTempCoveragePct>=80?hot:null,
    daysAtOrBelow0C:minTempCoveragePct>=80?frost:null
  };
}

function monthlyClimatology(rows) {
  const annualMonth=new Map();
  for (const row of rows) {
    const key=row.year+"-"+row.month;
    const item=annualMonth.get(key)||{year:row.year,month:row.month,days:0,rain:[],et0:[],tmean:[]};
    item.days+=1;
    if (Number.isFinite(row.precipitationMm)) item.rain.push(row.precipitationMm);
    if (Number.isFinite(row.et0Mm)) item.et0.push(row.et0Mm);
    if (Number.isFinite(row.temperatureMeanC)) item.tmean.push(row.temperatureMeanC);
    annualMonth.set(key,item);
  }
  const byMonth=Array.from({length:12},(_,i)=>({month:i+1,rain:[],et0:[],tmean:[],years:0}));
  for (const item of annualMonth.values()) {
    const target=byMonth[item.month-1];
    const expectedDays=new Date(Date.UTC(item.year,item.month,0)).getUTCDate();
    const minimumCoverage=Math.ceil(expectedDays*0.8);
    const rainComplete=item.days>=minimumCoverage&&item.rain.length>=minimumCoverage;
    const et0Complete=item.days>=minimumCoverage&&item.et0.length>=minimumCoverage;
    if (rainComplete) target.rain.push(item.rain.reduce((a,b)=>a+b,0));
    if (et0Complete) target.et0.push(item.et0.reduce((a,b)=>a+b,0));
    if (item.tmean.length>=minimumCoverage) target.tmean.push(average(item.tmean));
    if (rainComplete&&et0Complete) target.years+=1;
  }
  return byMonth.map(item=>({
    month:item.month,
    meanRainMm:item.rain.length?Number(average(item.rain).toFixed(1)):null,
    meanEt0Mm:item.et0.length?Number(average(item.et0).toFixed(1)):null,
    meanTemperatureC:item.tmean.length?Number(average(item.tmean).toFixed(1)):null,
    years:item.years
  }));
}

function threeMonthWaterBalanceAnomaly(rows) {
  const monthly=new Map();
  for(const row of rows){
    const key=row.year+"-"+String(row.month).padStart(2,"0");
    const item=monthly.get(key)||{year:row.year,month:row.month,precipitation:[],et0:[],days:0};
    if(Number.isFinite(row.precipitationMm))item.precipitation.push(row.precipitationMm);
    if(Number.isFinite(row.et0Mm))item.et0.push(row.et0Mm);
    item.days+=1;
    monthly.set(key,item);
  }
  const values=[...monthly.values()].sort((a,b)=>a.year-b.year||a.month-b.month)
    .map(item=>({
      year:item.year,month:item.month,
      balance:(()=>{
        const expectedDays=new Date(Date.UTC(item.year,item.month,0)).getUTCDate();
        const minimumCoverage=Math.ceil(expectedDays*0.8);
        return item.days>=minimumCoverage&&item.precipitation.length>=minimumCoverage&&item.et0.length>=minimumCoverage
          ?item.precipitation.reduce((x,y)=>x+y,0)-item.et0.reduce((x,y)=>x+y,0):null;
      })()
    }));
  const windows=[];
  for(let i=2;i<values.length;i++){
    const a=values[i-2],b=values[i-1],c=values[i];
    const consecutive=(b.year*12+b.month)-(a.year*12+a.month)===1&&
      (c.year*12+c.month)-(b.year*12+b.month)===1;
    if(consecutive&&[a.balance,b.balance,c.balance].every(Number.isFinite)){
      windows.push({year:c.year,endMonth:c.month,waterBalanceMm:a.balance+b.balance+c.balance});
    }
  }
  const latest=windows.at(-1);
  if(!latest)return {status:"insufficient_data",zScore:null,sampleYears:0,latestWindow:null};
  const sameSeason=windows.filter(x=>x.endMonth===latest.endMonth);
  if(sameSeason.length<8)return {
    status:"insufficient_data",zScore:null,sampleYears:sameSeason.length,
    latestWindow:{year:latest.year,endMonth:latest.endMonth,waterBalanceMm:Number(latest.waterBalanceMm.toFixed(1))}
  };
  const mean=average(sameSeason.map(x=>x.waterBalanceMm));
  const variance=average(sameSeason.map(x=>Math.pow(x.waterBalanceMm-mean,2)));
  const standardDeviation=Math.sqrt(variance||0);
  if(standardDeviation<1e-6)return {
    status:"low_variability",zScore:0,sampleYears:sameSeason.length,
    latestWindow:{year:latest.year,endMonth:latest.endMonth,waterBalanceMm:Number(latest.waterBalanceMm.toFixed(1))},
    baselineMeanMm:Number(mean.toFixed(1)),baselineStandardDeviationMm:0
  };
  const z=(latest.waterBalanceMm-mean)/standardDeviation;
  const attention=z<=-2?"high":z<=-1.5?"elevated":z<=-1?"watch":"normal";
  return {
    status:"exploratory",zScore:Number(z.toFixed(2)),attention,sampleYears:sameSeason.length,
    latestWindow:{year:latest.year,endMonth:latest.endMonth,waterBalanceMm:Number(latest.waterBalanceMm.toFixed(1))},
    baselineMeanMm:Number(mean.toFixed(1)),baselineStandardDeviationMm:Number(standardDeviation.toFixed(1)),
    method:"same_calendar_end_month_three_month_rainfall_minus_reference_et0_zscore",
    disclaimer:"Not SPEI, scPDSI or the official Mexican Drought Monitor. Regional screening only."
  };
}

function seasonalClimateFeatures(rows, year, cropCycle) {
  const cycle=String(cropCycle||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const winter=/autumn|winter|otono|invierno|\boi\b/.test(cycle);
  const from=winter?11:5, to=winter?4:10;
  const selected=rows.filter(row=>{
    if (winter) return (row.year===year-1&&row.month>=11)||(row.year===year&&row.month<=4);
    return row.year===year&&row.month>=from&&row.month<=to;
  });
  if(selected.length<145)return {precipitationMm:null,referenceEt0Mm:null,gddBase10:null,hotDays35:null};
  const summary=summarizeWindow(selected);
  if(summary.rainCoveragePct<80||summary.et0CoveragePct<80||summary.gddCoveragePct<80) {
    return {precipitationMm:null,referenceEt0Mm:null,gddBase10:null,hotDays35:null};
  }
  return {
    precipitationMm:summary.precipitationMm,
    referenceEt0Mm:summary.referenceEt0Mm,
    gddBase10:summary.growingDegreeDaysBase10,
    hotDays35:summary.daysAtOrAbove35C
  };
}

function normalizeYieldKgHa(value, unit) {
  const v=Number(value), u=String(unit||"").trim().toLowerCase().replaceAll(" ","").replaceAll("á","a");
  if (!Number.isFinite(v)||v<=0) return null;
  if (["kg/ha","kgha-1","kgha^-1","kghectarea"].includes(u)) return v;
  if (["t/ha","ton/ha","ton/ha-1","tha-1","t/ha-1","toneladas/ha","toneladas/hectarea"].includes(u)) return v*1000;
  return null;
}

function solveLinearSystem(matrix, vector) {
  const n=vector.length;
  const a=matrix.map((row,i)=>[...row,vector[i]]);
  for (let col=0;col<n;col++) {
    let pivot=col;
    for (let row=col+1;row<n;row++) if (Math.abs(a[row][col])>Math.abs(a[pivot][col])) pivot=row;
    if (Math.abs(a[pivot][col])<1e-10) return null;
    [a[col],a[pivot]]=[a[pivot],a[col]];
    const divisor=a[col][col];
    for (let j=col;j<=n;j++) a[col][j]/=divisor;
    for (let row=0;row<n;row++) {
      if (row===col) continue;
      const factor=a[row][col];
      for (let j=col;j<=n;j++) a[row][j]-=factor*a[col][j];
    }
  }
  return a.map(row=>row[n]);
}

function fitRidge(rows, lambda=10) {
  const featureCount=4;
  const means=Array.from({length:featureCount},(_,i)=>average(rows.map(r=>r.features[i])));
  const scales=Array.from({length:featureCount},(_,i)=>{
    const variance=average(rows.map(r=>Math.pow(r.features[i]-means[i],2)));
    return Math.sqrt(variance||0)||1;
  });
  const matrix=Array.from({length:featureCount+1},()=>Array(featureCount+1).fill(0));
  const vector=Array(featureCount+1).fill(0);
  for (const row of rows) {
    const x=[1,...row.features.map((v,i)=>(v-means[i])/scales[i])];
    for (let i=0;i<x.length;i++) {
      vector[i]+=x[i]*row.yieldKgHa;
      for (let j=0;j<x.length;j++) matrix[i][j]+=x[i]*x[j];
    }
  }
  for (let i=1;i<matrix.length;i++) matrix[i][i]+=lambda;
  const coefficients=solveLinearSystem(matrix,vector);
  return coefficients?{means,scales,coefficients}:null;
}

function predictRidge(model, features) {
  const x=[1,...features.map((value,i)=>(value-model.means[i])/model.scales[i])];
  return x.reduce((sum,value,i)=>sum+value*model.coefficients[i],0);
}

/**
 * Train only against imported, unit-normalized SIAP municipal yields.
 * Validation is chronological (last years held out), never a random row split.
 */
export function validateRegionalYieldModel(rawRows, climateRows) {
  const sourceRows=rawRows||[];
  const normalizeLabel=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
  const normalizeCycle=value=>{
    const label=normalizeLabel(value);
    if(["pv","spring_summer","primavera-verano","primavera verano","primavera-verano (pv)","primavera verano (pv)"].includes(label)||/\bpv\b/.test(label))return "spring_summer";
    if(["oi","autumn_winter","otono-invierno","otono invierno","otono-invierno (oi)","otono invierno (oi)"].includes(label)||/\boi\b/.test(label))return "autumn_winter";
    if(["perennial","perenne"].includes(label))return "perennial";
    return label;
  };
  const normalizeWater=value=>{
    const label=normalizeLabel(value);
    if(["rainfed","temporal"].includes(label))return "rainfed";
    if(["irrigated","riego","irrigado"].includes(label))return "irrigated";
    return label;
  };
  const cropCycles=[...new Set(sourceRows.map(row=>normalizeCycle(row.crop_cycle??row.cropCycle??"unspecified")))].sort();
  const waterModalities=[...new Set(sourceRows.map(row=>normalizeWater(row.water_modality??row.waterModality??"unspecified")))].sort();
  const commodityCodes=[...new Set(sourceRows.map(row=>normalizeLabel(row.commodity_code??row.commodityCode??"unspecified")))].sort();
  const varieties=[...new Set(sourceRows.map(row=>normalizeLabel(row.variety_or_species??row.varietyOrSpecies??"unspecified")))].sort();
  if(cropCycles.length!==1||cropCycles[0]==="unspecified"||waterModalities.length!==1||waterModalities[0]==="unspecified"||
     commodityCodes.length!==1||varieties.length!==1){
    return {
      status:"insufficient_data",method:"ridge_regression_climate_yield_v1",
      trainingRows:0,distinctYears:0,prediction:null,
      availableCohorts:{cropCycles,waterModalities,commodityCodes,varieties},
      reason:"Las observaciones oficiales mezclan o no identifican ciclo, modalidad hídrica, código de cultivo o variedad. Selecciona una cohorte agronómicamente comparable; no se agregan variedades o productos distintos."
    };
  }
  if(!["spring_summer","autumn_winter"].includes(cropCycles[0])){
    return {
      status:"insufficient_data",method:"ridge_regression_climate_yield_v1",
      trainingRows:0,distinctYears:0,prediction:null,
      availableCohorts:{cropCycles,waterModalities},
      reason:"Este modelo sólo tiene ventanas fenológicas definidas para ciclos primavera–verano y otoño–invierno. Cultivos perennes/protegidos requieren un calendario y modelo específico; no se extrapola mayo–octubre."
    };
  }
  const cohort={cropCycle:cropCycles[0],waterModality:waterModalities[0],commodityCode:commodityCodes[0],variety:varieties[0]};
  const annualGroups=new Map();
  let validSourceRows=0;
  for (const row of sourceRows) {
    const year=Number(row.reference_year??row.referenceYear);
    const yieldKgHa=normalizeYieldKgHa(row.yield_value??row.yieldValue,row.yield_unit??row.yieldUnit);
    if (!Number.isInteger(year)||yieldKgHa===null) continue;
    validSourceRows+=1;
    const group=annualGroups.get(year)||[];
    group.push({
      yieldKgHa,
      sourceCode:row.source_code??row.sourceCode??"unknown",
      datasetVersion:row.dataset_version??row.datasetVersion??null,
      sourceFileSha256:row.source_file_sha256??row.sourceFileSha256??null,
      sourceUrl:row.source_url??row.sourceUrl??null,
      commodityCode:row.commodity_code??row.commodityCode??null,
      variety:row.variety_or_species??row.varietyOrSpecies??null
    });
    annualGroups.set(year,group);
  }
  const annualObservations=[];
  const conflictingYears=[];
  for (const [year,observations] of [...annualGroups.entries()].sort((a,b)=>a[0]-b[0])) {
    const values=observations.map(x=>x.yieldKgHa);
    const minimum=Math.min(...values),maximum=Math.max(...values);
    const tolerance=Math.max(1,Math.abs((minimum+maximum)/2)*0.005);
    if(maximum-minimum>tolerance) {
      conflictingYears.push({
        year,
        yieldsKgHa:observations.map(x=>Number(x.yieldKgHa.toFixed(1))),
        sources:[...new Set(observations.map(x=>x.sourceCode))]
      });
      continue;
    }
    const sorted=[...values].sort((a,b)=>a-b);
    const middle=Math.floor(sorted.length/2);
    const consolidated=sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
    annualObservations.push({
      year,yieldKgHa:consolidated,
      sourceCodes:[...new Set(observations.map(x=>x.sourceCode))],
      sourceFileHashes:[...new Set(observations.map(x=>x.sourceFileSha256).filter(Boolean))]
    });
  }
  if(conflictingYears.length) {
    return {
      status:"insufficient_data",method:"ridge_regression_climate_yield_v1",
      sourceRows:sourceRows.length,validSourceRows,distinctYears:annualGroups.size,
      prediction:null,conflictingYears,
      cohort,
      reason:"Hay valores de rendimiento discordantes para el mismo año en las fuentes oficiales seleccionadas. El modelo se bloquea hasta reconciliar SIAP/SIACON y variedades; no promedia discrepancias entre fuentes."
    };
  }
  const usable=[];
  for (const annual of annualObservations) {
    const sourceRowsForYear=annualGroups.get(annual.year)||[];
    const seasonalCycle=sourceRowsForYear[0]?.crop_cycle??sourceRowsForYear[0]?.cropCycle;
    const features=seasonalClimateFeatures(climateRows,annual.year,seasonalCycle);
    if (![features.precipitationMm,features.referenceEt0Mm,features.gddBase10,features.hotDays35].every(Number.isFinite)) continue;
    usable.push({
      year:annual.year,yieldKgHa:annual.yieldKgHa,
      sourceCodes:annual.sourceCodes,sourceFileHashes:annual.sourceFileHashes,
      features:[features.precipitationMm,features.referenceEt0Mm,features.gddBase10,features.hotDays35]
    });
  }
  usable.sort((a,b)=>a.year-b.year);
  const years=[...new Set(usable.map(x=>x.year))];
  if (usable.length<20||years.length<12) {
    return {status:"insufficient_data",method:"ridge_regression_climate_yield_v1",sourceRows:sourceRows.length,
      validSourceRows,trainingRows:usable.length,deduplicatedRows:Math.max(0,validSourceRows-annualObservations.length),
      distinctYears:years.length,prediction:null,reason:"Se requieren al menos 20 observaciones anuales municipales válidas después de deduplicar fuentes y 12 años distintos con unidades de rendimiento verificadas."};
  }
  const validationStartYear=years[Math.max(1,Math.floor(years.length*0.8))];
  const training=usable.filter(row=>row.year<validationStartYear);
  const holdout=usable.filter(row=>row.year>=validationStartYear);
  if (holdout.length<3) return {status:"insufficient_data",method:"ridge_regression_climate_yield_v1",trainingRows:usable.length,distinctYears:years.length,prediction:null,reason:"No hay suficientes años independientes para validar fuera de muestra."};
  const model=fitRidge(training);
  if (!model) return {status:"not_promoted",method:"ridge_regression_climate_yield_v1",trainingRows:usable.length,distinctYears:years.length,prediction:null,reason:"La matriz de entrenamiento no pudo resolverse."};
  const errors=holdout.map(row=>row.yieldKgHa-predictRidge(model,row.features));
  const mae=average(errors.map(Math.abs));
  const rmse=Math.sqrt(average(errors.map(e=>e*e)));
  const baseline=quantile(training.map(x=>x.yieldKgHa),0.5);
  const baselineMae=average(holdout.map(row=>Math.abs(row.yieldKgHa-baseline)));
  const observedMean=average(holdout.map(x=>x.yieldKgHa));
  const ssTot=holdout.reduce((sum,row)=>sum+Math.pow(row.yieldKgHa-observedMean,2),0);
  const ssRes=errors.reduce((sum,e)=>sum+e*e,0);
  const r2=ssTot>0?1-ssRes/ssTot:null;
  const meanBiasPct=observedMean>0?Math.abs(average(errors))/observedMean*100:null;
  const promoted=mae<baselineMae*0.9&&r2!==null&&r2>0&&meanBiasPct!==null&&meanBiasPct<=20;
  if (!promoted) return {
    status:"not_promoted",method:"ridge_regression_climate_yield_v1",sourceRows:sourceRows.length,validSourceRows,trainingRows:training.length,
    validationRows:holdout.length,deduplicatedRows:Math.max(0,validSourceRows-annualObservations.length),
    distinctYears:years.length,validationStartYear,cohort,metrics:{maeKgHa:Number(mae.toFixed(1)),
      rmseKgHa:Number(rmse.toFixed(1)),baselineMaeKgHa:Number(baselineMae.toFixed(1)),
      r2:Number(r2?.toFixed(3)??"NaN"),meanBiasPct:Number(meanBiasPct?.toFixed(2)??"NaN")},
    prediction:null,reason:"El modelo no superó el baseline de mediana histórica con el margen de seguridad requerido; no se publica una predicción de rendimiento."
  };
  const finalModel=fitRidge(usable);
  const lastFiveYears=years.slice(-5);
  const recentSeasonRows=usable.filter(row=>lastFiveYears.includes(row.year));
  const nextFeatures=[0,1,2,3].map(index=>average(recentSeasonRows.map(row=>row.features[index])));
  const prediction=Math.max(0,predictRidge(finalModel,nextFeatures));
  const residualP80=quantile(errors.map(Math.abs),0.8)||mae;
  return {
    status:"validated_experimental",method:"ridge_regression_climate_yield_v1",
    sourceRows:sourceRows.length,validSourceRows,trainingRows:usable.length,validationRows:holdout.length,
    deduplicatedRows:Math.max(0,validSourceRows-annualObservations.length),
    distinctYears:years.length,validationStartYear,cohort,
    metrics:{maeKgHa:Number(mae.toFixed(1)),rmseKgHa:Number(rmse.toFixed(1)),
      baselineMaeKgHa:Number(baselineMae.toFixed(1)),r2:Number(r2.toFixed(3)),meanBiasPct:Number(meanBiasPct.toFixed(2))},
    prediction:{expectedYieldKgHa:Number(prediction.toFixed(1)),
      lowerYieldKgHa:Number(Math.max(0,prediction-residualP80).toFixed(1)),
      upperYieldKgHa:Number((prediction+residualP80).toFixed(1)),
      scenarioBasis:"mean_climate_features_of_last_five_complete_years",
      horizon:"municipal_climatology_scenario_not_a_weather_forecast",
      intervalMethod:"holdout_absolute_error_p80_not_a_formal_probability_interval"},
    reason:"La regresión superó el baseline en validación cronológica por años completos. La salida es un escenario municipal bajo clima histórico reciente, no un pronóstico meteorológico de la próxima temporada ni una predicción parcelaria."
  };
}

export function buildRegionalClimateProfile({records,location,now=new Date()}) {
  if (!Array.isArray(records)||records.length<365) throw new Error("At least one year of daily climate records is required.");
  const derived=deriveRegionalClimateRows(records,location);
  const validRain=derived.filter(x=>Number.isFinite(x.precipitationMm));
  const validTemp=derived.filter(x=>Number.isFinite(x.temperatureMeanC));
  const validEt0=derived.filter(x=>Number.isFinite(x.et0Mm));
  const latestDate=derived.at(-1)?.date;
  const coverage={
    totalDays:derived.length,
    precipitationDays:validRain.length,
    temperatureDays:validTemp.length,
    et0Days:validEt0.length,
    precipitationPct:Number((validRain.length/derived.length*100).toFixed(1)),
    et0Pct:Number((validEt0.length/derived.length*100).toFixed(1))
  };
  const years=[...new Set(derived.map(x=>x.year))].sort();
  const monthly=monthlyClimatology(derived);
  const maxDate=toUtcDate(latestDate);
  const recent=(days)=>derived.filter(x=>{
    const date=toUtcDate(x.date);
    return date<=maxDate&&date>=new Date(maxDate.getTime()-(days-1)*DAY_MS);
  });
  const recent30=summarizeWindow(recent(30));
  const recent90=summarizeWindow(recent(90));
  const recent365=summarizeWindow(recent(365));
  const growingMonths=monthly.filter(x=>x.month>=5&&x.month<=10);
  const wettestMonth=[...growingMonths].filter(x=>x.meanRainMm!==null).sort((a,b)=>b.meanRainMm-a.meanRainMm)[0]||null;
  const waterBalanceAnomaly=threeMonthWaterBalanceAnomaly(derived);
  const rainySeasonRain=growingMonths.reduce((sum,x)=>sum+(x.meanRainMm||0),0);
  const rainySeasonEt0=growingMonths.reduce((sum,x)=>sum+(x.meanEt0Mm||0),0);
  const dryMonthCount=growingMonths.filter(x=>x.meanRainMm!==null&&x.meanEt0Mm!==null&&x.meanRainMm<x.meanEt0Mm).length;
  const yearly=years.map(year=>{
    const rows=derived.filter(x=>x.year===year&&x.month>=5&&x.month<=10);
    return {year,...summarizeWindow(rows)};
  }).filter(item=>item.days>=145&&item.rainCoveragePct>=80&&item.et0CoveragePct>=80&&item.gddCoveragePct>=80);
  const completeSeasonYears=yearly.length;
  const annualRain=yearly.map(x=>x.precipitationMm);
  const annualGdd=yearly.map(x=>x.growingDegreeDaysBase10);
  const annualRainMedian=quantile(annualRain,0.5);
  const annualRainP20=quantile(annualRain,0.2);
  const annualRainP80=quantile(annualRain,0.8);
  const avgGdd=average(annualGdd);
  const lowRecentRain=recent90.atmosphericWaterRatio!==null&&recent90.atmosphericWaterRatio<0.65;
  const coverageSufficient=completeSeasonYears>=8&&coverage.precipitationPct>=80&&coverage.et0Pct>=80;

  const recommendations=[
    {
      id:"rainfall_window",
      title:"Ajustar el inicio de siembra al comportamiento del temporal",
      priority:"high",
      type:"season_planning",
      status:coverageSufficient?"evidence_available":"limited_evidence",
      observation:wettestMonth?"En la climatología de mayo–octubre, el mes con mayor precipitación media es "+wettestMonth.month+" ( "+wettestMonth.meanRainMm+" mm/mes ).":"No hay cobertura suficiente para identificar el periodo lluvioso.",
      action:"Usar la ventana lluviosa histórica como referencia y confirmar el establecimiento efectivo de humedad en el suelo antes de sembrar. No convertir una fecha promedio en una orden automática de siembra.",
      rationale:"La climatología local y los escenarios de aptitud del programa climático estatal justifican revisar la ventana productiva por municipio, pero la fecha efectiva depende de humedad disponible en el suelo, variedad y manejo.",
      evidence:["NASA_POWER_30Y_DAILY","QUERETARO_PEACCEQ_2021_2050"],
      confidence:coverageSufficient?"regional_climatology":"insufficient"
    },
    {
      id:"water_balance",
      title:"Vigilar el balance de lluvia frente a demanda atmosférica",
      priority:lowRecentRain?"critical":"high",
      type:"water_management",
      status:recent90.atmosphericWaterRatio===null?"limited_evidence":"evidence_available",
      observation:"En los últimos 90 días de datos disponibles, la lluvia fue "+recent90.precipitationMm+" mm frente a ET0 de referencia de "+recent90.referenceEt0Mm+" mm; relación lluvia/ET0 = "+(recent90.atmosphericWaterRatio??"no disponible")+".",
      action:"Cuando la relación sea baja, revisar humedad real en la zona radicular, disponibilidad de riego y etapa fenológica con asistencia técnica. No calcular litros de riego sólo con lluvia menos ET0: faltan escurrimiento, infiltración, capacidad de campo, profundidad radicular y Kc del cultivo.",
      rationale:"FAO-56 define ETc = Kc × ET0 y exige el coeficiente del cultivo y su etapa para traducir demanda atmosférica a requerimientos del cultivo.",
      evidence:["NASA_POWER_30Y_DAILY","FAO56_CROP_EVAPOTRANSPIRATION"],
      confidence:recent90.atmosphericWaterRatio===null?"insufficient":"regional_screening"
    },
    {
      id:"crop_scenarios",
      title:"Comparar escenarios de maíz y frijol antes de concentrar la siembra",
      priority:"high",
      type:"crop_diversification",
      status:"scenario_required",
      observation:"El Programa Estatal de Acción ante el Cambio Climático de Querétaro incluye escenarios de aptitud potencial para maíz y frijol bajo distintos escenarios climáticos; la UAQ documentó cambios espaciales en la sequía agrícola entre regiones del estado.",
      action:"Comparar ambos cultivos por parcela usando suelo, agua disponible, ciclo/variedad, costos y demanda confirmada. Tratar la diversificación como escenario a evaluar, no como sustitución automática del cultivo tradicional.",
      rationale:"La aptitud regional puede cambiar entre municipios y escenarios; un promedio estatal no define la idoneidad de una parcela.",
      evidence:["QUERETARO_PEACCEQ_2021_2050","UAQ_SC_PDSI_QUERETARO_2024"],
      confidence:"regional_evidence_field_validation_required"
    },
    {
      id:"thermal_calendar",
      title:"Ajustar variedad y ciclo a la ventana térmica local",
      priority:"medium",
      type:"phenology",
      status:coverageSufficient?"evidence_available":"limited_evidence",
      observation:"La suma media de grados-día base 10 °C durante mayo–octubre es "+(Number.isFinite(avgGdd)?Math.round(avgGdd):"no disponible")+". En ese periodo se observan "+dryMonthCount+" meses en los que la precipitación media queda por debajo de ET0.",
      action:"Registrar variedad, fecha real de siembra y madurez esperada; contrastar los grados-día acumulados y el riesgo de calor/helada con el calendario de la variedad. El umbral base 10 °C es una característica del modelo de cribado y debe validarse por cultivo/variedad.",
      rationale:"Los estudios mexicanos de predicción de maíz en el centro del país combinan índices vegetales y grados-calor para anticipar rendimiento.",
      evidence:["UNAM_CENTRO_MEXICO_MAIZE_2012","NASA_POWER_30Y_DAILY"],
      confidence:coverageSufficient?"regional_climatology":"insufficient"
    },
    {
      id:"regional_water_anomaly",
      title:"Vigilar anomalías locales del balance hídrico",
      priority:waterBalanceAnomaly.attention==="high"?"high":waterBalanceAnomaly.attention==="elevated"?"high":"medium",
      type:"drought_screening",
      status:waterBalanceAnomaly.status==="exploratory"?"evidence_available":"limited_evidence",
      observation:waterBalanceAnomaly.zScore===null
        ?"No hay ocho ventanas anuales comparables para calcular una anomalía hídrica robusta."
        :"La anomalía estandarizada de tres meses para el cierre "+waterBalanceAnomaly.latestWindow?.endMonth+" es "+waterBalanceAnomaly.zScore+" desviaciones estándar respecto a la climatología local.",
      action:"Contrastar esta señal con el Monitor de Sequía SMN/CONAGUA y observaciones de humedad en la zona radicular. Activar revisión técnica cuando dos fuentes independientes coincidan; no suspender riego ni cambiar cultivos sólo por este valor.",
      rationale:"La investigación de la UAQ muestra que los patrones de sequía agrícola difieren entre las regiones fisiográficas de Querétaro; el análisis debe ser local y no estatal agregado.",
      evidence:["UAQ_SC_PDSI_QUERETARO_2024","SMN_MONITOR_SEQUIA"],
      confidence:waterBalanceAnomaly.status==="exploratory"?"regional_screening_not_official_drought_class":"insufficient"
    },
    {
      id:"yield_satellite_calibration",
      title:"Construir rendimiento predictivo con cosecha medida y satélite",
      priority:"high",
      type:"yield_model_data",
      status:"data_collection_required",
      observation:"La predicción parcelaria requiere cosecha real conciliada con superficie, variedad, sistema productivo y temporada. Sentinel-2 permite generar series de NDVI/EVI para observar el desarrollo del cultivo; la imagen sola no sustituye la validación de campo.",
      action:"En cada cosecha registrar superficie, kg cosechados, humedad/estándar de calidad y pérdidas; asociar esa temporada con clima y serie NDVI/EVI. Mantener la predicción bloqueada hasta contar con historial suficiente y validación temporal.",
      rationale:"Un estudio de maíz en el centro de México usó NDVI, grados-día y LAI; un estudio de Sentinel-2 en Acambay encontró utilidad del NDVI pero también riesgo de sobreestimación en ciertos rangos.",
      evidence:["UNAM_CENTRO_MEXICO_MAIZE_2012","INIFAP_SENTINEL2_ACAMBAY_2025"],
      confidence:"method_evidence_local_calibration_required"
    }
  ];

  const dataQuality=[];
  if (years.length<8) dataQuality.push("Menos de ocho años con registros: ampliar historial antes de emitir conclusiones estables.");
  if (coverage.precipitationPct<80) dataQuality.push("Cobertura de precipitación inferior al 80%.");
  if (coverage.et0Pct<80) dataQuality.push("No fue posible calcular ET0 FAO-56 para al menos el 80% de los días.");
  dataQuality.push("Coordenadas municipales corresponden a la cabecera municipal, no al centroide del polígono ni a la parcela.");
  dataQuality.push("NASA POWER combina variables de distinta resolución espacial; usar este resultado como cribado regional, nunca como medición parcelaria.");

  return {
    modelVersion:"qro-climate-screen-v1",
    modelFamily:"agroclimatic_screening_fao56",
    status:coverageSufficient?"exploratory_regional":"limited_data",
    generatedAt:now.toISOString(),
    location:{...location,coordinateType:location.coordinateType||"producer_site"},
    period:{startDate:derived[0]?.date||null,endDate:latestDate,years:years.length},
    coverage,
    monthlyClimatology:monthly,
    rainySeason:{
      months:"May–October",
      meanRainMm:Number(rainySeasonRain.toFixed(1)),
      meanEt0Mm:Number(rainySeasonEt0.toFixed(1)),
      monthsRainBelowEt0:dryMonthCount,
      wettestMonth:wettestMonth?.month??null
    },
    recent30,recent90,recent365,
    waterBalanceAnomaly,
    yieldClimateContext:{
      rainySeasonRainfallP20Mm:annualRainP20===null?null:Number(annualRainP20.toFixed(1)),
      rainySeasonRainfallMedianMm:annualRainMedian===null?null:Number(annualRainMedian.toFixed(1)),
      rainySeasonRainfallP80Mm:annualRainP80===null?null:Number(annualRainP80.toFixed(1)),
      meanGrowingDegreeDaysBase10:avgGdd===null?null:Math.round(avgGdd),
      annualSeries:yearly
    },
    recommendations,
    dataQuality,
    limitations:[
      "Esta salida es una evaluación agroclimática regional basada en observaciones históricas/reanálisis; no es un pronóstico meteorológico de los próximos días.",
      "ET0 es demanda atmosférica de referencia. No equivale a ETc ni a litros de riego por hectárea.",
      "No se recomienda una variedad ni una fecha exacta sin suelo, sistema hídrico, fecha de establecimiento, fenología y validación de campo.",
      "Los rangos no son probabilidades calibradas de pérdida ni intervalos formales de predicción de rendimiento.",
      "Los umbrales de 35 °C y 0 °C se cuentan como indicadores generales de exposición térmica; no son umbrales de daño validados para una variedad o cultivo específico.",
      "ET0 usa humedad relativa media diaria NASA POWER como aproximación FAO-56 cuando no se dispone de humedad máxima/mínima; validar con estaciones locales antes de usos de riego."
    ],
    sourceRefs:[
      {code:"NASA_POWER_30Y_DAILY",publisher:"NASA POWER",url:"https://power.larc.nasa.gov/docs/services/api/temporal/daily/",use:"Meteorología diaria, radiación, humedad y viento."},
      {code:"FAO56_CROP_EVAPOTRANSPIRATION",publisher:"FAO",url:"https://www.fao.org/4/x0490e/x0490e0a.htm",use:"Definición de ET0, Kc y ETc."},
      {code:"SMN_MONITOR_SEQUIA",publisher:"SMN / CONAGUA",url:"https://smn.conagua.gob.mx/es/climatologia/monitor-de-sequia/monitor-de-sequia-en-mexico",use:"Fuente oficial para contrastar sequía; NODALTRA no reproduce la clasificación oficial."},
      {code:"QUERETARO_PEACCEQ_2021_2050",publisher:"Gobierno del Estado de Querétaro / SEDESU",url:"https://queretaro.gob.mx/web/sedesu/cambio-climatico",use:"Escenarios de aptitud potencial para maíz y frijol."},
      {code:"UAQ_SC_PDSI_QUERETARO_2024",publisher:"Universidad Autónoma de Querétaro",url:"https://ri-ng.uaq.mx/handle/123456789/11168",use:"Cambios espaciales de sequía agrícola 1961–2021."},
      {code:"UNAM_CENTRO_MEXICO_MAIZE_2012",publisher:"UNAM / Investigaciones Geográficas",url:"https://doi.org/10.14350/rig.30111",use:"NDVI, grados-día y LAI para estimación de rendimiento de maíz en el centro de México."},
      {code:"INIFAP_SENTINEL2_ACAMBAY_2025",publisher:"Revista Mexicana de Ciencias Agrícolas / INIFAP",url:"https://doi.org/10.29312/remexca.v16i3.3636",use:"Validación local/regional de NDVI Sentinel-2 contra rendimiento de maíz."}
    ]
  };
}

export function parseIsoDateForModel(value) {
  const date=toUtcDate(value);
  return Number.isNaN(date.getTime())?null:date;
}
