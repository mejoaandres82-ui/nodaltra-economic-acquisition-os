import {
  reconcileHarvest, validateLossIncident, validateAnimalHealthEvent,
  validateLivestockMovement, validateSettlement, buildYieldBaseline, forecastUnitYield
} from "./forecast.mjs";
import { enqueueAccountingEvent } from "./accounting-connector.mjs";

const required = (v,name) => {
  const value=String(v??"").trim();
  if (!value) throw new Error(name+" is required.");
  return value;
};

export async function createFieldSeason(client,input,tenantId,userId) {
  const area=Number(input.areaHectares);
  if (!Number.isFinite(area)||area<=0) throw new Error("areaHectares must be positive.");
  const {rows}=await client.query(
    "INSERT INTO field_seasons(tenant_id,producer_id,site_id,season_code,crop,variety,cycle,production_system,area_hectares,irrigation_method,soil_type,planted_at,expected_harvest_start,expected_harvest_end,status) "+
    "SELECT $1,p.id,s.id,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 FROM producers p JOIN production_sites s ON s.producer_id=p.id AND s.tenant_id=p.tenant_id "+
    "WHERE p.id=$2 AND s.id=$3 RETURNING *",
    [tenantId,input.producerId,input.siteId,required(input.seasonCode,"seasonCode"),required(input.crop,"crop"),
      input.variety||null,input.cycle||null,input.productionSystem||"open_field",area,input.irrigationMethod||null,
      input.soilType||null,input.plantedAt||null,input.expectedHarvestStart||null,input.expectedHarvestEnd||null,input.status||"planned"]
  );
  if (!rows[0]) throw new Error("Producer or production site does not belong to this tenant.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'created','field_season',$3)",[tenantId,userId,rows[0].id]);
  return rows[0];
}

export async function createFieldObservation(client,input,tenantId,userId) {
  const {rows}=await client.query(
    "INSERT INTO field_observations(tenant_id,season_id,observation_type,rainfall_mm,min_temperature_c,max_temperature_c,soil_moisture_pct,irrigation_volume_m3,pest_or_symptom,severity,affected_area_pct,source_class,source_url,evidence_url,notes,actor_user_id) "+
    "SELECT $1,s.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16 FROM field_seasons s WHERE s.id=$2 RETURNING *",
    [tenantId,input.seasonId,required(input.observationType,"observationType"),input.rainfallMm??null,
      input.minTemperatureC??null,input.maxTemperatureC??null,input.soilMoisturePct??null,input.irrigationVolumeM3??null,
      input.pestOrSymptom||null,input.severity??null,input.affectedAreaPct??null,input.sourceClass||"operator_report",
      input.sourceUrl||null,input.evidenceUrl||null,input.notes||null,userId]
  );
  if (!rows[0]) throw new Error("Field season not found in this tenant.");
  return rows[0];
}

