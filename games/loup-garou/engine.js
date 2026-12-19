/**
 * Moteur local du Loup-Garou. Aucune écriture Supabase.
 * Les fonctions sont pures autant que possible : l'interface conserve l'état retourné.
 */
import { ROLE_CATALOG, getNightOrder } from "./roles.js";
import { getFoxGroup, checkFoxGroup, checkBearGrowl } from "./seating.js";

const clone = (value) => JSON.parse(JSON.stringify(value));
const byId = (game, id) => game.players.find((player) => player.id === id);
const living = (game) => game.players.filter((player) => player.alive);
const isWolf = (player) => player && (player.camp === "loups" || player.roleId === "loup-garou" || player.roleId === "loup-garou-blanc");
const role = (id) => ROLE_CATALOG.find((item) => item.id === id);

export function suggestComposition(playerCount) {
  const count = Math.max(5, Math.min(24, Number(playerCount) || 8));
  const wolves = Math.max(1, Math.floor((count - 1) / 4));
  const result = [{ roleId: "loup-garou", count: wolves }];
  if (count >= 6) result.push({ roleId: "voyante", count: 1 });
  if (count >= 8) result.push({ roleId: "sorciere", count: 1 });
  if (count >= 9) result.push({ roleId: "cupidon", count: 1 });
  if (count >= 11) result.push({ roleId: "renard", count: 1 });
  const specialCount = result.reduce((sum, item) => sum + item.count, 0);
  result.push({ roleId: "simple-villageois", count: Math.max(0, count - specialCount) });
  return result;
}

export function createGame(names, composition) {
  const cleanNames = (names || []).map((name) => String(name).trim()).filter(Boolean);
  if (cleanNames.length < 5) throw new Error("Il faut au moins 5 joueurs pour lancer une partie.");
  if (new Set(cleanNames.map((name) => name.toLocaleLowerCase("fr"))).size !== cleanNames.length) {
    throw new Error("Chaque joueur doit avoir un prénom différent.");
  }
  const cards = [];
  for (const item of composition || []) {
    const definition = role(item.roleId);
    if (!definition || !Number.isInteger(item.count) || item.count < 0) continue;
    for (let i = 0; i < item.count; i += 1) cards.push(definition);
  }
  if (cards.length !== cleanNames.length) {
    throw new Error("La composition doit contenir exactement " + cleanNames.length + " cartes pour " + cleanNames.length + " joueurs.");
  }
  if (!cards.some((card) => card.camp === "loups")) throw new Error("La composition doit contenir au moins un Loup-Garou.");
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const players = cleanNames.map((name, index) => ({
    id: "p" + (index + 1),
    name,
    roleId: cards[index].id,
    roleName: cards[index].name,
    camp: cards[index].camp,
    alive: true,
    seat: index,
    votes: 0,
    charmed: false,
    infected: false,
    protected: false,
  }));
  return {
    id: "local-" + Date.now(),
    players,
    phase: "setup",
    day: 0,
    nightQueue: [],
    nightIndex: 0,
    night: { wolfVictimId: null, poisonVictimId: null, saved: false, actions: [] },
    lovers: [],
    voteMode: false,
    voteTargetId: null,
    history: [],
    winner: null,
    settings: { revealRolesOnDeath: true },
  };
}

export function startNight(source) {
  const game = clone(source);
  if (game.winner) return game;
  game.phase = "night";
  game.day += 1;
  game.voteMode = false;
  game.voteTargetId = null;
  game.players.forEach((player) => { player.votes = 0; player.crowVotes = 0; player.protected = false; });
  game.night = { wolfVictimId: null, poisonVictimId: null, saved: false, actions: [] };

  const roleIds = living(game).filter((player) => player.roleId !== "renard" || !player.foxPowerLost).map((player) => player.roleId);
  const ordered = getNightOrder([...new Set(roleIds)])
    .filter((entry) => !entry.firstNightOnly || game.day === 1)
    .filter((entry) => entry.id !== "montreur-ours");
  const queue = [];
  const seen = new Set();
  for (const entry of ordered) {
    if (entry.id === "loup-garou" || entry.id === "loup-garou-blanc") {
      if (!seen.has("loup-garou")) {
        queue.push({ roleId: "loup-garou", actorIds: living(game).filter(isWolf).map((player) => player.id) });
        seen.add("loup-garou");
      }
    } else {
      for (const player of living(game).filter((candidate) => candidate.roleId === entry.id)) {
        queue.push({ roleId: entry.id, actorIds: [player.id] });
      }
    }
  }
  game.nightQueue = queue;
  game.nightIndex = 0;
  game.history.push({ type: "night-start", day: game.day, text: "Le village s'endort. La nuit " + game.day + " commence." });
  return game;
}

export function currentNightAction(game) {
  return game.phase === "night" ? (game.nightQueue[game.nightIndex] || null) : null;
}

