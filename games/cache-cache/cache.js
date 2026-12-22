import { assignPlayers, getWinner, makeId } from "./engine.js";
import { CACHE_API_URL, SUPABASE_PUBLISHABLE_KEY } from "./config.js";

const $ = selector => document.querySelector(selector);
const state = {
  polygon: [], drawing: false, polygonLayer: null, vertexMarkers: [], myLocationMarker: null,
  session: null, snapshot: null, liveMap: null, livePolygon: null, liveMarkers: new Map(),
  locationWatch: null, locationTimer: null, lastLocationSent: 0, soundEnabled: false, audioContext: null,
  lastHintNumber: null, lastEventId: null, soundVolume: 0.65, manualAssignmentOpen: false, serverOffset: 0, polling: false, pollTimer: null, clockTimer: null,
};
const map = L.map("cache-map", { zoomControl: true }).setView([46.036, 4.066], 15);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
function setStatus(message) { $("#map-status").textContent = message; }
function message(selector, text) { $(selector).textContent = text || ""; }
function settings() {
  return {
    mode: $("#game-mode").value,
    playStyle: $("#play-style").value,
    hunterCount: $("#play-style").value === "teams" ? Math.max(1, Number($("#hunter-team-count").value) || 1) : Math.max(1, Number($("#hunter-count").value) || 1),
    teamCount: Math.max(2, Number($("#team-count").value) || 2),
    initialInfected: Math.max(1, Number($("#infected-count").value) || 1),
    expectedPlayers: Math.max(2, Math.min(40, (Number($("#expected-players").value) || 5) + 1)),
    durationMinutes: Number($("#duration").value),
    preparationSeconds: Number($("#prep-time").value),
    graceSeconds: Number($("#grace-time").value),
  };
}
function updateSettings() {
  const infected = $("#game-mode").value === "infected";
  const teams = $("#play-style").value === "teams";
  $("#infected-count-wrap").classList.toggle("hidden", !infected);
  $("#hunter-count-wrap").classList.toggle("hidden", infected || teams);
  $("#team-count-wrap").classList.toggle("hidden", !teams);
  $("#hunter-team-count-wrap").classList.toggle("hidden", !teams || infected);
}
async function api(action, body = {}, session = state.session) {
  const headers = { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` };
  if (session?.organizerToken) headers["x-organizer-token"] = session.organizerToken;
  if (session?.playerToken) headers["x-player-token"] = session.playerToken;
  const response = await fetch(CACHE_API_URL, { method: "POST", headers, body: JSON.stringify({ action, ...body }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Le serveur ne répond pas.");
  return result;
}
function saveSession(session) {
  const newRoom = state.session?.roomId !== session.roomId;
  if (newRoom && state.liveMap) {
    if (state.livePolygon) { state.liveMap.removeLayer(state.livePolygon); state.livePolygon = null; }
    for (const marker of state.liveMarkers.values()) state.liveMap.removeLayer(marker);
    state.liveMarkers.clear();
  }
  if (newRoom) state.lastEventId = null;
  state.session = session;
  sessionStorage.setItem("tsnt-cache-session", JSON.stringify(session));
  $("#setup-panel").classList.add("hidden");
  $("#join-panel").classList.add("hidden");
  $("#room-panel").classList.remove("hidden");
  $("#room-title").textContent = session.roomName || "Partie Cache-cache";
  $("#room-code").textContent = session.code || "------";
  $("#room-code").addEventListener("click", () => navigator.clipboard?.writeText(session.code || ""));
  if (session.role === "organizer") {
    $("#assign-online").classList.remove("hidden");
    $("#start-game").classList.remove("hidden");
    $("#finish-game").classList.remove("hidden");
    $("#pause-game").classList.remove("hidden");
    if (session.playerToken) {
      $("#enable-gps").classList.remove("hidden");
      $("#enable-sound").classList.remove("hidden");
      $("#ready-toggle").classList.remove("hidden");
    }
  } else {
    $("#enable-gps").classList.remove("hidden");
    $("#enable-sound").classList.remove("hidden");
    $("#ready-toggle").classList.remove("hidden");
  }
  $("#live-map-wrap").classList.remove("hidden");
  initializeLiveMap();
  pollRoom();
  // Après un rechargement, reprendre le suivi uniquement si le navigateur
  // a déjà accordé la permission ; sinon le joueur utilise le bouton GPS.
  if (session.playerToken && navigator.permissions?.query) {
    navigator.permissions.query({ name: "geolocation" }).then(permission => {
      if (permission.state === "granted" && state.session === session && state.locationWatch === null) requestLocation();
    }).catch(() => {});
  }
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = setInterval(pollRoom, 3000);
  if (state.clockTimer) clearInterval(state.clockTimer);
  state.clockTimer = setInterval(renderClocks, 500);
}
function clearSession() {
  if (state.locationWatch !== null) navigator.geolocation?.clearWatch(state.locationWatch);
  if (state.locationTimer) clearInterval(state.locationTimer);
  state.locationWatch = null; state.locationTimer = null; state.lastLocationSent = 0;
  if (state.liveMap) {
    if (state.livePolygon) { state.liveMap.removeLayer(state.livePolygon); state.livePolygon = null; }
    for (const marker of state.liveMarkers.values()) state.liveMap.removeLayer(marker);
    state.liveMarkers.clear();
  }
  if (state.pollTimer) clearInterval(state.pollTimer);
  if (state.clockTimer) clearInterval(state.clockTimer);
  sessionStorage.removeItem("tsnt-cache-session");
  state.session = null; state.snapshot = null; state.lastHintNumber = null; state.lastEventId = null;
  $("#room-panel").classList.add("hidden");
  $("#setup-panel").classList.remove("hidden");
  $("#join-panel").classList.remove("hidden");
}
function initializeLiveMap() {
  if (state.liveMap) return;
  state.liveMap = L.map("live-map", { zoomControl: true }).setView([46.036, 4.066], 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(state.liveMap);
  setTimeout(() => state.liveMap?.invalidateSize(), 100);
}
function updatePolygon(fit = false) {
  if (state.polygonLayer) map.removeLayer(state.polygonLayer);
  state.vertexMarkers.forEach(marker => map.removeLayer(marker));
  state.vertexMarkers = [];
  if (state.polygon.length >= 2) {
    state.polygonLayer = L.polygon(state.polygon.map(([lng, lat]) => [lat, lng]), {
      color: "#173b32", weight: 3, fillColor: "#b9e65a", fillOpacity: .2, dashArray: state.polygon.length < 3 ? "6 6" : null
    }).addTo(map);
    state.vertexMarkers = state.polygon.map(([lng, lat], index) => {
      const marker = L.marker([lat, lng], { draggable: true, title: `Déplacer le point ${index + 1}` }).addTo(map);
      marker.bindTooltip(`Point ${index + 1} · déplacer pour ajuster`);
      marker.on("drag", event => {
        const point = event.target.getLatLng();
        state.polygon[index] = [point.lng, point.lat];
        state.polygonLayer?.setLatLngs(state.polygon.map(([x, y]) => [y, x]));
      });
      marker.on("dragend", () => setStatus(`Point ${index + 1} ajusté.`));
      return marker;
    });
    if (fit && state.polygon.length >= 3) map.fitBounds(state.polygonLayer.getBounds(), { padding: [24,24] });
  } else state.polygonLayer = null;
}
function renderLiveMap(snapshot) {
  if (!state.liveMap) return;
  const polygon = snapshot.room.polygon || [];
  if (!state.livePolygon && polygon.length >= 3) {
    state.livePolygon = L.polygon(polygon.map(([lng, lat]) => [lat, lng]), {
      color: "#173b32", weight: 3, fillColor: "#b9e65a", fillOpacity: .16
    }).addTo(state.liveMap);
    state.liveMap.fitBounds(state.livePolygon.getBounds(), { padding: [25,25] });
  }
  const visible = new Set();
  for (const p of snapshot.players) {
    if (!p.location || p.status !== "connected") continue;
    visible.add(p.id);
    const latlng = [p.location.latitude, p.location.longitude];
    const positionTime = p.locationUpdatedAt ? new Date(p.locationUpdatedAt).toLocaleTimeString("fr-FR", { hour:"2-digit", minute:"2-digit", second:"2-digit" }) : "heure inconnue";
    const label = `${p.name} · ±${Math.round(p.accuracyM || 0)} m · position à ${positionTime}`;
    let marker = state.liveMarkers.get(p.id);
    if (!marker) {
      marker = L.marker(latlng).addTo(state.liveMap);
      state.liveMarkers.set(p.id, marker);
    } else marker.setLatLng(latlng);
    marker.bindTooltip(escapeHtml(p.name), { permanent:true, direction:"top", className:"cache-player-tooltip" });
    marker.bindPopup(escapeHtml(label));
  }
  for (const [id, marker] of state.liveMarkers) {
    if (!visible.has(id)) { state.liveMap.removeLayer(marker); state.liveMarkers.delete(id); }
  }
  setTimeout(() => state.liveMap?.invalidateSize(), 50);
}
function roleLabel(role) {
  return ({ hunter:"Chasseur", hider:"Joueur caché", infected:"Infecté", survivor:"Survivant", unassigned:"Participant" })[role] || role;
}
function renderManualAssignment(players, room) {
  const panel = $("#manual-assignment");
  const roles = room.mode === "infected" ? [["infected","Infecté"],["survivor","Survivant"]] : [["hunter","Chasseur"],["hider","Joueur caché"]];
  const teamCount = Math.max(2, Number(room.settings?.teamCount || 2));
  const existingTeams = [...new Set(players.map(player => player.team).filter(Boolean))];
  const teams = Array.from({ length: teamCount }, (_, index) => existingTeams[index] || ("Équipe " + (index + 1)));
  const roleOptions = role => roles.map(([value,label]) => '<option value="' + value + '"' + (role === value ? " selected" : "") + '>' + label + '</option>').join("");
  const teamOptions = selected => '<option value="">Choisir une équipe</option>' + teams.map((name,index) => '<option value="' + (index + 1) + '"' + (selected === name ? " selected" : "") + '>' + escapeHtml(name) + '</option>').join("");
  const teamEditor = room.playStyle === "teams" ? '<div class="cache-team-names"><strong>Noms des équipes</strong>' + teams.map((name,index) => '<label>Équipe ' + (index + 1) + '<input maxlength="30" data-manual-team-name="' + (index + 1) + '" value="' + escapeHtml(name) + '"></label>').join("") + '</div>' : '';
  panel.innerHTML = teamEditor + '<strong>Répartition personnalisée</strong>' + players.map(player => '<div class="cache-manual-row"><span><strong>' + escapeHtml(player.name) + '</strong></span>' + '<select aria-label="Rôle de ' + escapeHtml(player.name) + '" data-manual-role="' + player.id + '">' + roleOptions(player.role === "unassigned" ? roles[1][0] : player.role) + '</select>' + (room.playStyle === "teams" ? '<select aria-label="Équipe de ' + escapeHtml(player.name) + '" data-manual-team="' + player.id + '">' + teamOptions(player.team) + '</select>' : '') + '</div>').join("") + '<p class="cache-map-status">Choisissez le rôle de chaque joueur et, en mode équipes, son équipe. Les changements ne sont appliqués qu’après enregistrement.</p>';
  panel.querySelectorAll("[data-manual-team-name]").forEach(input => input.addEventListener("input", () => {
    const value = input.value.trim() || ("Équipe " + input.dataset.manualTeamName);
    panel.querySelectorAll('select[data-manual-team] option[value="' + input.dataset.manualTeamName + '"]').forEach(option => { option.textContent = value; });
  }));
}
function renderRoom(snapshot) {
  state.snapshot = snapshot;
  state.serverOffset = Date.now() - new Date(snapshot.serverNow).getTime();
  const players = snapshot.players || [];
  const me = snapshot.me;
  $("#room-title").textContent = snapshot.room.name;
  $("#room-status").textContent = snapshot.room.status === "lobby" ? "🟢 Salon ouvert · en attente des joueurs" :
    snapshot.room.status === "running" ? "🏃 Partie en cours" : snapshot.room.status === "paused" ? "⏸️ Partie en pause" : "🏁 Partie terminée";
  const connectedCount = players.filter(p => p.status === "connected").length;
  const expectedCount = Number(snapshot.room.settings?.expectedPlayers || 0);
  $("#players-count").textContent = expectedCount ? connectedCount + "/" + expectedCount : String(connectedCount);
  $("#room-players").innerHTML = players.map(p => {
    const ageSeconds = p.locationUpdatedAt ? Math.max(0, Math.round((Date.now() - new Date(p.locationUpdatedAt).getTime()) / 1000)) : null;
    const readiness = p.online === false ? "⚫ Hors ligne" : ageSeconds !== null && ageSeconds > 20 ? "📡 Position ancienne" : Number(p.accuracyM) > 35 ? "⚠️ GPS imprécis" : p.ready ? "✅ Prêt" : p.locationAllowed ? "📍 GPS activé" : "⌛ GPS à activer";
    return `<div class="cache-player"><span><strong>${escapeHtml(p.name)}</strong><small>${escapeHtml(roleLabel(p.role))}${p.team ? " · "+escapeHtml(p.team) : ""} · ${readiness}</small></span>${(state.session.role === "organizer" || ["hunter","infected"].includes(me?.role)) && snapshot.room.status === "running" && ["hider","survivor"].includes(p.role) && p.status === "connected" ? `<button type="button" data-find="${p.id}">Trouvé</button>` : `<small>${p.status === "found" ? "Trouvé" : p.status === "left" ? "Parti" : ""}</small>`}</div>`;
  }).join("") || '<p class="cache-empty">En attente du premier joueur…</p>';
  $("#room-players").querySelectorAll("[data-find]").forEach(button => button.addEventListener("click", async () => {
    const target = players.find(p => p.id === button.dataset.find);
    if (!target || !confirm(`Confirmer que ${target.name} a été trouvé ?`)) return;
    try { await api("found", { roomId: snapshot.room.id, playerId: target.id }); await pollRoom(); }
    catch (error) { message("#gps-warning", error.message); }
  }));
  if (me) {
    const roleCard = $("#role-card");
    roleCard.classList.remove("hidden");
    roleCard.classList.toggle("cache-contaminated", snapshot.room.mode === "infected" && me.role === "infected" && Boolean(me.foundAt));
    roleCard.innerHTML = `<small>TON RÔLE</small><strong>${escapeHtml(roleLabel(me.role))}</strong><span>${escapeHtml(me.team || "Tu joues en solo")}</span><p>${me.status === "found" ? (snapshot.room.mode === "infected" ? "Tu as été contaminé ! Tu rejoins les infectés." : "Tu as été trouvé.") : me.role === "unassigned" ? "L'organisateur va bientôt distribuer les rôles." : "Garde ton téléphone avec toi et reste dans la zone."}</p>`;
    $("#ready-toggle").textContent = me.ready ? "✓ Prêt (annuler)" : "Je suis prêt";
    $("#enable-gps").textContent = me.locationAllowed && state.locationWatch !== null ? "✓ Localisation active · relancer" : "◎ Activer ma localisation";
  } else $("#role-card").classList.add("hidden");
  const historyEvents = (snapshot.events || []).filter(item => ["player_found","player_infected","player_outside_zone","player_returned_zone"].includes(item.event_type));
  $("#game-history").innerHTML = historyEvents.length ? historyEvents.map(item => {
    const affected = players.find(p => p.id === item.player_id);
    const label = item.event_type === "player_found" ? "🔎 Trouvé" : item.event_type === "player_infected" ? "🧟 Contaminé" : item.event_type === "player_outside_zone" ? "⚠️ Sortie de zone" : "✅ Retour dans la zone";
    const detail = item.payload?.reason ? " · " + escapeHtml(item.payload.reason) : "";
    return '<div class="cache-history-row"><span><strong>' + label + '</strong><small>' + escapeHtml(affected?.name || "Joueur") + detail + '</small></span><time>' + new Date(item.created_at).toLocaleTimeString("fr-FR", { hour:"2-digit", minute:"2-digit", second:"2-digit" }) + '</time></div>';
  }).join("") : '<p class="cache-empty">Aucune action enregistrée pour le moment.</p>';
  const isHost = state.session.role === "organizer";
  const events = snapshot.events || [];
  const maxEventId = events.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0);
  if (state.lastEventId === null) state.lastEventId = maxEventId;
  else {
    const freshEvents = events.filter(item => Number(item.id) > state.lastEventId).sort((a,b) => Number(a.id) - Number(b.id));
    for (const item of freshEvents) {
      const affected = players.find(p => p.id === item.player_id);
      if (item.event_type === "player_outside_zone") message("#gps-warning", "⚠️ " + (affected?.name || "Un joueur") + " est sorti de la zone. Délai de tolérance en cours.");
      if (item.event_type === "player_returned_zone") message("#gps-warning", "✅ " + (affected?.name || "Un joueur") + " est revenu dans la zone.");
      if (item.event_type === "player_found") message("#gps-warning", "🔎 " + (affected?.name || "Un joueur") + " a été trouvé.");
      if (item.event_type === "player_infected") message("#gps-warning", "🧟 " + (affected?.name || "Un joueur") + " vient d’être contaminé.");
    }
    state.lastEventId = Math.max(state.lastEventId, maxEventId);
  }
  $("#assign-online").classList.toggle("hidden", !isHost || snapshot.room.status !== "lobby" || players.length < 2);
  $("#edit-assignments").classList.toggle("hidden", !isHost || snapshot.room.status !== "lobby" || players.length < 3);
  const canEdit = isHost && state.manualAssignmentOpen && snapshot.room.status === "lobby" && players.length >= 2;
  $("#manual-assignment").classList.toggle("hidden", !canEdit);
  $("#save-manual-assignment").classList.toggle("hidden", !canEdit);
  if (canEdit) renderManualAssignment(players, snapshot.room);
  const startButton = $("#start-game");
  const connected = players.filter(p => p.status === "connected");
  const blockers = [];
  if (connected.length < 2) blockers.push("au moins 2 joueurs (toi compris)");
  if (expectedCount && connected.length !== expectedCount) blockers.push("joueurs " + connected.length + "/" + expectedCount);
  if (connected.some(p => p.role === "unassigned")) blockers.push("distribuer les rôles");
  if (connected.some(p => !p.locationAllowed || p.online === false || Number(p.accuracyM) > 35 || !p.ready)) blockers.push("GPS et joueurs prêts");
  startButton.classList.toggle("hidden", !isHost || snapshot.room.status !== "lobby");
  startButton.disabled = blockers.length > 0;
  startButton.textContent = blockers.length ? "Lancer la partie · en attente" : "▶ Lancer la partie";
  startButton.title = blockers.join(" · ");
  if (isHost && snapshot.room.status === "lobby") message("#start-help", blockers.length ? "Avant le départ : " + blockers.join(" · ") : "Tout est prêt : lance la partie.");
  $("#pause-game").textContent = snapshot.room.status === "paused" ? "Reprendre la partie" : "Mettre en pause";
  $("#pause-game").classList.toggle("hidden", !isHost || !["running","paused"].includes(snapshot.room.status));
  $("#finish-game").classList.toggle("hidden", !isHost || snapshot.room.status === "finished");
  $("#enable-gps").classList.toggle("hidden", !me || snapshot.room.status === "finished");
  $("#ready-toggle").classList.toggle("hidden", !me || snapshot.room.status !== "lobby" || !me?.locationAllowed || me?.role === "unassigned");
  $("#enable-sound").classList.toggle("hidden", !me || !["hunter","infected","hider","survivor"].includes(me?.role));
  $("#enable-sound").textContent = state.soundEnabled ? "🔔 Son activé" : "🔔 Activer le son";
  $("#sound-volume").value = String(Math.round(state.soundVolume * 100));
  $("#sound-volume-wrap").classList.toggle("hidden", !me || !["hunter","infected","hider","survivor"].includes(me?.role));
  if (snapshot.room.status === "running") {
    const hunter = isHost || ["hunter","infected"].includes(me?.role);
    $("#live-map-wrap").classList.toggle("hidden", !hunter);
    renderLiveMap(snapshot);
  } else $("#live-map-wrap").classList.add("hidden");
  const winner = snapshot.winner || getWinner(players, snapshot.room.mode, snapshot.room.finishedReason === "time");
  if (winner && ["running","finished"].includes(snapshot.room.status)) {
    $("#room-status").textContent = winner === "hunters" || winner === "infected" ? "🏆 Victoire des chasseurs / infectés !" : "🏆 Victoire des joueurs cachés / survivants !";
  }
  if (snapshot.room.status === "finished") $("#room-status").textContent = snapshot.winner ? (snapshot.winner === "hunters" || snapshot.winner === "infected" ? "🏆 Victoire des chasseurs / infectés !" : "🏆 Victoire des joueurs cachés / survivants !") : "🏁 Partie terminée.";
  renderClocks();
}
function renderClocks() {
  const snapshot = state.snapshot;
  if (!snapshot) return;
  const now = Date.now() - state.serverOffset;
  const clockNow = snapshot.room.status === "paused" && snapshot.room.pausedAt
    ? new Date(snapshot.room.pausedAt).getTime() : now;
  const hintAt = snapshot.room.nextHintAt ? new Date(snapshot.room.nextHintAt).getTime() : null;
  const seconds = hintAt ? Math.max(0, Math.ceil((hintAt - clockNow) / 1000)) : null;
  $("#hint-countdown").textContent = seconds === null ? "--:--" : `${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;
  if (snapshot.room.startsAt) {
    const prepRemaining = Math.max(0, Math.ceil((new Date(snapshot.room.startsAt).getTime() - clockNow) / 1000));
    if (prepRemaining > 0 && snapshot.room.status === "running") {
      $("#game-countdown").textContent = "Départ dans " + prepRemaining + " s";
      return;
    }
    const duration = Number(snapshot.room.settings?.durationMinutes || 15) * 60000;
    const elapsed = Math.max(0, clockNow - new Date(snapshot.room.startsAt).getTime() - Number(snapshot.room.pausedTotalMs || 0));
    const remaining = Math.max(0, duration - elapsed);
    $("#game-countdown").textContent = `${String(Math.floor(remaining/60000)).padStart(2,"0")}:${String(Math.floor(remaining/1000)%60).padStart(2,"0")}`;
  }
}
function beep() {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    state.audioContext ||= new AudioCtx();
    if (state.audioContext.state === "suspended") state.audioContext.resume();
    const oscillator = state.audioContext.createOscillator();
    const gain = state.audioContext.createGain();
    oscillator.type = "sine"; oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(.0001, state.audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0001, .18 * state.soundVolume), state.audioContext.currentTime + .03);
    gain.gain.exponentialRampToValueAtTime(.0001, state.audioContext.currentTime + .38);
    oscillator.connect(gain); gain.connect(state.audioContext.destination);
    oscillator.start(); oscillator.stop(state.audioContext.currentTime + .4);
  } catch { /* Le navigateur peut bloquer le son en arrière-plan. */ }
}
async function pollRoom() {
  if (!state.session || state.polling) return;
  state.polling = true;
  try {
    const snapshot = await api("poll", { roomId: state.session.roomId });
    const hint = Number(snapshot.room.hintNumber || 0);
    if (state.lastHintNumber !== null && hint > state.lastHintNumber && state.session.role === "player" &&
      ["hunter","infected"].includes(snapshot.me?.role)) {
      beep();
      message("#gps-warning", "🔔 Nouvel indice GPS disponible sur la carte !");
    }
    state.lastHintNumber = hint;
    renderRoom(snapshot);
    if (snapshot.room.status === "finished" && state.locationWatch !== null) {
      navigator.geolocation?.clearWatch(state.locationWatch); state.locationWatch = null;
      if (state.locationTimer) { clearInterval(state.locationTimer); state.locationTimer = null; }
    }
  } catch (error) {
    message("#gps-warning", error.message + " · Nouvelle tentative automatique…");
  } finally { state.polling = false; }
}
function requestLocation() {
  if (!navigator.geolocation) return message("#gps-warning", "La géolocalisation n'est pas disponible sur cet appareil.");
  message("#gps-warning", "Autorisez la localisation précise lorsque le navigateur le demande.");
  if (state.locationWatch !== null) navigator.geolocation.clearWatch(state.locationWatch);
  if (state.locationTimer) clearInterval(state.locationTimer);
  state.lastLocationSent = 0;
  const onPosition = async position => {
    const now = Date.now();
    if (now - state.lastLocationSent < 4500) return;
    state.lastLocationSent = now;
    const { latitude, longitude, accuracy } = position.coords;
    try {
      const result = await api("location", { roomId: state.session.roomId, latitude, longitude, accuracy });
      if (result.found) message("#gps-warning", "⚠️ " + result.reason + " · ton statut a été mis à jour.");
      else if (result.outsideWarning) message("#gps-warning", "⚠️ Tu sembles sortir de la zone. Reviens à l’intérieur avant la fin du délai !");
      else message("#gps-warning", "📍 GPS actif · précision ±" + Math.round(accuracy) + " m");
      pollRoom();
    } catch (error) { message("#gps-warning", error.message); }
  };
  const onError = error => message("#gps-warning", error.code === 1 ? "Autorise la localisation précise dans les réglages du navigateur." : "Position GPS indisponible. Vérifie le GPS et réessaie.");
  const options = { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 };
  state.locationWatch = navigator.geolocation.watchPosition(onPosition, onError, options);
  // watchPosition peut ne pas rappeler si le joueur reste immobile : on force aussi une mesure périodique.
  navigator.geolocation.getCurrentPosition(onPosition, onError, { ...options, maximumAge: 0 });
  state.locationTimer = setInterval(() => {
    if (document.visibilityState === "visible" && state.session) navigator.geolocation.getCurrentPosition(onPosition, onError, { ...options, maximumAge: 0 });
  }, 7000);
}
function setCreateBusy(busy) { $("#create-room").disabled = busy; $("#create-room").textContent = busy ? "Création du salon…" : "Créer le salon et obtenir un code"; }

