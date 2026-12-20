import { assignPlayers, makeId } from "./engine.js";

const $ = selector => document.querySelector(selector);
const state = { players: [], assigned: [], polygon: [], drawing: false, vertexMarkers: [], polygonLayer: null, myLocationMarker: null };
const map = L.map("cache-map", { zoomControl: true }).setView([46.036, 4.066], 15);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
}).addTo(map);

function updateSettings() {
  const infected = $("#game-mode").value === "infected";
  const teams = $("#play-style").value === "teams";
  $("#infected-count-wrap").classList.toggle("hidden", !infected);
  $("#hunter-count-wrap").classList.toggle("hidden", infected || teams);
  $("#team-count-wrap").classList.toggle("hidden", !teams);
  $("#random-teams").classList.toggle("hidden", !teams);
}
function renderPlayers() {
  const list = $("#players-list");
  if (!state.players.length) {
    list.innerHTML = '<p class="cache-empty">Ajoutez au moins 3 joueurs pour commencer.</p>';
    return;
  }
  list.innerHTML = state.players.map(player => `<div class="cache-player"><span><strong>${escapeHtml(player.name)}</strong> <small>#${state.players.indexOf(player)+1}</small></span><button type="button" data-remove-player="${player.id}" aria-label="Retirer ${escapeHtml(player.name)}">×</button></div>`).join("");
  list.querySelectorAll("[data-remove-player]").forEach(button => button.addEventListener("click", () => {
    state.players = state.players.filter(p => p.id !== button.dataset.removePlayer);
    state.assigned = []; renderPlayers(); renderAssignment();
  }));
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
}
function settings() {
  return {
    mode: $("#game-mode").value,
    playStyle: $("#play-style").value,
    hunterCount: Number($("#hunter-count").value),
    teamCount: Number($("#team-count").value),
    initialInfected: Number($("#infected-count").value)
  };
}
function renderAssignment() {
  const preview = $("#assignment-preview");
  if (!state.assigned.length) { preview.classList.add("hidden"); preview.innerHTML = ""; return; }
  const labels = { hunter:"Chasseur", hider:"Joueur caché", infected:"Infecté", survivor:"Survivant" };
  preview.innerHTML = state.assigned.map(p => `<div class="role-chip"><strong>${escapeHtml(p.name)}</strong><span>${labels[p.role]}${p.team ? " · "+escapeHtml(p.team) : ""}</span></div>`).join("");
  preview.classList.remove("hidden");
}
function addPlayer() {
  const input = $("#player-name"), name = input.value.trim();
  if (!name) return;
  if (state.players.some(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    $("#setup-message").textContent = "Ce prénom est déjà utilisé dans la partie.";
    return;
  }
  state.players.push({ id: makeId(), name });
  input.value = ""; state.assigned = []; renderPlayers(); renderAssignment(); input.focus();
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
        if (state.polygonLayer) state.polygonLayer.setLatLngs(state.polygon.map(([x, y]) => [y, x]));
      });
      marker.on("dragend", () => setStatus(`Point ${index + 1} ajusté. Vous pouvez déplacer les autres points.`));
      return marker;
    });
    if (fit && state.polygon.length >= 3) map.fitBounds(state.polygonLayer.getBounds(), { padding: [24,24] });
  } else {
    state.polygonLayer = null;
  }
}
function setStatus(message) { $("#map-status").textContent = message; }
$("#game-mode").addEventListener("change", updateSettings);
$("#play-style").addEventListener("change", updateSettings);
$("#add-player").addEventListener("click", addPlayer);
$("#player-name").addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); addPlayer(); } });
$("#random-teams").addEventListener("click", () => {
  if (state.players.length < 3) return $("#setup-message").textContent = "Ajoutez au moins 3 joueurs.";
  state.assigned = assignPlayers(state.players, { ...settings(), playStyle: "teams" });
  renderAssignment();
});
$("#assign-roles").addEventListener("click", () => {
  if (state.players.length < 3) return $("#setup-message").textContent = "Il faut au moins 3 joueurs pour préparer une partie.";
  const options = settings();
  if (options.mode === "classic" && options.playStyle === "individual" && options.hunterCount >= state.players.length) {
    return $("#setup-message").textContent = "Il faut garder au moins un joueur caché.";
  }
  state.assigned = assignPlayers(state.players, options);
  renderAssignment();
  $("#setup-message").textContent = "Répartition prête. Les rôles affichés ici servent uniquement à la préparation sur cet appareil.";
});
$("#draw-zone").addEventListener("click", () => {
  state.drawing = !state.drawing;
  $("#draw-zone").textContent = state.drawing ? "✓ Terminer le tracé" : "✏️ Dessiner la zone";
  setStatus(state.drawing ? "Touchez la carte pour ajouter les points du périmètre. Trois points minimum pour fermer la zone." : `${state.polygon.length} point(s) enregistré(s).`);
});
$("#undo-point").addEventListener("click", () => { state.polygon.pop(); updatePolygon(); setStatus(`${state.polygon.length} point(s) dans le périmètre.`); });
$("#clear-zone").addEventListener("click", () => { state.polygon = []; updatePolygon(); setStatus("Périmètre effacé."); });
map.on("click", event => {
  if (!state.drawing) return;
  state.polygon.push([event.latlng.lng, event.latlng.lat]);
  updatePolygon(false); setStatus(`${state.polygon.length} point(s) ajouté(s). Continuez ou terminez le tracé.`);
});
$("#locate-me").addEventListener("click", () => {
  if (!navigator.geolocation) return setStatus("La géolocalisation n'est pas disponible sur cet appareil.");
  setStatus("Recherche de votre position…");
  navigator.geolocation.getCurrentPosition(position => {
    const { latitude, longitude, accuracy } = position.coords;
    map.setView([latitude, longitude], 17);
    if (state.myLocationMarker) map.removeLayer(state.myLocationMarker);
    state.myLocationMarker = L.circleMarker([latitude, longitude], { radius: 9, color: "#fff", weight: 3, fillColor: "#2878d0", fillOpacity: 1 }).addTo(map).bindPopup(`Votre position · précision ±${Math.round(accuracy)} m`).openPopup();
    setStatus(`Position trouvée (précision annoncée ±${Math.round(accuracy)} m). Cette position n'est pas partagée.`);
  }, error => setStatus(error.code === 1 ? "Autorisez la localisation dans les réglages du navigateur." : "Position indisponible. Vérifiez le GPS et réessayez."), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
});
$("#save-setup").addEventListener("click", () => {
  if (state.players.length < 3) return $("#setup-message").textContent = "Ajoutez au moins 3 joueurs.";
  if (!state.assigned.length) return $("#setup-message").textContent = "Répartissez d'abord les rôles.";
  if (state.polygon.length < 3) return $("#setup-message").textContent = "Dessinez une zone avec au moins trois points.";
  const config = {
    name: $("#game-name").value.trim() || "Cache-cache TSNT",
    ...settings(),
    durationMinutes: Number($("#duration").value),
    preparationSeconds: Number($("#prep-time").value),
    graceSeconds: Number($("#grace-time").value),
    players: state.assigned,
    polygon: state.polygon,
    savedAt: new Date().toISOString()
  };
  sessionStorage.setItem("tsnt-cache-cache-setup", JSON.stringify(config));
  $("#setup-message").textContent = "Préparation enregistrée sur cet appareil. La synchronisation multi-téléphones n'est pas encore activée.";
});
updateSettings(); renderPlayers();