export function buildInteractionContext(game, action) {
  const actor = byId(game, action.actorIds[0]);
  const victim = byId(game, game.night.wolfVictimId);
  return {
    actorId: actor && actor.id,
    players: game.players.map((player) => ({
      id: player.id, name: player.name, alive: player.alive,
      roleId: player.roleId, roleName: player.roleName, camp: player.camp,
      infected: player.infected,
    })),
    victimId: victim && victim.id,
    victimName: victim && victim.name,
    canSave: Boolean(victim && actor && !game.night.saved && actor.potions?.save !== false),
    canKill: Boolean(actor && actor.potions?.kill !== false),
    excludeTargetIds: actor ? [actor.id] : [],
    wolfPlayerIds: living(game).filter(isWolf).map((player) => player.id),
    alreadyCharmedIds: game.players.filter((player) => player.charmed).map((player) => player.id),
    forbiddenTargetIds: actor?.roleId === "salvateur" && game.lastProtectedId ? [game.lastProtectedId] : [],
    maxTargets: 2,
    availableRoles: [],
    isWerewolf: isWolf,
  };
}

export function applyRoleAction(source, result, actorId) {
  const game = clone(source);
  const actor = byId(game, actorId);
  if (!actor || !actor.alive) throw new Error("Le joueur qui agit n'est plus en jeu.");
  const action = result.action;
  if (result.roleId === "loup-garou" && action === "wolf-attack") {
    if (!byId(game, result.targetId)?.alive || isWolf(byId(game, result.targetId))) throw new Error("Victime des loups invalide.");
    game.night.wolfVictimId = result.targetId;
  } else if (result.roleId === "sorciere") {
    actor.potions = actor.potions || { save: true, kill: true };
    if (action === "brew") {
      if (result.save) {
        if (!game.night.wolfVictimId || !actor.potions.save) throw new Error("La potion de vie n'est pas disponible.");
        game.night.saved = true;
        actor.potions.save = false;
      }
      if (result.targetId) {
        if (!actor.potions.kill || !byId(game, result.targetId)?.alive) throw new Error("La potion de mort n'est pas disponible ou la cible est invalide.");
        game.night.poisonVictimId = result.targetId;
        actor.potions.kill = false;
      }
    } else if (action === "save") {
      if (!game.night.wolfVictimId || !actor.potions.save) throw new Error("La potion de vie n'est pas disponible.");
      game.night.saved = true; actor.potions.save = false;
    } else if (action === "kill") {
      if (!actor.potions.kill || !byId(game, result.targetId)?.alive) throw new Error("La potion de mort n'est pas disponible ou la cible est invalide.");
      game.night.poisonVictimId = result.targetId; actor.potions.kill = false;
    }
  } else if (result.roleId === "salvateur" && action === "protect") {
    const target = byId(game, result.targetId);
    if (!target?.alive) throw new Error("Cible invalide.");
    target.protected = true;
  } else if (result.roleId === "cupidon" && action === "link-lovers") {
    if (!Array.isArray(result.targetIds) || result.targetIds.length !== 2 || result.targetIds[0] === result.targetIds[1]) throw new Error("Il faut deux amoureux différents.");
    if (result.targetIds.some((id) => !byId(game, id)?.alive)) throw new Error("Un amoureux choisi n'est pas en jeu.");
    game.lovers = [...result.targetIds];
  } else if (result.roleId === "voyante" && action === "reveal-role") {
    const target = byId(game, result.targetId);
    result.privateMessage = target ? "Votre vision révèle : " + target.roleName + "." : "Vision impossible.";
  } else if (result.roleId === "renard" && action === "sniff-group") {
    const group = getFoxGroup(game.players, result.centerPlayerId);
    const check = checkFoxGroup(group || [], isWolf);
    result.privateMessage = !check.canCheck ? "Il n'y a pas assez de joueurs vivants pour flairer ce groupe." :
      (check.containsWerewolf ? "Votre flair détecte un Loup-Garou dans ce groupe." : "Votre flair ne détecte aucun Loup-Garou dans ce groupe.");
    result.groupPlayerIds = group ? group.map((player) => player.id) : [];
    result.containsWerewolf = check.containsWerewolf;
    if (check.containsWerewolf) actor.foxPowerLost = true;
  } else if (result.roleId === "corbeau" && action === "mark-vote") {
    if (!byId(game, result.targetId)?.alive) throw new Error("Cible invalide.");
    game.players.find((player) => player.id === result.targetId).crowVotes = 2;
  } else if (result.roleId === "chasseur" && action === "take-down") {
    eliminate(game, result.targetId, "chasseur");
  } else if (result.roleId === "joueur-de-flute" && action === "charm") {
    (result.targetIds || []).forEach((id) => { const target = byId(game, id); if (target?.alive) target.charmed = true; });
  } else if (result.roleId === "voleur" && action === "exchange-role") {
    const nextRole = role(result.newRoleId);
    if (!nextRole) throw new Error("Carte de rôle inconnue.");
    actor.roleId = nextRole.id; actor.roleName = nextRole.name; actor.camp = nextRole.camp;
  }
  game.night.actions.push({ actorId, result: clone(result) });
  return game;
}