export async function createInputTransaction(client,input,tenantId,userId) {
  const quantity=Number(input.quantity);
  if (!Number.isFinite(quantity)||quantity<=0) throw new Error("quantity must be positive.");
  if (input.unitCostMxn!==undefined&&input.unitCostMxn!==null&&Number(input.unitCostMxn)<0) throw new Error("unitCostMxn cannot be negative.");
  const {rows}=await client.query(
    "INSERT INTO input_transactions(tenant_id,producer_id,site_id,input_id,transaction_type,quantity,unit,unit_cost_mxn,total_cost_mxn,supplier_name,supplier_document_ref,occurred_at,season_id,production_lot_id,applied_area_hectares,dosage,reentry_interval_hours,preharvest_interval_days,notes,actor_user_id) "+
    "SELECT $1,p.id,$3,i.id,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamptz,now()),$13,$14,$15,$16,$17,$18,$19,$20 "+
    "FROM producers p JOIN input_catalog i ON i.id=$4 AND i.tenant_id=p.tenant_id WHERE p.id=$2 RETURNING *",
    [tenantId,input.producerId,input.siteId||null,input.inputId,required(input.transactionType,"transactionType"),
      quantity,required(input.unit,"unit"),input.unitCostMxn??null,input.totalCostMxn??null,input.supplierName||null,
      input.supplierDocumentRef||null,input.occurredAt||null,input.seasonId||null,input.productionLotId||null,
      input.appliedAreaHectares??null,input.dosage||null,input.reentryIntervalHours??null,
      input.preharvestIntervalDays??null,input.notes||null,userId]
  );
  if (!rows[0]) throw new Error("Producer or input record not found in this tenant.");
  if (rows[0].transaction_type==="purchase" && Number(rows[0].total_cost_mxn)>0) {
    await enqueueAccountingEvent(client,{
      sourceEventKey:"input_purchase:"+rows[0].id,sourceType:"input_transaction",sourceRecordId:rows[0].id,
      eventType:"agro.input_purchase",occurredAt:rows[0].occurred_at,
      transactionDate:rows[0].occurred_at,
      description:"Compra de insumos agrícolas o pecuarios",
      amountMxn:rows[0].total_cost_mxn,
      metadata:{sourceRecordType:"input_transaction",sourceRecordId:rows[0].id,
        producerId:rows[0].producer_id,inputId:rows[0].input_id,quantity:rows[0].quantity,
        unit:rows[0].unit,unitCostMxn:rows[0].unit_cost_mxn,supplierName:rows[0].supplier_name}
    },tenantId);
  }
  return rows[0];
}

export async function createHarvestEvent(client,input,tenantId,userId) {
  const balance=reconcileHarvest(input);
  const {rows}=await client.query(
    "SELECT id,available_quantity,unit FROM production_lots WHERE id=$1 FOR UPDATE",[input.productionLotId]
  );
  if (!rows[0]) throw new Error("Production lot not found in this tenant.");
  if (rows[0].unit!==input.unit) throw new Error("Harvest unit must match the production lot unit.");
  const {rows:created}=await client.query(
    "INSERT INTO harvest_events(tenant_id,production_lot_id,season_id,gross_quantity,saleable_quantity,rejected_quantity,lost_quantity,unit,harvest_method,crew_size,labour_cost_mxn,evidence_url,notes,actor_user_id) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [tenantId,input.productionLotId,input.seasonId||null,balance.grossQuantity,balance.saleableQuantity,
      balance.rejectedQuantity,balance.lostQuantity,input.unit,input.harvestMethod||null,input.crewSize??null,
      input.labourCostMxn??null,input.evidenceUrl||null,input.notes||null,userId]
  );
  await client.query(
    "UPDATE production_lots SET actual_quantity=actual_quantity+$1,available_quantity=available_quantity+$2,status='harvested',harvested_at=COALESCE(harvested_at,current_date),updated_at=now() WHERE id=$3",
    [balance.grossQuantity,balance.saleableQuantity,input.productionLotId]
  );
  if (input.seasonId) {
    await client.query("UPDATE field_seasons SET status='harvesting',updated_at=now() WHERE id=$1",[input.seasonId]);
    await client.query("UPDATE production_forecasts SET actual_quantity=(SELECT COALESCE(SUM(h.gross_quantity),0) FROM harvest_events h WHERE h.tenant_id=$2 AND h.season_id=$3),error_pct=CASE WHEN expected_quantity>0 THEN (((SELECT COALESCE(SUM(h.gross_quantity),0) FROM harvest_events h WHERE h.tenant_id=$2 AND h.season_id=$3)-expected_quantity)/expected_quantity)*100 ELSE NULL END WHERE tenant_id=$2 AND season_id=$3 AND id=(SELECT id FROM production_forecasts WHERE tenant_id=$2 AND season_id=$3 ORDER BY generated_at DESC LIMIT 1)",
      [balance.grossQuantity,tenantId,input.seasonId]);
  }
  await client.query("INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'harvested',$3::jsonb,$4)",
    [tenantId,input.productionLotId,JSON.stringify(balance),userId]);
  return created[0];
}

