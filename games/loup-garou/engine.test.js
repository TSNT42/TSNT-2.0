import test from "node:test";
import assert from "node:assert/strict";
import {
  suggestComposition, createGame, startNight, currentNightAction, electCaptain, resolveCaptainSuccession,
  applyRoleAction, buildInteractionContext, resolveNight, resolveVote, checkVictory, resolveDeathReaction, currentDeathReaction, resolveScapegoatChoice, resolveServanteChoice, addVote, castVote, requestJudgeSecondVote,
} from "./engine.js";

const names = ["Ana","Baptiste","Chloé","Dylan","Emma","Farid","Gaël","Hugo"];


test("le Juge Bègue mémorise son signal et déclenche un second vote sans débat", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "juge-begue", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  let night = startNight(game);
  assert.equal(currentNightAction(night).roleId, "juge-begue");
  const judge = night.players.find(player => player.roleId === "juge-begue");
  night = applyRoleAction(night, { roleId: "juge-begue", action: "signal-ready" }, judge.id);
  night.phase = "day"; night.day = 1;
  const firstVictim = night.players.find(player => player.alive && player.id !== judge.id && player.camp === "village");
  firstVictim.votes = 1;
  night = requestJudgeSecondVote(night);
  const firstResult = resolveVote(night);
  assert.equal(firstResult.phase, "second-vote");
  assert.equal(firstResult.judgeSecondVoteRequested, false);
  assert.equal(firstResult.players.every(player => player.votes === 0), true);
  const secondVictim = firstResult.players.find(player => player.alive && player.camp === "village");
  secondVictim.votes = 1;
  const final = resolveVote(firstResult);
  assert.equal(final.phase, "day-end");
  assert.equal(final.history.some(entry => entry.type === "judge-second-vote"), true);
});

test("le Juge Bègue ne peut pas demander deux fois le second vote", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "juge-begue", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  let night = startNight(game);
  const judge = night.players.find(player => player.roleId === "juge-begue");
  night = applyRoleAction(night, { roleId: "juge-begue", action: "signal-ready" }, judge.id);
  night.phase = "day"; night.day = 1;
  night = requestJudgeSecondVote(night);
  assert.throws(() => requestJudgeSecondVote(night), /déjà été demandé/);
});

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


test("l'Ancien résiste à une première attaque des loups", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "ancien", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const ancient = game.players.find(player => player.roleId === "ancien");
  game.phase = "night";
  game.night.wolfVictimId = ancient.id;
  const result = resolveNight(game);
  const survivor = result.players.find(player => player.id === ancient.id);
  assert.equal(survivor.alive, true);
  assert.equal(survivor.ancientLives, 0);
});

test("l'Infect Père des Loups transforme la victime au lieu de l'éliminer", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "infect-pere-des-loups", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const father = game.players.find(player => player.roleId === "infect-pere-des-loups");
  const victim = game.players.find(player => player.roleId === "simple-villageois");
  game.phase = "night";
  game.night.wolfVictimId = victim.id;
  const acted = applyRoleAction(game, { roleId: "infect-pere-des-loups", action: "infect" }, father.id);
  const result = resolveNight(acted);
  const converted = result.players.find(player => player.id === victim.id);
  assert.equal(converted.alive, true);
  assert.equal(converted.infected, true);
  assert.equal(converted.camp, "loups");
});

test("l'Idiot du Village survit à son premier bannissement par vote", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "idiot-village", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  game.phase = "day";
  const idiot = game.players.find(player => player.roleId === "idiot-village");
  idiot.votes = 4;
  const result = resolveVote(game);
  const survivor = result.players.find(player => player.id === idiot.id);
  assert.equal(survivor.alive, true);
  assert.equal(survivor.revealed, true);
  assert.equal(survivor.canVote, false);
});

test("le Joueur de Flûte gagne lorsque tous les autres vivants sont charmés", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "joueur-de-flute", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const flute = game.players.find(player => player.roleId === "joueur-de-flute");
  game.players.filter(player => player.id !== flute.id).forEach(player => { player.charmed = true; });
  const result = checkVictory(game);
  assert.equal(result.winner, "joueur-de-flute");
});

test("le Grand Méchant Loup peut enregistrer une attaque supplémentaire", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const boss = game.players.find(player => player.roleId === "grand-mechant-loup");
  const target = game.players.find(player => player.roleId === "simple-villageois");
  game.phase = "night";
  const acted = applyRoleAction(game, { roleId: "grand-mechant-loup", action: "extra-attack", targetId: target.id }, boss.id);
  assert.equal(acted.night.extraWolfVictimId, target.id);
});


test("le Loup-Garou Blanc n'agit pas la première nuit et vise un autre loup ensuite", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "loup-garou-blanc", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  let firstNight = startNight(game);
  assert.equal(firstNight.nightQueue.some(action => action.roleId === "loup-garou-blanc"), false);
  firstNight.phase = "day-end";
  let secondNight = startNight(firstNight);
  assert.equal(secondNight.nightQueue.some(action => action.roleId === "loup-garou-blanc"), true);
  const white = secondNight.players.find(player => player.roleId === "loup-garou-blanc");
  const wolf = secondNight.players.find(player => player.roleId === "loup-garou");
  const acted = applyRoleAction(secondNight, { roleId: "loup-garou-blanc", action: "white-wolf-attack", targetId: wolf.id }, white.id);
  assert.equal(acted.night.whiteWolfVictimId, wolf.id);
});


test("le Chasseur déclenche son dernier tir après son élimination par le village", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "chasseur", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const hunter = game.players.find(player => player.roleId === "chasseur");
  const wolf = game.players.find(player => player.roleId === "loup-garou");
  game.phase = "day";
  hunter.votes = 5;
  let result = resolveVote(game);
  assert.equal(result.phase, "death-reaction");
  assert.equal(currentDeathReaction(result).playerId, hunter.id);
  result = resolveDeathReaction(result, wolf.id);
  assert.equal(result.players.find(player => player.id === wolf.id).alive, false);
  assert.equal(result.phase, "finished");
  assert.equal(result.winner, "village");
});