function eliminate(game, playerId, cause) {
  const player = byId(game, playerId);
  if (!player || !player.alive) return [];
  player.alive = false;
  player.deathCause = cause;
  const deaths = [player];
  if (game.lovers.includes(player.id)) {
    const loverId = game.lovers.find((id) => id !== player.id);
    const lover = byId(game, loverId);
    if (lover?.alive) {
      lover.alive = false;
      lover.deathCause = "chagrin";
      deaths.push(lover);
    }
  }
  return deaths;
}

export function resolveNight(source) {
  const game = clone(source);
  const deaths = [];
  const wolf = byId(game, game.night.wolfVictimId);
  if (wolf && wolf.alive && !game.night.saved && !wolf.protected) deaths.push(...eliminate(game, wolf.id, "loups"));
  const poison = byId(game, game.night.poisonVictimId);
  if (poison && poison.alive) deaths.push(...eliminate(game, poison.id, "sorciere"));
  const uniqueDeaths = [...new Map(deaths.map((player) => [player.id, player])).values()];
  game.phase = "day";
  game.nightQueue = [];
  game.nightIndex = 0;
  const bear = living(game).find((player) => player.roleId === "montreur-ours");
  if (bear) {
    const check = checkBearGrowl(game.players, bear.id, isWolf, (player) => player.infected);
    game.bearGrowl = check.canCheck && check.growl;
  }
  game.lastDeaths = uniqueDeaths.map((player) => player.id);
  game.history.push({
    type: "night-result", day: game.day,
    deaths: game.lastDeaths,
    text: uniqueDeaths.length
      ? "Le jour se lève. " + uniqueDeaths.map((player) => player.name).join(" et ") + " ne se réveillent pas."
      : "Le jour se lève. Personne n'a été éliminé cette nuit.",
  });
  if (game.bearGrowl) {
    const last = game.history[game.history.length - 1];
    last.text += " Le Montreur d’Ours grogne : un danger rôde parmi ses voisins.";
  }
  return checkVictory(game);
}

export function addVote(source, targetId) {
  const game = clone(source);
  if (game.phase !== "day") throw new Error("Les votes ne sont possibles que pendant le jour.");
  const target = byId(game, targetId);
  if (!target?.alive) throw new Error("Choisissez un joueur encore en vie.");
  target.votes = (target.votes || 0) + 1;
  return game;
}

export function undoVote(source, targetId) {
  const game = clone(source);
  const target = byId(game, targetId);
  if (target) target.votes = Math.max(0, (target.votes || 0) - 1);
  return game;
}

export function clearVotes(source) {
  const game = clone(source);
  game.players.forEach((player) => { player.votes = 0; });
  return game;
}

export function resolveVote(source) {
  const game = clone(source);
  if (game.phase !== "day") throw new Error("Aucun vote en cours.");
  const candidates = living(game).map((player) => ({
    player, total: (player.votes || 0) + (player.crowVotes || 0),
  })).filter((entry) => entry.total > 0);
  if (!candidates.length) {
    game.history.push({ type: "vote-result", day: game.day, text: "Le village n'a désigné personne." });
    game.phase = "day-end";
    return checkVictory(game);
  }
  const max = Math.max(...candidates.map((entry) => entry.total));
  const winners = candidates.filter((entry) => entry.total === max);
  if (winners.length > 1) {
    game.history.push({ type: "vote-tie", day: game.day, text: "Égalité ! Le village doit départager les joueurs concernés." });
    game.tiePlayerIds = winners.map((entry) => entry.player.id);
    game.phase = "day-end";
    return game;
  }
  const victim = winners[0].player;
  const deaths = eliminate(game, victim.id, "village");
  game.lastDeaths = deaths.map((player) => player.id);
  game.history.push({ type: "vote-result", day: game.day, text: victim.name + " est éliminé par le village." });
  game.phase = "day-end";
  return checkVictory(game);
}

export function resolveTie(source, chosenId) {
  const game = clone(source);
  if (!game.tiePlayerIds?.includes(chosenId)) throw new Error("Ce joueur ne fait pas partie de l'égalité.");
  const deaths = eliminate(game, chosenId, "village");
  game.lastDeaths = deaths.map((player) => player.id);
  game.tiePlayerIds = [];
  game.history.push({ type: "vote-result", day: game.day, text: byId(game, chosenId).name + " est éliminé après le départage." });
  game.phase = "day-end";
  return checkVictory(game);
}

export function checkVictory(source) {
  const game = clone(source);
  const alive = living(game);
  const wolves = alive.filter(isWolf).length;
  const village = alive.filter((player) => player.camp === "village").length;
  const solo = alive.filter((player) => player.camp === "solo");
  if (wolves === 0) game.winner = "village";
  else if (wolves >= village + solo.length) game.winner = "loups";
  if (game.winner) {
    game.phase = "finished";
    game.history.push({ type: "game-over", winner: game.winner, text: game.winner === "village" ? "Le village a remporté la partie !" : "Les Loups-Garous ont pris le contrôle du village !" });
  }
  return game;
}

export function advanceNight(source) {
  const game = clone(source);
  if (game.phase !== "night") throw new Error("La partie n'est pas en phase de nuit.");
  game.nightIndex += 1;
  return game;
}

export function getRoleDefinition(roleId) {
  return role(roleId) || null;
}