export async function recordLossIncident(client,rawInput,tenantId,userId) {
  const input=validateLossIncident(rawInput);
  const {rows:lotRows}=await client.query("SELECT * FROM production_lots WHERE id=$1 FOR UPDATE",[rawInput.productionLotId]);
  if (!lotRows[0]) throw new Error("Production lot not found in this tenant.");
  if (lotRows[0].unit!==input.unit) throw new Error("Loss unit must match the production lot unit.");
  if (input.inventoryImpact==="on_hand") {
    const available=Number(lotRows[0].available_quantity)-Number(lotRows[0].reserved_quantity);
    if (input.quantityLost>available) throw new Error("Loss exceeds unreserved on-hand inventory.");
    await client.query("UPDATE production_lots SET available_quantity=available_quantity-$1,status=CASE WHEN available_quantity-$1=0 THEN 'lost' ELSE status END,updated_at=now() WHERE id=$2",
      [input.quantityLost,rawInput.productionLotId]);
  }
  const {rows}=await client.query(
    "INSERT INTO loss_incidents(tenant_id,production_lot_id,harvest_event_id,stage,cause_category,cause_detail,quantity_lost,unit,estimated_value_lost_mxn,disposition,inventory_impact,evidence_url,corrective_action,actor_user_id) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [tenantId,rawInput.productionLotId,rawInput.harvestEventId||null,input.stage,input.causeCategory,
      input.causeDetail,input.quantityLost,input.unit,input.estimatedValueLostMxn,input.disposition,
      input.inventoryImpact,input.evidenceUrl,input.correctiveAction,userId]
  );
  await client.query("INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'loss_recorded',$3::jsonb,$4)",
    [tenantId,rawInput.productionLotId,JSON.stringify({lossIncidentId:rows[0].id,quantityLost:input.quantityLost,stage:input.stage,cause:input.causeCategory,inventoryImpact:input.inventoryImpact}),userId]);
  if (Number(input.estimatedValueLostMxn)>0) {
    await enqueueAccountingEvent(client,{
      sourceEventKey:"loss_incident:"+rows[0].id,sourceType:"loss_incident",sourceRecordId:rows[0].id,
      eventType:"agro.loss_recorded",occurredAt:rows[0].occurred_at,
      transactionDate:rows[0].occurred_at,
      description:"Merma registrada en operación productiva",
      amountMxn:input.estimatedValueLostMxn,
      metadata:{sourceRecordType:"loss_incident",sourceRecordId:rows[0].id,productionLotId:rawInput.productionLotId,
        stage:input.stage,causeCategory:input.causeCategory,quantityLost:input.quantityLost,
        unit:input.unit,disposition:input.disposition}
    },tenantId);
  }
  return rows[0];
}

