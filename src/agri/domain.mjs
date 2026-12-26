const validUnits = new Set(["kg","ton","piece","head","liter","box","crate","dozen","hive"]);
const validKinds = new Set(["crop","livestock","animal_product","recovered_material"]);

export function normalizeText(value, field, { max = 180 } = {}) {
  const text = String(value ?? "").trim();
  if (!text || text.length > max) throw new Error(field + " is required and must be shorter than " + max + " characters.");
  return text;
}
export function nonNegative(value, field, { allowNull = false } = {}) {
  if ((value === null || value === undefined || value === "") && allowNull) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(field + " must be a finite non-negative number.");
  return number;
}
export function validateProductionLot(input) {
  const productionKind = normalizeText(input.productionKind, "productionKind", { max: 30 });
  if (!validKinds.has(productionKind)) throw new Error("Unsupported productionKind.");
  if (productionKind==="recovered_material") throw new Error("Recovered material lots can only be created by an approved material transformation workflow.");
  const unit = normalizeText(input.unit, "unit", { max: 12 });
  if (!validUnits.has(unit)) throw new Error("Unsupported unit.");
  const available = nonNegative(input.availableQuantity ?? 0, "availableQuantity");
  const reserved = nonNegative(input.reservedQuantity ?? 0, "reservedQuantity");
  if (reserved > available) throw new Error("reservedQuantity cannot exceed availableQuantity.");
  const quality = input.qualityGrade === null || input.qualityGrade === undefined || input.qualityGrade === ""
    ? null : Number(input.qualityGrade);
  if (quality !== null && (!Number.isInteger(quality) || quality < 1 || quality > 5)) throw new Error("qualityGrade must be an integer from 1 to 5.");
  return {
    lotCode: normalizeText(input.lotCode, "lotCode", { max: 80 }),
    productionKind,
    commodity: normalizeText(input.commodity, "commodity", { max: 100 }),
    varietyOrBreed: input.varietyOrBreed ? String(input.varietyOrBreed).trim().slice(0,100) : null,
    unit,
    plannedQuantity: nonNegative(input.plannedQuantity, "plannedQuantity", { allowNull: true }),
    actualQuantity: nonNegative(input.actualQuantity ?? 0, "actualQuantity"),
    availableQuantity: available,
    reservedQuantity: reserved,
    expectedHarvestAt: input.expectedHarvestAt || null,
    harvestedAt: input.harvestedAt || null,
    expiresAt: input.expiresAt || null,
    shelfLifeDays: input.shelfLifeDays === undefined || input.shelfLifeDays === null || input.shelfLifeDays === "" ? null : nonNegative(input.shelfLifeDays, "shelfLifeDays"),
    qualityGrade: quality,
    notes: input.notes ? String(input.notes).trim().slice(0,2000) : null
  };
}