test("la mort d'un amoureux Chasseur déclenche son tir et peut terminer la chaîne", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "chasseur", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const hunter = game.players.find(player => player.roleId === "chasseur");
  const wolf = game.players.find(player => player.roleId === "loup-garou");
  const lover = game.players.find(player => player.roleId === "simple-villageois");
  game.lovers = [hunter.id, lover.id];
  game.phase = "night";
  game.night.wolfVictimId = lover.id;
  let result = resolveNight(game);
  assert.equal(result.phase, "death-reaction");
  assert.equal(result.players.find(player => player.id === hunter.id).alive, false);
  result = resolveDeathReaction(result, wolf.id);
  assert.equal(result.players.find(player => player.id === wolf.id).alive, false);
  assert.equal(result.winner, "village");
});


test("l'élimination de l'Ancien par le village désactive les pouvoirs villageois", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "ancien", count: 1 },
    { roleId: "voyante", count: 1 },
    { roleId: "salvateur", count: 1 },
    { roleId: "simple-villageois", count: 4 },
  ]);
  const ancient = game.players.find(player => player.roleId === "ancien");
  game.phase = "day";
  ancient.votes = 5;
  const afterVote = resolveVote(game);
  assert.equal(afterVote.villagePowersDisabled, true);
  const nextNight = startNight(afterVote);
  assert.equal(nextNight.nightQueue.some(action => action.roleId === "voyante"), false);
  assert.equal(nextNight.nightQueue.some(action => action.roleId === "salvateur"), false);
  assert.equal(nextNight.nightQueue.some(action => action.roleId === "loup-garou"), true);
});


test("en cas d'égalité, le Bouc Émissaire est éliminé et choisit les votants du lendemain", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "bouc-emissaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const scapegoat = game.players.find(player => player.roleId === "bouc-emissaire");
  const eligible = game.players.find(player => player.roleId === "simple-villageois");
  game.phase = "day";
  game.players[0].votes = 3;
  game.players[1].votes = 3;
  let result = resolveVote(game);
  assert.equal(result.phase, "death-reaction");
  assert.equal(currentDeathReaction(result).type, "scapegoat-choice");
  assert.equal(result.players.find(player => player.id === scapegoat.id).alive, false);
  result = resolveScapegoatChoice(result, "allow", [eligible.id]);
  assert.equal(result.scapegoatRestriction.mode, "allow");
  assert.deepEqual(result.scapegoatRestriction.playerIds, [eligible.id]);
  result = startNight(result);
  result.phase = "day";
  const forbidden = result.players.find(player => player.alive && player.id !== eligible.id);
  assert.throws(() => castVote(result, forbidden.id, eligible.id), /pas autorisé à voter/);
  assert.throws(() => addVote(result, eligible.id), /identifier chaque votant/);
  const target = result.players.find(player => player.alive && player.id !== eligible.id);
  result = castVote(result, eligible.id, target.id);
  assert.equal(result.players.find(player => player.id === target.id).votes, 1);
});

test("le Bouc Émissaire peut aussi désigner les joueurs privés de vote le lendemain", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "bouc-emissaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const scapegoat = game.players.find(player => player.roleId === "bouc-emissaire");
  const excluded = game.players.find(player => player.roleId === "simple-villageois");
  game.phase = "day";
  game.players[0].votes = 2;
  game.players[1].votes = 2;
  let result = resolveVote(game);
  result = resolveScapegoatChoice(result, "forbid", [excluded.id]);
  result = startNight(result);
  result.phase = "day";
  assert.throws(() => castVote(result, excluded.id, excluded.id), /pas autorisé à voter/);
  const allowed = result.players.find(player => player.alive && player.id !== excluded.id && player.roleId !== "loup-garou");
  const target = result.players.find(player => player.alive && player.id !== allowed.id);
  result = castVote(result, allowed.id, target.id);
  assert.equal(result.players.find(player => player.id === target.id).votes, 1);
});


test("le Chevalier à l'Épée Rouillée contamine le premier loup à sa gauche, qui meurt la nuit suivante", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 2 },
    { roleId: "chevalier-epee-rouillee", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ]);
  const ordered = [...game.players].sort((a, b) => a.seat - b.seat);
  for (const player of ordered) {
    player.roleId = "simple-villageois";
    player.roleName = "Simple Villageois";
    player.camp = "village";
  }
  const knight = ordered[3];
  const nearestWolfOnLeft = ordered[2];
  const fartherWolfOnLeft = ordered[0];
  Object.assign(knight, { roleId: "chevalier-epee-rouillee", roleName: "Chevalier à l’Épée Rouillée", camp: "village" });
  for (const wolf of [nearestWolfOnLeft, fartherWolfOnLeft]) {
    Object.assign(wolf, { roleId: "loup-garou", roleName: "Loup-Garou", camp: "loups" });
  }
  game.phase = "night";
  game.night.wolfVictimId = knight.id;
  game.night.wolfActorIds = [nearestWolfOnLeft.id, fartherWolfOnLeft.id];
  let result = resolveNight(game);
  assert.equal(result.players.find(player => player.id === knight.id).alive, false);
  assert.equal(result.rustedWolfId, nearestWolfOnLeft.id);
  assert.equal(result.players.find(player => player.id === nearestWolfOnLeft.id).alive, true);
  result = startNight(result);
  assert.equal(result.players.find(player => player.id === nearestWolfOnLeft.id).alive, false);
  assert.equal(result.players.find(player => player.id === fartherWolfOnLeft.id).alive, true);
  assert.ok(result.pendingNightDeaths.some(player => player.id === nearestWolfOnLeft.id));
  result = resolveNight(result);
  assert.ok(result.history.some(entry => entry.type === "night-result" && entry.deaths.includes(nearestWolfOnLeft.id)));
});


test("l'Ange gagne s'il est éliminé par le village au premier jour", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "ange", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const angel = game.players.find(player => player.roleId === "ange");
  game.day = 1;
  game.phase = "day";
  angel.votes = 6;
  const result = resolveVote(game);
  assert.equal(result.players.find(player => player.id === angel.id).alive, false);
  assert.equal(result.winner, "ange");
  assert.equal(result.phase, "finished");
});

test("l'Ange ne gagne pas s'il est éliminé après le premier jour", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "ange", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const angel = game.players.find(player => player.roleId === "ange");
  game.day = 2;
  game.phase = "day";
  angel.votes = 6;
  const result = resolveVote(game);
  assert.equal(result.players.find(player => player.id === angel.id).alive, false);
  assert.notEqual(result.winner, "ange");
});
test("le Voleur reçoit deux cartes de réserve et peut échanger sa carte", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "voleur", count: 1 },
    { roleId: "simple-villageois", count: 8 },
  ]);
  assert.equal(game.hiddenCards.length, 2);
  const thief = game.players.find(player => player.roleId === "voleur");
  game.phase = "night";
  const chosen = game.hiddenCards[0];
  const result = applyRoleAction(game, {
    roleId: "voleur", action: "exchange-role", reserveIndex: 0,
  }, thief.id);
  const changed = result.players.find(player => player.id === thief.id);
  assert.equal(changed.roleId, chosen.roleId);
  assert.equal(result.hiddenCards[0].roleId, "voleur");
});