export async function generateYieldForecast(client,seasonId,tenantId,userId) {
  const target=await client.query(
    "SELECT fs.*,ps.municipality,ps.state FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id WHERE fs.id=$1",
    [seasonId]
  );
  if (!target.rows[0]) return null;
  const season=target.rows[0];
  const historical=await client.query(
    "SELECT fs.id,fs.area_hectares,SUM(CASE WHEN h.unit='kg' THEN h.gross_quantity WHEN h.unit='ton' THEN h.gross_quantity*1000 ELSE NULL END) AS gross_kg "+
    "FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id "+
    "JOIN harvest_events h ON h.season_id=fs.id AND h.tenant_id=fs.tenant_id "+
    "WHERE fs.status='closed' AND lower(fs.crop)=lower($1) AND fs.production_system=$2 AND lower(ps.municipality)=lower($3) AND lower(ps.state)=lower($4) "+
    "AND fs.cycle IS NOT DISTINCT FROM $5 AND fs.irrigation_method IS NOT DISTINCT FROM $6 AND fs.soil_type IS NOT DISTINCT FROM $7 "+
    "GROUP BY fs.id,fs.area_hectares HAVING COUNT(*) FILTER (WHERE h.unit NOT IN ('kg','ton'))=0",
    [season.crop,season.production_system,season.municipality,season.state,season.cycle,season.irrigation_method,season.soil_type]
  );
  const yields=historical.rows.map(row=>Number(row.gross_kg)/Number(row.area_hectares)).filter(v=>Number.isFinite(v)&&v>0);
  const forecast=buildYieldBaseline({areaHectares:season.area_hectares,historicalYieldsKgHa:yields,
    currentCrop:season.crop,productionSystem:season.production_system,minimumCycles:5});
  const insert=await client.query(
    "INSERT INTO production_forecasts(tenant_id,season_id,forecast_type,method,model_version,expected_quantity,lower_quantity,upper_quantity,unit,data_coverage_score,calibration_status,sample_cycles,source_refs,assumptions) "+
    "VALUES($1,$2,'yield_baseline',$3,$4,$5,$6,$7,'kg',$8,$9,$10,$11::jsonb,$12::jsonb) RETURNING *",
    [tenantId,seasonId,forecast.method,forecast.modelVersion,forecast.expectedQuantityKg??null,
      forecast.lowerQuantityKg??null,forecast.upperQuantityKg??null,
      Math.min(100,Math.round(yields.length/5*100)),forecast.status==="exploratory"?"exploratory":"insufficient_data",
      yields.length,JSON.stringify([{source:"tenant_harvest_history",municipality:season.municipality,crop:season.crop}]),
      JSON.stringify({explanation:forecast.explanation||"Historical observations are not yet sufficient."})]
  );
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'generated','production_forecast',$3,$4::jsonb)",
    [tenantId,userId,insert.rows[0].id,JSON.stringify({status:forecast.status,sampleCycles:yields.length})]);
  return {...insert.rows[0],forecastStatus:forecast.status,explanation:forecast.explanation};
}

export async function listYieldHistory(client,seasonId) {
  const {rows}=await client.query(
    "SELECT fs.crop,fs.area_hectares,fs.production_system,fs.status,fs.season_code,"+
    "SUM(CASE WHEN h.unit='kg' THEN h.gross_quantity WHEN h.unit='ton' THEN h.gross_quantity*1000 ELSE NULL END) AS gross_kg "+
    "FROM field_seasons fs LEFT JOIN harvest_events h ON h.season_id=fs.id AND h.tenant_id=fs.tenant_id "+
    "WHERE fs.id=$1 GROUP BY fs.id",[seasonId]);
  return rows[0]||null;
}

export async function createAnimal(client,input,tenantId) {
  const {rows}=await client.query(
    "INSERT INTO livestock_animals(tenant_id,producer_id,production_lot_id,official_identifier,official_identifier_system,species,sex,breed,birth_date,origin_location,current_location,weight_kg,identification_evidence_url) "+
    "SELECT $1,p.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13 FROM producers p WHERE p.id=$2 RETURNING *",
    [tenantId,input.producerId,input.productionLotId||null,input.officialIdentifier||null,input.officialIdentifierSystem||null,
      required(input.species,"species"),input.sex||"unknown",input.breed||null,input.birthDate||null,input.originLocation||null,
      input.currentLocation||null,input.weightKg??null,input.identificationEvidenceUrl||null]
  );
  if (!rows[0]) throw new Error("Producer not found in this tenant.");
  return rows[0];
}