const clamp = (n, min=0, max=100) => Math.max(min, Math.min(max, n));
function riskBand(score) {
  if (score >= 70) return "critical";
  if (score >= 55) return "high";
  if (score >= 30) return "moderate";
  return "low";
}
function addFactor(factors, code, weight, condition, detail, action) {
  if (!condition) return;
  factors.push({ code, points: weight, detail, action });
}
export function assessLossRisk(input) {
  const kind = input.productionKind || input.kind;
  if (!validKinds.has(kind)) throw new Error("A valid productionKind is required.");
  const optionalNumber = (field, { min = -Infinity, max = Infinity } = {}) => {
    const raw = input[field];
    if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) return null;
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(field + " must be a finite number when provided.");
    if (value < min) throw new Error(field + " must be at least " + min + ".");
    if (value > max) throw new Error(field + " must be at most " + max + ".");
    return value;
  };
  const factors = [];
  if (kind === "crop" || kind === "animal_product") {
    const expiry = optionalNumber("daysToExpiry");
    if (expiry !== null) {
      if (expiry <= 1) addFactor(factors,"near_expiry",30,true,"One day or less of shelf life remains; a negative value means the lot is already expired.","Prioritize same-day sale, processing or controlled storage.");
      else if (expiry <= 3) addFactor(factors,"short_shelf_life",22,true,"Three days or less of shelf life remain.","Match to buyers and reserve transport immediately.");
      else if (expiry <= 7) addFactor(factors,"limited_shelf_life",12,true,"Seven days or less of shelf life remain.","Publish confirmed availability and delivery window.");
    }
    const storage = optionalNumber("storageCoverageRatio", {min:0});
    if (storage !== null) {
      if (storage < 1) addFactor(factors,"storage_gap",22,true,"Available storage capacity is below the lot requirement.","Arrange verified overflow storage or accelerate dispatch.");
      else if (storage < 1.2) addFactor(factors,"storage_tight",12,true,"Storage headroom is limited.","Avoid accepting additional unplanned volume.");
    }
  }
  if (kind === "livestock") {
    const feed = optionalNumber("feedCoverDays", {min:0});
    if (feed !== null) {
      if (feed <= 3) addFactor(factors,"feed_shortage_critical",25,true,"Feed coverage is three days or less.","Secure feed supply and validate delivery before the next ration cycle.");
      else if (feed <= 7) addFactor(factors,"feed_shortage_high",18,true,"Feed coverage is seven days or less.","Replenish feed and review consumption assumptions.");
      else if (feed <= 14) addFactor(factors,"feed_cover_limited",10,true,"Feed coverage is two weeks or less.","Plan replenishment and monitor consumption.");
    }
    const mortality = optionalNumber("mortality30dPct", {min:0,max:100});
    if (mortality !== null) {
      if (mortality >= 5) addFactor(factors,"mortality_signal_high",25,true,"Reported 30-day mortality is at least 5%.","Escalate to the producer's qualified animal-health professional; this system does not diagnose disease.");
      else if (mortality >= 2) addFactor(factors,"mortality_signal",16,true,"Reported 30-day mortality is at least 2%.","Review batch records and consult a qualified animal-health professional.");
      else if (mortality >= 1) addFactor(factors,"mortality_signal_watch",8,true,"Reported 30-day mortality is at least 1%.","Review trend and recording completeness.");
    }
  }
  const demand = optionalNumber("committedDemandRatio", {min:0,max:1});
  if (demand !== null) {
    if (demand < 0.25) addFactor(factors,"weak_demand_coverage",18,true,"Less than 25% of available quantity is covered by confirmed demand.","Open buyer matching and prioritize high-risk lots.");
    else if (demand < 0.5) addFactor(factors,"partial_demand_coverage",12,true,"Less than half of available quantity is covered by confirmed demand.","Seek additional buyers before the next availability checkpoint.");
    else if (demand < 0.75) addFactor(factors,"demand_gap",6,true,"At least 25% of available quantity remains uncommitted.","Monitor buyer confirmations.");
  }
  const delay = optionalNumber("transportDelayDays", {min:0});
  if (delay !== null) {
    if (delay >= 3) addFactor(factors,"transport_delay_high",16,true,"Expected transport delay is three days or more.","Reconfirm carrier, delivery slot and product suitability for transit.");
    else if (delay >= 1) addFactor(factors,"transport_delay",9,true,"Expected transport delay is at least one day.","Reconfirm dispatch and receiving windows.");
  }
  const weather = optionalNumber("weatherRiskIndex", {min:0,max:100});
  if (weather !== null && weather > 0) {
    addFactor(factors,"weather_exposure",Math.round(weather*0.18),true,"Weather exposure index supplied by the operator or an identified data source is "+weather+"/100.","Check source timestamp and local forecast before operational changes.");
  }
  const volatility = optionalNumber("marketVolatilityIndex", {min:0,max:100});
  if (volatility !== null && volatility > 0) {
    addFactor(factors,"market_volatility",Math.round(volatility*0.12),true,"Market volatility index supplied by the operator or a verified data source is "+volatility+"/100.","Avoid price commitments beyond the validity of the quote.");
  }
  const score = clamp(factors.reduce((sum, item) => sum + item.points, 0));
  const available = nonNegative(input.availableQuantity ?? 0,"availableQuantity");
  const reserved = nonNegative(input.reservedQuantity ?? 0,"reservedQuantity");
  if (reserved > available) throw new Error("reservedQuantity cannot exceed availableQuantity.");
  const exposedQuantity = Math.max(0, available - reserved);
  const recommendations = [...new Set(factors.map(f => f.action))];
  if (!factors.length) recommendations.push("Capture shelf-life, storage, demand and logistics inputs before assigning an operational risk level.");
  return {
    modelVersion:"rules-v1",
    riskScore:score,
    riskLevel:riskBand(score),
    exposedQuantity,
    factors,
    recommendedActions:recommendations,
    calibration:"heuristic_not_probability",
    disclaimer:"Operational screening score only. It is not a probability of loss, a diagnosis, a yield forecast or a guaranteed quantity of waste."
  };
}

