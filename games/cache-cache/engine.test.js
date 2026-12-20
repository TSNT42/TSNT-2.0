import test from "node:test";
import assert from "node:assert/strict";
import { assignPlayers, nextHintAt, secondsUntilHint, isInsidePolygon, evaluateGeofence, markFound, getWinner, HINT_INTERVAL_MS } from "./engine.js";

const players = Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: `Joueur ${i + 1}` }));
const square = [[4.0,46.0],[4.1,46.0],[4.1,46.1],[4.0,46.1]];

test("répartition par équipes équilibrée", () => {
  const result = assignPlayers(players, { playStyle: "teams", teamCount: 3 });
  const sizes = new Map();
  result.forEach(player => sizes.set(player.teamId, (sizes.get(player.teamId) || 0) + 1));
  assert.deepEqual([...sizes.values()].sort(), [3,3,4]);
  assert.ok(result.every(p => p.role === "hider" || p.role === "hunter"));
});

test("mode individuel classique attribue chasseurs et joueurs cachés", () => {
  const result = assignPlayers(players, { hunterCount: 2 });
  assert.equal(result.filter(p => p.role === "hunter").length, 2);
  assert.equal(result.filter(p => p.role === "hider").length, 8);
});

test("mode infecté attribue les infectés initiaux", () => {
  const result = assignPlayers(players, { mode: "infected", initialInfected: 2 });
  assert.equal(result.filter(p => p.role === "infected").length, 2);
  assert.equal(result.filter(p => p.role === "survivor").length, 8);
});

test("indices synchronisés sur le départ de partie", () => {
  const start = 1_000_000;
  assert.equal(nextHintAt(start, HINT_INTERVAL_MS, start + 1), start + HINT_INTERVAL_MS);
  assert.equal(secondsUntilHint(start, HINT_INTERVAL_MS, start + 60_000), 120);
});

test("détecte un point dans et hors du périmètre", () => {
  assert.equal(isInsidePolygon([4.05,46.05], square), true);
  assert.equal(isInsidePolygon([4.2,46.2], square), false);
});

test("sortie de zone applique la tolérance et exige un GPS fiable", () => {
  const first = evaluateGeofence({ point:[4.2,46.2], accuracy:8, polygon:square, now:1000, graceSeconds:30 });
  assert.equal(first.status, "outside-warning");
  const second = evaluateGeofence({ point:[4.2,46.2], accuracy:8, polygon:square, now:31_000, outsideSince:first.outsideSince, graceSeconds:30 });
  assert.equal(second.shouldFind, true);
  const uncertain = evaluateGeofence({ point:[4.2,46.2], accuracy:90, polygon:square, now:31_000 });
  assert.equal(uncertain.status, "gps-uncertain");
});

test("un survivant contaminé rejoint les infectés", () => {
  const result = markFound([{id:"a",role:"survivor",status:"active"}], "a", {mode:"infected",reason:"hunter"});
  assert.equal(result.changed, true);
  assert.equal(result.players[0].role, "infected");
  assert.equal(result.players[0].status, "infected");
});

test("un joueur déjà trouvé ne peut pas être trouvé deux fois", () => {
  const result = markFound([{id:"a",role:"hider",status:"found"}], "a");
  assert.equal(result.changed, false);
});

test("conditions de victoire", () => {
  assert.equal(getWinner([{role:"hider",status:"found"}], "classic"), "hunters");
  assert.equal(getWinner([{role:"hider",status:"active"}], "classic", true), "hiders");
  assert.equal(getWinner([{role:"survivor",status:"active"}], "infected", true), "survivors");
});