export async function createAnimalHealthEvent(client,animalId,rawInput,tenantId,userId) {
  const input=validateAnimalHealthEvent(rawInput);
  const {rows}=await client.query(
    "INSERT INTO livestock_health_events(tenant_id,animal_id,event_type,product_or_procedure,active_ingredient,dosage,batch_number,withdrawal_days,veterinarian_name,professional_license,diagnosis_reference,outcome,evidence_url,notes,actor_user_id) "+
    "SELECT $1,a.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 FROM livestock_animals a WHERE a.id=$2 RETURNING *",
    [tenantId,animalId,input.eventType,input.productOrProcedure,input.activeIngredient,input.dosage,input.batchNumber,
      input.withdrawalDays,input.veterinarianName,input.professionalLicense,input.diagnosisReference,input.outcome,input.evidenceUrl,input.notes,userId]
  );
  if (!rows[0]) throw new Error("Animal not found in this tenant.");
  return rows[0];
}

export async function createAnimalMovement(client,animalId,rawInput,tenantId,userId) {
  const input=validateLivestockMovement(rawInput);
  const {rows}=await client.query(
    "INSERT INTO livestock_movements(tenant_id,animal_id,origin,destination,movement_reason,official_system,official_movement_reference,sanitary_certificate_reference,official_status,evidence_url,notes,actor_user_id) "+
    "SELECT $1,a.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM livestock_animals a WHERE a.id=$2 RETURNING *",
    [tenantId,animalId,input.origin,input.destination,input.movementReason,input.officialSystem,input.officialMovementReference,
      input.sanitaryCertificateReference,input.officialStatus,input.evidenceUrl,input.notes,userId]
  );
  if (!rows[0]) throw new Error("Animal not found in this tenant.");
  await client.query("UPDATE livestock_animals SET current_location=$1,updated_at=now() WHERE id=$2",[input.destination,animalId]);
  return rows[0];
}

export async function createQualityInspection(client,input,tenantId,userId) {
  const {rows}=await client.query(
    "INSERT INTO quality_inspections(tenant_id,production_lot_id,inspection_stage,grade,moisture_pct,temperature_c,brix,size_spec,defects,accepted_quantity,rejected_quantity,evidence_url,inspector,notes,actor_user_id) "+
    "SELECT $1,l.id,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15 FROM production_lots l WHERE l.id=$2 RETURNING *",
    [tenantId,input.productionLotId,required(input.inspectionStage,"inspectionStage"),input.grade??null,input.moisturePct??null,
      input.temperatureC??null,input.brix??null,input.sizeSpec||null,JSON.stringify(input.defects||[]),
      input.acceptedQuantity??null,input.rejectedQuantity??null,input.evidenceUrl||null,input.inspector||null,input.notes||null,userId]
  );
  if (!rows[0]) throw new Error("Production lot not found in this tenant.");
  return rows[0];
}

export async function createRegulatoryDocument(client,input,tenantId,userId) {
  const {rows}=await client.query(
    "INSERT INTO regulatory_documents(tenant_id,entity_type,entity_id,document_type,authority_name,external_reference,issued_at,valid_until,verification_status,evidence_url,notes,reviewed_by,reviewed_at) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10,NULL,NULL) RETURNING *",
    [tenantId,required(input.entityType,"entityType"),input.entityId,required(input.documentType,"documentType"),
      input.authorityName||null,input.externalReference||null,input.issuedAt||null,input.validUntil||null,
      input.evidenceUrl||null,input.notes||null]
  );
  return rows[0];
}

export async function createCarrier(client,input,tenantId) {
  const {rows}=await client.query(
    "INSERT INTO carrier_profiles(tenant_id,legal_name,contact_name,phone,email,service_regions,vehicle_types,cold_chain_capable,insurance_reference,operating_permits,evidence_url) "+
    "VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10::jsonb,$11) RETURNING *",
    [tenantId,required(input.legalName,"legalName"),input.contactName||null,input.phone||null,input.email||null,
      JSON.stringify(input.serviceRegions||[]),JSON.stringify(input.vehicleTypes||[]),input.coldChainCapable===true,
      input.insuranceReference||null,JSON.stringify(input.operatingPermits||[]),input.evidenceUrl||null]
  );
  return rows[0];
}

