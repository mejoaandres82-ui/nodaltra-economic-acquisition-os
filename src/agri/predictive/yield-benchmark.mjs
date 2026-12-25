const mean = values => values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
const median = values => {
  if (!values.length) return null;
  const sorted=[...values].sort((a,b)=>a-b), middle=Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
};
const quantile = (values,q) => {
  if (!values.length) return null;
  const sorted=[...values].sort((a,b)=>a-b), position=(sorted.length-1)*q;
  const lower=Math.floor(position),upper=Math.ceil(position);
  return lower===upper?sorted[lower]:sorted[lower]+(sorted[upper]-sorted[lower])*(position-lower);
};
const mae = errors => mean(errors.map(Math.abs));
const rmse = errors => Math.sqrt(mean(errors.map(error=>error*error)));
const finiteVector = values => Array.isArray(values)&&values.length>0&&values.every(Number.isFinite);

function solve(matrix,vector){
  const n=vector.length,a=matrix.map((row,index)=>[...row,vector[index]]);
  for(let column=0;column<n;column++){
    let pivot=column;
    for(let row=column+1;row<n;row++)if(Math.abs(a[row][column])>Math.abs(a[pivot][column]))pivot=row;
    if(Math.abs(a[pivot][column])<1e-10)return null;
    [a[column],a[pivot]]=[a[pivot],a[column]];
    const divisor=a[column][column];
    for(let j=column;j<=n;j++)a[column][j]/=divisor;
    for(let row=0;row<n;row++){
      if(row===column)continue;
      const factor=a[row][column];
      for(let j=column;j<=n;j++)a[row][j]-=factor*a[column][j];
    }
  }
  return a.map(row=>row[n]);
}
function fitRidge(rows,lambda=10){
  const p=rows[0]?.x.length||0;
  if(p===0||rows.length<p+3)return null;
  const means=Array.from({length:p},(_,i)=>mean(rows.map(row=>row.x[i])));
  const scales=Array.from({length:p},(_,i)=>Math.sqrt(mean(rows.map(row=>(row.x[i]-means[i])**2))||0)||1);
  const width=p+1,matrix=Array.from({length:width},()=>Array(width).fill(0)),vector=Array(width).fill(0);
  for(const row of rows){
    const x=[1,...row.x.map((value,index)=>(value-means[index])/scales[index])];
    for(let i=0;i<width;i++){
      vector[i]+=x[i]*row.y;
      for(let j=0;j<width;j++)matrix[i][j]+=x[i]*x[j];
    }
  }
  for(let i=1;i<width;i++)matrix[i][i]+=lambda;
  const coefficients=solve(matrix,vector);
  return coefficients?{means,scales,coefficients}:null;
}
function predictRidge(model,x){
  const values=[1,...x.map((value,index)=>(value-model.means[index])/model.scales[index])];
  return values.reduce((sum,value,index)=>sum+value*model.coefficients[index],0);
}
function seeded(seed){
  let state=(Number(seed)||1)>>>0;
  return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};
}
function squaredError(rows){
  if(!rows.length)return 0;
  const center=mean(rows.map(row=>row.y));
  return rows.reduce((sum,row)=>sum+(row.y-center)**2,0);
}
function buildTree(rows,{depth=0,maxDepth=2,minLeaf=3,featureCount=4,rng}={}){
  const prediction=mean(rows.map(row=>row.y));
  if(depth>=maxDepth||rows.length<minLeaf*2)return {value:prediction};
  const featureIds=Array.from({length:featureCount},(_,i)=>i);
  for(let i=featureIds.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[featureIds[i],featureIds[j]]=[featureIds[j],featureIds[i]];}
  const selected=featureIds.slice(0,Math.max(1,Math.ceil(Math.sqrt(featureCount))));
  let best=null,bestLoss=squaredError(rows);
  for(const feature of selected){
    const sorted=[...new Set(rows.map(row=>row.x[feature]))].sort((a,b)=>a-b);
    if(sorted.length<2)continue;
    const stride=Math.max(1,Math.floor((sorted.length-1)/8));
    for(let k=0;k<sorted.length-1;k+=stride){
      const threshold=(sorted[k]+sorted[k+1])/2;
      const left=rows.filter(row=>row.x[feature]<=threshold),right=rows.filter(row=>row.x[feature]>threshold);
      if(left.length<minLeaf||right.length<minLeaf)continue;
      const loss=squaredError(left)+squaredError(right);
      if(loss<bestLoss-1e-8){bestLoss=loss;best={feature,threshold,left,right};}
    }
  }
  if(!best)return {value:prediction};
  return {
    feature:best.feature,threshold:best.threshold,
    left:buildTree(best.left,{depth:depth+1,maxDepth,minLeaf,featureCount,rng}),
    right:buildTree(best.right,{depth:depth+1,maxDepth,minLeaf,featureCount,rng})
  };
}
function predictTree(node,x){
  if(Object.prototype.hasOwnProperty.call(node,"value"))return node.value;
  return x[node.feature]<=node.threshold?predictTree(node.left,x):predictTree(node.right,x);
}
function fitRandomForest(rows,seed=17){
  if(rows.length<12)return null;
  const rng=seeded(seed),trees=[];
  for(let i=0;i<64;i++){
    const sample=Array.from({length:rows.length},()=>rows[Math.floor(rng()*rows.length)]);
    trees.push(buildTree(sample,{maxDepth:2,minLeaf:3,featureCount:rows[0].x.length,rng}));
  }
  return {trees};
}
function predictRandomForest(model,x){
  return mean(model.trees.map(tree=>predictTree(tree,x)));
}
function fitKnn(rows,k=3){
  if(rows.length<5)return null;
  const p=rows[0].x.length;
  const means=Array.from({length:p},(_,i)=>mean(rows.map(row=>row.x[i])));
  const scales=Array.from({length:p},(_,i)=>Math.sqrt(mean(rows.map(row=>(row.x[i]-means[i])**2))||0)||1);
  return {rows,k,means,scales};
}
function predictKnn(model,x){
  const normalized=x.map((value,index)=>(value-model.means[index])/model.scales[index]);
  const nearest=model.rows.map(row=>({
    distance:Math.sqrt(row.x.reduce((sum,value,index)=>sum+((value-model.means[index])/model.scales[index]-normalized[index])**2,0)),
    y:row.y
  })).sort((a,b)=>a.distance-b.distance).slice(0,Math.min(model.k,model.rows.length));
  if(!nearest.length)return null;
  const zero=nearest.filter(item=>item.distance<1e-9);
  if(zero.length)return mean(zero.map(item=>item.y));
  const weights=nearest.map(item=>1/Math.max(item.distance,1e-6));
  return nearest.reduce((sum,item,index)=>sum+item.y*weights[index],0)/weights.reduce((sum,value)=>sum+value,0);
}
const lagged=(history,target)=>{
  const previous=history.at(-1);
  return previous&&target.year-previous.year===1?previous.yieldKgHa:null;
};
const modelSpecs=[
  {id:"ridge_climate_v2",label:"Ridge climático",features:"climate",kind:"ridge"},
  {id:"ridge_climate_lag_v2",label:"Ridge climático + rendimiento anterior",features:"climate_lag",kind:"ridge"},
  {id:"random_forest_climate_v1",label:"Random Forest poco profundo",features:"climate",kind:"forest"},
  {id:"knn_climate_v1",label:"K-nearest neighbours",features:"climate",kind:"knn"}
];
function trainingRowsFor(history,kind){
  return history.map((row,index)=>{
    const previous=history.slice(0,index);
    const lag=lagged(previous,row);
    return {x:kind==="climate_lag"&&lag!==null?[...row.features,lag]:row.features,y:row.yieldKgHa,year:row.year};
  }).filter(row=>finiteVector(row.x));
}
function fitCandidate(history,spec,seed){
  const rows=trainingRowsFor(history,spec.features);
  if(rows.length< (spec.features==="climate_lag"?9:12))return null;
  if(spec.kind==="ridge"){
    const model=fitRidge(rows,10);
    return model?{predict:x=>predictRidge(model,x),trainingRows:rows.length}:null;
  }
  if(spec.kind==="forest"){
    const model=fitRandomForest(rows,seed);
    return model?{predict:x=>predictRandomForest(model,x),trainingRows:rows.length}:null;
  }
  if(spec.kind==="knn"){
    const model=fitKnn(rows,3);
    return model?{predict:x=>predictKnn(model,x),trainingRows:rows.length}:null;
  }
  return null;
}
function candidateInput(spec,history,target){
  if(spec.features==="climate")return target.features;
  const previous=lagged(history,target);
  return previous===null?null:[...target.features,previous];
}
function scorePredictions(predictions){
  if(!predictions.length)return null;
  const errors=predictions.map(item=>item.actual-item.predicted);
  const observedMean=mean(predictions.map(item=>item.actual));
  const ssTot=predictions.reduce((sum,item)=>sum+(item.actual-observedMean)**2,0);
  const ssRes=errors.reduce((sum,error)=>sum+error*error,0);
  return {
    rows:predictions.length,maeKgHa:mae(errors),rmseKgHa:rmse(errors),
    r2:ssTot>0?1-ssRes/ssTot:null,
    meanBiasPct:observedMean>0?Math.abs(mean(errors))/observedMean*100:null,
    errors
  };
}
function trailingMedian(history){
  const recent=history.slice(-3).map(row=>row.yieldKgHa);
  return median(recent);
}
function insufficient(reason,extra={}){
  return {status:"insufficient_data",releaseState:"beta",method:"nested_expanding_window_model_benchmark_v2",prediction:null,reason,...extra};
}