test("l'Enfant Sauvage devient Loup-Garou lorsque son modèle est éliminé", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "enfant-sauvage", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const child = game.players.find(player => player.roleId === "enfant-sauvage");
  const model = game.players.find(player => player.id !== child.id && player.roleId !== "loup-garou");
  const selected = applyRoleAction(game, {
    roleId: "enfant-sauvage", action: "choose-model", targetId: model.id,
  }, child.id);
  const after = selected.players.find(player => player.id === model.id);
  selected.phase = "day";
  selected.day = 1;
  selected.players.find(player => player.id === model.id).votes = 6;
  const resolved = resolveVote(selected);
  const transformed = resolved.players.find(player => player.id === child.id);
  assert.equal(resolved.players.find(player => player.id === model.id).alive, false);
  assert.equal(transformed.roleId, "loup-garou");
  assert.equal(transformed.camp, "loups");
  assert.equal(transformed.modelId, null);
});


test("la Servante peut prendre l'Ange avant que sa victoire ne soit confirmée", () => {
  const makeGame = () => createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "ange", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  let game = makeGame();
  const angel = game.players.find(player => player.roleId === "ange");
  const servant = game.players.find(player => player.roleId === "servante-devouee");
  game.phase = "day"; game.day = 1; angel.votes = 1;
  let result = resolveVote(game);
  assert.equal(result.winner, null);
  result = resolveServanteChoice(result, true);
  assert.equal(result.winner, null);
  assert.equal(result.players.find(player => player.id === servant.id).roleId, "ange");

  game = makeGame();
  const secondAngel = game.players.find(player => player.roleId === "ange");
  game.phase = "day"; game.day = 1; secondAngel.votes = 1;
  result = resolveVote(game);
  result = resolveServanteChoice(result, false);
  assert.equal(result.winner, "ange");
  assert.equal(result.phase, "finished");
});

test("les amoureux de camps opposés gagnent seuls lorsqu'ils sont les deux derniers vivants", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ], { captainEnabled: false });
  const wolf = game.players.find(player => player.camp === "loups");
  const villager = game.players.find(player => player.camp === "village");
  game.lovers = [wolf.id, villager.id];
  game.players.filter(player => player.id !== wolf.id && player.id !== villager.id).forEach(player => { player.alive = false; });
  const result = checkVictory(game);
  assert.equal(result.winner, "amoureux");
  assert.equal(result.phase, "finished");
});

test("les amoureux de camps opposés ne gagnent pas tant qu'un troisième joueur survit", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ], { captainEnabled: false });
  const wolf = game.players.find(player => player.camp === "loups");
  const villagers = game.players.filter(player => player.camp === "village");
  game.lovers = [wolf.id, villagers[0].id];
  game.players.filter(player => player.id !== wolf.id && player.id !== villagers[0].id && player.id !== villagers[1].id).forEach(player => { player.alive = false; });
  const result = checkVictory(game);
  assert.notEqual(result.winner, "amoureux");
});

test("la Servante Dévouée peut prendre le rôle d'une victime du vote avant sa révélation", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "cupidon", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const servant = game.players.find(player => player.roleId === "servante-devouee");
  const victim = game.players.find(player => player.roleId === "cupidon");
  game.phase = "day";
  game.day = 1;
  victim.votes = 1;
  let result = resolveVote(game);
  assert.equal(result.phase, "death-reaction");
  assert.equal(currentDeathReaction(result).type, "servante-choice");
  result = resolveServanteChoice(result, true);
  const transformed = result.players.find(player => player.id === servant.id);
  const eliminated = result.players.find(player => player.id === victim.id);
  assert.equal(transformed.roleId, "cupidon");
  assert.equal(transformed.alive, true);
  assert.equal(transformed.roleResetPending, true);
  assert.equal(eliminated.roleId, "servante-devouee");
  assert.equal(eliminated.alive, false);
  const nextNight = startNight(result);
  assert.ok(nextNight.nightQueue.some(action => action.roleId === "cupidon" && action.actorIds.includes(servant.id)));
});

test("la Servante Dévouée ne peut pas changer de rôle si elle est amoureuse", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const servant = game.players.find(player => player.roleId === "servante-devouee");
  const victim = game.players.find(player => player.roleId === "simple-villageois");
  const lover = game.players.find(player => player.id !== servant.id && player.id !== victim.id);
  game.lovers = [servant.id, lover.id];
  game.phase = "day";
  game.day = 1;
  victim.votes = 1;
  const result = resolveVote(game);
  assert.notEqual(currentDeathReaction(result)?.type, "servante-choice");
  assert.equal(result.phase, "day-end");
});

test("le Voleur reçoit les deux cartes supplémentaires réellement prévues dans la composition", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "voleur", count: 1 },
    { roleId: "simple-villageois", count: 8 },
  ]);
  assert.equal(game.players.length, names.length);
  assert.equal(game.hiddenCards.length, 2);
  assert.deepEqual(game.hiddenCards.map(card => card.roleId).sort(), ["simple-villageois", "simple-villageois"]);
  assert.throws(() => createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "voleur", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]), /deux cartes supplémentaires/);
});

test("le Voleur et au moins un Loup-Garou sont toujours distribués sur 200 mélanges", () => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const game = createGame(names, [
      { roleId: "loup-garou", count: 1 },
      { roleId: "voleur", count: 1 },
      { roleId: "simple-villageois", count: 8 },
    ]);
    assert.ok(game.players.some(player => player.roleId === "voleur"));
    assert.ok(game.players.some(player => player.camp === "loups"));
    assert.equal(game.hiddenCards.length, 2);
  }
});

test("la Petite Fille repérée meurt à la place de la victime des loups", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "petite-fille", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const girl = game.players.find(player => player.roleId === "petite-fille");
  const victim = game.players.find(player => player.roleId === "simple-villageois");
  game.phase = "night";
  game.night.wolfVictimId = victim.id;
  let result = applyRoleAction(game, { roleId: "petite-fille-detection", action: "spotted" }, girl.id);
  result = resolveNight(result);
  assert.equal(result.players.find(player => player.id === girl.id).alive, false);
  assert.equal(result.players.find(player => player.id === victim.id).alive, true);
  assert.ok(result.lastDeaths.includes(girl.id));
});

