import { query } from "./db.mjs";

export async function listLeads({ segment, status, limit = 100 } = {}) {
  const values = [];
  const where = [];
  if (segment) { values.push(segment); where.push(`segment = $${values.length}`); }
  if (status) { values.push(status); where.push(`relationship_status = $${values.length}`); }
  values.push(Math.min(500, Math.max(1, Number(limit) || 100)));
  const sql = `SELECT o.*, s.score, s.fit_label, s.confidence
    FROM organizations o LEFT JOIN LATERAL
    (SELECT score, fit_label, confidence FROM screenings WHERE organization_id=o.id ORDER BY created_at DESC LIMIT 1) s ON true
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY o.updated_at DESC LIMIT $${values.length}`;
  const { rows } = await query(sql, values);
  return rows;
}

export async function createLead(data) {
  const sql = `INSERT INTO organizations
    (name,segment,city,state,country,website,instagram_handle,public_email,public_phone,source,source_url,notes,verification_status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'needs_review') RETURNING *`;
  const values = [data.name,data.segment,data.city,data.state,data.country,data.website,data.instagramHandle,data.publicEmail,data.publicPhone,data.source,data.sourceUrl,data.notes];
  const { rows } = await query(sql, values);
  return rows[0];
}

export async function saveScreening(id, model, s) {
  const { rows } = await query(
    `INSERT INTO screenings (organization_id,model,score,fit_label,rationale,evidence,missing_information,confidence,human_review_required)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,true) RETURNING *`,
    [id,model,s.score,s.fitLabel,s.rationale,JSON.stringify(s.evidence),JSON.stringify(s.missingInformation),s.confidence]
  );
  return rows[0];
}

export async function addActivity(id, kind, body) {
  const { rows } = await query(
    "INSERT INTO activities (organization_id,kind,body) VALUES ($1,$2,$3) RETURNING *",
    [id,kind,body]
  );
  return rows[0];
}