/**
 * Selects a candidate only on pre-holdout expanding-window folds, then evaluates it
 * on a final chronological holdout. All reported prediction intervals remain beta
 * empirical residual bands; temporal non-stationarity invalidates a generic coverage claim.
 */
export function benchmarkRegionalYieldModels(rows,{sourceRows,validSourceRows,deduplicatedRows,cohort}={}){
  const usable=[...(rows||[])].filter(row=>Number.isInteger(row.year)&&Number.isFinite(row.yieldKgHa)&&finiteVector(row.features))
    .sort((a,b)=>a.year-b.year);
  const years=[...new Set(usable.map(row=>row.year))];
  if(usable.length<20||years.length<12){
    return insufficient("Se requieren al menos 20 observaciones anuales comparables y 12 años distintos con unidades verificadas.",{
      sourceRows,validSourceRows,trainingRows:usable.length,distinctYears:years.length,deduplicatedRows,cohort,
      minimumData:{annualRows:20,distinctYears:12}
    });
  }
  const holdoutSize=Math.min(5,Math.max(4,Math.round(usable.length*0.2)));
  const outerStart=usable.length-holdoutSize;
  if(outerStart<16){
    return insufficient("No hay al menos 16 años previos al bloque de evaluación final.",{
      sourceRows,validSourceRows,trainingRows:outerStart,distinctYears:years.length,deduplicatedRows,cohort
    });
  }
  const innerByModel=new Map(modelSpecs.map(spec=>[spec.id,[]]));
  for(let index=12;index<outerStart;index++){
    const history=usable.slice(0,index),target=usable[index];
    for(const spec of modelSpecs){
      const input=candidateInput(spec,history,target);
      if(!input)continue;
      const fitted=fitCandidate(history,spec,target.year);
      if(!fitted)continue;
      const predicted=fitted.predict(input);
      if(Number.isFinite(predicted)){
        innerByModel.get(spec.id).push({
          year:target.year,actual:target.yieldKgHa,predicted,
          residual:target.yieldKgHa-predicted
        });
      }
    }
  }
  const candidateScores=modelSpecs.map(spec=>{
    const folds=innerByModel.get(spec.id);
    const score=scorePredictions(folds);
    return {model:spec.id,label:spec.label,selectionRole:"candidate",...(score||{rows:0,maeKgHa:null,rmseKgHa:null,r2:null,meanBiasPct:null})};
  }).filter(item=>item.rows>=3&&Number.isFinite(item.maeKgHa));
  if(!candidateScores.length){
    return insufficient("Ninguna familia candidata logró suficientes predicciones en ventanas temporales expansivas.",{
      sourceRows,validSourceRows,trainingRows:outerStart,distinctYears:years.length,deduplicatedRows,cohort
    });
  }
  candidateScores.sort((a,b)=>a.maeKgHa-b.maeKgHa);
  const selected=candidateScores[0];
  const spec=modelSpecs.find(item=>item.id===selected.model);
  const outerPredictions=[];
  for(let index=outerStart;index<usable.length;index++){
    const history=usable.slice(0,index),target=usable[index];
    const input=candidateInput(spec,history,target);
    const fitted=input?fitCandidate(history,spec,target.year):null;
    if(!fitted)continue;
    const predicted=fitted.predict(input);
    if(Number.isFinite(predicted)){
      const baseline=trailingMedian(history);
      outerPredictions.push({
        year:target.year,actual:target.yieldKgHa,predicted,baseline,
        residual:target.yieldKgHa-predicted
      });
    }
  }
  const selectedScore=scorePredictions(outerPredictions);
  const baselineErrors=outerPredictions.map(item=>item.actual-item.baseline);
  const baselineMae=mae(baselineErrors);
  if(!selectedScore||outerPredictions.length<4){
    return insufficient("El bloque final no produjo cuatro observaciones independientes para una evaluación fuera de muestra.",{
      sourceRows,validSourceRows,trainingRows:outerStart,validationRows:outerPredictions.length,
      distinctYears:years.length,deduplicatedRows,cohort,selectedModel:spec.id,candidateScores
    });
  }
  const promoted=Number.isFinite(baselineMae)&&baselineMae>0&&selectedScore.maeKgHa<baselineMae*0.9&&
    selectedScore.r2!==null&&selectedScore.r2>0&&selectedScore.meanBiasPct!==null&&selectedScore.meanBiasPct<=20;
  const calibrationErrors=(innerByModel.get(spec.id)||[]).map(item=>Math.abs(item.residual));
  const alpha=0.2;
  const conformalRank=Math.min(calibrationErrors.length,Math.max(1,Math.ceil((calibrationErrors.length+1)*(1-alpha))));
  const intervalRadius=calibrationErrors.length>=5
    ?[...calibrationErrors].sort((a,b)=>a-b)[conformalRank-1]
    :null;
  const latestClimate=usable.slice(-5);
  const nextClimate=spec.features==="climate_lag"
    ?[0,1,2,3].map(index=>mean(latestClimate.map(row=>row.features[index]))).concat(usable.at(-1).yieldKgHa)
    :[0,1,2,3].map(index=>mean(latestClimate.map(row=>row.features[index])));
  let prediction=null;
  if(promoted){
    const finalFit=fitCandidate(usable,spec,(usable.at(-1)?.year||0)+1);
    const expected=finalFit?finalFit.predict(nextClimate):null;
    if(Number.isFinite(expected)){
      const radius=intervalRadius??selectedScore.maeKgHa;
      prediction={
        expectedYieldKgHa:Number(Math.max(0,expected).toFixed(1)),
        lowerYieldKgHa:Number(Math.max(0,expected-radius).toFixed(1)),
        upperYieldKgHa:Number((expected+radius).toFixed(1)),
        scenarioBasis:"mean_climate_features_of_last_five_complete_seasons",
        horizon:"municipal_historical_climatology_scenario_not_a_weather_forecast",
        intervalMethod:intervalRadius===null
          ?"outer_holdout_absolute_error_mae_fallback_not_a_probability_interval"
          :"inner_expanding_window_conformal_style_absolute_error_band_not_guaranteed_under_temporal_shift",
        intervalCalibrationRows:calibrationErrors.length,
        nominalMiscoverage:alpha
      };
    }
  }
  const round=value=>Number.isFinite(value)?Number(value.toFixed(2)):null;
  const candidateSummary=candidateScores.map(item=>({
    model:item.model,label:item.label,folds:item.rows,maeKgHa:round(item.maeKgHa),rmseKgHa:round(item.rmseKgHa),
    r2:round(item.r2),meanBiasPct:round(item.meanBiasPct)
  }));
  const metrics={
    maeKgHa:round(selectedScore.maeKgHa),
    rmseKgHa:round(selectedScore.rmseKgHa),
    baselineMaeKgHa:round(baselineMae),
    r2:round(selectedScore.r2),
    meanBiasPct:round(selectedScore.meanBiasPct),
    relativeMaeImprovementPct:baselineMae>0?round((1-selectedScore.maeKgHa/baselineMae)*100):null
  };
  return {
    status:promoted&&prediction?"validated_experimental":"not_promoted",
    releaseState:"beta",
    method:"nested_expanding_window_model_benchmark_v2",
    selectedModel:spec.id,
    selectedModelLabel:spec.label,
    sourceRows,validSourceRows,trainingRows:outerStart,validationRows:outerPredictions.length,
    deduplicatedRows,distinctYears:years.length,validationStartYear:outerPredictions[0]?.year??years[outerStart],
    cohort,metrics,
    benchmark:{
      selectionMethod:"expanding_window_backtesting_before_final_holdout",
      initialTrainingYears:12,
      innerFoldCount:selected.rows,
      outerHoldoutYears:outerPredictions.map(item=>item.year),
      selectedModel:spec.id,
      baseline:"rolling_three_observation_median",
      candidates:candidateSummary,
      calibration:{method:"finite_sample_conformal_rank_on_inner_temporal_residuals",rows:calibrationErrors.length,alpha,intervalRadiusKgHa:round(intervalRadius),coverageGuarantee:"none_under_temporal_distribution_shift"}
    },
    prediction,
    reason:prediction
      ?"Modelo candidato superior al baseline móvil en el bloque cronológico reservado. La salida permanece beta: es un escenario municipal bajo climatología histórica, no un pronóstico parcelario ni una recomendación de siembra."
      :"El modelo seleccionado no superó todos los gates del bloque final reservado frente al baseline móvil de tres observaciones. No se publica un rendimiento estimado.",
    guardrails:[
      "Selection and final evaluation use different chronological periods.",
      "No random train/test split is used.",
      "The output is municipal and cohort-specific.",
      "Empirical uncertainty intervals are not guaranteed under temporal or spatial distribution shift.",
      "No parcel recommendation is allowed without field observations and local agronomic review."
    ]
  };
}
