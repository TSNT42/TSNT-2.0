export const HINT_INTERVAL_MS = 3 * 60 * 1000;
export const DEFAULT_GRACE_SECONDS = 30;

export function makeId(prefix = "p") {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function assignPlayers(players, { mode = "classic", playStyle = "individual", hunterCount = 1, teamCount = 2, initialInfected = 1 } = {}) {
  const shuffled = shuffle(players);
  if (!shuffled.length) return [];
  if (playStyle === "teams") {
    const count = Math.max(2, Math.min(Number(teamCount) || 2, shuffled.length));
    const teams = Array.from({ length: count }, (_, i) => ({ id: `team-${i + 1}`, name: `Équipe ${i + 1}` }));
    const balanced = shuffled.map((player, index) => ({ ...player, teamId: teams[index % count].id }));
    if (mode === "infected") {
      const infected = new Set(balanced.slice(0, Math.max(1, Math.min(initialInfected, balanced.length))).map(p => p.id));
      return balanced.map(p => ({ ...p, role: infected.has(p.id) ? "infected" : "survivor", team: teams.find(t => t.id === p.teamId)?.name }));
    }
    const hunterTeams = new Set(teams.slice(0, Math.max(1, Math.min(Number(hunterCount) || 1, count))).map(t => t.id));
    return balanced.map(p => ({ ...p, role: hunterTeams.has(p.teamId) ? "hunter" : "hider", team: teams.find(t => t.id === p.teamId)?.name }));
  }
  if (mode === "infected") {
    const count = Math.max(1, Math.min(Number(initialInfected) || 1, shuffled.length));
    return shuffled.map((p, i) => ({ ...p, teamId: null, role: i < count ? "infected" : "survivor" }));
  }
  const count = Math.max(1, Math.min(Number(hunterCount) || 1, shuffled.length - 1 || 1));
  return shuffled.map((p, i) => ({ ...p, teamId: null, role: i < count ? "hunter" : "hider" }));
}

export function nextHintAt(startAt, intervalMs = HINT_INTERVAL_MS, now = Date.now()) {
  const start = Number(startAt);
  if (!Number.isFinite(start) || now < start) return start;
  return start + (Math.floor((now - start) / intervalMs) + 1) * intervalMs;
}

export function secondsUntilHint(startAt, intervalMs = HINT_INTERVAL_MS, now = Date.now()) {
  const target = nextHintAt(startAt, intervalMs, now);
  return Math.max(0, Math.ceil((target - now) / 1000));
}

export function isInsidePolygon(point, polygon) {
  if (!point || !Array.isArray(polygon) || polygon.length < 3) return false;
  const [x, y] = point; // longitude, latitude
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    const crosses = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || Number.EPSILON) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

export function evaluateGeofence({ point, accuracy = Infinity, polygon, now = Date.now(), outsideSince = null, graceSeconds = DEFAULT_GRACE_SECONDS, accuracyLimit = 35 }) {
  if (!point || !Number.isFinite(accuracy) || accuracy > accuracyLimit) {
    return { status: "gps-uncertain", outsideSince: null, remainingSeconds: null, shouldFind: false };
  }
  if (isInsidePolygon(point, polygon)) {
    return { status: "inside", outsideSince: null, remainingSeconds: null, shouldFind: false };
  }
  const since = outsideSince ?? now;
  const remaining = Math.max(0, graceSeconds - Math.floor((now - since) / 1000));
  return { status: remaining === 0 ? "outside-expired" : "outside-warning", outsideSince: since, remainingSeconds: remaining, shouldFind: remaining === 0 };
}

export function markFound(players, playerId, { reason = "hunter", foundAt = Date.now(), mode = "classic" } = {}) {
  let changed = false;
  const next = players.map(player => {
    if (player.id !== playerId || player.status === "found") return player;
    changed = true;
    if (mode === "infected" && player.role === "survivor") return { ...player, role: "infected", status: "infected", foundAt, foundReason: reason };
    return { ...player, status: "found", foundAt, foundReason: reason };
  });
  return { players: next, changed };
}

export function getWinner(players, mode, timeExpired = false) {
  const active = players.filter(p => mode === "infected" ? p.role === "survivor" && p.status !== "infected" : p.role === "hider" && p.status !== "found");
  if (!active.length) return mode === "infected" ? "infected" : "hunters";
  if (timeExpired) return mode === "infected" ? "survivors" : "hiders";
  return null;
}
