import test from "node:test";
import assert from "node:assert/strict";
import {benchmarkRegionalYieldModels} from "../src/agri/predictive/yield-benchmark.mjs";

function sampleRows(count=23){
  return Array.from({length:count},(_,index)=>{
    const year=2000+index;
    const rain=380+Math.sin(index*0.73)*65+(index%4)*9;
    const et0=720+Math.cos(index*0.41)*42;
    const gdd=1900+index*4+Math.sin(index*0.3)*30;
    const hot=4+(index%6);
    const yieldKgHa=2800+index*42+(rain-380)*1.9-(et0-720)*0.7+(gdd-1900)*0.22-hot*3;
    return {year,yieldKgHa,features:[rain,et0,gdd,hot]};
  });
}

test("benchmark keeps the final chronological holdout separate from candidate selection",()=>{
  const rows=sampleRows(23);
  const result=benchmarkRegionalYieldModels(rows,{
    sourceRows:23,validSourceRows:23,deduplicatedRows:0,
    cohort:{cropCycle:"spring_summer",waterModality:"rainfed",commodityCode:"MAIZ",variety:"grain"}
  });
  assert.equal(result.releaseState,"beta");
  assert.equal(result.method,"nested_expanding_window_model_benchmark_v2");
  assert.equal(result.trainingRows,18);
  assert.equal(result.validationRows,5);
  assert.deepEqual(result.benchmark.outerHoldoutYears,[2018,2019,2020,2021,2022]);
  assert.ok(result.benchmark.innerFoldCount>=4);
  assert.ok(result.benchmark.candidates.some(item=>item.model==="ridge_climate_v2"));
  assert.ok(result.benchmark.candidates.some(item=>item.model==="random_forest_climate_v1"));
  assert.ok(result.benchmark.candidates.some(item=>item.model==="knn_climate_v1"));
  assert.ok(result.status==="validated_experimental"||result.status==="not_promoted");
  if(result.status==="not_promoted")assert.equal(result.prediction,null);
  if(result.prediction){
    assert.ok(result.prediction.expectedYieldKgHa>=0);
    assert.equal(result.prediction.intervalCalibrationRows,result.benchmark.calibration.rows);
    assert.match(result.prediction.intervalMethod,/not_guaranteed|not_a_probability_interval/);
  }
});

test("changing only outer holdout outcomes cannot change pre-holdout model selection",()=>{
  const rows=sampleRows(23);
  const baseline=benchmarkRegionalYieldModels(rows);
  const changed=rows.map((row,index)=>index>=18?{...row,yieldKgHa:row.yieldKgHa+(index-17)*900}:row);
  const after=benchmarkRegionalYieldModels(changed);
  assert.equal(baseline.selectedModel,after.selectedModel);
  assert.deepEqual(
    baseline.benchmark.candidates.map(item=>({model:item.model,mae:item.maeKgHa})),
    after.benchmark.candidates.map(item=>({model:item.model,mae:item.maeKgHa}))
  );
});

test("benchmark refuses short or malformed annual histories",()=>{
  assert.equal(benchmarkRegionalYieldModels(sampleRows(15)).status,"insufficient_data");
  const malformed=sampleRows(23).map(row=>({...row,features:[row.features[0],null,row.features[2],row.features[3]]}));
  assert.equal(benchmarkRegionalYieldModels(malformed).status,"insufficient_data");
});
