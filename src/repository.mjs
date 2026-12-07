import { query } from "./db.mjs";
export async function listLeads({ segment, status, limit = 100 } = {}) {
  const values = [], where = [];
  if (segment) { values.push(segment); where.push(`segment = $${values.length}`); }
  if (status) { values.push(status); where.push(`relationship_status = $${values.length}`); }
  values.push(Math.min(500, Math.max(1, Number(limit) || 100)));
  const sql = `SELECT o.*, s.score, s.fit_label, s.confidence FROM organizations o LEFT JOIN LATERAL
    (SELECT score, fit_label, confidence FROM screenings WHERE organization_id=o.id ORDER BY created_at DESC LIMIT 1) s ON true
    ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY o.updated_at DESC LIMIT $${values.length}`;
  const { rows } = await query(sql, values); return rows;
}
export async function createLead(data) {
  const sql = `INSERT INTO organizations
    (name,segment,city,state,country,website,instagram_handle,public_email,public_phone,place_id,source,source_url,notes,verification_status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'needs_review') RETURNING *`;
  const values = [data.name,data.segment,data.city,data.state,data.country,data.website,data.instagramHandle,data.publicEmail,data.publicPhone,data.placeId,data.source,data.sourceUrl,data.notes];
  const { rows } = await query(sql, values);
  await query("INSERT INTO automation_tasks (organization_id,task_type,title) VALUES ($1,'verify_record','Verify organization details before qualification')", [rows[0].id]);
  return rows[0];
}
export async function saveScreening(id, model, s) {
  const { rows } = await query(`INSERT INTO screenings (organization_id,model,score,fit_label,rationale,evidence,missing_information,confidence,human_review_required)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,true) RETURNING *`,
    [id,model,s.score,s.fitLabel,s.rationale,JSON.stringify(s.evidence),JSON.stringify(s.missingInformation),s.confidence]);
  return rows[0];
}
export async function listTasks() {
  const { rows } = await query(`SELECT t.*, o.name AS organization_name, o.segment FROM automation_tasks t
    JOIN organizations o ON o.id=t.organization_id WHERE t.status='pending_review'
    ORDER BY t.due_at ASC LIMIT 100`);
  return rows;
}
export async function updateTask(id, status) {
  const { rows } = await query("UPDATE automation_tasks SET status=$1, completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END WHERE id=$2 RETURNING *", [status,id]);
  return rows[0];
}
export async function addActivity(id, kind, body) {
  const { rows } = await query("INSERT INTO activities (organization_id,kind,body) VALUES ($1,$2,$3) RETURNING *", [id,kind,body]); return rows[0];
}