$("#game-mode").addEventListener("change", updateSettings);
$("#play-style").addEventListener("change", updateSettings);
$("#draw-zone").addEventListener("click", () => {
  state.drawing = !state.drawing;
  $("#draw-zone").textContent = state.drawing ? "✓ Terminer le tracé" : "✏️ Dessiner la zone";
  setStatus(state.drawing ? "Touchez la carte pour ajouter les points du périmètre. Trois points minimum." : `${state.polygon.length} point(s) enregistré(s).`);
});
$("#undo-point").addEventListener("click", () => { state.polygon.pop(); updatePolygon(); setStatus(`${state.polygon.length} point(s) dans le périmètre.`); });
$("#clear-zone").addEventListener("click", () => { state.polygon = []; updatePolygon(); setStatus("Périmètre effacé."); });
map.on("click", event => {
  if (!state.drawing) return;
  state.polygon.push([event.latlng.lng, event.latlng.lat]);
  updatePolygon(); setStatus(`${state.polygon.length} point(s) ajouté(s). Continuez ou terminez le tracé.`);
});
$("#locate-me").addEventListener("click", () => {
  if (!navigator.geolocation) return setStatus("La géolocalisation n'est pas disponible.");
  setStatus("Recherche de votre position…");
  navigator.geolocation.getCurrentPosition(position => {
    const { latitude, longitude, accuracy } = position.coords;
    map.setView([latitude, longitude], 17);
    if (state.myLocationMarker) map.removeLayer(state.myLocationMarker);
    state.myLocationMarker = L.circleMarker([latitude, longitude], { radius: 9, color: "#fff", weight: 3, fillColor: "#2878d0", fillOpacity: 1 }).addTo(map).bindPopup(`Votre position · précision ±${Math.round(accuracy)} m`).openPopup();
    setStatus(`Position trouvée (précision annoncée ±${Math.round(accuracy)} m).`);
  }, error => setStatus(error.code === 1 ? "Autorisez la localisation dans les réglages du navigateur." : "Position indisponible. Vérifiez le GPS."), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
});

$("#create-room").addEventListener("click", async () => {
  if (state.polygon.length < 3) return message("#setup-message", "Dessinez une zone avec au moins trois points.");
  const config = settings();
  setCreateBusy(true); message("#setup-message", "");
  try {
    const result = await api("create", {
      name: $("#game-name").value.trim() || "Cache-cache TSNT",
      organizerName: $("#organizer-name").value.trim() || "Organisateur",
      mode: config.mode, playStyle: config.playStyle, polygon: state.polygon, settings: config,
    }, null);
    saveSession({ role: "organizer", roomId: result.room.id, code: result.room.code, roomName: result.room.name, organizerToken: result.organizerToken, playerToken: result.playerToken, playerId: result.player.id, playerName: result.player.name });
  } catch (error) { message("#setup-message", error.message); }
  finally { setCreateBusy(false); }
});
$("#join-room").addEventListener("click", async () => {
  const code = $("#join-code").value.trim().toUpperCase();
  const name = $("#join-name").value.trim();
  if (code.length !== 8 || !name) return message("#join-message", "Renseigne le code à 8 caractères et ton prénom.");
  if (!$("#location-consent").checked) return message("#join-message", "Tu dois accepter le partage de position avant de rejoindre la partie.");
  $("#join-room").disabled = true; message("#join-message", "Connexion au salon…");
  try {
    const result = await api("join", { code, name }, null);
    saveSession({ role: "player", roomId: result.room.id, code: result.room.code, roomName: result.room.name, playerId: result.player.id, playerToken: result.playerToken, playerName: name });
  } catch (error) { message("#join-message", error.message); }
  finally { $("#join-room").disabled = false; }
});
$("#enable-gps").addEventListener("click", requestLocation);
$("#ready-toggle").addEventListener("click", async () => {
  try {
    const me = state.snapshot?.me;
    await api("ready", { roomId: state.session.roomId, ready: !me?.ready });
    await pollRoom();
  } catch (error) { message("#gps-warning", error.message); }
});
$("#sound-volume").addEventListener("input", () => {
  state.soundVolume = Number($("#sound-volume").value) / 100;
  sessionStorage.setItem("tsnt-cache-volume", String(state.soundVolume));
});
$("#enable-sound").addEventListener("click", async () => {
  state.soundEnabled = !state.soundEnabled;
  if (state.soundEnabled) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error("Audio indisponible");
      state.audioContext ||= new AudioCtx(); await state.audioContext.resume(); beep();
    } catch { state.soundEnabled = false; message("#gps-warning", "Son indisponible : vérifie les réglages audio du navigateur."); }
  }
  sessionStorage.setItem("tsnt-cache-sound", state.soundEnabled ? "1" : "0");
  $("#enable-sound").textContent = state.soundEnabled ? "🔔 Son activé" : "🔔 Activer le son";
});
$("#edit-assignments").addEventListener("click", () => {
  state.manualAssignmentOpen = !state.manualAssignmentOpen;
  $("#edit-assignments").textContent = state.manualAssignmentOpen ? "Fermer la modification" : "✏️ Modifier les équipes / rôles";
  if (state.snapshot) renderRoom(state.snapshot);
});
$("#save-manual-assignment").addEventListener("click", async () => {
  const players = state.snapshot?.players?.filter(p => p.status === "connected") || [];
  const room = state.snapshot?.room;
  if (!room || players.length < 3) return;
  const teamNames = Array.from($("#manual-assignment").querySelectorAll("[data-manual-team-name]")).map(input => input.value.trim().slice(0,30));
  const assignments = players.map(player => {
    const teamChoice = $("#manual-assignment").querySelector('[data-manual-team="' + player.id + '"]')?.value || "";
    return {
      id: player.id,
      role: $("#manual-assignment").querySelector('[data-manual-role="' + player.id + '"]')?.value,
      team: room.playStyle === "teams" ? teamNames[Number(teamChoice) - 1] : null,
    };
  });
  try {
    await api("assign", { roomId: room.id, assignments });
    state.manualAssignmentOpen = false;
    $("#edit-assignments").textContent = "✏️ Modifier les équipes / rôles";
    message("#gps-warning", "Composition enregistrée.");
    await pollRoom();
  } catch (error) { message("#gps-warning", error.message); }
});
$("#assign-online").addEventListener("click", async () => {
  const players = state.snapshot?.players?.filter(p => p.status === "connected") || [];
  if (players.length < 2) return message("#gps-warning", "Il faut au moins deux joueurs connectés, organisateur compris.");
  try {
    const room = state.snapshot.room, config = room.settings || {};
    const assigned = assignPlayers(players, {
      mode: room.mode, playStyle: room.playStyle,
      hunterCount: config.hunterCount, teamCount: config.teamCount, initialInfected: config.initialInfected,
    });
    await api("assign", { roomId: room.id, assignments: assigned.map(p => ({ id: p.id, role: p.role, team: p.team || null })) });
    message("#gps-warning", "🎲 Rôles distribués ! Chaque joueur voit uniquement son propre rôle.");
    await pollRoom();
  } catch (error) { message("#gps-warning", error.message); }
});
$("#start-game").addEventListener("click", async () => {
  if (!confirm("Lancer la partie ? Tous les joueurs doivent être prêts et avoir activé le GPS.")) return;
  try { const result = await api("start", { roomId: state.session.roomId }); message("#gps-warning", `Départ programmé : ${new Date(result.startsAt).toLocaleTimeString("fr-FR")}.`); await pollRoom(); }
  catch (error) { message("#gps-warning", error.message); }
});
$("#pause-game").addEventListener("click", async () => {
  const action = state.snapshot?.room.status === "paused" ? "resume" : "pause";
  try { await api(action, { roomId: state.session.roomId }); await pollRoom(); }
  catch (error) { message("#gps-warning", error.message); }
});
$("#finish-game").addEventListener("click", async () => {
  if (!confirm("Terminer définitivement cette partie ?")) return;
  try { await api("finish", { roomId: state.session.roomId }); await pollRoom(); }
  catch (error) { message("#gps-warning", error.message); }
});
$("#refresh-room").addEventListener("click", pollRoom);
$("#leave-room").addEventListener("click", async () => {
  if (!confirm("Quitter ce salon sur cet appareil ?")) return;
  try { if (state.session.role === "player") await api("leave", { roomId: state.session.roomId }); }
  catch { /* Le salon peut déjà être fermé. */ }
  clearSession();
});

updateSettings();
state.soundEnabled = false;
sessionStorage.removeItem("tsnt-cache-sound"); // L’audio doit être réactivé par un geste après chaque rechargement.
state.soundVolume = Math.max(0, Math.min(1, Number(sessionStorage.getItem("tsnt-cache-volume") ?? "0.65")));
try {
  const saved = JSON.parse(sessionStorage.getItem("tsnt-cache-session") || "null");
  if (saved?.roomId && (saved.organizerToken || saved.playerToken)) saveSession(saved);
} catch { sessionStorage.removeItem("tsnt-cache-session"); }
