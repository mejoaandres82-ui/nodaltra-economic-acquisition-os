let token = sessionStorage.getItem("nodaltra_admin_token") || "";
const $ = (id) => document.getElementById(id);
$("connect-admin")?.addEventListener("click", () => {
  const value = prompt("Paste your ADMIN_TOKEN. It is stored only for this browser session.");
  if (value) { token = value.trim(); sessionStorage.setItem("nodaltra_admin_token", token); loadLeads(); }
});
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type":"application/json", ...(token ? { Authorization:`Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
function esc(value="") { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
async function loadStatus() {
  try {
    const data = await fetch("/api/health").then(r=>r.json());
    const r = data.readiness;
    $("provider-status").textContent = [r.googlePlaces&&"Places",r.gemini&&"Gemini",r.database&&"DB"].filter(Boolean).length + "/3";
    $("provider-detail").textContent = "Configured connectors";
  } catch { $("provider-status").textContent = "Offline"; }
}
async function loadTasks() {
  try {
    const { tasks } = await api("/api/tasks");
    $("task-list").innerHTML = tasks.map(t=>`<div class="result"><div><strong>${esc(t.title)}</strong><small>${esc(t.organization_name)} · ${esc(t.segment)} · ${esc(t.task_type)}</small></div><button class="secondary" data-task-id="${t.id}">Complete</button></div>`).join("") || '<div class="notice">No pending actions.</div>';
    $("task-list").querySelectorAll("[data-task-id]").forEach(btn=>btn.addEventListener("click",async()=>{await api(`/api/tasks/${btn.dataset.taskId}`,{method:"PATCH",body:JSON.stringify({status:"completed"})});loadTasks();}));
  } catch(e) { $("task-list").innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
}
async function loadLeads() {
  try {
    const { leads } = await api("/api/leads");
    $("lead-count").textContent = leads.length;
    $("lead-rows").innerHTML = leads.map(l=>`<tr><td><strong>${esc(l.name)}</strong><br><small>${esc(l.city)}</small></td><td>${esc(l.segment)}</td><td>${esc(l.verification_status)}</td><td>${esc(l.relationship_status)}</td><td>${l.score ?? "—"}</td><td><button class="secondary" data-screen-id="${l.id}">AI screen</button></td></tr>`).join("") || '<tr><td colspan="6" class="empty">No CRM organizations yet. Search and manually add verified businesses.</td></tr>';
    $("lead-rows").querySelectorAll("[data-screen-id]").forEach(btn=>btn.addEventListener("click",()=>runScreening(btn.dataset.screenId,btn)));
  } catch (e) { $("lead-rows").innerHTML = `<tr><td colspan="6" class="empty">${esc(e.message)} — use Connect admin and enter ADMIN_TOKEN.</td></tr>`; }
}
$("search-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("search-state").textContent = "Calling Google Places API…";
  $("search-results").innerHTML = "";
  try {
    const query = $("search-query").value.trim();
    const segment = $("search-segment").value;
    const data = await api("/api/discovery/places", { method:"POST", body:JSON.stringify({ query, segment, pageSize:10 }) });
    $("search-state").textContent = `${data.results.length} live results from Google Maps. Review in Google Maps; do not copy its name or address into CRM. Only Place IDs may be retained.`;
    $("search-results").innerHTML = data.results.map((p,i)=>`<div class="result"><div><strong>${esc(p.displayName || "Unnamed place")}</strong><small>${esc(p.primaryType || "Type not supplied")} · Place ID: ${esc(p.placeId)}</small>${p.mapsUrl ? `<small><a target="_blank" rel="noopener" href="${esc(p.mapsUrl)}">Open in Google Maps</a></small>` : ""}</div><button data-index="${i}">Review / add</button></div>`).join("");
    $("search-results").querySelectorAll("button").forEach(btn=>btn.addEventListener("click",()=>addFromResult(data.results[Number(btn.dataset.index)],segment)));
  } catch (e) { $("search-state").textContent = e.message; }
});
async function runScreening(id, button) {
  button.disabled = true; button.textContent = "Screening…";
  try {
    const data = await api(`/api/leads/${id}/screen`, { method:"POST", body:"{}" });
    alert(`AI score: ${data.screening.score}/100\\n${data.screening.rationale}\\nNext: ${data.recommendedNextStep}\\nHuman review required.`);
    await loadLeads();
  } catch (error) { alert(error.message); button.disabled = false; button.textContent = "AI screen"; }
}
async function addFromResult(place, segment) {
  const confirmed = confirm("Create a CRM record linked to this Place ID? You must enter the organization name from an independent source, not copy it from Google Maps.");
  if (!confirmed) return;
  try {
    const name = prompt("Enter the independently verified organization name:");
    if (!name) return;
    await api("/api/leads", { method:"POST", body:JSON.stringify({ name, segment, source:"independent_operator_verification", placeId:place.placeId, notes:"Place ID retained; organization name supplied by operator after independent verification." }) });
    await loadLeads(); await loadTasks();
    $("search-state").textContent = "CRM record created as needs_review. Only the Place ID and operator-entered note are retained.";
  } catch(e) { $("search-state").textContent = e.message; }
}
$("refresh").addEventListener("click", loadLeads);
$("refresh-tasks").addEventListener("click", loadTasks);
loadStatus(); loadLeads(); loadTasks();

$("instagram-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("instagram-state").textContent = "Calling authorized Meta Graph API…";
  $("instagram-result").textContent = "";
  try {
    const username = $("instagram-username").value.trim();
    const data = await api("/api/research/instagram", { method:"POST", body:JSON.stringify({ username }) });
    $("instagram-result").textContent = JSON.stringify(data.result, null, 2);
    $("instagram-state").textContent = "Research returned. Results are transient; verify independently before CRM entry.";
  } catch (error) { $("instagram-state").textContent = error.message; }
});
