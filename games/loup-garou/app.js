import { ROLE_CATALOG } from "./roles.js";
import { suggestComposition, createGame, startNight, currentNightAction, buildInteractionContext, applyRoleAction, resolveNight, advanceNight, addVote, undoVote, clearVotes, resolveVote, resolveTie, currentDeathReaction, resolveDeathReaction, resolveScapegoatChoice, resolveServanteChoice, castVote, electCaptain, resolveCaptainSuccession, requestJudgeSecondVote } from "./engine.js";
import { mountRoleInteraction } from "./interaction-ui.js";
import { loadSession, saveSession, clearSession } from "./session-store.js";
// Phone ownership rule: players touch it only for their private role reveal; the narrator operates it for the rest of the game.

const root = document.querySelector("#werewolf-app");
let game = null;
let names = [];
let rosterSlots = 5;
let setupStep = "players";
let distributionIndex = 0;
let distributionRevealed = false;
let distributionInProgress = false;
let composition = suggestComposition(names.length);
let voteMode = false;
let voiceEnabled = false;
let lastSpoken = "";
let interactionHandle = null;
let exchangeDurationSeconds = 60;
let captainEnabled = true;
let gardeChampetreEnabled = false;
let exchangeTimerInterval = null;
let exchangeEndsAt = null;
let exchangeUnlocked = true;
let selectedScapegoatIds = [];
let selectedVoterId = null;
let nightTargetMode = null;
let sorceressPending = null;
let tableVisible = false;
let comedianRoleIds = ["voyante", "renard", "corbeau"];
let sectarianGroups = {};
const COMEDIAN_ROLE_OPTIONS = ["voyante", "renard", "corbeau", "salvateur"];

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const role = (id) => ROLE_CATALOG.find((r) => r.id === id);
const totalCards = () => composition.reduce((n, r) => n + r.count, 0);
const activeNames = () => names.map((name) => String(name || "").trim()).filter(Boolean);
const requiredCards = () => activeNames().length + (composition.some((item) => item.roleId === "voleur" && item.count > 0) ? 2 : 0);
const living = () => game.players.filter((p) => p.alive);
const narration = () => {
  if (game.phase === "death-reaction") {
    const reaction = currentDeathReaction(game);
    const hunter = game.players.find((p) => p.id === reaction?.playerId);
    return reaction?.type === "colossus-choice" ? "Le Colosse, éliminé par les Loups-Garous, choisit lequel de ses attaquants il entraîne avec lui." : reaction?.type === "servante-choice" ? "La Servante Dévouée peut prendre secrètement le rôle de la personne éliminée, avant la révélation de sa carte." : reaction?.type === "scapegoat-choice" ? "Le Bouc Émissaire doit choisir qui pourra voter ou non lors de la prochaine journée." : reaction?.type === "captain-succession" ? "Le Capitaine a été éliminé : il doit transmettre son titre." : (hunter?.name || "Le Chasseur") + " vient d’être éliminé et peut encore choisir une cible pour son dernier tir.";
  }
  if (game.phase === "night") {
    const action = currentNightAction(game);
    if (!action) return "Tous les rôles ont agi. Le village peut se réveiller.";
    if (action.roleId === "voyante") return "La Voyante se réveille. Elle me montre du doigt le joueur dont elle veut découvrir le rôle. Narrateur : touchez le joueur désigné sur la table.";
    if (action.roleId === "sorciere") return "La Sorcière se réveille. Veut-elle utiliser une potion ? Pouce en l’air pour oui, pouce en bas pour non.";
    const actorNames = action.actorIds.map((id) => game.players.find((p) => p.id === id)?.name).filter(Boolean);
    return (role(action.roleId)?.name || action.roleId) + " se réveille" +
      (actorNames.length ? " : " + actorNames.join(", ") + "." : ".") +
      " Le narrateur suit les indications et enregistre le choix du joueur.";
  }
  if (game.phase === "second-vote") return "Le Juge Bègue a demandé un second vote. Aucun débat supplémentaire : le village vote immédiatement.";
  return game.history.length ? game.history[game.history.length - 1].text : "Le village attend les instructions du maître du jeu.";
};
const phaseName = () => game.phase === "setup" ? "PRÉPARATION" : game.phase === "night" ? "LA NUIT" : game.phase === "death-reaction" ? "DERNIÈRE ACTION" : game.phase === "captain-election" ? "ÉLECTION DU CAPITAINE" : game.phase === "finished" ? "VICTOIRE" : game.phase === "day-end" ? "FIN DE JOURNÉE" : game.phase === "second-vote" ? "SECOND VOTE" : "LE JOUR";