export async function createFreightQuote(client,input,tenantId) {
  const {rows}=await client.query(
    "INSERT INTO freight_quotes(tenant_id,carrier_id,order_id,origin,destination,commodity,quantity,unit,quoted_price_mxn,expected_pickup_at,estimated_arrival_at,cold_chain_required,quote_valid_until,evidence_url) "+
    "SELECT $1,c.id,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14 FROM carrier_profiles c WHERE c.id=$2 AND c.verification_status='verified' RETURNING *",
    [tenantId,input.carrierId,input.orderId||null,JSON.stringify(input.origin||{}),JSON.stringify(input.destination||{}),
      required(input.commodity,"commodity"),input.quantity,required(input.unit,"unit"),input.quotedPriceMxn,
      input.expectedPickupAt||null,input.estimatedArrivalAt||null,input.coldChainRequired===true,
      input.quoteValidUntil||null,input.evidenceUrl||null]
  );
  if (!rows[0]) throw new Error("Only verified carriers can quote freight.");
  return rows[0];
}

export async function createCommercialSettlement(client,input,tenantId) {
  const settlement=validateSettlement(input);
  const {rows}=await client.query(
    "INSERT INTO commercial_settlements(tenant_id,order_id,gross_amount_mxn,deductions_mxn,logistics_amount_mxn,net_amount_mxn,payment_reference,payment_method,status,due_at,evidence_url,notes) "+
    "SELECT $1,o.id,$3,$4,$5,$6,$7,$8,'pending',$9,$10,$11 FROM orders o WHERE o.id=$2 RETURNING *",
    [tenantId,input.orderId,settlement.grossAmountMxn,settlement.deductionsMxn,settlement.logisticsAmountMxn,
      settlement.netAmountMxn,input.paymentReference||null,input.paymentMethod||null,input.dueAt||null,input.evidenceUrl||null,input.notes||null]
  );
  if (!rows[0]) throw new Error("Order not found in this tenant.");
  return rows[0];
}

export async function listOperationalRisks(client) {
  const {rows}=await client.query(
    "SELECT l.id,l.lot_code,l.commodity,l.production_kind,l.available_quantity,l.reserved_quantity,p.display_name AS producer_name,"+
    "a.risk_score,a.risk_level,a.exposed_quantity,a.assessed_at,a.recommended_actions "+
    "FROM loss_assessments a JOIN production_lots l ON l.id=a.production_lot_id AND l.tenant_id=a.tenant_id "+
    "JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id "+
    "WHERE a.id=(SELECT a2.id FROM loss_assessments a2 WHERE a2.tenant_id=a.tenant_id AND a2.production_lot_id=a.production_lot_id ORDER BY a2.assessed_at DESC LIMIT 1) "+
    "AND a.risk_level IN ('high','critical') ORDER BY a.risk_score DESC LIMIT 100"
  );
  return rows;
}

export async function listLossIncidents(client) {
  const {rows}=await client.query(
    "SELECT li.*,l.commodity,l.lot_code FROM loss_incidents li JOIN production_lots l ON l.id=li.production_lot_id AND l.tenant_id=li.tenant_id ORDER BY li.occurred_at DESC LIMIT 200"
  );
  return rows;
}


export async function createInputCatalogItem(client,input,tenantId) {
  const {rows}=await client.query(
    "INSERT INTO input_catalog(tenant_id,name,category,unit,active_ingredient,registration_reference) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
    [tenantId,required(input.name,"name"),required(input.category,"category"),required(input.unit,"unit"),
      input.activeIngredient||null,input.registrationReference||null]
  );
  return rows[0];
}

export async function listInputCatalog(client) {
  const {rows}=await client.query("SELECT * FROM input_catalog ORDER BY category,name LIMIT 500");
  return rows;
}