function quantityInKg(quantity, unit) {
  if (unit === "kg") return quantity;
  if (unit === "ton") return quantity * 1000;
  return null;
}
export function matchSupplyToDemand(lots, requirements) {
  const matches = [];
  const toComparable = (quantity, fromUnit, toUnit) => {
    if (fromUnit === toUnit) return Number(quantity);
    if (fromUnit === "kg" && toUnit === "ton") return Number(quantity) / 1000;
    if (fromUnit === "ton" && toUnit === "kg") return Number(quantity) * 1000;
    return null;
  };
  const overlaps = (aStart,aEnd,bStart,bEnd) => {
    const a0=aStart?Date.parse(aStart):null, a1=aEnd?Date.parse(aEnd):null;
    const b0=bStart?Date.parse(bStart):null, b1=bEnd?Date.parse(bEnd):null;
    if(a0!==null&&Number.isNaN(a0)||a1!==null&&Number.isNaN(a1)||b0!==null&&Number.isNaN(b0)||b1!==null&&Number.isNaN(b1))return false;
    if(a1!==null&&b0!==null&&a1<b0)return false;
    if(b1!==null&&a0!==null&&b1<a0)return false;
    return true;
  };
  for (const lot of lots) {
    const available = Number(lot.availableQuantity ?? lot.available_quantity ?? 0) -
      Number(lot.reservedQuantity ?? lot.reserved_quantity ?? 0);
    if (!Number.isFinite(available) || available <= 0) continue;
    for (const req of requirements) {
      if (String(lot.commodity).toLocaleLowerCase("es-MX") !== String(req.commodity).toLocaleLowerCase("es-MX")) continue;
      if ((lot.productionKind ?? lot.production_kind) !== (req.productionKind ?? req.production_kind)) continue;
      const lotUnit = lot.unit;
      const reqUnit = req.unit;
      const requiredComparable = toComparable(req.quantity,reqUnit,lotUnit);
      if (requiredComparable===null || requiredComparable<=0 || available<requiredComparable) continue;
      const grade = Number(lot.qualityGrade ?? lot.quality_grade ?? NaN);
      const minGrade = Number(req.minimumQuality ?? req.minimum_quality ?? NaN);
      if (Number.isFinite(minGrade) && (!Number.isFinite(grade) || grade < minGrade)) continue;
      if (!overlaps(
        lot.availableFrom ?? lot.available_from,
        lot.availableUntil ?? lot.available_until,
        req.neededFrom ?? req.needed_from,
        req.neededUntil ?? req.needed_until
      )) continue;
      const price = Number(lot.unitPriceMxn ?? lot.unit_price_mxn ?? NaN);
      const target = Number(req.targetPriceMxn ?? req.target_price_mxn ?? NaN);
      const priceInRequirementUnit = Number.isFinite(price)
        ? (lotUnit===reqUnit ? price : lotUnit==="ton"&&reqUnit==="kg" ? price/1000 : lotUnit==="kg"&&reqUnit==="ton" ? price*1000 : NaN)
        : NaN;
      if (Number.isFinite(target) && Number.isFinite(priceInRequirementUnit) && priceInRequirementUnit > target) continue;
      const lotState=String(lot.state ?? lot.state_name ?? "").toLocaleLowerCase("es-MX");
      const destination=String(req.destinationState ?? req.destination_state ?? req.state ?? "").toLocaleLowerCase("es-MX");
      const locationMatch=lotState&&destination?lotState===destination:null;
      const score = clamp(60 +
        (Number.isFinite(grade)&&Number.isFinite(minGrade)?Math.min(20,Math.max(0,(grade-minGrade)*5)):0) +
        (Number.isFinite(target)&&Number.isFinite(priceInRequirementUnit)?10:0) +
        (locationMatch===true?5:0),0,100);
      matches.push({
        lotId:lot.id ?? lot.lotId,
        offerId:lot.offerId ?? lot.offer_id ?? lot.id,
        publicOfferId:lot.publicOfferId ?? lot.public_offer_id ?? lot.id,
        requirementId:req.id ?? req.requirementId,
        buyerId:req.buyerId ?? req.buyer_id ?? null,
        buyerName:req.buyerName ?? req.buyer_name ?? null,
        publicDemandId:req.publicDemandId ?? req.public_demand_id ?? null,
        availableQuantity:available,
        requestedQuantity:requiredComparable,
        unit:lotUnit,
        unitPriceMxn:Number.isFinite(price)?price:null,
        unitPriceInRequirementUnitMxn:Number.isFinite(priceInRequirementUnit)?priceInRequirementUnit:null,
        priceCheckRequired:!Number.isFinite(target)||!Number.isFinite(priceInRequirementUnit),
        locationMatch,
        matchScore:score
      });
    }
  }
  return matches.sort((a,b)=>b.matchScore-a.matchScore);
}

