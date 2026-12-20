import test from "node:test";
import assert from "node:assert/strict";
import {
  SESSION_STORAGE_KEY, createSessionSnapshot, validateSessionSnapshot,
  saveSession, loadSession, clearSession,
} from "./session-store.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}
const state = {
  game: { id: "local-1", phase: "night", players: [{ id: "p1", alive: true }] },
  names: ["Ana", "Léo"],
  composition: [{ roleId: "loup-garou", count: 1 }],
  voteMode: false,
  exchangeDurationSeconds: 60,
  exchangeUnlocked: false,
  exchangeRemainingSeconds: 42,
  captainEnabled: true,
  gardeChampetreEnabled: true,
  comedianRoleIds: ["voyante", "renard", "corbeau"],
  sectarianGroups: { Ana: "A", "Léo": "B" },
};

test("snapshot versionné conserve les données nécessaires à la reprise", () => {
  const snapshot = createSessionSnapshot(state, 1234);
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.savedAt, 1234);
  assert.equal(snapshot.exchangeRemainingSeconds, 42);
  assert.equal(validateSessionSnapshot(snapshot), true);
  assert.notEqual(snapshot.composition, state.composition);
});

test("une session valide est sauvegardée puis relue", () => {
  const storage = memoryStorage();
  assert.equal(saveSession(storage, state, 1234), true);
  const loaded = loadSession(storage);
  assert.equal(loaded.game.id, "local-1");
  assert.deepEqual(loaded.names, ["Ana", "Léo"]);
  assert.equal(loaded.exchangeDurationSeconds, 60);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY) !== null, true);
});

test("une sauvegarde corrompue ou d'une version inconnue est ignorée", () => {
  const storage = memoryStorage();
  storage.setItem(SESSION_STORAGE_KEY, "{bad json");
  assert.equal(loadSession(storage), null);
  storage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ ...createSessionSnapshot(state), schemaVersion: 999 }));
  assert.equal(loadSession(storage), null);
});

test("la suppression efface la sauvegarde", () => {
  const storage = memoryStorage();
  saveSession(storage, state);
  assert.equal(clearSession(storage), true);
  assert.equal(loadSession(storage), null);
});

test("les sessions incomplètes sont rejetées", () => {
  assert.equal(validateSessionSnapshot({ schemaVersion: 1, savedAt: 1 }), false);
});


test("la sauvegarde conserve les options avancées de préparation", () => {
  const snapshot = createSessionSnapshot(state, 1234);
  assert.equal(snapshot.gardeChampetreEnabled, true);
  assert.deepEqual(snapshot.comedianRoleIds, ["voyante", "renard", "corbeau"]);
  assert.deepEqual(snapshot.sectarianGroups, { Ana: "A", "Léo": "B" });
});


test("la sauvegarde conserve l’étape de distribution secrète", () => {
  const snapshot = createSessionSnapshot({ ...state, distributionInProgress: true, distributionIndex: 3, distributionRevealed: true }, 1234);
  assert.equal(snapshot.distributionInProgress, true);
  assert.equal(snapshot.distributionIndex, 3);
  assert.equal(snapshot.distributionRevealed, true);
});