function setup() {
  const savedSession = loadSession(window.localStorage);
  if (setupStep === "players") { renderPlayerSetup(savedSession); return; }
  root.innerHTML = [
    '<section class="setup-shell">',
    '<header class="brandline"><div class="brand-emblem">☾</div><div><span class="eyebrow">TSNT GAMES</span><h1>Le Loup-Garou</h1></div><span class="build-tag">PRÉPARATION DE LA PARTIE</span></header>',
    '<div class="setup-grid">',
    '<section class="setup-card"><div class="section-kicker">01 — LES OPTIONS</div><h2>Règles de la partie</h2><p>' + activeNames().length + ' joueurs autour de la table. Tu peux revenir modifier la liste si besoin.</p><div class="exchange-setup"><label><input id="captain-enabled" type="checkbox" checked> Élection d’un Capitaine (voix double et succession)</label><small>Élection publique au premier jour ; le Capitaine départage les égalités.</small><label><input id="garde-champetre-enabled" type="checkbox"> Activer le Garde Champêtre (cartes Événement physiques)</label><small>Le Capitaine nomme un joueur vivant différent de lui ; le rôle nécessite les cartes Nouvelle Lune.</small><label for="exchange-duration">Temps d’échange avant le vote</label><select id="exchange-duration"><option value="0">Sans minuterie</option><option value="30">30 secondes</option><option value="60" selected>1 minute (par défaut)</option><option value="90">1 min 30</option><option value="120">2 minutes</option><option value="180">3 minutes</option><option value="300">5 minutes</option><option value="600">10 minutes</option></select><small>Ce temps démarre automatiquement au réveil du village, chaque journée.</small></div></section>',
    '<section class="setup-card"><div class="section-kicker">02 — LES PERSONNAGES</div><h2>Composer la partie</h2><p>La composition est suggérée selon le nombre de joueurs. Tu peux modifier les cartes avant la distribution.</p>',
    '<div class="composition-tools"><button id="auto" class="soft-button">↻ Composition conseillée</button><b id="card-count">' + totalCards() + ' / ' + requiredCards() + '</b></div>',
    '<div id="composition">' + compositionRows() + '</div>' + (composition.some((item) => item.roleId === "comedien" && item.count > 0) ? '<div class="exchange-setup"><label for="comedian-roles">Les 3 rôles proposés au Comédien</label><select id="comedian-roles" multiple size="4">' + COMEDIAN_ROLE_OPTIONS.map((id) => '<option value="' + id + '" ' + (comedianRoleIds.includes(id) ? 'selected' : '') + '>' + esc(role(id).name) + '</option>').join('') + '</select><small>Choisis exactement trois jetons de pouvoirs compatibles. Chaque pouvoir pourra être utilisé une fois. Si un rôle choisi figure aussi dans la composition, sa carte sera remplacée par un Simple Villageois.</small></div>' : '') + (composition.some((item) => item.roleId === "abominable-sectaire" && item.count > 0) ? sectarianSetupRows() : '') + '<div class="composition-footer"><span id="status"></span><button id="add-role" class="soft-button">＋ Ajouter un rôle</button></div></section>',
    '</div><footer class="setup-bottom"><button id="back-players" class="soft-button">← Modifier les joueurs</button><div><b>Partie locale sur cet appareil</b><small>Le téléphone circulera entre les joueurs pour la distribution secrète.</small></div>' + (savedSession ? '<button id="resume-game" class="soft-button">↻ Reprendre la partie sauvegardée</button>' : '') + '<button id="start" class="gold-button">Distribuer les rôles →</button></footer>',
    '<p class="setup-footnote">Chaque joueur découvrira son rôle seul, puis passera le téléphone au suivant.</p></section>'
  ].join("");
  $("#resume-game")?.addEventListener("click", resumeSavedGame);
  $("#back-players").addEventListener("click", () => { setupStep = "players"; setup(); });
  $("#exchange-duration").value = String(exchangeDurationSeconds);
  $("#captain-enabled").checked = captainEnabled;
  $("#garde-champetre-enabled").checked = gardeChampetreEnabled;
  $("#garde-champetre-enabled").disabled = !captainEnabled;
  $("#captain-enabled").addEventListener("change", (e) => { captainEnabled = e.target.checked; if (!captainEnabled) gardeChampetreEnabled = false; $("#garde-champetre-enabled").checked = gardeChampetreEnabled; $("#garde-champetre-enabled").disabled = !captainEnabled; });
  $("#garde-champetre-enabled").addEventListener("change", (e) => { gardeChampetreEnabled = e.target.checked; });
  $("#exchange-duration").addEventListener("change", (e) => { exchangeDurationSeconds = Number(e.target.value); });
  $("#auto").onclick = () => { composition = suggestComposition(activeNames().length); setup(); };
  $("#add-role").onclick = () => {
    const next = ROLE_CATALOG.find((r) => r.id !== "simple-villageois" && r.category !== "office" && !composition.some((x) => x.roleId === r.id));
    if (next) { composition.push({roleId:next.id,count:1}); setup(); }
  };
  $("#comedian-roles")?.addEventListener("change", (e) => { comedianRoleIds = [...e.target.selectedOptions].map((option) => option.value); status(); });
  $("#sectarian-groups")?.addEventListener("change", (e) => { const name = e.target.dataset.sectarianName; if (name) sectarianGroups[name] = e.target.value; });
  $("#composition").addEventListener("change", (e) => {
    const row = e.target.closest("[data-index]");
    if (!row) return;
    const item = composition[Number(row.dataset.index)];
    const previousRoleId = item.roleId;
    if (e.target.matches("select")) item.roleId = e.target.value;
    if (e.target.matches("input")) item.count = Math.max(0, Math.min(24, Number(e.target.value) || 0));
    if (e.target.matches("select") || previousRoleId === "comedien" || item.roleId === "comedien" || previousRoleId === "abominable-sectaire" || item.roleId === "abominable-sectaire") setup();
    else status();
  });
  $("#composition").addEventListener("click", (e) => {
    const row = e.target.closest("[data-index]");
    if (!row) return;
    if (e.target.matches("[data-remove]")) { composition.splice(Number(row.dataset.index),1); setup(); }
    if (e.target.matches("[data-step]")) {
      const input = row.querySelector("input");
      input.value = Math.max(0, Number(input.value) + Number(e.target.dataset.step));
      input.dispatchEvent(new Event("change",{bubbles:true}));
    }
  });
  $("#start").onclick = () => {
    try {
      const clean = activeNames();
      if (clean.length < 5) throw new Error("Il faut au moins 5 joueurs avec un prénom renseigné.");
      if (new Set(clean.map((name) => name.toLocaleLowerCase("fr-FR"))).size !== clean.length) throw new Error("Chaque joueur doit avoir un prénom différent.");
      names = clean;
      game = createGame(names, composition, { captainEnabled, gardeChampetreEnabled, comedianRoleIds, sectarianGroups: names.map((name,index) => sectarianGroups[name] || (index % 2 === 0 ? "A" : "B")) });
      game.phase = "setup";
      distributionIndex = 0;
      distributionRevealed = false;
      distributionInProgress = true;
      renderDistribution();
    } catch (e) { $("#status").textContent = e.message; $("#status").classList.add("error"); }
  };
  status();
}
function renderPlayerSetup(savedSession = null) {
  rosterSlots = Math.max(5, Math.min(24, Math.max(rosterSlots, names.length)));
  root.innerHTML = '<section class="player-setup-shell">' +
    '<header class="brandline"><div class="brand-emblem">☾</div><div><span class="eyebrow">TSNT GAMES</span><h1>Le Loup-Garou</h1></div><span class="build-tag">ÉTAPE 1 SUR 2</span></header>' +
    '<div class="player-setup-heading"><span class="section-kicker">LE VILLAGE SE RASSEMBLE</span><h2>Installez les joueurs autour de la table</h2><p>Inscris les prénoms dans l’ordre où les joueurs sont assis. Tu peux ajouter ou retirer des places.</p></div>' +
    '<div class="roster-table-card"><div class="roster-table-visual"><div class="roster-round-table"><span>☾</span><b>LA TABLE</b><small>TSNT GAMES</small></div><div class="roster-seat-preview">' + rosterSeats() + '</div></div>' +
    '<div class="roster-list-heading"><b>Les joueurs</b><span id="player-count">' + activeNames().length + ' inscrit(s)</span></div><div id="roster-list">' + rosterRows() + '</div>' +
    '<div class="roster-actions"><button id="add-player" class="soft-button">＋ Ajouter un joueur</button><button id="next-to-composition" class="gold-button">Valider les joueurs →</button></div><p id="roster-status" class="roster-status">Minimum 5 joueurs · Maximum 24 joueurs</p></div>' +
    (savedSession ? '<div class="resume-hint"><button id="resume-game" class="soft-button">↻ Reprendre la partie sauvegardée</button></div>' : '') +
    '<p class="setup-footnote">Les prénoms sont affichés dans cet ordre pendant la distribution des rôles.</p></section>';
  $("#resume-game")?.addEventListener("click", resumeSavedGame);
  $("#roster-list").addEventListener("input", (event) => {
    const input = event.target.closest("[data-player-name]");
    if (!input) return;
    names[Number(input.dataset.playerName)] = input.value;
    refreshRosterPreview();
  });
  $("#roster-list").addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-player]");
    if (!remove) return;
    const index = Number(remove.dataset.removePlayer);
    names.splice(index, 1);
    rosterSlots = Math.max(5, rosterSlots - 1);
    setup();
  });
  $("#add-player").addEventListener("click", () => {
    if (rosterSlots >= 24) return;
    rosterSlots += 1;
    setup();
    const last = root.querySelector('[data-player-name="' + (rosterSlots - 1) + '"]');
    last?.focus();
  });
  $("#next-to-composition").addEventListener("click", () => {
    const clean = activeNames();
    const statusNode = $("#roster-status");
    if (clean.length < 5) { statusNode.textContent = "Renseigne au moins 5 prénoms pour continuer."; statusNode.classList.add("error"); return; }
    if (new Set(clean.map((name) => name.toLocaleLowerCase("fr-FR"))).size !== clean.length) { statusNode.textContent = "Chaque joueur doit avoir un prénom différent."; statusNode.classList.add("error"); return; }
    names = clean;
    rosterSlots = Math.max(5, names.length);
    composition = suggestComposition(names.length);
    setupStep = "composition";
    setup();
  });
}
function rosterRows() {
  return Array.from({length: rosterSlots}, (_, index) => '<div class="roster-row"><span class="roster-number">' + String(index + 1).padStart(2, "0") + '</span><input data-player-name="' + index + '" type="text" maxlength="24" autocomplete="off" placeholder="Prénom du joueur ' + (index + 1) + '" value="' + esc(names[index] || "") + '"><button type="button" data-remove-player="' + index + '" class="remove-role" aria-label="Retirer le joueur ' + (index + 1) + '">×</button></div>').join("");
}
function rosterSeats() {
  return Array.from({length: rosterSlots}, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / rosterSlots;
    const x = 50 + Math.cos(angle) * 44;
    const y = 50 + Math.sin(angle) * 42;
    return '<span class="roster-seat" style="--x:' + x + '%;--y:' + y + '%"><b>' + (index + 1) + '</b><small>' + esc(names[index] || "Place libre") + '</small></span>';
  }).join("");
}
function refreshRosterPreview() {
  const count = $("#player-count"), preview = root.querySelector(".roster-seat-preview");
  if (count) count.textContent = activeNames().length + " inscrit(s)";
  if (preview) preview.innerHTML = rosterSeats();
  const statusNode = $("#roster-status");
  if (statusNode) { statusNode.textContent = "Minimum 5 joueurs · Maximum 24 joueurs"; statusNode.classList.remove("error"); }
}
function $(s) { return root.querySelector(s); }
function sectarianGroupOptions() {
  return names.map((name,index) => {
    const selected = sectarianGroups[name] || (index % 2 === 0 ? "A" : "B");
    return '<label class="sectarian-row">' + esc(name) + '<select data-sectarian-name="' + esc(name) + '"><option value="A" ' + (selected === "A" ? "selected" : "") + '>Groupe A</option><option value="B" ' + (selected === "B" ? "selected" : "") + '>Groupe B</option></select></label>';
  }).join("");
}
function sectarianSetupRows() {
  return '<div class="exchange-setup"><b>Répartition des deux groupes du Sectaire</b><small>Choisis librement le groupe public de chaque joueur avant la distribution des rôles.</small><div id="sectarian-groups">' + sectarianGroupOptions() + '</div></div>';
}
function compositionRows() {
  return composition.map((item,i) => '<div class="composition-row" data-index="' + i + '"><select>' +
    ROLE_CATALOG.filter((r) => r.category !== "office").map((r) => '<option value="' + r.id + '"' + (r.id === item.roleId ? " selected" : "") + '>' + esc(r.name) + '</option>').join("") +
    '</select><div class="stepper"><button type="button" data-step="-1">−</button><input type="number" min="0" max="24" value="' + item.count + '"><button type="button" data-step="1">＋</button></div><button type="button" data-remove class="remove-role">×</button></div>').join("");
}
function status() {
  const count = totalCards(), target = requiredCards();
  const node = $("#status"), badge = $("#card-count"), button = $("#start");
  if (node) { node.textContent = count === target ? "✓ Nombre de cartes correct" : count < target ? "Il manque " + (target-count) + " carte(s)" : (count-target) + " carte(s) en trop"; node.classList.toggle("error", count !== target); }
  if (badge) badge.textContent = count + " / " + target + " cartes";
  if (button) button.disabled = count !== target || activeNames().length < 5;
}
function renderDistribution() {
  if (!game) return;
  const player = game.players[distributionIndex];
  const finished = distributionIndex >= game.players.length;
  const progress = Math.min(distributionIndex + (distributionRevealed ? 1 : 0), game.players.length);
  root.innerHTML = '<section class="distribution-shell"><header class="brandline"><div class="brand-emblem">☾</div><div><span class="eyebrow">TSNT GAMES</span><h1>Distribution secrète</h1></div><span class="build-tag">ÉTAPE 3 SUR 3</span></header><div class="distribution-card"><div class="distribution-progress"><span>JOUEUR ' + (finished ? game.players.length : distributionIndex + 1) + ' / ' + game.players.length + '</span><div><i style="width:' + (progress / game.players.length * 100) + '%"></i></div></div>' + (finished ? '<div class="distribution-finished"><span class="distribution-icon">✓</span><span class="section-kicker">TOUS LES RÔLES SONT DISTRIBUÉS</span><h2>La partie peut commencer</h2><p>Rends le téléphone au maître du jeu. Les rôles restent secrets.</p><button id="finish-distribution" class="gold-button full-width">Terminer la distribution →</button></div>' : '<div class="distribution-player"><span class="distribution-icon">♙</span><span class="section-kicker">PASSE LE TÉLÉPHONE À</span><h2>' + esc(player.name) + '</h2><p>' + (distributionRevealed ? "Regarde ton rôle discrètement. Mémorise-le, puis masque-le avant de passer le téléphone." : "Assure-toi que personne d’autre ne regarde l’écran.") + '</p></div>' + (distributionRevealed ? '<div class="distribution-role"><span class="role-seal">' + (player.camp === "loups" ? "♟" : "♙") + '</span><small>' + esc(String(player.camp).toUpperCase()) + '</small><h3>' + esc(player.roleName) + '</h3><p>' + esc(role(player.roleId)?.summary || "Observe le déroulement de la partie et suis les consignes du maître du jeu.") + '</p></div><button id="hide-and-next" class="gold-button full-width">Masquer et passer au joueur suivant →</button>' : '<button id="reveal-role" class="gold-button full-width">Dévoiler mon rôle</button>') + '<p class="distribution-privacy">Ton rôle est privé. Ne montre pas cette carte aux autres joueurs.</p>') + '</div><p class="setup-footnote">La révélation est individuelle. Le rôle se masque automatiquement avant le joueur suivant.</p></section>';
  $("#reveal-role")?.addEventListener("click", () => { distributionRevealed = true; renderDistribution(); });
  $("#hide-and-next")?.addEventListener("click", () => { distributionIndex += 1; distributionRevealed = false; renderDistribution(); });
  $("#finish-distribution")?.addEventListener("click", () => { distributionInProgress = false; setupStep = "composition"; renderGame(); });
  persistGame();
}
function renderGame() {
  if (interactionHandle) { interactionHandle.close(); interactionHandle = null; }
  const last = narration();
  const tableRequired = Boolean(nightTargetMode) || voteMode;
  const showTable = tableVisible || tableRequired;
  root.innerHTML = [
    '<section class="game-shell ' + (game.phase === "night" ? "night-scene" : "day-scene") + '"><header class="game-topbar"><div class="game-brand"><span class="brand-emblem small">☾</span><div><b>TSNT GAMES</b><small>LE LOUP-GAROU</small></div></div>',
    '<div class="phase-chip ' + (game.phase === "night" ? "night" : game.phase === "finished" ? "finished" : "day") + '">' + phaseName() + '</div>',
    '<div class="topbar-actions"><span class="living-counter">' + living().length + ' <small>/ ' + game.players.length + ' en vie</small></span><button class="table-toggle" id="table-toggle" ' + (tableRequired ? 'disabled' : '') + '>' + (tableRequired ? '👥 Table nécessaire' : showTable ? '✕ Masquer la table' : '👥 Voir la table') + '</button><button class="voice-toggle ' + (voiceEnabled ? "is-on" : "") + '" id="voice-toggle">' + (voiceEnabled ? "Voix ON" : "Voix OFF") + '</button><button class="icon-button" id="restart">↺</button></div></header>',
    '<div class="table-layout ' + (showTable ? "table-visible" : "table-hidden") + '"><section class="table-stage"><div class="village-table"><div class="table-center"><div class="center-moon">' + (game.phase === "night" ? "☾" : "☀") + '</div><span>' + phaseName() + '</span><strong>' + (game.phase === "setup" ? "Les rôles sont distribués" : game.phase === "night" ? "Le village dort" : game.phase === "death-reaction" ? "Le Chasseur agit" : game.phase === "finished" ? "Partie terminée" : "Place au débat") + '</strong><small>' + (game.phase === "night" ? "Nuit " + game.day : "Journée " + game.day) + '</small></div>',
    game.players.map(seat).join(""), '</div><div class="table-legend">Téléphone réservé au narrateur : touchez une carte pour voir le rôle · En mode vote, enregistrez les voix ici</div></section>',
    '<aside class="control-panel"><span class="section-kicker">TON RÔLE : MAÎTRE DU JEU</span><div class="narration-box"><span>NARRATION</span><p>' + esc(last) + '</p></div>',
    controls(), '<div class="panel-bottom"><button class="text-button" id="history">Journal de partie</button><button class="text-button" id="new-game">Nouvelle partie</button></div></aside></div><div id="modal"></div></section>'
  ].join("");
  bindGame();
  updateExchangeDisplay();
  persistGame();
  speakNarration();
}
function speakNarration() {
  const line = narration();
  if (!voiceEnabled || line === lastSpoken || !("speechSynthesis" in window)) return;
  lastSpoken = line;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = "fr-FR";
  utterance.rate = 0.92;
  window.speechSynthesis.speak(utterance);
}
function seat(player,index) {
  const a = -Math.PI/2 + index * Math.PI*2/game.players.length;
  const x = 50 + Math.cos(a)*43, y = 50 + Math.sin(a)*41;
  return '<button class="player-seat ' + (!player.alive ? "is-dead" : "") + '" data-player="' + player.id + '" style="--x:' + x + '%;--y:' + y + '%"><span class="seat-avatar">' + (!player.alive ? "†" : "♙") + '</span><span class="seat-name">' + esc(player.name) + '</span><span class="seat-role">' + esc(player.publiclyKnown || !player.alive ? player.roleName : "Rôle secret") + '</span>' + (player.publiclyKnown ? '<span class="seat-votes">Identité connue</span>' : "") + (player.sectarianGroup ? '<span class="seat-votes">Groupe ' + player.sectarianGroup + '</span>' : "") + (player.silenced ? '<span class="seat-votes">Silencieux</span>' : "") + (player.vagabond ? '<span class="seat-votes">Vagabond</span>' : "") + (player.votes ? '<span class="seat-votes">' + (player.votes + (player.crowVotes||0)) + ' voix</span>' : "") + '</button>';
}
function isAllowedVoter(player) {
  if(player.canVote===false)return false;
  const restriction=game.scapegoatRestriction;
  if(!restriction||restriction.day!==game.day)return true;
  const selected=restriction.playerIds.includes(player.id);
  return restriction.mode==="allow"?selected:!selected;
}
function spiritismPanel() {
  return (game.pendingSpiritisms || []).map((session,index) => {
    const spirite = game.players.find(player => player.id === session.spiriteId)?.name || "inconnu";
    const answerer = session.answererId ? game.players.find(player => player.id === session.answererId)?.name || "inconnu" : null;
    return '<div class="selection-count">Spiritisme n°' + session.cardNumber + ' : le Spirite ' + esc(spirite) + ' pose la question de la carte physique. ' + (answerer ? "Le premier joueur éliminé, " + esc(answerer) + ", répond par oui ou non." : "En attente du premier joueur éliminé pour répondre.") + '<button class="soft-button full-width" data-spiritism-done="' + index + '" ' + (!answerer ? "disabled" : "") + '>Confirmer la réponse et terminer cette séance</button></div>';
  }).join("");
}
function controls() {
  if (game.phase === "setup") return '<button class="gold-button full-width" id="begin-night">Commencer la première nuit →</button>';
  if (game.phase === "night") {
    const action = currentNightAction(game);
    if (!action) return '<div class="action-card"><b>La nuit est terminée</b><p>Toutes les actions prévues ont été traitées.</p><button class="gold-button full-width" id="resolve-night">Réveiller le village →</button></div>';
    const r = role(action.roleId), actors = action.actorIds.map((id) => game.players.find((p)=>p.id===id)?.name).filter(Boolean);
    const interactive = ["sorciere","voyante","cupidon","renard","chasseur","joueur-de-flute","corbeau","loup-garou","salvateur","infect-pere-des-loups","grand-mechant-loup","loup-garou-blanc","voleur","enfant-sauvage","petite-fille-detection","chien-loup","deux-soeurs","trois-freres","juge-begue","comedien","singe-savant","puissante-mere-des-loups","pyromane","gitane"].includes(action.roleId);
    if (action.roleId === "voyante") return nightTargetMode === "seer" ? '<div class="action-card narrator-role-card"><span class="section-kicker">LA VOYANTE CHOISIT</span><h2>Touche le joueur désigné</h2><p>La carte s’affichera en grand. Montre-la uniquement à la Voyante.</p><button class="soft-button full-width" id="cancel-seer">Annuler</button></div>' : '<div class="action-card narrator-role-card"><span class="section-kicker">ACTION DE LA VOYANTE</span><h2>La Voyante se réveille</h2><p>Lis la consigne à voix haute. La Voyante désigne un joueur du doigt, puis touche sa place sur le plateau pour afficher sa carte en grand.</p><button class="gold-button full-width" id="start-seer">👁️ Attendre la désignation</button></div>';
    if (action.roleId === "sorciere") return sorceressPanel();
    return '<div class="action-card"><span class="section-kicker">PROCHAIN RÔLE</span><h2>' + esc(r?.name || action.roleId) + '</h2><p>' + esc(actors.join(", ")) + '</p>' +
      (interactive ? '<button class="gold-button full-width" id="interact">Ouvrir les choix du narrateur →</button>' : '<p>Pas d’interaction disponible pour ce rôle dans cette version.</p><button class="soft-button full-width" id="skip">Passer ce rôle</button>') + '</div>';
  }
  if (game.phase === "captain-election") return '<div class="action-card"><span class="section-kicker">PREMIER JOUR</span><h2>Élection du Capitaine</h2><p>Après le vote public du village, désigne ici la personne élue. Sa voix comptera double et elle départagera les égalités.</p>' + living().map(p => '<button class="soft-button full-width" data-elect-captain="' + p.id + '">' + esc(p.name) + '</button>').join("") + '</div>';
  if (game.phase === "day" || game.phase === "second-vote") {
    const secondRound = game.phase === "second-vote";
    const total = game.players.reduce((n,p)=>n+(p.votes||0),0);
    const restricted = game.scapegoatRestriction?.day === game.day || Boolean(game.captainId && game.players.find(p=>p.id===game.captainId)?.alive);
    const voterHint = secondRound ? "Second vote immédiat : aucun débat supplémentaire. Votez parmi les joueurs encore en vie." : restricted ? (selectedVoterId ? "Votant sélectionné : " + (game.players.find(p=>p.id===selectedVoterId)?.name || "") + ". Touche maintenant la personne visée." : "Touche d’abord le votant, puis la personne qu’il désigne. Le vote du Capitaine compte double.") : "Le village discute avant de passer au vote. Tu peux écourter le temps si tout le monde est prêt.";
    const spiritismCard = spiritismPanel();
    const gardeHolder = game.players.find((p) => p.id === game.gardeChampetreId && p.alive);
    const gardeChampetreCard = secondRound || !game.gardeChampetreEnabled ? "" : gardeHolder
      ? '<div class="selection-count">Garde Champêtre : ' + esc(gardeHolder.name) + (game.day <= (game.gardeChampetreAppointedDay || 0) ? '<small>Il pourra annoncer une carte à partir du prochain jour.</small>' : game.gardeChampetreLastEventDay === game.day ? '<small>La carte Événement du jour a déjà été annoncée.</small>' : '<button class="soft-button full-width" id="garde-announce">Annoncer une carte Événement</button>') + '<button class="soft-button full-width" id="garde-revoke">Révoquer le Garde Champêtre</button></div>'
      : '<div class="selection-count">Le Capitaine doit nommer un Garde Champêtre.</div>' + living().filter((p) => p.id !== game.captainId).map((p) => '<button class="soft-button full-width" data-garde-appoint="' + p.id + '">Nommer ' + esc(p.name) + '</button>').join("");
    return '<div class="action-card">' + spiritismCard + gardeChampetreCard + (secondRound ? '<div class="selection-count">Le Juge Bègue a demandé un second vote. Pas de nouveau débat.</div>' : '<div class="exchange-clock-card"><span>TEMPS D’ÉCHANGE</span><strong id="exchange-clock">' + formatExchangeTime(exchangeRemaining()) + '</strong><small id="exchange-status">' + (exchangeUnlocked ? "Le village peut voter" : "Le village discute…") + '</small></div>') + '<div class="vote-total"><span>Voix enregistrées</span><b>' + total + '</b></div><p>' + voterHint + '</p>' + (game.scapegoatRestriction?.day === game.day ? '<p class="selection-count">Restriction du Bouc Émissaire active : ' + (game.scapegoatRestriction.mode === "allow" ? "seuls les joueurs désignés peuvent voter." : "les joueurs désignés ne peuvent pas voter.") + '</p>' : game.captainId ? '<p class="selection-count">Le Capitaine dispose d’une voix double.</p>' : '') + (!secondRound ? '<button class="soft-button full-width" id="judge-signal" ' + (game.judgeSecondVoteRequested ? "disabled" : "") + '>' + (game.judgeSecondVoteRequested ? "✓ Signal secret enregistré" : "Enregistrer un signal secret") + '</button>' : '') + '<button class="' + (voteMode ? "gold-button" : "soft-button") + ' full-width" id="vote-mode">' + (voteMode ? "✓ Mode vote activé" : secondRound ? "Activer le second vote" : exchangeUnlocked ? "Activer le mode vote" : "Passer au vote maintenant") + '</button><div class="vote-actions"><button class="soft-button" id="undo">Annuler une voix</button><button class="soft-button" id="clear">Effacer</button></div><button class="gold-button full-width" id="resolve-vote" ' + (voteMode ? '' : 'disabled') + '>' + (secondRound ? "Terminer le second vote →" : "Terminer le vote →") + '</button></div>';
  }
  if (game.phase === "death-reaction") {
    const reaction = currentDeathReaction(game);
    const hunter = game.players.find((p) => p.id === reaction?.playerId);
    const targets = living().filter((p) => p.id !== reaction?.playerId);
    if (reaction?.type === "colossus-choice") {
      const colossus = game.players.find((p) => p.id === reaction.playerId);
      const attackers = (reaction.wolfIds || []).map((id) => game.players.find((p) => p.id === id)).filter((p) => p?.alive);
      return '<div class="action-card hunter-reaction-card"><span class="section-kicker">DERNIÈRE RIPOSTE</span><h2>Le Colosse</h2><p>' + esc(colossus?.name || "Le Colosse") + ' a été éliminé par les Loups-Garous. Il choisit un de ses attaquants à entraîner avec lui.</p>' + attackers.map((p) => '<button class="soft-button full-width" data-colossus-target="' + p.id + '">' + esc(p.name) + '</button>').join("") + '</div>';
    }
    if (reaction?.type === "servante-choice") {
      const victim = game.players.find((p) => p.id === reaction.victimId);
      return '<div class="action-card hunter-reaction-card"><span class="section-kicker">AVANT LA RÉVÉLATION</span><h2>La Servante Dévouée</h2><p>' + esc(victim?.name || "La personne éliminée") + ' vient d’être éliminé(e) par le village. La Servante peut prendre son rôle sans connaître son identité.</p><div class="vote-actions"><button class="soft-button" id="servante-decline">Garder mon rôle</button><button class="gold-button" id="servante-take">Prendre son rôle</button></div></div>';
    }
    if (reaction?.type === "captain-succession") return '<div class="action-card hunter-reaction-card"><span class="section-kicker">TRANSMISSION DU TITRE</span><h2>Choisir le nouveau Capitaine</h2><p>Le Capitaine éliminé désigne son successeur.</p>' + targets.map(p => '<button class="soft-button full-width" data-captain-successor="' + p.id + '">' + esc(p.name) + '</button>').join("") + '</div>';
    if (reaction?.type === "scapegoat-choice") {
      return '<div class="action-card hunter-reaction-card"><span class="section-kicker">DERNIÈRE PRÉROGATIVE</span><h2>Le choix du Bouc Émissaire</h2><p>Sélectionne les joueurs concernés, puis indique s’ils pourront voter ou s’ils seront privés de vote à la prochaine journée.</p><div class="hunter-targets">' + targets.map((p) => '<button class="soft-button full-width ' + (selectedScapegoatIds.includes(p.id) ? 'is-selected' : '') + '" data-scapegoat-player="' + p.id + '">' + (selectedScapegoatIds.includes(p.id) ? '✓ ' : '') + esc(p.name) + '</button>').join("") + '</div><p class="selection-count">' + selectedScapegoatIds.length + ' joueur(s) sélectionné(s)</p><div class="vote-actions"><button class="soft-button" id="scapegoat-allow" ' + (!selectedScapegoatIds.length ? 'disabled' : '') + '>Seuls eux votent</button><button class="gold-button" id="scapegoat-forbid" ' + (!selectedScapegoatIds.length ? 'disabled' : '') + '>Ils ne votent pas</button></div></div>';
    }
    return '<div class="action-card hunter-reaction-card"><span class="section-kicker">RÉACTION APRÈS ÉLIMINATION</span><h2>Dernier tir du Chasseur</h2><p>' + esc(hunter?.name || "Le Chasseur") + ' a été éliminé. Il peut entraîner un autre joueur avec lui.</p><div class="hunter-targets">' + targets.map((p) => '<button class="soft-button full-width" data-hunter-target="' + p.id + '">' + esc(p.name) + '</button>').join("") + '</div></div>';
  }
  if (game.phase === "day-end") {
    const spiritismEnd = spiritismPanel();
    if (game.tiePlayerIds?.length) return '<div class="action-card">' + spiritismEnd + '<h2>Égalité !</h2><p>Choisis le joueur éliminé après le départage.</p>' + game.tiePlayerIds.map((id)=>'<button class="soft-button full-width" data-tie="' + id + '">' + esc(game.players.find((p)=>p.id===id).name) + '</button>').join("") + '</div>';
    return '<div class="action-card">' + spiritismEnd + '<h2>La journée est terminée</h2><button class="gold-button full-width" id="begin-night">Commencer la nuit suivante →</button></div>';
  }
  if (game.phase === "finished") return '<div class="action-card winner-card"><h2>' + (game.winner==="ange"?"Victoire de l’Ange":game.winner==="amoureux"?"Victoire des amoureux":game.winner==="abominable-sectaire"?"Victoire de l’Abominable Sectaire":game.winner==="village"?"Victoire du village":game.winner==="joueur-de-flute"?"Victoire du Joueur de Flûte":game.winner==="loup-garou-blanc"?"Victoire du Loup-Garou Blanc":"Victoire des loups") + '</h2><p>La partie est terminée. Touchez les cartes pour revoir les rôles.</p><button class="gold-button full-width" id="new-game">Rejouer →</button></div>';
  return "";
}
function sorceressPanel() {
  const action = currentNightAction(game);
  const actor = game.players.find((p) => p.id === action?.actorIds?.[0]);
  if (!actor) return "";
  actor.potions = actor.potions || { save: true, kill: true };
  const canSave = Boolean(game.night.wolfVictimId && actor.potions.save && !game.night.saved && !sorceressPending?.save);
  const canKill = Boolean(actor.potions.kill && !sorceressPending?.targetId);
  if (!sorceressPending) {
    return '<div class="action-card narrator-role-card"><span class="section-kicker">ACTION DE LA SORCIÈRE</span><h2>La Sorcière se réveille</h2><p>Demande-lui : « Veux-tu utiliser une potion ? »</p><div class="sorceress-yes-no"><button class="gold-button full-width" id="witch-yes"><span>👍</span> OUI, UTILISER UNE POTION</button><button class="soft-button full-width" id="witch-no"><span>👎</span> NON, NE RIEN FAIRE</button></div></div>';
  }
  if (sorceressPending.stage === "choose") {
    return '<div class="action-card narrator-role-card"><span class="section-kicker">CHOIX DE LA POTION</span><h2>Quelle potion souhaite-t-elle utiliser ?</h2>' +
      (canSave ? '<button class="gold-button full-width" id="witch-save">🧪 Potion de vie — sauver ' + esc(game.players.find(p => p.id === game.night.wolfVictimId)?.name || "la victime") + '</button>' : '<p class="selection-count">Potion de vie indisponible cette nuit.</p>') +
      (canKill ? '<button class="gold-button full-width" id="witch-kill">☠️ Potion de mort — choisir une victime</button>' : '<p class="selection-count">Potion de mort déjà utilisée.</p>') +
      '<button class="soft-button full-width" id="witch-finish">Ne rien utiliser de plus →</button></div>';
  }
  if (sorceressPending.stage === "target") {
    return '<div class="action-card narrator-role-card"><span class="section-kicker">POTION DE MORT</span><h2>La Sorcière désigne une victime</h2><p>Touche sur le plateau le joueur qu’elle montre du doigt.</p><button class="soft-button full-width" id="witch-cancel-target">Annuler le choix</button></div>';
  }
  if (sorceressPending.stage === "confirm") {
    const target = game.players.find(p => p.id === sorceressPending.targetId);
    return '<div class="action-card narrator-role-card"><span class="section-kicker">CONFIRMATION</span><h2>Éliminer ' + esc(target?.name || "ce joueur") + ' ?</h2><p>Vérifie que c’est bien la personne désignée par la Sorcière.</p><button class="gold-button full-width" id="witch-confirm-target">Confirmer la potion de mort</button><button class="soft-button full-width" id="witch-cancel-target">Choisir un autre joueur</button></div>';
  }
  return '<div class="action-card narrator-role-card"><span class="section-kicker">POTION UTILISÉE</span><h2>Souhaite-t-elle utiliser l’autre potion ?</h2><p>Le choix déjà effectué est conservé.</p><button class="gold-button full-width" id="witch-more" ' + ((!actor.potions.save || !canSave) && !actor.potions.kill ? "disabled" : "") + '>Choisir une autre potion</button><button class="soft-button full-width" id="witch-finish">Terminer le tour de la Sorcière →</button></div>';
}
function finishSorceressTurn() {
  const action = currentNightAction(game);
  const actorId = action?.actorIds?.[0];
  if (!actorId || !sorceressPending) return;
  try {
    game = applyRoleAction(game, { roleId: "sorciere", action: "brew", save: sorceressPending.save, targetId: sorceressPending.targetId }, actorId);
    sorceressPending = null;
    nightTargetMode = null;
    game = advanceNight(game);
    renderGame();
  } catch (error) {
    alert(error.message);
    renderGame();
  }
}
function bindGame() {
  $("#start-seer")?.addEventListener("click", () => { nightTargetMode = "seer"; renderGame(); });
  $("#cancel-seer")?.addEventListener("click", () => { nightTargetMode = null; renderGame(); });
  $("#witch-yes")?.addEventListener("click", () => { const a=currentNightAction(game); const p=game.players.find(x=>x.id===a?.actorIds?.[0]); if(p){p.potions=p.potions||{save:true,kill:true};sorceressPending={save:false,targetId:null,stage:"choose"};renderGame();} });
  $("#witch-no")?.addEventListener("click", () => { sorceressPending=null; nightTargetMode=null; game=advanceNight(game); renderGame(); });
  $("#witch-save")?.addEventListener("click", () => { sorceressPending.save=true; sorceressPending.stage="after"; renderGame(); });
  $("#witch-kill")?.addEventListener("click", () => { nightTargetMode="sorceress-poison"; sorceressPending.stage="target"; renderGame(); });
  $("#witch-cancel-target")?.addEventListener("click", () => { nightTargetMode=null; sorceressPending.targetId=null; sorceressPending.stage="choose"; renderGame(); });
  $("#witch-confirm-target")?.addEventListener("click", () => { nightTargetMode=null; sorceressPending.stage="after"; renderGame(); });
  $("#witch-more")?.addEventListener("click", () => { sorceressPending.stage="choose"; renderGame(); });
  $("#witch-finish")?.addEventListener("click", finishSorceressTurn);
  $("#begin-night")?.addEventListener("click",()=>{stopExchangeTimer();game=startNight(game);renderGame();});
  $("#skip")?.addEventListener("click",()=>{game=advanceNight(game);renderGame();});
  $("#resolve-night")?.addEventListener("click",()=>{game=resolveNight(game);voteMode=false;if(game.phase==="day")startExchangeTimer();renderGame();});
  $("#interact")?.addEventListener("click",openInteraction);
  $("#vote-mode")?.addEventListener("click",()=>{if(!exchangeUnlocked){exchangeUnlocked=true;stopExchangeTimer();}voteMode=!voteMode;selectedVoterId=null;renderGame();});
  $("#undo")?.addEventListener("click",()=>{const p=game.players.filter(x=>x.votes>0).sort((a,b)=>b.votes-a.votes)[0];if(p)game=undoVote(game,p.id);renderGame();});
  $("#clear")?.addEventListener("click",()=>{game=clearVotes(game);renderGame();});
  $("#resolve-vote")?.addEventListener("click",()=>{stopExchangeTimer();game=resolveVote(game);voteMode=false;selectedVoterId=null;if(game.phase==="second-vote")exchangeUnlocked=true;renderGame();});
  $("#judge-signal")?.addEventListener("click",()=>{try{game=requestJudgeSecondVote(game);renderGame();}catch(e){alert(e.message);}});
  root.querySelectorAll("[data-spiritism-done]").forEach((button)=>button.addEventListener("click",()=>{const index=Number(button.dataset.spiritismDone);const session=game.pendingSpiritisms?.[index];if(session?.answererId){game.history.push({type:"spiritism-result",day:game.day,text:"La séance de Spiritisme n°"+session.cardNumber+" est terminée."});game.pendingSpiritisms.splice(index,1);renderGame();}}));
  root.querySelectorAll("[data-garde-appoint]").forEach((b)=>b.addEventListener("click",()=>{game.gardeChampetreId=b.dataset.gardeAppoint;game.gardeChampetreAppointedDay=game.day;game.gardeChampetreLastEventDay=null;game.history.push({type:"garde-champetre-appointed",day:game.day,text:(game.players.find(p=>p.id===game.gardeChampetreId)?.name||"Un joueur")+" devient Garde Champêtre."});renderGame();}));
  $("#garde-revoke")?.addEventListener("click",()=>{game.history.push({type:"garde-champetre-revoked",day:game.day,text:"Le Capitaine révoque le Garde Champêtre."});game.gardeChampetreId=null;game.gardeChampetreAppointedDay=null;game.gardeChampetreLastEventDay=null;renderGame();});
  $("#garde-announce")?.addEventListener("click",()=>{const text=prompt("Nom ou effet de la carte Événement physique annoncée (laisse vide si tu lis la carte directement).");game.gardeChampetreLastEventDay=game.day;game.history.push({type:"garde-champetre-event",day:game.day,text:text?.trim()?"Événement du Garde Champêtre : "+text.trim():"Le Garde Champêtre a annoncé une carte Événement physique."});renderGame();});
  $("#table-toggle")?.addEventListener("click",()=>{tableVisible=!tableVisible;renderGame();});
  $("#voice-toggle")?.addEventListener("click",()=>{voiceEnabled=!voiceEnabled;lastSpoken="";if(!voiceEnabled&&("speechSynthesis" in window))window.speechSynthesis.cancel();renderGame();});
  $("#restart")?.addEventListener("click",restart);
  $("#new-game")?.addEventListener("click",restart);
  $("#history")?.addEventListener("click",()=>modal("Journal de la partie",game.history.map(x=>"• "+x.text).join("\n")));
  root.querySelectorAll("[data-tie]").forEach((b)=>b.addEventListener("click",()=>{game=resolveTie(game,b.dataset.tie);renderGame();}));
  root.querySelectorAll("[data-elect-captain]").forEach((b)=>b.addEventListener("click",()=>{game=electCaptain(game,b.dataset.electCaptain);startExchangeTimer();renderGame();}));
  $("#servante-take")?.addEventListener("click",()=>{game=resolveServanteChoice(game,true);renderGame();});
  $("#servante-decline")?.addEventListener("click",()=>{game=resolveServanteChoice(game,false);renderGame();});
  root.querySelectorAll("[data-captain-successor]").forEach((b)=>b.addEventListener("click",()=>{game=resolveCaptainSuccession(game,b.dataset.captainSuccessor);if(game.phase==="day")startExchangeTimer();renderGame();}));
  root.querySelectorAll("[data-colossus-target]").forEach((b)=>b.addEventListener("click",()=>{game=resolveDeathReaction(game,b.dataset.colossusTarget);if(game.phase==="day")startExchangeTimer();renderGame();}));
  root.querySelectorAll("[data-hunter-target]").forEach((b)=>b.addEventListener("click",()=>{const wasAfterNight=game.afterDeathPhase==="day";game=resolveDeathReaction(game,b.dataset.hunterTarget);if(wasAfterNight && game.phase==="day")startExchangeTimer();renderGame();}));
  root.querySelectorAll("[data-scapegoat-player]").forEach((b)=>b.addEventListener("click",()=>{const id=b.dataset.scapegoatPlayer;selectedScapegoatIds=selectedScapegoatIds.includes(id)?selectedScapegoatIds.filter(x=>x!==id):[...selectedScapegoatIds,id];renderGame();}));
  $("#scapegoat-allow")?.addEventListener("click",()=>{game=resolveScapegoatChoice(game,"allow",selectedScapegoatIds);selectedScapegoatIds=[];renderGame();});
  $("#scapegoat-forbid")?.addEventListener("click",()=>{game=resolveScapegoatChoice(game,"forbid",selectedScapegoatIds);selectedScapegoatIds=[];renderGame();});
  root.querySelectorAll("[data-player]").forEach((b)=>b.addEventListener("click",()=>{
    const p=game.players.find(x=>x.id===b.dataset.player);
    if (nightTargetMode === "seer") {
      if (!p?.alive || p.id === currentNightAction(game)?.actorIds?.[0]) return;
      nightTargetMode = null;
      const description = role(p.roleId)?.summary || "Aucune description disponible.";
      modal("Vision de la Voyante", '<div class="role-reveal seer-role-reveal"><span class="role-seal">' + (p.camp === "loups" ? "♟" : "♙") + '</span><small>CARTE DE ' + esc(p.name.toLocaleUpperCase("fr-FR")) + '</small><h3>' + esc(p.roleName) + '</h3><p>' + esc(description) + '</p></div><p class="seer-private-note">Montre cette carte uniquement à la Voyante.</p>', true, () => { game=advanceNight(game); renderGame(); });
      return;
    }
    if (nightTargetMode === "sorceress-poison") {
      if (!p?.alive || p.id === currentNightAction(game)?.actorIds?.[0]) return;
      sorceressPending.targetId = p.id;
      sorceressPending.stage = "confirm";
      renderGame();
      return;
    }
    if(voteMode && ["day","second-vote"].includes(game.phase) && p.alive){
      if(game.scapegoatRestriction?.day===game.day || Boolean(game.captainId && game.players.find(x=>x.id===game.captainId)?.alive)){
        if(!selectedVoterId){
          if(!isAllowedVoter(p)){alert("Ce joueur n’est pas autorisé à voter aujourd’hui.");return;}
          if((game.voteRecords||[]).some(record=>record.voterId===p.id)){alert("Ce joueur a déjà voté aujourd’hui.");return;}
          selectedVoterId=p.id;renderGame();
        }else{
          try{game=castVote(game,selectedVoterId,p.id);selectedVoterId=null;renderGame();}catch(e){alert(e.message);}
        }
      }else{game=addVote(game,p.id);renderGame();}
    }else showPlayer(p);
  }));
}
function openInteraction() {
  const action=currentNightAction(game), actorId=action.actorIds[0], context=buildInteractionContext(game,action);
  if(action.roleId==="infect-pere-des-loups"){ context.victimName=game.players.find(p=>p.id===game.night.wolfVictimId)?.name||null; context.canInfect=Boolean(game.night.wolfVictimId && !game.night.saved && !game.players.find(p=>p.id===actorId)?.infectionUsed); }
  if(action.roleId==="grand-mechant-loup" || action.roleId==="loup-garou-blanc"){ context.wolfPlayerIds=game.players.filter(p=>p.alive && p.camp==="loups").map(p=>p.id); }
  if(action.roleId==="sorciere"){
    const actor=game.players.find(p=>p.id===actorId);
    actor.potions=actor.potions||{save:true,kill:true};
    context.canSave=Boolean(game.night.wolfVictimId && actor.potions.save);
    context.canKill=actor.potions.kill;
    context.victimName=game.players.find(p=>p.id===game.night.wolfVictimId)?.name||null;
  }
  if(action.roleId==="voleur"){
    context.hiddenCardsAreWolves=(game.hiddenCards||[]).length===2 && game.hiddenCards.every(card=>card.camp==="loups");
  }
  interactionHandle=mountRoleInteraction(root,{roleId:action.roleId,context,
    onComplete:(result)=>{try{
      if(action.roleId==="comedien") {
        const temporaryRoleId=result.temporaryRoleId;
        const temporaryContext=buildInteractionContext(game,{roleId:temporaryRoleId,actorIds:[actorId]});
        temporaryContext.actorId=actorId;
        interactionHandle?.close();
        interactionHandle=mountRoleInteraction(root,{roleId:temporaryRoleId,context:temporaryContext,onComplete:(powerResult)=>{try{game=applyRoleAction(game,powerResult,actorId);game=advanceNight(game);interactionHandle?.close();interactionHandle=null;renderGame();}catch(error){interactionHandle=null;renderGame();alert(error.message);}},onCancel:()=>{interactionHandle=null;renderGame();}});
        return;
      }
      game=applyRoleAction(game,result,actorId);game=advanceNight(game);interactionHandle?.close();interactionHandle=null;renderGame();
    }catch(e){interactionHandle=null;renderGame();alert(e.message);}},
    onCancel:()=>{interactionHandle=null;renderGame();}
  });
}
function showPlayer(p) {
  modal(p.name,'<div class="role-reveal"><span class="role-seal">' + (p.camp==="loups"?"♟":"♙") + '</span><small>' + esc(p.camp.toUpperCase()) + '</small><h3>' + esc(p.roleName) + '</h3><p>' + esc(role(p.roleId)?.summary||"") + '</p><b>' + (p.alive?"Encore en jeu":"Éliminé") + '</b></div>',true);
}
function modal(title,body,html=false,onClose=null) {
  const host=$("#modal");
  host.innerHTML='<div class="modal-backdrop"><section class="info-modal"><button class="modal-close">×</button><span class="section-kicker">TSNT GAMES</span><h2>'+esc(title)+'</h2><div class="modal-content">'+(html?body:"<p>"+esc(body)+"</p>")+'</div><button class="soft-button full-width close-modal">Fermer</button></section></div>';
  let closed=false;
  const close=()=>{if(closed)return;closed=true;host.replaceChildren();if(onClose)onClose();};
  host.querySelectorAll(".modal-close,.close-modal").forEach((b)=>b.addEventListener("click",close));
  host.querySelector(".modal-backdrop")?.addEventListener("click",(e)=>{if(e.target===e.currentTarget)close();});
}