test("si la Petite Fille n'est pas repérée, la victime normale des loups est éliminée", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "petite-fille", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const girl = game.players.find(player => player.roleId === "petite-fille");
  const victim = game.players.find(player => player.roleId === "simple-villageois");
  game.phase = "night";
  game.night.wolfVictimId = victim.id;
  let result = applyRoleAction(game, { roleId: "petite-fille-detection", action: "safe" }, girl.id);
  result = resolveNight(result);
  assert.equal(result.players.find(player => player.id === girl.id).alive, true);
  assert.equal(result.players.find(player => player.id === victim.id).alive, false);
});

test("le Capitaine est élu au premier jour et sa voix compte double", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ]);
  let firstDay = startNight(game);
  firstDay.phase = "night";
  firstDay.night.wolfVictimId = null;
  firstDay.nightQueue = [];
  firstDay = resolveNight(firstDay);
  assert.equal(firstDay.phase, "captain-election");
  const captain = firstDay.players.find(player => player.alive && player.roleId === "simple-villageois");
  let elected = electCaptain(firstDay, captain.id);
  assert.equal(elected.captainId, captain.id);
  assert.equal(elected.phase, "day");
  const target = elected.players.find(player => player.alive && player.id !== captain.id);
  elected = castVote(elected, captain.id, target.id);
  assert.equal(elected.players.find(player => player.id === target.id).votes, 2);
});

test("le vote du Capitaine départage une égalité et sa succession est possible", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ]);
  game.phase = "day";
  game.day = 1;
  const captain = game.players[0];
  const a = game.players[1], b = game.players[2];
  game.captainId = captain.id;
  let voting = castVote(game, captain.id, a.id);
  voting = castVote(voting, b.id, b.id);
  voting = castVote(voting, game.players[3].id, b.id);
  const resolved = resolveVote(voting);
  assert.equal(resolved.players.find(player => player.id === a.id).alive, false);
  assert.equal(resolved.history.some(entry => entry.type === "captain-tiebreak"), true);

  const successionGame = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ]);
  successionGame.phase = "day";
  successionGame.day = 1;
  successionGame.captainId = successionGame.players[0].id;
  successionGame.players[0].votes = 6;
  const afterDeath = resolveVote(successionGame);
  assert.equal(currentDeathReaction(afterDeath).type, "captain-succession");
  const successor = afterDeath.players.find(player => player.alive && player.id !== successionGame.players[0].id);
  const passed = resolveCaptainSuccession(afterDeath, successor.id);
  assert.equal(passed.captainId, successor.id);
});

test("le Chien-Loup choisit son camp avant l'action collective et rejoint le groupe s'il choisit les loups", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "chien-loup", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  let night = startNight(game);
  assert.equal(currentNightAction(night).roleId, "chien-loup");
  const dog = night.players.find(player => player.roleId === "chien-loup");
  night = applyRoleAction(night, { roleId: "chien-loup", action: "choose-camp", camp: "loups" }, dog.id);
  const wolves = night.nightQueue.find(action => action.roleId === "loup-garou");
  assert.ok(wolves.actorIds.includes(dog.id));
  assert.equal(night.players.find(player => player.id === dog.id).camp, "loups");
});

test("les Deux Sœurs sont appelées ensemble et reconnaissent leurs identités", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "deux-soeurs", count: 2 },
    { roleId: "simple-villageois", count: 5 },
  ]);
  const night = startNight(game);
  const action = night.nightQueue.find(entry => entry.roleId === "deux-soeurs");
  assert.equal(action.actorIds.length, 2);
  const context = buildInteractionContext(night, action);
  assert.equal(context.relatedPlayers.length, 2);
  const result = applyRoleAction(night, { roleId: "deux-soeurs", action: "recognize-siblings" }, action.actorIds[0]);
  assert.match(result.night.actions.at(-1).result.privateMessage, /Vous reconnaissez/);
});

test("le Villageois-Villageois est marqué comme identité publiquement connue", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "villageois-villageois", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ]);
  const known = game.players.find(player => player.roleId === "villageois-villageois");
  assert.equal(known.publiclyKnown, true);
  assert.equal(known.revealed, true);
});


test("l'Abominable Sectaire gagne lorsque son groupe survit seul", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "abominable-sectaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const sectarian = game.players.find(player => player.roleId === "abominable-sectaire");
  assert.ok(sectarian.sectarianGroup === "A" || sectarian.sectarianGroup === "B");
  const opposite = sectarian.sectarianGroup === "A" ? "B" : "A";
  game.players.filter(player => player.sectarianGroup === opposite).forEach(player => { player.alive = false; });
  const result = checkVictory(game);
  assert.equal(result.winner, "abominable-sectaire");
  assert.equal(result.phase, "finished");
});

test("l'Abominable Sectaire ne gagne pas tant qu'un membre du groupe opposé survit", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "abominable-sectaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const sectarian = game.players.find(player => player.roleId === "abominable-sectaire");
  const opposite = sectarian.sectarianGroup === "A" ? "B" : "A";
  const opposingSurvivor = game.players.find(player => player.sectarianGroup === opposite);
  assert.ok(opposingSurvivor);
  game.players.filter(player => player.sectarianGroup === opposite && player.id !== opposingSurvivor.id)
    .forEach(player => { player.alive = false; });
  const result = checkVictory(game);
  assert.notEqual(result.winner, "abominable-sectaire");
});

test("un Sectaire infecté rejoint le camp des loups et perd sa victoire solo", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "abominable-sectaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const sectarian = game.players.find(player => player.roleId === "abominable-sectaire");
  sectarian.infected = true;
  sectarian.camp = "loups";
  const opposite = sectarian.sectarianGroup === "A" ? "B" : "A";
  game.players.filter(player => player.sectarianGroup === opposite).forEach(player => { player.alive = false; });
  const result = checkVictory(game);
  assert.notEqual(result.winner, "abominable-sectaire");
});