export function validateMarketObservation(input) {
  const min = input.priceMinMxn === null || input.priceMinMxn === undefined ? null : nonNegative(input.priceMinMxn,"priceMinMxn");
  const typical = input.priceTypicalMxn === null || input.priceTypicalMxn === undefined ? null : nonNegative(input.priceTypicalMxn,"priceTypicalMxn");
  const max = input.priceMaxMxn === null || input.priceMaxMxn === undefined ? null : nonNegative(input.priceMaxMxn,"priceMaxMxn");
  if (min !== null && max !== null && min > max) throw new Error("priceMinMxn must be between min and max (minimum cannot exceed maximum).");
  if (typical !== null && ((min !== null && typical < min) || (max !== null && typical > max))) throw new Error("priceTypicalMxn must be between min and max.");
  const sourceClass = normalizeText(input.sourceClass,"sourceClass",{max:40});
  if (!["official_statistical","public_reference","producer_quote","buyer_quote","operator_verified"].includes(sourceClass)) throw new Error("Unsupported sourceClass.");
  return { priceMinMxn:min, priceTypicalMxn:typical, priceMaxMxn:max, sourceClass };
}

export function assessShipmentEvent({ eventType, temperatureC, minTemperatureC, maxTemperatureC, coldChainRequired }) {
  const allowed = new Set(["ready","dispatched","checkpoint","temperature_reading","delay","incident","delivered","cancelled"]);
  if (!allowed.has(eventType)) throw new Error("Unsupported shipment event type.");
  const hasTemp = temperatureC !== undefined && temperatureC !== null && temperatureC !== "";
  const temperature = hasTemp ? Number(temperatureC) : null;
  if (hasTemp && !Number.isFinite(temperature)) throw new Error("temperatureC must be numeric.");
  const boundsKnown = minTemperatureC !== null && minTemperatureC !== undefined &&
    maxTemperatureC !== null && maxTemperatureC !== undefined;
  const excursion = Boolean(coldChainRequired && hasTemp && boundsKnown &&
    (temperature < Number(minTemperatureC) || temperature > Number(maxTemperatureC)));
  return {
    eventType,
    temperatureC:temperature,
    coldChainExcursion:excursion,
    severity:excursion ? "high" : "none",
    action:excursion ? "Create an incident, preserve the reading and evidence, and request a human quality disposition before delivery." : null
  };
}
