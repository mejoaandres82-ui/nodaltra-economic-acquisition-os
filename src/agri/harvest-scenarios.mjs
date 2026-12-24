import { evaluateHarvest } from "../../public/harvest-scenario.mjs";

const INPUT_KEYS=["areaHa","yieldKgHa","lossPct","priceKg","costPerHa","fixedCost","handlingKg"];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeScenario(input) {
  const scenarioName=String(input.scenarioName??"").trim();
  if(!scenarioName||scenarioName.length>120) throw new Error("scenarioName is required and must be 120 characters or less.");
  const values=Object.fromEntries(INPUT_KEYS.map(key=>[key,input[key]]));
  const normalized=Object.fromEntries(INPUT_KEYS.map(key=>{
    const value=Number(values[key]);
    if(values[key]===undefined||values[key]===null||String(values[key]).trim()===""||!Number.isFinite(value)) {
      throw new Error(key+" must be a finite number.");
    }
    return [key,value];
  }));
  const results=evaluateHarvest(normalized);
  const seasonId=input.seasonId?String(input.seasonId).trim():null;
  if(seasonId&&!UUID.test(seasonId)) throw new Error("Invalid field season ID.");
  return {scenarioName,seasonId,inputs:normalized,results};
}

export async function createHarvestScenario(client,input,tenantId,userId) {
  const scenario=normalizeScenario(input);
  if(scenario.seasonId){
    const season=await client.query(
      "SELECT id FROM field_seasons WHERE tenant_id=$1 AND id=$2",
      [tenantId,scenario.seasonId]
    );
    if(!season.rows[0]) throw new Error("Field season not found in this workspace.");
  }
  const {rows}=await client.query(
    "INSERT INTO harvest_scenarios(tenant_id,scenario_name,season_id,inputs,results,created_by) "+
    "VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6) RETURNING id,scenario_name,season_id,inputs,results,currency,created_at",
    [tenantId,scenario.scenarioName,scenario.seasonId,JSON.stringify(scenario.inputs),
      JSON.stringify(scenario.results),userId]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) "+
    "VALUES($1,$2,'created','harvest_scenario',$3,$4::jsonb)",
    [tenantId,userId,rows[0].id,JSON.stringify({seasonId:scenario.seasonId,model:"producer-inputs-formula-v1"})]
  );
  return {...rows[0],modelVersion:"producer-inputs-formula-v1",disclaimer:"Planning estimate from producer-entered assumptions; not a yield guarantee, official forecast or market quote."};
}

export async function listHarvestScenarios(client) {
  const {rows}=await client.query(
    "SELECT id,scenario_name,season_id,inputs,results,currency,created_at "+
    "FROM harvest_scenarios ORDER BY created_at DESC LIMIT 100"
  );
  return rows;
}