test("le Comédien reçoit trois rôles temporaires et choisit un pouvoir chaque nuit", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false, comedianRoleIds: ["voyante", "renard", "corbeau"] });
  const actor = game.players.find(player => player.roleId === "comedien");
  const night = startNight(game);
  assert.equal(currentNightAction(night).roleId, "comedien");
  const context = buildInteractionContext(night, currentNightAction(night));
  assert.equal(context.comedianRoles.length, 3);
  assert.throws(() => createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { comedianRoleIds: ["voyante", "renard"] }), /exactement trois/);
  assert.ok(actor);
});

test("le Comédien utilise un pouvoir temporaire une seule fois puis consomme le jeton", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false, comedianRoleIds: ["voyante", "renard", "corbeau"] });
  const actor = game.players.find(player => player.roleId === "comedien");
  const target = game.players.find(player => player.id !== actor.id && player.camp !== "loups");
  let result = applyRoleAction(game, { roleId: "corbeau", action: "mark-vote", targetId: target.id }, actor.id);
  assert.ok(result.players.find(player => player.id === target.id).crowVotes >= 2);
  assert.deepEqual(result.players.find(player => player.id === actor.id).comedianUsedRoleIds, ["corbeau"]);
  assert.throws(() => applyRoleAction(result, { roleId: "corbeau", action: "mark-vote", targetId: target.id }, actor.id), /pas disponible/);
});

test("les jetons du Comédien non utilisés restent disponibles les nuits suivantes", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false, comedianRoleIds: ["voyante", "renard", "corbeau"] });
  const actor = game.players.find(player => player.roleId === "comedien");
  game.comedianUsedRoleIds = ["voyante", "corbeau"];
  actor.comedianUsedRoleIds = ["voyante", "corbeau"];
  game.day = 1;
  const night = startNight(game);
  assert.ok(night.nightQueue.some(action => action.roleId === "comedien" && action.actorIds.includes(actor.id)));
  assert.deepEqual(buildInteractionContext(night, currentNightAction(night)).comedianRoles.map(item => item.roleId), ["renard"]);
});


test("la préparation transmet la répartition manuelle des groupes du Sectaire", () => {
  const groups = ["B", "B", "A", "A", "B", "A", "B", "A"];
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "abominable-sectaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false, sectarianGroups: groups });
  assert.deepEqual(game.players.map(player => player.sectarianGroup), groups);
});


test("le Colosse choisit un de ses attaquants après une élimination nocturne", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 2 },
    { roleId: "colosse", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const colossus = game.players.find(player => player.roleId === "colosse");
  const wolves = game.players.filter(player => player.camp === "loups");
  game.phase = "night";
  game.night.wolfVictimId = colossus.id;
  game.night.wolfActorIds = wolves.map(player => player.id);
  let result = resolveNight(game);
  assert.equal(result.phase, "death-reaction");
  assert.equal(currentDeathReaction(result).type, "colossus-choice");
  result = resolveDeathReaction(result, wolves[0].id);
  assert.equal(result.players.find(player => player.id === colossus.id).alive, false);
  assert.equal(result.players.find(player => player.id === wolves[0].id).alive, false);
});

test("le Marionnettiste survit à la première attaque des loups puis meurt à la seconde", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "marionnettiste", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const puppet = game.players.find(player => player.roleId === "marionnettiste");
  game.phase = "night";
  game.night.wolfVictimId = puppet.id;
  game.night.wolfActorIds = game.players.filter(player => player.camp === "loups").map(player => player.id);
  let first = resolveNight(game);
  const survived = first.players.find(player => player.id === puppet.id);
  assert.equal(survived.alive, true);
  assert.equal(survived.puppetUsed, true);
  assert.equal(survived.silenced, true);
  assert.equal(survived.publiclyKnown, true);
  first.phase = "night";
  first.night = { wolfVictimId: puppet.id, wolfActorIds: first.players.filter(player => player.camp === "loups").map(player => player.id), actions: [] };
  const second = resolveNight(first);
  assert.equal(second.players.find(player => player.id === puppet.id).alive, false);
});

test("le Singe Savant peut observer un villageois puis arrêter son enquête", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "singe-savant", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  let night = startNight(game);
  const monkey = night.players.find(player => player.roleId === "singe-savant");
  const target = night.players.find(player => player.id !== monkey.id && player.camp === "village");
  night.nightIndex = night.nightQueue.findIndex(action => action.roleId === "singe-savant");
  night = applyRoleAction(night, { roleId: "singe-savant", action: "inspect", targetId: target.id }, monkey.id);
  assert.ok(night.nightQueue[night.nightIndex + 1].roleId === "singe-savant");
  assert.deepEqual(night.players.find(player => player.id === monkey.id).singeSeenIds, [target.id]);
  night.nightIndex += 1;
  night = applyRoleAction(night, { roleId: "singe-savant", action: "stop-investigation" }, monkey.id);
  assert.equal(night.players.find(player => player.id === monkey.id).singeUsed, true);
  night.day = 1;
  const nextNight = startNight(night);
  assert.equal(nextNight.nightQueue.some(action => action.roleId === "singe-savant"), false);
});

test("le Singe Savant est éliminé s'il découvre un Loup-Garou", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "singe-savant", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  let night = startNight(game);
  const monkey = night.players.find(player => player.roleId === "singe-savant");
  const wolf = night.players.find(player => player.camp === "loups");
  night.nightIndex = night.nightQueue.findIndex(action => action.roleId === "singe-savant");
  night = applyRoleAction(night, { roleId: "singe-savant", action: "inspect", targetId: wolf.id }, monkey.id);
  assert.equal(night.players.find(player => player.id === monkey.id).alive, false);
  assert.equal(night.players.find(player => player.id === monkey.id).singeUsed, true);
});

test("la Puissante Mère des Loups retire secrètement le pouvoir d'un villageois sans rompre les amoureux", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "puissante-mere-des-loups", count: 1 },
    { roleId: "voyante", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const mother = game.players.find(player => player.roleId === "puissante-mere-des-loups");
  const seer = game.players.find(player => player.roleId === "voyante");
  const lover = game.players.find(player => player.id !== seer.id && player.camp === "village");
  game.lovers = [seer.id, lover.id];
  let night = startNight(game);
  assert.ok(night.nightQueue.some(action => action.roleId === "puissante-mere-des-loups"));
  night = applyRoleAction(night, { roleId: "puissante-mere-des-loups", action: "remove-power", targetId: seer.id }, mother.id);
  const stripped = night.players.find(player => player.id === seer.id);
  assert.equal(stripped.roleId, "simple-villageois");
  assert.deepEqual(night.lovers, [seer.id, lover.id]);
});

