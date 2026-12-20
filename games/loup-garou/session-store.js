/**
 * Sauvegarde locale versionnée des parties TSNT Games.
 * Les données restent sur l'appareil : aucune synchronisation ni transmission réseau.
 */
export const SESSION_STORAGE_KEY = "tsnt-games-loup-garou-session";
export const SESSION_SCHEMA_VERSION = 1;

export function createSessionSnapshot(state, now = Date.now()) {
  if (!state || typeof state !== "object") throw new TypeError("État de session invalide.");
  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    savedAt: now,
    game: state.game ?? null,
    names: Array.isArray(state.names) ? state.names.slice() : [],
    composition: Array.isArray(state.composition) ? state.composition.map((item) => ({ ...item })) : [],
    voteMode: Boolean(state.voteMode),
    exchangeDurationSeconds: Number.isFinite(state.exchangeDurationSeconds) ? state.exchangeDurationSeconds : 60,
    exchangeUnlocked: state.exchangeUnlocked !== false,
    exchangeRemainingSeconds: Math.max(0, Number(state.exchangeRemainingSeconds) || 0),
    captainEnabled: state.captainEnabled !== false,
    gardeChampetreEnabled: Boolean(state.gardeChampetreEnabled),
    comedianRoleIds: Array.isArray(state.comedianRoleIds) ? state.comedianRoleIds.slice() : ["voyante", "renard", "corbeau"],
    sectarianGroups: state.sectarianGroups && typeof state.sectarianGroups === "object" ? { ...state.sectarianGroups } : {},
    distributionInProgress: Boolean(state.distributionInProgress),
    distributionIndex: Math.max(0, Number(state.distributionIndex) || 0),
    distributionRevealed: Boolean(state.distributionRevealed),
  };
}

export function validateSessionSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  if (snapshot.schemaVersion !== SESSION_SCHEMA_VERSION) return false;
  if (!snapshot.game || !Array.isArray(snapshot.game.players) || !snapshot.game.phase) return false;
  if (!Array.isArray(snapshot.names) || !Array.isArray(snapshot.composition)) return false;
  if (!Number.isFinite(snapshot.savedAt)) return false;
  return true;
}

export function saveSession(storage, state, now = Date.now()) {
  if (!storage || typeof storage.setItem !== "function") return false;
  try {
    const snapshot = createSessionSnapshot(state, now);
    storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadSession(storage) {
  if (!storage || typeof storage.getItem !== "function") return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const snapshot = JSON.parse(raw);
    return validateSessionSnapshot(snapshot) ? snapshot : null;
  } catch {
    return null;
  }
}

export function clearSession(storage) {
  if (!storage || typeof storage.removeItem !== "function") return false;
  try {
    storage.removeItem(SESSION_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
