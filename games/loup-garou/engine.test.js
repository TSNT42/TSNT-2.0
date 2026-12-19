import test from "node:test";
import assert from "node:assert/strict";
import {
  suggestComposition, createGame, startNight, currentNightAction,
  applyRoleAction, resolveNight, resolveVote,
} from "./engine.js";

const names = ["Ana","Baptiste","Chloé","Dylan","Emma","Farid","Gaël","Hugo"];

test("la composition suggérée correspond exactement au nombre de joueurs", () => {
  for (let count = 5; count <= 18; count += 1) {
    const composition = suggestComposition(count);
    assert.equal(composition.reduce((sum, item) => sum + item.count, 0), count);
    assert.ok(composition.some((item) => item.roleId === "loup-garou"));
  }
});

test("une partie valide distribue une carte par joueur", () => {
  const composition = suggestComposition(names.length);
  const game = createGame(names, composition);
  assert.equal(game.players.length, names.length);
  assert.equal(new Set(game.players.map((player) => player.roleId)).size >= 1, true);
  assert.equal(game.players.every((player) => player.alive), true);
});

test("la première nuit appelle Cupidon avant la Voyante, les loups et la Sorcière", () => {
  const composition = [
    { roleId: "loup-garou", count: 1 },
    { roleId: "cupidon", count: 1 },
    { roleId: "voyante", count: 1 },
    { roleId: "sorciere", count: 1 },
    { roleId: "simple-villageois", count: 4 },
  ];
  let game = startNight(createGame(names, composition));
  const order = [];
  while (currentNightAction(game)) {
    order.push(currentNightAction(game).roleId);
    game.nightIndex += 1;
  }
  assert.deepEqual(order, ["cupidon","voyante","loup-garou","sorciere"]);
});

test("la Sorcière peut sauver la victime des loups et empoisonner une autre cible", () => {
  const game = createGame(names, suggestComposition(names.length));
  const witch = game.players.find((player) => player.roleId === "sorciere");
  const wolfVictim = game.players.find((player) => player.id !== witch.id);
  const poisonVictim = game.players.find((player) => player.id !== witch.id && player.id !== wolfVictim.id);
  game.phase = "night";
  game.night.wolfVictimId = wolfVictim.id;
  const acted = applyRoleAction(game, {
    roleId: "sorciere", action: "brew", save: true, targetId: poisonVictim.id,
  }, witch.id);
  const resolved = resolveNight(acted);
  assert.equal(resolved.players.find((player) => player.id === wolfVictim.id).alive, true);
  assert.equal(resolved.players.find((player) => player.id === poisonVictim.id).alive, false);
});

test("un vote à égalité ouvre une étape de départage", () => {
  const game = createGame(names, suggestComposition(names.length));
  game.phase = "day";
  game.players[0].votes = 2;
  game.players[1].votes = 2;
  const result = resolveVote(game);
  assert.equal(result.phase, "day-end");
  assert.equal(result.tiePlayerIds.length, 2);
});