function persistGame() {
  if (!game) return;
  saveSession(window.localStorage, { game, names, composition, voteMode, exchangeDurationSeconds, exchangeUnlocked, exchangeRemainingSeconds: exchangeRemaining(), captainEnabled, gardeChampetreEnabled, comedianRoleIds, sectarianGroups, distributionInProgress, distributionIndex, distributionRevealed });
}
function resumeSavedGame() {
  const saved = loadSession(window.localStorage);
  if (!saved) { alert("Aucune sauvegarde valide n’a été trouvée sur cet appareil."); setup(); return; }
  game = saved.game;
  if (!Array.isArray(game.pendingSpiritisms)) { game.pendingSpiritisms = game.pendingSpiritism ? [game.pendingSpiritism] : []; delete game.pendingSpiritism; }
  names = saved.names; composition = saved.composition; voteMode = saved.voteMode;
  exchangeDurationSeconds = saved.exchangeDurationSeconds; exchangeUnlocked = saved.exchangeUnlocked; captainEnabled = saved.captainEnabled; gardeChampetreEnabled = saved.gardeChampetreEnabled ?? saved.game.gardeChampetreEnabled ?? false; comedianRoleIds = saved.comedianRoleIds || comedianRoleIds; sectarianGroups = saved.sectarianGroups || sectarianGroups;
  selectedScapegoatIds = []; selectedVoterId = null;
  distributionInProgress = Boolean(saved.distributionInProgress);
  distributionIndex = Math.max(0, Number(saved.distributionIndex) || 0);
  distributionRevealed = Boolean(saved.distributionRevealed);
  if (distributionInProgress) { renderDistribution(); return; }
  if (game.phase === "day" && !exchangeUnlocked && saved.exchangeRemainingSeconds > 0) startExchangeTimer(saved.exchangeRemainingSeconds);
  renderGame();
}
function formatExchangeTime(seconds) {
  const safe = Math.max(0, Math.ceil(seconds));
  return String(Math.floor(safe / 60)).padStart(2, "0") + ":" + String(safe % 60).padStart(2, "0");
}
function exchangeRemaining() {
  return exchangeEndsAt ? Math.max(0, (exchangeEndsAt - Date.now()) / 1000) : (exchangeUnlocked ? 0 : exchangeDurationSeconds);
}
function updateExchangeDisplay() {
  const clock = $("#exchange-clock"), status = $("#exchange-status"), button = $("#vote-mode");
  if (clock) clock.textContent = exchangeUnlocked ? "00:00" : formatExchangeTime(exchangeRemaining());
  if (status) status.textContent = exchangeUnlocked ? "Le village peut voter" : "Le village discute…";
  if (button && !voteMode) button.textContent = exchangeUnlocked ? "Activer le mode vote" : "Passer au vote maintenant";
}
function stopExchangeTimer() {
  if (exchangeTimerInterval) clearInterval(exchangeTimerInterval);
  exchangeTimerInterval = null;
  exchangeEndsAt = null;
}
function startExchangeTimer(remainingSeconds = exchangeDurationSeconds) {
  stopExchangeTimer();
  exchangeUnlocked = remainingSeconds <= 0;
  if (exchangeUnlocked) { persistGame(); updateExchangeDisplay(); return; }
  exchangeEndsAt = Date.now() + remainingSeconds * 1000;
  let persistenceTick = 0;
  exchangeTimerInterval = setInterval(() => {
    if (exchangeRemaining() <= 0) {
      exchangeUnlocked = true;
      stopExchangeTimer();
      persistGame();
    } else if (++persistenceTick >= 4) {
      persistenceTick = 0;
      persistGame();
    }
    updateExchangeDisplay();
  }, 250);
}

function restart(){if(confirm("Abandonner la partie et revenir à la préparation ?")){stopExchangeTimer();clearSession(window.localStorage);game=null;voteMode=false;nightTargetMode=null;sorceressPending=null;distributionInProgress=false;distributionIndex=0;distributionRevealed=false;setupStep="players";rosterSlots=Math.max(5,names.length);setup();}}
setup();