export async function createStorageAsset(client,input,tenantId) {
  const {rows}=await client.query(
    "INSERT INTO storage_assets(tenant_id,site_id,name,storage_type,capacity,unit,min_temperature_c,max_temperature_c,evidence_url) "+
    "SELECT $1,s.id,$3,$4,$5,$6,$7,$8,$9 FROM production_sites s WHERE s.id=$2 RETURNING *",
    [tenantId,input.siteId||null,required(input.name,"name"),required(input.storageType,"storageType"),
      input.capacity??null,input.unit||null,input.minTemperatureC??null,input.maxTemperatureC??null,input.evidenceUrl||null]
  );
  if (!rows[0]) {
    if (input.siteId) throw new Error("Production site not found in this tenant.");
    const standalone=await client.query(
      "INSERT INTO storage_assets(tenant_id,name,storage_type,capacity,unit,min_temperature_c,max_temperature_c,evidence_url) "+
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [tenantId,required(input.name,"name"),required(input.storageType,"storageType"),
        input.capacity??null,input.unit||null,input.minTemperatureC??null,input.maxTemperatureC??null,input.evidenceUrl||null]
    );
    return standalone.rows[0];
  }
  return rows[0];
}

export async function createInventoryMovement(client,input,tenantId,userId) {
  const quantity=Number(input.quantity);
  if (!Number.isFinite(quantity)||quantity<=0) throw new Error("quantity must be positive.");
  const allowed=new Set(["received","stored","moved","adjustment"]);
  if (!allowed.has(input.movementType)) throw new Error("Manual inventory movement must be received, stored, moved or adjustment. Reservations, sales and losses use their controlled workflows.");
  const lot=await client.query("SELECT * FROM production_lots WHERE id=$1 FOR UPDATE",[input.productionLotId]);
  if (!lot.rows[0]) throw new Error("Production lot not found in this tenant.");
  if (lot.rows[0].unit!==input.unit) throw new Error("Movement unit must match the production lot unit.");
  if (input.movementType==="received") {
    await client.query("UPDATE production_lots SET available_quantity=available_quantity+$1,status='stored',updated_at=now() WHERE id=$2",[quantity,input.productionLotId]);
  }
  if (input.movementType==="adjustment") {
    const direction=input.direction;
    if (!["increase","decrease"].includes(direction)) throw new Error("Inventory adjustment requires direction increase or decrease.");
    if (direction==="decrease") {
      const free=Number(lot.rows[0].available_quantity)-Number(lot.rows[0].reserved_quantity);
      if (quantity>free) throw new Error("Adjustment cannot reduce reserved inventory.");
      await client.query("UPDATE production_lots SET available_quantity=available_quantity-$1,updated_at=now() WHERE id=$2",[quantity,input.productionLotId]);
    } else {
      await client.query("UPDATE production_lots SET available_quantity=available_quantity+$1,updated_at=now() WHERE id=$2",[quantity,input.productionLotId]);
    }
  }
  if (input.storageAssetId) {
    const asset=await client.query("SELECT id,site_id FROM storage_assets WHERE id=$1 AND active=true",[input.storageAssetId]);
    if (!asset.rows[0]) throw new Error("Active storage asset not found in this tenant.");
  }
  const {rows}=await client.query(
    "INSERT INTO inventory_movements(tenant_id,production_lot_id,storage_asset_id,movement_type,quantity,unit,reference_type,reference_id,from_location,to_location,evidence_url,notes,actor_user_id) "+
    "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *",
    [tenantId,input.productionLotId,input.storageAssetId||null,input.movementType,quantity,input.unit,
      input.referenceType||null,input.referenceId||null,input.fromLocation||null,input.toLocation||null,
      input.evidenceUrl||null,input.notes||null,userId]
  );
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'inventory_movement','production_lot',$3,$4::jsonb)",
    [tenantId,userId,input.productionLotId,JSON.stringify({movementType:input.movementType,quantity,unit:input.unit,direction:input.direction||null})]);
  return rows[0];
}