test("la Puissante Mère des Loups n'est plus appelée après la deuxième nuit", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "puissante-mere-des-loups", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  let night = startNight(game);
  night.day = 2;
  night.phase = "day-end";
  const thirdNight = startNight(night);
  assert.equal(thirdNight.day, 3);
  assert.equal(thirdNight.nightQueue.some(action => action.roleId === "puissante-mere-des-loups"), false);
});


test("le Comédien et la Servante Dévouée appartiennent au camp du village avant tout changement", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false, comedianRoleIds: ["voyante", "renard", "corbeau"] });
  assert.equal(game.players.find(player => player.roleId === "comedien").camp, "village");
  assert.equal(game.players.find(player => player.roleId === "servante-devouee").camp, "village");
});

test("le Singe Savant est éliminé s'il découvre le Loup-Garou Blanc", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "loup-garou-blanc", count: 1 },
    { roleId: "singe-savant", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  let night = startNight(game);
  const monkey = night.players.find(player => player.roleId === "singe-savant");
  const whiteWolf = night.players.find(player => player.roleId === "loup-garou-blanc");
  night.nightIndex = night.nightQueue.findIndex(action => action.roleId === "singe-savant");
  night = applyRoleAction(night, { roleId: "singe-savant", action: "inspect", targetId: whiteWolf.id }, monkey.id);
  assert.equal(night.players.find(player => player.id === monkey.id).alive, false);
});


test("le Pyromane transforme l'occupant d'une maison incendiée en Vagabond sans l'éliminer", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "pyromane", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const pyromane = game.players.find(player => player.roleId === "pyromane");
  const target = game.players.find(player => player.id !== pyromane.id && player.camp === "village");
  game.phase = "night";
  game.night.pyromaneTargetId = target.id;
  const result = resolveNight(game);
  const burned = result.players.find(player => player.id === target.id);
  assert.equal(burned.alive, true);
  assert.equal(burned.vagabond, true);
});

test("si la maison incendiée abrite la victime des loups, un attaquant est brûlé à sa place", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 2 },
    { roleId: "pyromane", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const victim = game.players.find(player => player.roleId === "simple-villageois");
  const wolves = game.players.filter(player => player.camp === "loups");
  victim.seat = 0;
  wolves[0].seat = 1;
  wolves[1].seat = 2;
  game.phase = "night";
  game.night.wolfVictimId = victim.id;
  game.night.wolfActorIds = wolves.map(player => player.id);
  game.night.pyromaneTargetId = victim.id;
  const result = resolveNight(game);
  assert.equal(result.players.find(player => player.id === victim.id).alive, true);
  assert.equal(result.players.find(player => player.id === victim.id).vagabond, true);
  assert.equal(result.players.find(player => player.id === wolves[0].id).alive, false);
  assert.equal(result.players.find(player => player.id === wolves[1].id).alive, true);
});

test("le Pyromane ne peut utiliser son pouvoir qu'une fois par partie", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "pyromane", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const pyromane = game.players.find(player => player.roleId === "pyromane");
  pyromane.pyromaneUsed = true;
  const night = startNight(game);
  assert.equal(night.nightQueue.some(action => action.roleId === "pyromane"), false);
});

test("le Corbeau ne peut pas désigner un Vagabond", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "corbeau", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const raven = game.players.find(player => player.roleId === "corbeau");
  const target = game.players.find(player => player.id !== raven.id && player.camp === "village");
  target.vagabond = true;
  assert.throws(() => applyRoleAction(game, { roleId: "corbeau", action: "mark-vote", targetId: target.id }, raven.id), /Vagabond/);
});


test("la Gitane consomme une carte Spiritisme et le premier éliminé devient son répondant", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "gitane", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  let night = startNight(game);
  const gitane = night.players.find(player => player.roleId === "gitane");
  const spirite = night.players.find(player => player.id !== gitane.id && player.camp === "village");
  night = applyRoleAction(night, { roleId: "gitane", action: "use-spiritism", targetId: spirite.id }, gitane.id);
  assert.equal(night.spiritismCardsRemaining, 4);
  assert.equal(night.pendingSpiritisms[0].spiriteId, spirite.id);
  assert.equal(night.pendingSpiritisms[0].answererId, null);
  const victim = night.players.find(player => player.camp === "village" && player.id !== spirite.id);
  night.night.wolfVictimId = victim.id;
  night.night.wolfActorIds = night.players.filter(player => player.camp === "loups").map(player => player.id);
  const morning = resolveNight(night);
  assert.equal(morning.firstEliminatedId, victim.id);
  assert.equal(morning.pendingSpiritisms[0].answererId, victim.id);
});

test("la Gitane peut passer une nuit sans consommer de carte Spiritisme", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "gitane", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const night = startNight(game);
  const gitane = night.players.find(player => player.roleId === "gitane");
  const passed = applyRoleAction(night, { roleId: "gitane", action: "pass" }, gitane.id);
  assert.equal(passed.spiritismCardsRemaining, 5);
  assert.equal(passed.pendingSpiritisms.length, 0);
});


test("le Garde Champêtre est une fonction publique qui nécessite le Capitaine", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ], { captainEnabled: true, gardeChampetreEnabled: true });
  assert.equal(game.gardeChampetreEnabled, true);
  assert.equal(game.gardeChampetreId, null);
  assert.throws(() => createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ], { captainEnabled: false, gardeChampetreEnabled: true }), /nécessite l’élection d’un Capitaine/);
  assert.throws(() => createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "garde-champetre", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: true }), /fonction publique/);
});

test("un joueur nommé Capitaine ne peut pas conserver la fonction de Garde Champêtre", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ], { captainEnabled: true, gardeChampetreEnabled: true });
  const chosen = game.players[0];
  game.phase = "captain-election";
  game.gardeChampetreId = chosen.id;
  game.gardeChampetreAppointedDay = 1;
  const result = electCaptain(game, chosen.id);
  assert.equal(result.captainId, chosen.id);
  assert.equal(result.gardeChampetreId, null);
});

test("l'élimination du Garde Champêtre libère sa fonction", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "simple-villageois", count: 7 },
  ], { captainEnabled: true, gardeChampetreEnabled: true });
  const holder = game.players.find(player => player.camp === "village");
  game.gardeChampetreId = holder.id;
  game.gardeChampetreAppointedDay = 1;
  game.captainId = game.players.find(player => player.id !== holder.id && player.alive).id;
  game.phase = "day";
  holder.votes = 2;
  const result = resolveVote(game);
  assert.equal(result.players.find(player => player.id === holder.id).alive, false);
  assert.equal(result.gardeChampetreId, null);
});