export async function listInventoryMovements(client,lotId) {
  const values=[];
  let where="";
  if (lotId) { values.push(lotId); where="WHERE m.production_lot_id=$1"; }
  const {rows}=await client.query(
    "SELECT m.*,l.lot_code,l.commodity,sa.name AS storage_asset_name FROM inventory_movements m "+
    "JOIN production_lots l ON l.id=m.production_lot_id AND l.tenant_id=m.tenant_id "+
    "LEFT JOIN storage_assets sa ON sa.id=m.storage_asset_id AND sa.tenant_id=m.tenant_id "+
    where+" ORDER BY m.occurred_at DESC LIMIT 300",values
  );
  return rows;
}

export async function recordSettlementPayment(client,input,tenantId,userId) {
  const amount=Number(input.amountMxn);
  if (!Number.isFinite(amount)||amount<=0) throw new Error("amountMxn must be greater than zero.");
  const settlement=await client.query("SELECT * FROM commercial_settlements WHERE id=$1 FOR UPDATE",[input.settlementId]);
  if (!settlement.rows[0]) throw new Error("Settlement not found in this tenant.");
  if (["disputed","refunded"].includes(settlement.rows[0].status)) throw new Error("Cannot record payment against a disputed or refunded settlement.");
  const prior=await client.query(
    "SELECT COALESCE(SUM(amount_mxn),0)::numeric AS paid FROM settlement_payments WHERE settlement_id=$1 AND status='confirmed'",
    [input.settlementId]
  );
  const paid=Number(prior.rows[0].paid);
  const net=Number(settlement.rows[0].net_amount_mxn);
  if (paid+amount>net+0.005) throw new Error("Payment exceeds remaining settlement balance.");
  const {rows}=await client.query(
    "INSERT INTO settlement_payments(tenant_id,settlement_id,amount_mxn,payment_reference,payment_method,evidence_url,status,recorded_by,notes) "+
    "VALUES($1,$2,$3,$4,$5,$6,'confirmed',$7,$8) RETURNING *",
    [tenantId,input.settlementId,amount,input.paymentReference||null,input.paymentMethod||null,
      input.evidenceUrl||null,userId,input.notes||null]
  );
  const total=paid+amount;
  const status=total>=net-0.005?"paid":"partially_paid";
  await client.query(
    "UPDATE commercial_settlements SET status=$1,settled_at=CASE WHEN $1='paid' THEN now() ELSE settled_at END,payment_reference=COALESCE($2,payment_reference),payment_method=COALESCE($3,payment_method),evidence_url=COALESCE($4,evidence_url) WHERE id=$5",
    [status,input.paymentReference||null,input.paymentMethod||null,input.evidenceUrl||null,input.settlementId]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'settlement_payment','commercial_settlement',$3,$4::jsonb)",
    [tenantId,userId,input.settlementId,JSON.stringify({paymentId:rows[0].id,amountMxn:amount,paidTotal:total,remainingMxn:Math.max(0,net-total),status})]
  );
  return {payment:rows[0],status,paidTotalMxn:total,remainingMxn:Math.max(0,net-total)};
}

export async function listOfficialProductionStatistics(client,{sourceCode,commodity,year,municipality,limit=100}={}) {
  const filters=[];
  const values=[];
  for (const [field,value] of [["source_code",sourceCode],["commodity_name",commodity],["reference_year",year],["municipality_name",municipality]]) {
    if (value!==undefined && value!==null && value!=="") { values.push(value); filters.push(field+"=$"+values.length); }
  }
  values.push(Math.max(1,Math.min(500,Number(limit)||100)));
  const {rows}=await client.query(
    "SELECT * FROM official_production_statistics "+(filters.length?"WHERE "+filters.join(" AND "):"")+
    " ORDER BY reference_year DESC,commodity_name LIMIT $"+values.length,values
  );
  return rows;
}