test("la Gitane peut conserver plusieurs séances de Spiritisme en attente", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "gitane", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const night = startNight(game);
  const gitane = night.players.find(player => player.roleId === "gitane");
  const spirites = night.players.filter(player => player.id !== gitane.id).slice(0, 2);
  let result = applyRoleAction(night, { roleId: "gitane", action: "use-spiritism", targetId: spirites[0].id }, gitane.id);
  result = applyRoleAction(result, { roleId: "gitane", action: "use-spiritism", targetId: spirites[1].id }, gitane.id);
  assert.equal(result.spiritismCardsRemaining, 3);
  assert.equal(result.pendingSpiritisms.length, 2);
  assert.equal(result.pendingSpiritisms[0].answererId, null);
  assert.equal(result.pendingSpiritisms[1].answererId, null);
  const victim = result.players.find(player => player.camp === "village" && !spirites.some(spirite => spirite.id === player.id));
  result.night.wolfVictimId = victim.id;
  result.night.wolfActorIds = result.players.filter(player => player.camp === "loups").map(player => player.id);
  const morning = resolveNight(result);
  assert.equal(morning.pendingSpiritisms[0].answererId, victim.id);
  assert.equal(morning.pendingSpiritisms[1].answererId, victim.id);
});


test("la composition conseillée respecte les seuils officiels de Loups-Garous", () => {
  const expected = new Map([[8, 2], [9, 2], [10, 2], [11, 2], [12, 3], [13, 3], [14, 3], [15, 3], [16, 3], [17, 3], [18, 3]]);
  for (const [players, wolves] of expected) {
    const composition = suggestComposition(players);
    assert.equal(composition.find(item => item.roleId === "loup-garou").count, wolves, "joueurs : " + players);
  }
});


test("la Servante réinitialise les pouvoirs uniques lorsqu'elle hérite d'un rôle", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "pyromane", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const servant = game.players.find(player => player.roleId === "servante-devouee");
  const victim = game.players.find(player => player.roleId === "pyromane");
  servant.pyromaneUsed = true;
  servant.singeUsed = true;
  servant.puppetUsed = true;
  servant.silenced = true;
  servant.comedianUsedRoleIds = ["corbeau"];
  game.phase = "day";
  game.day = 1;
  victim.votes = 1;
  game = resolveVote(game);
  game = resolveServanteChoice(game, true);
  const inherited = game.players.find(player => player.id === servant.id);
  assert.equal(inherited.roleId, "pyromane");
  assert.equal(inherited.pyromaneUsed, false);
  assert.equal(inherited.singeUsed, false);
  assert.equal(inherited.puppetUsed, false);
  assert.equal(inherited.silenced, false);
  assert.deepEqual(inherited.comedianUsedRoleIds, []);
  const nextNight = startNight(game);
  assert.ok(nextNight.nightQueue.some(action => action.roleId === "pyromane" && action.actorIds.includes(servant.id)));
});


test("les trois rôles réservés au Comédien ne sont pas distribués aux joueurs", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "voyante", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false, comedianRoleIds: ["voyante", "renard", "corbeau"] });
  assert.equal(game.players.some(player => player.roleId === "voyante"), false);
  assert.equal(game.players.filter(player => player.roleId === "simple-villageois").length, 6);
  assert.deepEqual(game.comedianRoles.map(item => item.roleId), ["voyante", "renard", "corbeau"]);
});


test("après ses trois pouvoirs, le Comédien devient Simple Villageois et ne se réveille plus", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "comedien", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false, comedianRoleIds: ["voyante", "corbeau", "salvateur"] });
  const actor = game.players.find(player => player.roleId === "comedien");
  const targets = game.players.filter(player => player.id !== actor.id);
  game = applyRoleAction(game, { roleId: "voyante", action: "reveal-role", targetId: targets[0].id }, actor.id);
  game = applyRoleAction(game, { roleId: "corbeau", action: "mark-vote", targetId: targets[1].id }, actor.id);
  game = applyRoleAction(game, { roleId: "salvateur", action: "protect", targetId: targets[2].id }, actor.id);
  const transformed = game.players.find(player => player.id === actor.id);
  assert.equal(transformed.roleId, "simple-villageois");
  assert.equal(transformed.camp, "village");
  assert.equal(game.comedianUsedRoleIds.length, 3);
  const nextNight = startNight(game);
  assert.equal(nextNight.nightQueue.some(action => action.roleId === "comedien"), false);
});


test("le Grand Méchant Loup conserve sa seconde attaque si un villageois infecté est encore vivant", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const leader = game.players.find(player => player.roleId === "grand-mechant-loup");
  const infected = game.players.find(player => player.roleId === "simple-villageois");
  infected.infected = true;
  infected.camp = "loups";
  const target = game.players.find(player => player.id !== leader.id && player.id !== infected.id && player.camp === "village" && player.alive);
  const result = applyRoleAction(game, { roleId: "grand-mechant-loup", action: "extra-attack", targetId: target.id }, leader.id);
  assert.equal(result.night.extraWolfVictimId, target.id);
});

test("le Grand Méchant Loup perd sa seconde attaque dès qu'un loup ou un Chien-Loup est éliminé", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "chien-loup", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const leader = game.players.find(player => player.roleId === "grand-mechant-loup");
  const dog = game.players.find(player => player.roleId === "chien-loup");
  const target = game.players.find(player => player.id !== leader.id && player.id !== dog.id && player.alive);
  dog.alive = false;
  assert.throws(() => applyRoleAction(game, { roleId: "grand-mechant-loup", action: "extra-attack", targetId: target.id }, leader.id), /déjà été éliminé/);
});


test("le Loup-Garou Blanc n'est pas compté deux fois dans la parité du camp des loups", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "loup-garou-blanc", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const wolf = game.players.find(player => player.roleId === "loup-garou");
  const whiteWolf = game.players.find(player => player.roleId === "loup-garou-blanc");
  const villager = game.players.find(player => player.roleId === "simple-villageois");
  game.players.filter(player => ![wolf.id, whiteWolf.id, villager.id].includes(player.id)).forEach(player => { player.alive = false; });
  const result = checkVictory(game);
  assert.equal(result.winner, null);
  assert.equal(result.phase, "setup");
});


test("la préparation du Sectaire refuse une répartition sans deux groupes", () => {
  assert.throws(() => createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "abominable-sectaire", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false, sectarianGroups: ["A", "A", "A", "A", "A", "A", "A", "A"] }), /deux groupes publics/);
});


test("le Colosse peut aussi entraîner un attaquant après la seconde attaque du Grand Méchant Loup", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "colosse", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const colossus = game.players.find(player => player.roleId === "colosse");
  const wolves = game.players.filter(player => player.camp === "loups");
  game.phase = "night";
  game.night.extraWolfVictimId = colossus.id;
  game.night.wolfActorIds = wolves.map(player => player.id);
  const result = resolveNight(game);
  assert.equal(currentDeathReaction(result).type, "colossus-choice");
  assert.equal(result.players.find(player => player.id === colossus.id).alive, false);
});


test("la seconde attaque du Grand Méchant Loup déclenche aussi la marionnette", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "marionnettiste", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const puppet = game.players.find(player => player.roleId === "marionnettiste");
  game.night.extraWolfVictimId = puppet.id;
  game.night.wolfActorIds = game.players.filter(player => player.camp === "loups").map(player => player.id);
  const result = resolveNight(game);
  const survivor = result.players.find(player => player.id === puppet.id);
  assert.equal(survivor.alive, true);
  assert.equal(survivor.puppetUsed, true);
  assert.equal(survivor.silenced, true);
});

test("la seconde attaque du Grand Méchant Loup consomme la protection de l'Ancien", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "ancien", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const ancient = game.players.find(player => player.roleId === "ancien");
  ancient.ancientLives = 1;
  game.night.extraWolfVictimId = ancient.id;
  game.night.wolfActorIds = game.players.filter(player => player.camp === "loups").map(player => player.id);
  const result = resolveNight(game);
  const survivor = result.players.find(player => player.id === ancient.id);
  assert.equal(survivor.alive, true);
  assert.equal(survivor.ancientLives, 0);
});

test("la seconde attaque du Grand Méchant Loup déclenche l'épée rouillée du Chevalier", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "grand-mechant-loup", count: 1 },
    { roleId: "chevalier-epee-rouillee", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const knight = game.players.find(player => player.roleId === "chevalier-epee-rouillee");
  const wolves = game.players.filter(player => player.camp === "loups");
  knight.seat = 0;
  wolves[0].seat = 1;
  wolves[1].seat = 7;
  game.night.extraWolfVictimId = knight.id;
  game.night.wolfActorIds = wolves.map(player => player.id);
  const result = resolveNight(game);
  assert.equal(result.rustedWolfId, wolves[1].id);
});


test("l'épée rouillée du Chevalier s'active aussi après une élimination par le village", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "chevalier-epee-rouillee", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const knight = game.players.find(player => player.roleId === "chevalier-epee-rouillee");
  const wolf = game.players.find(player => player.roleId === "loup-garou");
  knight.votes = 2;
  game.phase = "day";
  const result = resolveVote(game);
  assert.equal(result.rustedWolfId, wolf.id);
});

test("la Servante qui prend le rôle du Chevalier hérite de son pouvoir au lieu de déclencher l'épée", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "chevalier-epee-rouillee", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const servant = game.players.find(player => player.roleId === "servante-devouee");
  const knight = game.players.find(player => player.roleId === "chevalier-epee-rouillee");
  knight.votes = 1;
  game.phase = "day";
  game = resolveVote(game);
  game = resolveServanteChoice(game, true);
  assert.equal(game.players.find(player => player.id === servant.id).roleId, "chevalier-epee-rouillee");
  assert.equal(game.rustedWolfId, null);
});

test("la Servante qui refuse le rôle du Chevalier déclenche son épée rouillée", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "chevalier-epee-rouillee", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const knight = game.players.find(player => player.roleId === "chevalier-epee-rouillee");
  const wolf = game.players.find(player => player.roleId === "loup-garou");
  knight.votes = 1;
  game.phase = "day";
  game = resolveVote(game);
  game = resolveServanteChoice(game, false);
  assert.equal(game.rustedWolfId, wolf.id);
});


test("la Servante qui hérite du Salvateur réinitialise sa dernière cible protégée", () => {
  let game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "servante-devouee", count: 1 },
    { roleId: "salvateur", count: 1 },
    { roleId: "simple-villageois", count: 5 },
  ], { captainEnabled: false });
  const servant = game.players.find(player => player.roleId === "servante-devouee");
  const victim = game.players.find(player => player.roleId === "salvateur");
  game.lastProtectedId = game.players.find(player => player.id !== servant.id && player.id !== victim.id).id;
  victim.votes = 1;
  game.phase = "day";
  game = resolveVote(game);
  game = resolveServanteChoice(game, true);
  assert.equal(game.players.find(player => player.id === servant.id).roleId, "salvateur");
  assert.equal(game.lastProtectedId, null);
});


test("le Loup-Garou Blanc seul peut encore participer à l'attaque collective", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "loup-garou-blanc", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  const whiteWolf = game.players.find(player => player.roleId === "loup-garou-blanc");
  game.players.find(player => player.roleId === "loup-garou").alive = false;
  const night = startNight(game);
  const packAction = night.nightQueue.find(action => action.roleId === "loup-garou");
  assert.ok(packAction);
  assert.ok(packAction.actorIds.includes(whiteWolf.id));
  const target = night.players.find(player => player.id !== whiteWolf.id && player.alive);
  const result = applyRoleAction(night, { roleId: "loup-garou", action: "wolf-attack", targetId: target.id }, whiteWolf.id);
  assert.equal(result.night.wolfVictimId, target.id);
});

test("le Loup-Garou Blanc seul ne reçoit pas une attaque solo sans autre loup à éliminer", () => {
  const game = createGame(names, [
    { roleId: "loup-garou", count: 1 },
    { roleId: "loup-garou-blanc", count: 1 },
    { roleId: "simple-villageois", count: 6 },
  ], { captainEnabled: false });
  game.players.find(player => player.roleId === "loup-garou").alive = false;
  game.day = 1;
  const night = startNight(game);
  assert.equal(night.day, 2);
  assert.equal(night.nightQueue.some(action => action.roleId === "loup-garou-blanc"), false);
  assert.ok(night.nightQueue.some(action => action.roleId === "loup-garou"));
});
