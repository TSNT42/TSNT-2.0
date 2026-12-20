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
  const wolves = count <= 7 ? 1 : count <= 11 ? 2 : count <= 18 ? 3 : count <= 22 ? 4 : 5;
  const result = [{ roleId: "loup-garou", count: wolves }];
  if (count >= 6) result.push({ roleId: "voyante", count: 1 });
  if (count >= 8) result.push({ roleId: "sorciere", count: 1 });
  if (count >= 9) result.push({ roleId: "cupidon", count: 1 });
  if (count >= 11) result.push({ roleId: "renard", count: 1 });
  const specialCount = result.reduce((sum, item) => sum + item.count, 0);
  result.push({ roleId: "simple-villageois", count: Math.max(0, count - specialCount) });
  return result;
}

export function createGame(names, composition, options = {}) {
  if (options.gardeChampetreEnabled && options.captainEnabled === false) throw new Error("Le Garde Champêtre nécessite l’élection d’un Capitaine.");
  const cleanNames = (names || []).map((name) => String(name).trim()).filter(Boolean);
  if (cleanNames.length < 5) throw new Error("Il faut au moins 5 joueurs pour lancer une partie.");
  if (new Set(cleanNames.map((name) => name.toLocaleLowerCase("fr"))).size !== cleanNames.length) {
    throw new Error("Chaque joueur doit avoir un prénom différent.");
  }
  if ((composition || []).some((item) => item.roleId === "garde-champetre" && item.count > 0)) throw new Error("Le Garde Champêtre est une fonction publique : active-la dans les options, ne l’ajoute pas comme carte personnage.");
  const cards = [];
  for (const item of composition || []) {
    const definition = role(item.roleId);
    if (!definition || !Number.isInteger(item.count) || item.count < 0) continue;
    for (let i = 0; i < item.count; i += 1) cards.push(definition);
  }
  const hasThief = cards.some((card) => card.id === "voleur");
  const hasSectarian = cards.some((card) => card.id === "abominable-sectaire");
  const sectarianGroups = cleanNames.map((name, index) => options.sectarianGroups?.[index] === "B" ? "B" : options.sectarianGroups?.[index] === "A" ? "A" : (index % 2 === 0 ? "A" : "B"));
  if (hasSectarian && new Set(sectarianGroups).size !== 2) throw new Error("L’Abominable Sectaire nécessite deux groupes publics contenant chacun au moins un joueur.");
  const comedian = cards.some((card) => card.id === "comedien");
  const comedianRoles = [...new Set(options.comedianRoleIds || [])].filter((id) => ["voyante", "renard", "corbeau", "salvateur"].includes(id));
  if (comedian && comedianRoles.length !== 3) throw new Error("Le Comédien nécessite exactement trois rôles compatibles sélectionnés dans la préparation.");
  if (comedian) {
    for (const tokenId of comedianRoles) {
      const reservedIndex = cards.findIndex((card) => card.id === tokenId);
      if (reservedIndex >= 0) cards[reservedIndex] = role("simple-villageois");
    }
  }
  const expectedCards = cleanNames.length + (hasThief ? 2 : 0);
  if (cards.length !== expectedCards) {
    throw new Error(hasThief
      ? "Avec le Voleur, ajoute exactement deux cartes supplémentaires à la composition (joueurs + 2)."
      : "La composition doit contenir exactement " + cleanNames.length + " cartes pour " + cleanNames.length + " joueurs.");
  }
  if (!cards.some((card) => card.camp === "loups")) throw new Error("La composition doit contenir au moins un Loup-Garou.");
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  if (hasThief) {
    // Le Voleur et au moins un Loup-Garou doivent toujours faire partie des cartes distribuées.
    let thiefIndex = cards.findIndex((card) => card.id === "voleur");
    let wolfIndex = cards.findIndex((card) => card.camp === "loups");
    if (wolfIndex >= cleanNames.length) {
      const replaceableIndex = cards.slice(0, cleanNames.length)
        .findIndex((card) => card.id !== "voleur" && card.camp !== "loups");
      if (replaceableIndex < 0) throw new Error("Impossible de distribuer un Loup-Garou sans retirer le Voleur.");
      [cards[replaceableIndex], cards[wolfIndex]] = [cards[wolfIndex], cards[replaceableIndex]];
    }
    thiefIndex = cards.findIndex((card) => card.id === "voleur");
    if (thiefIndex >= cleanNames.length) {
      const replaceableIndex = cards.slice(0, cleanNames.length)
        .findIndex((card) => card.camp !== "loups");
      if (replaceableIndex < 0) throw new Error("Impossible de distribuer le Voleur sans retirer tous les Loups-Garous.");
      [cards[replaceableIndex], cards[thiefIndex]] = [cards[thiefIndex], cards[replaceableIndex]];
    }
  }
  const dealtCards = cards.slice(0, cleanNames.length);
  const hiddenCards = hasThief ? cards.slice(cleanNames.length).map((card) => ({ roleId: card.id, roleName: card.name, camp: card.camp })) : [];
  const players = cleanNames.map((name, index) => ({
    id: "p" + (index + 1),
    name,
    roleId: dealtCards[index].id,
    roleName: dealtCards[index].name,
    camp: dealtCards[index].camp,
    alive: true,
    seat: index,
    votes: 0,
    charmed: false,
    infected: false,
    protected: false,
    ancientLives: dealtCards[index].id === "ancien" ? 1 : 0,
    revealed: dealtCards[index].id === "villageois-villageois",
    vagabond: false,
    publiclyKnown: dealtCards[index].id === "villageois-villageois",
    canVote: true,
    sectarianGroup: hasSectarian ? sectarianGroups[index] : null,
    comedianUsedRoleIds: [],
  }));
  return {
    id: "local-" + Date.now(),
    players,
    hiddenCards,
    comedianRoles: comedianRoles.map((id) => ({ roleId: id, roleName: role(id).name })),
    comedianUsedRoleIds: [],
    phase: "setup",
    day: 0,
    nightQueue: [],
    nightIndex: 0,
    night: { wolfVictimId: null, extraWolfVictimId: null, whiteWolfVictimId: null, poisonVictimId: null, infectedVictimId: null, pyromaneTargetId: null, wolfActorIds: [], saved: false, actions: [] },
    spiritismCardsRemaining: 5,
    firstEliminatedId: null,
    pendingSpiritism: null,
    lovers: [],
    pendingReactions: [],
    voteRecords: [],
    pendingNightDeaths: [],
    rustedWolfId: null,
    villagePowersDisabled: false,
    voteMode: false,
    voteTargetId: null,
    history: [],
    winner: null,
    captainId: null,
    gardeChampetreEnabled: Boolean(options.gardeChampetreEnabled),
    gardeChampetreId: null,
    gardeChampetreAppointedDay: null,
    gardeChampetreLastEventDay: null,
    judgeSecondVoteRequested: false,
    settings: { revealRolesOnDeath: true, captainEnabled: options.captainEnabled !== false },
  };
}

export function startNight(source) {
  const game = clone(source);
  if (game.winner) return game;
  game.phase = "night";
  game.day += 1;
  if (game.scapegoatRestriction && game.scapegoatRestriction.day < game.day) game.scapegoatRestriction = null;
  game.voteMode = false;
  game.voteTargetId = null;
  game.players.forEach((player) => { player.votes = 0; player.crowVotes = 0; player.protected = false; });
  game.voteRecords = [];
  game.night = { wolfVictimId: null, extraWolfVictimId: null, whiteWolfVictimId: null, poisonVictimId: null, infectedVictimId: null, pyromaneTargetId: null, wolfActorIds: [], saved: false, actions: [] };

  if (game.rustedWolfId) {
    const rusted = byId(game, game.rustedWolfId);
    game.rustedWolfId = null;
    if (rusted?.alive) {
      const deaths = eliminate(game, rusted.id, "rust");
      game.pendingNightDeaths = [...(game.pendingNightDeaths || []), ...deaths];
      game.history.push({ type: "rusted-wolf", day: game.day, text: "La blessure causée par l’épée rouillée emporte un Loup-Garou." });
    }
  }

  const roleIds = living(game).filter((player) => (!game.villagePowersDisabled || player.camp !== "village") && (player.roleId !== "renard" || !player.foxPowerLost) && (player.roleId !== "singe-savant" || !player.singeUsed) && (player.roleId !== "pyromane" || !player.pyromaneUsed) && (player.roleId !== "gitane" || game.spiritismCardsRemaining > 0)).map((player) => player.roleId);
  const ordered = getNightOrder([...new Set(roleIds)])
    .filter((entry) => !entry.firstNightOnly || game.day === 1 || (entry.id !== "voleur" && living(game).some((player) => player.roleId === entry.id && player.roleResetPending)))
    .filter((entry) => entry.id !== "montreur-ours" && entry.id !== "petite-fille");
  const queue = [];
  const seen = new Set();
  const littleGirl = living(game).find((player) => player.roleId === "petite-fille");
  for (const entry of ordered) {
    if (entry.id === "loup-garou" || entry.id === "grand-mechant-loup") {
      if (!seen.has("loup-garou")) {
        queue.push({ roleId: "loup-garou", actorIds: living(game).filter(isWolf).map((player) => player.id) });
        if (littleGirl && !game.villagePowersDisabled) queue.push({ roleId: "petite-fille-detection", actorIds: [littleGirl.id] });
        seen.add("loup-garou");
      }
    } else if (entry.id === "puissante-mere-des-loups") {
      if (game.day <= 2) for (const player of living(game).filter((candidate) => candidate.roleId === entry.id)) queue.push({ roleId: entry.id, actorIds: [player.id] });
    } else if (entry.id === "loup-garou-blanc") {
      if (game.day % 2 === 0) for (const player of living(game).filter((candidate) => candidate.roleId === entry.id)) queue.push({ roleId: entry.id, actorIds: [player.id] });
    } else if (entry.id === "deux-soeurs" || entry.id === "trois-freres") {
      const siblings = living(game).filter((player) => player.roleId === entry.id);
      if (siblings.length) queue.push({ roleId: entry.id, actorIds: siblings.map((player) => player.id) });
    } else {
      for (const player of living(game).filter((candidate) => candidate.roleId === entry.id)) {
        queue.push({ roleId: entry.id, actorIds: [player.id] });
      }
    }
  }
  game.nightQueue = queue;
  for (const player of living(game)) { if (player.roleResetPending) player.roleResetPending = false; }
  game.nightIndex = 0;
  game.history.push({ type: "night-start", day: game.day, text: "Le village s'endort. La nuit " + game.day + " commence." });
  if (game.pendingReactions?.length) {
    game.afterDeathPhase = "night";
    game.phase = "death-reaction";
    return game;
  }
  return checkVictory(game);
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
      vagabond: Boolean(player.vagabond),
    })),
    victimId: victim && victim.id,
    victimName: victim && victim.name,
    canSave: Boolean(victim && actor && !game.night.saved && actor.potions?.save !== false),
    canKill: Boolean(actor && actor.potions?.kill !== false),
    canInfect: Boolean(actor?.roleId === "infect-pere-des-loups" && !actor.infectionUsed && victim && !game.night.saved && !victim.infected),
    canExtraAttack: Boolean(actor?.roleId === "grand-mechant-loup" && !living(game).some((player) => player.infected)),
    excludeTargetIds: actor ? [actor.id] : [],
    wolfPlayerIds: living(game).filter(isWolf).map((player) => player.id),
    alreadyCharmedIds: game.players.filter((player) => player.charmed).map((player) => player.id),
    forbiddenTargetIds: actor?.roleId === "salvateur" && game.lastProtectedId ? [game.lastProtectedId] : [],
    maxTargets: 2,
    comedianRoles: (game.comedianRoles || []).filter((item) => !((game.comedianUsedRoleIds || []).includes(item.roleId))),
    singeHasStarted: Boolean(actor?.singeHasStarted),
    singeSeenIds: actor?.singeSeenIds || [],
    spiritismCardsRemaining: game.spiritismCardsRemaining || 0,
    spiritismPending: Boolean(game.pendingSpiritism),
    availableRoles: (game.hiddenCards || []).map((card, index) => ({ id: card.roleId, name: card.roleName, camp: card.camp, index, summary: role(card.roleId)?.summary || "" })),
    modelId: actor?.modelId || null,
    relatedPlayers: actor && ["deux-soeurs", "trois-freres"].includes(actor.roleId)
      ? living(game).filter((player) => player.roleId === actor.roleId).map((player) => ({ id: player.id, name: player.name }))
      : [],
    hiddenCardsAreWolves: (game.hiddenCards || []).length === 2 && game.hiddenCards.every((card) => card.camp === "loups"),
    isWerewolf: isWolf,
  };
}

function contextlessComedianRole(game, actor, roleId) {
  return actor.roleId === "comedien" && (game.comedianRoles || []).some((item) => item.roleId === roleId) && !(game.comedianUsedRoleIds || []).includes(roleId);
}

export function applyRoleAction(source, result, actorId) {
  const game = clone(source);
  const actor = byId(game, actorId);
  if (!actor || !actor.alive) throw new Error("Le joueur qui agit n'est plus en jeu.");
  const action = result.action;
  if (actor.roleId === "comedien" && result.roleId !== "comedien") {
    if (!contextlessComedianRole(game, actor, result.roleId)) throw new Error("Ce pouvoir du Comédien n’est pas disponible.");
    game.comedianUsedRoleIds = [...(game.comedianUsedRoleIds || []), result.roleId];
    actor.comedianUsedRoleIds = [...game.comedianUsedRoleIds];
    if (game.comedianUsedRoleIds.length >= (game.comedianRoles || []).length) {
      actor.roleId = "simple-villageois";
      actor.roleName = role("simple-villageois").name + (actor.infected ? " (infecté)" : "");
      actor.camp = actor.infected ? "loups" : "village";
      game.history.push({ type: "comedian-finished", day: game.day, text: actor.name + " a utilisé ses trois jetons et devient Simple Villageois." });
    }
  }
  if (result.roleId === "comedien" && action === "choose-temporary-role") {
    if (!contextlessComedianRole(game, actor, result.temporaryRoleId)) throw new Error("Le rôle temporaire choisi n’est pas disponible.");
  } else if (result.roleId === "loup-garou" && action === "wolf-attack") {
    if (!byId(game, result.targetId)?.alive || isWolf(byId(game, result.targetId))) throw new Error("Victime des loups invalide.");
    game.night.wolfVictimId = result.targetId;
    game.night.wolfActorIds = living(game).filter(isWolf).map(player => player.id);
  } else if (result.roleId === "grand-mechant-loup" && action === "extra-attack") {
    const target = byId(game, result.targetId);
    const wolfCompanionEliminated = game.players.some((player) => !player.alive && (player.camp === "loups" || ["chien-loup", "enfant-sauvage", "loup-garou-blanc"].includes(player.roleId)));
    if (!target?.alive || isWolf(target) || wolfCompanionEliminated) throw new Error("L'attaque supplémentaire n'est pas disponible : un membre de la meute ou un rôle lié a déjà été éliminé.");
    game.night.extraWolfVictimId = target.id;
  } else if (result.roleId === "infect-pere-des-loups" && action === "infect") {
    const target = byId(game, game.night.wolfVictimId);
    if (!target?.alive || game.night.saved || target.infected) throw new Error("La victime ne peut pas être infectée.");
    game.night.infectedVictimId = target.id;
    actor.infectionUsed = true;
  } else if (result.roleId === "loup-garou-blanc" && action === "white-wolf-attack") {
    const target = byId(game, result.targetId);
    if (!target?.alive || !isWolf(target) || target.id === actor.id) throw new Error("Le Loup-Garou Blanc doit viser un autre loup.");
    game.night.whiteWolfVictimId = target.id;
  } else if (result.roleId === "sorciere") {
    actor.potions = actor.potions || { save: true, kill: true };
    if (action === "brew") {
      if (result.save) {
        if (!game.night.wolfVictimId || !actor.potions.save) throw new Error("La potion de vie n'est pas disponible.");
        game.night.saved = true;
        actor.potions.save = false;
      }
      if (result.targetId) {
        if (!actor.potions.kill || !byId(game, result.targetId)?.alive || result.targetId === actor.id) throw new Error("La potion de mort n'est pas disponible ou la cible est invalide.");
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
  } else if (result.roleId === "gitane" && action === "use-spiritism") {
    if (actor.roleId !== "gitane" || game.spiritismCardsRemaining <= 0) throw new Error("La Gitane n’a plus de carte Spiritisme disponible.");
    if (game.pendingSpiritism) throw new Error("Terminez la séance de Spiritisme en cours avant d’en utiliser une autre.");
    const spirite = byId(game, result.targetId);
    if (!spirite?.alive) throw new Error("Choisis un Spirite encore en vie.");
    game.spiritismCardsRemaining -= 1;
    game.pendingSpiritism = { spiriteId: spirite.id, answererId: game.firstEliminatedId || null, cardNumber: 5 - game.spiritismCardsRemaining, announcedDay: game.day };
    result.privateMessage = "Une carte Spiritisme a été confiée au Spirite. Utilisez une carte physique de Nouvelle Lune et faites poser sa question à voix haute.";
  } else if (result.roleId === "pyromane" && action === "mark-building") {
    const target = byId(game, result.targetId);
    if (actor.roleId !== "pyromane" || actor.pyromaneUsed || !target?.alive || target.vagabond) throw new Error("Le Pyromane doit choisir une maison encore occupée et n’utilise son pouvoir qu’une fois.");
    actor.pyromaneUsed = true;
    game.night.pyromaneTargetId = target.id;
    game.history.push({ type: "pyromane-fire", day: game.day, text: "Le Pyromane a désigné secrètement une maison pour y mettre le feu." });
  } else if (result.roleId === "puissante-mere-des-loups" && action === "remove-power") {
    const target = byId(game, result.targetId);
    if (game.day > 2 || actor.roleId !== "puissante-mere-des-loups" || !target?.alive || target.camp !== "village") throw new Error("La cible doit être un villageois vivant pendant l’une des deux premières nuits.");
    if (target.roleId !== "simple-villageois") {
      target.roleId = "simple-villageois";
      target.roleName = role("simple-villageois").name;
      target.camp = "village";
      target.canVote = true;
      target.ancientLives = 0;
      target.protected = false;
      target.charmed = false;
      target.modelId = null;
      target.foxPowerLost = false;
      target.infectionUsed = false;
      delete target.potions;
      game.history.push({ type: "wolf-mother-power", day: game.day, text: "La Puissante Mère des Loups a neutralisé secrètement le pouvoir d’un villageois." });
    }
  } else if (result.roleId === "singe-savant" && ["inspect", "stop-investigation"].includes(action)) {
    if (actor.roleId !== "singe-savant" || actor.singeUsed) throw new Error("L’enquête du Singe Savant n’est plus disponible.");
    if (action === "stop-investigation") {
      actor.singeUsed = true;
      game.history.push({ type: "singe-stop", day: game.day, text: "Le Singe Savant met fin à son enquête pour cette partie." });
    } else {
      const target = byId(game, result.targetId);
      if (!target?.alive || target.id === actor.id || (actor.singeSeenIds || []).includes(target.id)) throw new Error("Choisis un joueur vivant dont le rôle n’a pas encore été observé.");
      if (isWolf(target)) {
        actor.singeUsed = true;
        eliminate(game, actor.id, "singe-risque");
        result.privateMessage = "Vous avez découvert un Loup-Garou. Votre enquête s’arrête immédiatement : vous êtes éliminé.";
        game.history.push({ type: "singe-caught-wolf", day: game.day, text: "Le Singe Savant a découvert un Loup-Garou et a été éliminé." });
      } else {
        actor.singeHasStarted = true;
        actor.singeSeenIds = [...(actor.singeSeenIds || []), target.id];
        result.privateMessage = "Vous découvrez le rôle de " + target.name + " : " + target.roleName + ". Vous pouvez continuer ou arrêter votre enquête la prochaine fois que vous serez appelé.";
        const remaining = living(game).some((player) => player.id !== actor.id && !(actor.singeSeenIds || []).includes(player.id));
        if (remaining) game.nightQueue.splice(game.nightIndex + 1, 0, { roleId: "singe-savant", actorIds: [actor.id] });
        else actor.singeUsed = true;
      }
    }
  } else if (result.roleId === "salvateur" && action === "protect") {
    const target = byId(game, result.targetId);
    if (!target?.alive) throw new Error("Cible invalide.");
    target.protected = true;
    game.lastProtectedId = target.id;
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
    if (!byId(game, result.targetId)?.alive || byId(game, result.targetId)?.vagabond) throw new Error("Le Corbeau ne peut pas désigner un Vagabond.");
    game.players.find((player) => player.id === result.targetId).crowVotes = 2;
  } else if (result.roleId === "chasseur" && action === "take-down") {
    eliminate(game, result.targetId, "chasseur");
  } else if (result.roleId === "joueur-de-flute" && action === "charm") {
    (result.targetIds || []).forEach((id) => { const target = byId(game, id); if (target?.alive) target.charmed = true; });
  } else if (result.roleId === "voleur" && action === "exchange-role") {
    if (result.keep) {
      const bothWolves = game.hiddenCards?.length === 2 && game.hiddenCards.every((card) => card.camp === "loups");
      if (bothWolves) throw new Error("Le Voleur doit prendre une carte : les deux cartes du centre sont des Loups-Garous.");
    } else {
      const reserveIndex = Number(result.reserveIndex);
      const reserveCard = game.hiddenCards?.[reserveIndex];
      const nextRole = reserveCard && role(reserveCard.roleId);
      const bothWolves = game.hiddenCards?.length === 2 && game.hiddenCards.every((card) => card.camp === "loups");
      if (!nextRole || (bothWolves && nextRole.camp !== "loups")) throw new Error("Le Voleur doit choisir une carte disponible ; deux cartes Loups imposent d'en prendre une.");
      game.hiddenCards[reserveIndex] = { roleId: actor.roleId, roleName: actor.roleName, camp: actor.camp };
      actor.roleId = nextRole.id; actor.roleName = nextRole.name; actor.camp = nextRole.camp;
      game.history.push({ type: "thief-exchange", day: game.day, text: actor.name + " a échangé sa carte contre une carte du centre." });
    }
  } else if (result.roleId === "juge-begue" && action === "signal-ready") {
    if (game.day !== 1 || actor.roleId !== "juge-begue" || actor.judgeSignalReady) throw new Error("Le signal du Juge Bègue a déjà été enregistré ou n’est pas disponible.");
    actor.judgeSignalReady = true;
    game.history.push({ type: "judge-ready", day: game.day, text: "Le Juge Bègue a mémorisé son signal secret pour la journée." });
  } else if (result.roleId === "chien-loup" && action === "choose-camp") {
    if (!["village", "loups"].includes(result.camp)) throw new Error("Choisis un camp valide.");
    actor.camp = result.camp;
    actor.chosenCamp = true;
    actor.roleName = result.camp === "loups" ? "Chien-Loup (camp des Loups-Garous)" : "Chien-Loup (camp du village)";
    if (result.camp === "loups") {
      const wolfAction = game.nightQueue.find((entry, index) => entry.roleId === "loup-garou" && index > game.nightIndex);
      if (wolfAction) wolfAction.actorIds = living(game).filter(isWolf).map((player) => player.id);
    }
    game.history.push({ type: "dog-wolf-choice", day: game.day, text: "Le Chien-Loup a choisi son camp en secret." });
  } else if (["deux-soeurs", "trois-freres"].includes(result.roleId) && action === "recognize-siblings") {
    const names = living(game).filter((player) => player.roleId === result.roleId).map((player) => player.name);
    result.privateMessage = "Vous reconnaissez les membres de votre groupe : " + names.join(", ") + ".";
  } else if (result.roleId === "enfant-sauvage" && action === "choose-model") {
    const target = byId(game, result.targetId);
    if (!target?.alive || target.id === actor.id || target.camp !== "village") throw new Error("L'Enfant Sauvage doit choisir un autre joueur vivant du village comme modèle.");
    actor.modelId = target.id;
    game.history.push({ type: "wild-child-model", day: game.day, text: "L'Enfant Sauvage a choisi son modèle en secret." });
  } else if (result.roleId === "petite-fille-detection" && ["spotted", "safe"].includes(action)) {
    if (actor.roleId !== "petite-fille" || !game.night.wolfVictimId) throw new Error("La phase d'espionnage n'est pas disponible.");
    game.night.littleGirlId = actor.id;
    game.night.littleGirlCaught = action === "spotted";
    game.history.push({ type: "little-girl-detection", day: game.day, text: action === "spotted" ? "La Petite Fille a été repérée pendant le réveil des loups." : "La Petite Fille n'a pas été repérée." });
  }
  game.night.actions.push({ actorId, result: clone(result) });
  return game;
}

function eliminate(game, playerId, cause) {
  const player = byId(game, playerId);
  if (!player || !player.alive) return [];
  player.alive = false;
  player.deathCause = cause;
  if (game.gardeChampetreId === player.id) {
    game.gardeChampetreId = null;
    game.gardeChampetreAppointedDay = null;
    game.gardeChampetreLastEventDay = null;
    game.history.push({ type: "garde-champetre-vacant", day: game.day, text: "Le Garde Champêtre a été éliminé ; le Capitaine peut nommer un successeur." });
  }
  if (!game.firstEliminatedId) {
    game.firstEliminatedId = player.id;
    if (game.pendingSpiritism && !game.pendingSpiritism.answererId) game.pendingSpiritism.answererId = player.id;
  }
  const deaths = [player];
  for (const child of game.players.filter((candidate) => candidate.alive && candidate.roleId === "enfant-sauvage" && candidate.modelId === player.id)) {
    child.roleId = "loup-garou";
    child.roleName = "Loup-Garou (Enfant Sauvage transformé)";
    child.camp = "loups";
    child.modelId = null;
    game.history.push({ type: "wild-child-transformed", day: game.day, text: child.name + " rejoint les Loups-Garous après la disparition de son modèle." });
  }
  const servant = cause === "village" ? living(game).find((candidate) =>
    candidate.roleId === "servante-devouee" &&
    !candidate.servantePowerUsed &&
    !(game.lovers || []).includes(candidate.id)
  ) : null;
  if (servant) {
    game.pendingReactions = game.pendingReactions || [];
    game.pendingReactions.unshift({ type: "servante-choice", playerId: servant.id, victimId: player.id });
  }
  if (player.roleId === "ange" && cause === "village" && game.day === 1) {
    if (servant) game.pendingAngeWinPlayerId = player.id;
    else {
      game.winner = "ange";
      game.phase = "finished";
    }
  }
  if (player.roleId === "ancien" && cause === "village") {
    game.villagePowersDisabled = true;
    game.history.push({ type: "ancient-eliminated", day: game.day, text: "L’Ancien a été éliminé par le village : les pouvoirs spéciaux du camp villageois sont désormais perdus." });
  }
  if (player.roleId === "bouc-emissaire" && cause === "vote-tie") {
    game.pendingReactions = game.pendingReactions || [];
    game.pendingReactions.push({ type: "scapegoat-choice", playerId: player.id });
  }
  if (game.captainId === player.id) {
    game.captainId = null;
    if (!game.winner && living(game).length) {
      game.pendingReactions = game.pendingReactions || [];
      game.pendingReactions.push({ type: "captain-succession", playerId: player.id });
    }
  }
  if (player.roleId === "chasseur" && !game.villagePowersDisabled && !player.hunterShot) {
    player.hunterShot = true;
    game.pendingReactions = game.pendingReactions || [];
    game.pendingReactions.push({ type: "hunter-shot", playerId: player.id });
  }
  if (game.lovers.includes(player.id)) {
    const loverId = game.lovers.find((id) => id !== player.id);
    const lover = byId(game, loverId);
    if (lover?.alive) deaths.push(...eliminate(game, lover.id, "chagrin"));
  }
  return deaths;
}

export function currentDeathReaction(game) {
  return game.phase === "death-reaction" ? (game.pendingReactions?.[0] || null) : null;
}


export function resolveScapegoatChoice(source, mode, playerIds) {
  const game = clone(source);
  if (game.phase !== "death-reaction") throw new Error("Aucune réaction n'est en attente.");
  const reaction = currentDeathReaction(game);
  if (!reaction || reaction.type !== "scapegoat-choice") throw new Error("Le Bouc Émissaire n'est pas en attente de choix.");
  if (!["allow", "forbid"].includes(mode)) throw new Error("Choix de vote invalide.");
  const eligible = living(game).filter((player) => player.id !== reaction.playerId);
  const selected = [...new Set(playerIds || [])];
  if (!selected.length || selected.some((id) => !eligible.some((player) => player.id === id))) {
    throw new Error("Sélectionne au moins un joueur encore en vie.");
  }
  game.pendingReactions.shift();
  game.scapegoatRestriction = { day: game.day + 1, mode, playerIds: selected };
  const selectedNames = eligible.filter((player) => selected.includes(player.id)).map((player) => player.name);
  game.history.push({
    type: "scapegoat-choice",
    day: game.day,
    text: "Le Bouc Émissaire désigne " + selectedNames.join(", ") + (mode === "allow" ? " comme seuls joueurs autorisés à voter lors de la prochaine journée." : " comme joueurs privés de vote lors de la prochaine journée."),
  });
  if (game.pendingReactions.length) {
    game.phase = "death-reaction";
    return game;
  }
  const nextPhase = game.afterDeathPhase || "day-end";
  delete game.afterDeathPhase;
  return resumePhase(game, nextPhase);
}

export function resolveServanteChoice(source, takeRole) {
  const game = clone(source);
  if (game.phase !== "death-reaction") throw new Error("Aucune décision de la Servante Dévouée n'est en attente.");
  const reaction = currentDeathReaction(game);
  if (!reaction || reaction.type !== "servante-choice") throw new Error("La Servante Dévouée n'est pas appelée.");
  const servant = byId(game, reaction.playerId);
  const victim = byId(game, reaction.victimId);
  if (!servant?.alive || servant.roleId !== "servante-devouee" || !victim || victim.alive) {
    throw new Error("La situation ne permet plus cet échange.");
  }
  game.pendingReactions.shift();
  if (game.pendingAngeWinPlayerId === victim.id) {
    delete game.pendingAngeWinPlayerId;
    if (!takeRole) {
      game.winner = "ange";
      game.phase = "finished";
    }
  }
  if (takeRole) {
    const inherited = {
      roleId: victim.roleId,
      roleName: victim.roleName,
      camp: servant.infected ? "loups" : victim.camp,
    };
    const wasInfected = Boolean(servant.infected);
    servant.roleId = inherited.roleId;
    servant.roleName = inherited.roleName + (wasInfected ? " (infecté)" : "");
    servant.camp = inherited.camp;
    servant.servantePowerUsed = true;
    servant.charmed = false;
    servant.protected = false;
    servant.foxPowerLost = false;
    servant.infectionUsed = false;
    servant.judgeSignalReady = false;
    servant.judgePowerUsed = false;
    servant.canVote = true;
    servant.votes = 0;
    servant.crowVotes = 0;
    servant.revealed = false;
    servant.publiclyKnown = false;
    servant.modelId = null;
    servant.hunterShot = false;
    servant.silenced = false;
    servant.pyromaneUsed = false;
    servant.singeUsed = false;
    servant.singeHasStarted = false;
    servant.singeSeenIds = [];
    servant.puppetUsed = false;
    servant.comedianUsedRoleIds = [];
    servant.roleResetPending = inherited.roleId !== "voleur";
    if (inherited.roleId === "sorciere") servant.potions = { save: true, kill: true };
    else delete servant.potions;
    servant.ancientLives = inherited.roleId === "ancien" ? 1 : 0;
    victim.roleId = "servante-devouee";
    victim.roleName = role("servante-devouee")?.name || "Servante Dévouée";
    victim.camp = "village";
    victim.revealed = true;
    victim.publiclyKnown = true;
    game.history.push({ type: "servante-take", day: game.day, text: "La Servante Dévouée a endossé secrètement le rôle de " + inherited.roleName + ". La carte révélée de la personne éliminée est celle de la Servante Dévouée." });
  } else {
    servant.servantePowerUsed = true;
    game.history.push({ type: "servante-decline", day: game.day, text: "La Servante Dévouée conserve son identité. La carte de la personne éliminée peut être révélée." });
  }
  if (game.winner) return checkVictory(game);
  if (game.pendingReactions.length) return game;
  const nextPhase = game.afterDeathPhase || "day-end";
  delete game.afterDeathPhase;
  return resumePhase(game, nextPhase);
}

export function resolveDeathReaction(source, targetId) {
  const game = clone(source);
  if (game.phase !== "death-reaction") throw new Error("Aucune réaction après une élimination n'est en attente.");
  const reaction = currentDeathReaction(game);
  if (!reaction) throw new Error("Réaction inconnue.");
  if (reaction.type === "captain-succession") return resolveCaptainSuccession(game, targetId);
  if (reaction.type === "colossus-choice") {
    const colossus = byId(game, reaction.playerId);
    const wolf = byId(game, targetId);
    if (!colossus || colossus.alive || !wolf?.alive || !reaction.wolfIds.includes(wolf.id) || !isWolf(wolf)) throw new Error("Le Colosse doit choisir un Loup-Garou encore vivant parmi ses attaquants.");
    game.pendingReactions.shift();
    const deaths = eliminate(game, wolf.id, "colosse");
    game.lastDeaths = [...new Set([...(game.lastDeaths || []), ...deaths.map((player) => player.id)])];
    game.history.push({ type: "colossus-retaliation", day: game.day, text: "Le Colosse entraîne " + wolf.name + " dans sa chute." });
    if (game.pendingReactions.length) return game;
    const nextPhase = game.afterDeathPhase || "day-end";
    delete game.afterDeathPhase;
    return resumePhase(game, nextPhase);
  }
  if (reaction.type !== "hunter-shot") throw new Error("Réaction inconnue.");
  const hunter = byId(game, reaction.playerId);
  const target = byId(game, targetId);
  if (!hunter || hunter.alive || !target?.alive || target.id === hunter.id) throw new Error("Choisis un joueur encore en vie.");
  game.pendingReactions.shift();
  const deaths = eliminate(game, target.id, "chasseur");
  game.lastDeaths = [...new Set([...(game.lastDeaths || []), ...deaths.map((player) => player.id)])];
  game.history.push({
    type: "hunter-shot",
    day: game.day,
    text: hunter.name + " déclenche son dernier tir : " + deaths.map((player) => player.name).join(" et ") + " est éliminé" + (deaths.length > 1 ? "s" : "") + ".",
  });
  if (game.pendingReactions.length) {
    game.phase = "death-reaction";
    return game;
  }
  const nextPhase = game.afterDeathPhase || "day-end";
  delete game.afterDeathPhase;
  return resumePhase(game, nextPhase);
}

function resumePhase(game, nextPhase) {
  if (nextPhase === "day" && game.day === 1 && game.settings?.captainEnabled && !game.captainId) {
    game.phase = "captain-election";
  } else {
    game.phase = nextPhase;
  }
  return checkVictory(game);
}

function continueAfterElimination(game, nextPhase) {
  if (game.winner) return checkVictory(game);
  if (game.pendingReactions?.length) {
    game.afterDeathPhase = nextPhase;
    game.phase = "death-reaction";
    return game;
  }
  return resumePhase(game, nextPhase);
}

export function resolveNight(source) {
  const game = clone(source);
  const deaths = [...(game.pendingNightDeaths || [])];
  game.pendingNightDeaths = [];
  const wolf = byId(game, game.night.wolfVictimId);
  const littleGirl = byId(game, game.night.littleGirlId);
  const actualWolfVictim = game.night.littleGirlCaught && littleGirl?.alive ? littleGirl : wolf;
  const pyromaneTarget = byId(game, game.night.pyromaneTargetId);
  const fireInterceptsWolves = Boolean(pyromaneTarget?.alive && actualWolfVictim?.alive && pyromaneTarget.id === actualWolfVictim.id);
  if (pyromaneTarget?.alive && !pyromaneTarget.vagabond) {
    pyromaneTarget.vagabond = true;
    game.history.push({ type: "pyromane-vagabond", day: game.day, text: pyromaneTarget.name + " perd sa maison et devient Vagabond, sans être éliminé." });
  }
  if (fireInterceptsWolves) {
    const sorted = [...game.players].sort((a, b) => a.seat - b.seat);
    const index = sorted.findIndex((player) => player.id === actualWolfVictim.id);
    const attackers = new Set(game.night.wolfActorIds || []);
    let burnedWolf = null;
    for (let step = 1; step < sorted.length; step += 1) {
      const candidate = sorted[(index + step) % sorted.length];
      if (attackers.has(candidate.id) && candidate.alive && isWolf(candidate)) { burnedWolf = candidate; break; }
    }
    if (burnedWolf) deaths.push(...eliminate(game, burnedWolf.id, "pyromane"));
    game.history.push({ type: "pyromane-interception", day: game.day, text: burnedWolf ? burnedWolf.name + " est éliminé par l’incendie à la place de la victime des loups." : "L’incendie interrompt l’attaque des loups ; aucune victime n’est éliminée." });
  } else if (game.night.littleGirlCaught && littleGirl?.alive) {
    deaths.push(...eliminate(game, littleGirl.id, "petite-fille-reperee"));
  } else if (game.night.infectedVictimId && wolf?.alive && !game.night.saved && !wolf.protected) {
    wolf.infected = true; wolf.camp = "loups"; wolf.roleName = "Loup-Garou infecté";
    game.history.push({ type: "infection", day: game.day, text: "Une victime a rejoint secrètement le camp des Loups-Garous." });
  } else if (wolf && wolf.alive && !game.night.saved && !wolf.protected) {
    if (wolf.roleId === "marionnettiste" && !wolf.puppetUsed) {
      wolf.puppetUsed = true;
      wolf.revealed = true;
      wolf.publiclyKnown = true;
      wolf.silenced = true;
      game.history.push({ type: "puppet-sacrifice", day: game.day, text: wolf.name + " survit grâce à sa marionnette, mais ne peut plus parler." });
    } else if (wolf.roleId === "ancien" && wolf.ancientLives > 0) wolf.ancientLives -= 1;
    else {
      deaths.push(...eliminate(game, wolf.id, "loups"));
      if (wolf.roleId === "colosse") {
        const attackers = (game.night.wolfActorIds || []).filter((id) => byId(game, id)?.alive);
        if (attackers.length) {
          game.pendingReactions = game.pendingReactions || [];
          game.pendingReactions.unshift({ type: "colossus-choice", playerId: wolf.id, wolfIds: attackers });
        }
      }
      if (wolf.roleId === "chevalier-epee-rouillee") {
        const sorted = [...game.players].sort((a, b) => a.seat - b.seat);
        const index = sorted.findIndex(player => player.id === wolf.id);
        const attackers = new Set(game.night.wolfActorIds || []);
        let infectedWolf = null;
        for (let step = 1; step < sorted.length; step += 1) {
          const candidate = sorted[(index - step + sorted.length) % sorted.length];
          if (attackers.has(candidate.id) && candidate.alive && isWolf(candidate)) { infectedWolf = candidate; break; }
        }
        if (infectedWolf) {
          game.rustedWolfId = infectedWolf.id;
          game.history.push({ type: "rust-infection", day: game.day, text: "Un Loup-Garou a été contaminé par l’épée rouillée. La maladie le rattrapera à la prochaine nuit." });
        }
      }
    }
  }
  const extraWolf = byId(game, game.night.extraWolfVictimId);
  if (extraWolf?.alive && !extraWolf.protected) {
    if (extraWolf.roleId === "marionnettiste" && !extraWolf.puppetUsed) {
      extraWolf.puppetUsed = true;
      extraWolf.revealed = true;
      extraWolf.publiclyKnown = true;
      extraWolf.silenced = true;
      game.history.push({ type: "puppet-sacrifice", day: game.day, text: extraWolf.name + " survit grâce à sa marionnette, mais ne peut plus parler." });
    } else if (extraWolf.roleId === "ancien" && extraWolf.ancientLives > 0) {
      extraWolf.ancientLives -= 1;
    } else {
      deaths.push(...eliminate(game, extraWolf.id, "grand-mechant-loup"));
      if (extraWolf.roleId === "colosse") {
        const attackers = (game.night.wolfActorIds || []).filter((id) => byId(game, id)?.alive);
        if (attackers.length) {
          game.pendingReactions = game.pendingReactions || [];
          game.pendingReactions.unshift({ type: "colossus-choice", playerId: extraWolf.id, wolfIds: attackers });
        }
      }
      if (extraWolf.roleId === "chevalier-epee-rouillee") {
        const sorted = [...game.players].sort((a, b) => a.seat - b.seat);
        const index = sorted.findIndex((player) => player.id === extraWolf.id);
        const attackers = new Set(game.night.wolfActorIds || []);
        let infectedWolf = null;
        for (let step = 1; step < sorted.length; step += 1) {
          const candidate = sorted[(index - step + sorted.length) % sorted.length];
          if (attackers.has(candidate.id) && candidate.alive && isWolf(candidate)) { infectedWolf = candidate; break; }
        }
        if (infectedWolf) {
          game.rustedWolfId = infectedWolf.id;
          game.history.push({ type: "rust-infection", day: game.day, text: "L’épée rouillée du Chevalier contamine un Loup-Garou après la seconde attaque." });
        }
      }
    }
  }
  const whiteWolf = byId(game, game.night.whiteWolfVictimId);
  if (whiteWolf?.alive && !whiteWolf.protected) deaths.push(...eliminate(game, whiteWolf.id, "loup-garou-blanc"));
  const poison = byId(game, game.night.poisonVictimId);
  if (poison && poison.alive) deaths.push(...eliminate(game, poison.id, "sorciere"));
  const uniqueDeaths = [...new Map(deaths.map((player) => [player.id, player])).values()];
  game.phase = "day";
  game.nightQueue = [];
  game.nightIndex = 0;
  const bear = living(game).find((player) => player.roleId === "montreur-ours");
  if (bear && !game.villagePowersDisabled) {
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
  return continueAfterElimination(game, "day");
}


function canPlayerVote(game, player) {
  if (player.canVote === false) return false;
  const restriction = game.scapegoatRestriction;
  if (!restriction || restriction.day !== game.day) return true;
  const selected = restriction.playerIds.includes(player.id);
  return restriction.mode === "allow" ? selected : !selected;
}

export function addVote(source, targetId) {
  const game = clone(source);
  if (!["day", "second-vote"].includes(game.phase)) throw new Error("Les votes ne sont possibles que pendant le jour.");
  if (game.scapegoatRestriction?.day === game.day) throw new Error("Pour cette journée, il faut identifier chaque votant.");
  const target = byId(game, targetId);
  if (!target?.alive) throw new Error("Choisissez un joueur encore en vie.");
  target.votes = (target.votes || 0) + 1;
  return game;
}

export function castVote(source, voterId, targetId) {
  const game = clone(source);
  if (!["day", "second-vote"].includes(game.phase)) throw new Error("Les votes ne sont possibles que pendant le jour.");
  const voter = byId(game, voterId);
  const target = byId(game, targetId);
  if (!voter?.alive || !canPlayerVote(game, voter)) throw new Error("Ce joueur n'est pas autorisé à voter aujourd'hui.");
  if (!target?.alive) throw new Error("Choisissez une cible encore en vie.");
  if ((game.voteRecords || []).some(record => record.voterId === voterId)) throw new Error("Ce joueur a déjà voté aujourd'hui.");
  const weight = voterId === game.captainId ? 2 : 1;
  target.votes = (target.votes || 0) + weight;
  game.voteRecords = game.voteRecords || [];
  game.voteRecords.push({ voterId, targetId, weight });
  return game;
}

export function undoVote(source, targetId) {
  const game = clone(source);
  const target = byId(game, targetId);
  if (target) {
    const index = (game.voteRecords || []).map(record => record.targetId).lastIndexOf(targetId);
    const weight = index >= 0 ? (game.voteRecords[index].weight || (game.voteRecords[index].voterId === game.captainId ? 2 : 1)) : 1;
    target.votes = Math.max(0, (target.votes || 0) - weight);
    if (index >= 0) game.voteRecords.splice(index, 1);
  }
  return game;
}

export function clearVotes(source) {
  const game = clone(source);
  game.players.forEach((player) => { player.votes = 0; });
  game.voteRecords = [];
  return game;
}

export function resolveVote(source) {
  const game = clone(source);
  if (!["day", "second-vote"].includes(game.phase)) throw new Error("Aucun vote en cours.");
  const isSecondRound = game.phase === "second-vote";
  const nextAfterElimination = () => {
    if (!isSecondRound && game.judgeSecondVoteRequested) {
      game.judgeSecondVoteRequested = false;
      game.players.forEach((player) => { player.votes = 0; player.crowVotes = 0; });
      game.voteRecords = [];
      game.tiePlayerIds = [];
      game.history.push({ type: "judge-second-vote", day: game.day, text: "Le Juge Bègue déclenche immédiatement un second vote, sans débat supplémentaire." });
      return "second-vote";
    }
    return "day-end";
  };
  const restrictedDay = game.scapegoatRestriction?.day === game.day;
  const candidates = living(game).map((player) => {
    const recordedVotes = restrictedDay
      ? (game.voteRecords || []).filter(record => record.targetId === player.id && canPlayerVote(game, byId(game, record.voterId))).reduce((sum, record) => sum + (record.weight || 1), 0)
      : (player.votes || 0);
    return { player, total: recordedVotes + (player.crowVotes || 0) };
  }).filter((entry) => entry.total > 0);
  if (!candidates.length) {
    game.history.push({ type: "vote-result", day: game.day, text: "Le village n'a désigné personne." });
    game.phase = "day-end";
    return checkVictory(game);
  }
  const max = Math.max(...candidates.map((entry) => entry.total));
  let winners = candidates.filter((entry) => entry.total === max);
  if (winners.length > 1 && game.captainId) {
    const captainVote = (game.voteRecords || []).find((record) => record.voterId === game.captainId);
    const captainChoice = captainVote && winners.find((entry) => entry.player.id === captainVote.targetId);
    if (captainChoice) {
      winners = [captainChoice];
      game.history.push({ type: "captain-tiebreak", day: game.day, text: "Le vote du Capitaine départage l'égalité." });
    }
  }
  if (winners.length > 1) {
    const scapegoat = living(game).find((player) => player.roleId === "bouc-emissaire");
    if (scapegoat) {
      game.history.push({ type: "vote-tie", day: game.day, text: "Égalité ! Le Bouc Émissaire est éliminé à la place des joueurs ex æquo." });
      const deaths = eliminate(game, scapegoat.id, "vote-tie");
      game.lastDeaths = deaths.map((player) => player.id);
      return continueAfterElimination(game, nextAfterElimination());
    }
    game.history.push({ type: "vote-tie", day: game.day, text: "Égalité ! Le village doit départager les joueurs concernés." });
    game.tiePlayerIds = winners.map((entry) => entry.player.id);
    game.phase = "day-end";
    return game;
  }
  const victim = winners[0].player;
  if (victim.roleId === "idiot-village" && !victim.revealed) {
    victim.revealed = true; victim.canVote = false;
    game.history.push({ type: "vote-result", day: game.day, text: victim.name + " révèle son identité et échappe à cette élimination. Il ne votera plus." });
    game.phase = "day-end";
    return checkVictory(game);
  }
  const deaths = eliminate(game, victim.id, "village");
  game.lastDeaths = deaths.map((player) => player.id);
  game.history.push({ type: "vote-result", day: game.day, text: victim.name + " est éliminé par le village." });
  return continueAfterElimination(game, nextAfterElimination());
}

export function requestJudgeSecondVote(source) {
  const game = clone(source);
  if (game.phase !== "day") throw new Error("Le signal ne peut être pris en compte que pendant le premier vote du jour.");
  if (game.judgeSecondVoteRequested) throw new Error("Le second vote a déjà été demandé.");
  const judge = living(game).find((player) => player.roleId === "juge-begue" && player.judgeSignalReady && !player.judgePowerUsed);
  if (!judge) throw new Error("Aucun Juge Bègue vivant et disponible.");
  judge.judgePowerUsed = true;
  game.judgeSecondVoteRequested = true;
  game.history.push({ type: "judge-signal", day: game.day, text: "Le maître du jeu a reçu le signal du Juge Bègue." });
  return game;
}

export function resolveTie(source, chosenId) {
  const game = clone(source);
  if (!game.tiePlayerIds?.includes(chosenId)) throw new Error("Ce joueur ne fait pas partie de l'égalité.");
  const deaths = eliminate(game, chosenId, "village");
  game.lastDeaths = deaths.map((player) => player.id);
  game.tiePlayerIds = [];
  game.history.push({ type: "vote-result", day: game.day, text: byId(game, chosenId).name + " est éliminé après le départage." });
  if (game.judgeSecondVoteRequested) {
    game.judgeSecondVoteRequested = false;
    game.players.forEach((player) => { player.votes = 0; player.crowVotes = 0; });
    game.voteRecords = [];
    game.history.push({ type: "judge-second-vote", day: game.day, text: "Le Juge Bègue déclenche immédiatement un second vote, sans débat supplémentaire." });
    return continueAfterElimination(game, "second-vote");
  }
  return continueAfterElimination(game, "day-end");
}

export function checkVictory(source) {
  const game = clone(source);
  if (game.winner) {
    game.phase = "finished";
    if (!game.history.some(entry => entry.type === "game-over")) {
      game.history.push({ type: "game-over", winner: game.winner, text: game.winner === "ange" ? "L’Ange remporte la partie : le village l’a éliminé dès le premier jour !" : "La partie est terminée." });
    }
    return game;
  }
  const alive = living(game);
  const wolves = alive.filter((player) => player.camp === "loups").length;
  const wolfThreats = alive.filter(isWolf).length;
  const village = alive.filter((player) => player.camp === "village").length;
  const solo = alive.filter((player) => player.camp === "solo");
  const whiteWolf = alive.find((player) => player.roleId === "loup-garou-blanc");
  const sectarian = alive.find((player) => player.roleId === "abominable-sectaire" && player.camp === "solo");
  const sectarianOppositionAlive = sectarian && alive.some((player) => player.sectarianGroup && player.sectarianGroup !== sectarian.sectarianGroup);
  const flute = alive.find((player) => player.roleId === "joueur-de-flute");
  const livingLovers = (game.lovers || []).map((id) => byId(game, id)).filter((player) => player?.alive);
  const crossCampLovers = alive.length === 2 && livingLovers.length === 2 && isWolf(livingLovers[0]) !== isWolf(livingLovers[1]);
  if (crossCampLovers) game.winner = "amoureux";
  else if (sectarian && !sectarianOppositionAlive) game.winner = "abominable-sectaire";
  else if (flute && alive.filter((player) => player.id !== flute.id).every((player) => player.charmed)) game.winner = "joueur-de-flute";
  else if (whiteWolf && alive.length === 1) game.winner = "loup-garou-blanc";
  else if (wolfThreats === 0) game.winner = "village";
  else if (wolves >= village + solo.length) game.winner = "loups";
  if (game.winner) {
    game.phase = "finished";
    game.history.push({ type: "game-over", winner: game.winner, text: game.winner === "ange" ? "L’Ange a obtenu son élimination au premier jour !" : game.winner === "amoureux" ? "Les amoureux de camps opposés remportent seuls la partie !" : game.winner === "abominable-sectaire" ? "L’Abominable Sectaire a éliminé tout le groupe opposé !" : game.winner === "village" ? "Le village a remporté la partie !" : game.winner === "joueur-de-flute" ? "Le Joueur de Flûte a charmé tout le village !" : game.winner === "loup-garou-blanc" ? "Le Loup-Garou Blanc remporte la partie !" : "Les Loups-Garous ont pris le contrôle du village !" });
  }
  return game;
}

export function electCaptain(source, playerId) {
  const game = clone(source);
  if (game.phase !== "captain-election") throw new Error("L'élection du Capitaine n'est pas en cours.");
  if (!byId(game, playerId)?.alive) throw new Error("Le Capitaine doit être choisi parmi les joueurs encore en vie.");
  game.captainId = playerId;
  if (game.gardeChampetreId === playerId) { game.gardeChampetreId = null; game.gardeChampetreAppointedDay = null; game.gardeChampetreLastEventDay = null; }
  game.history.push({ type: "captain-elected", day: game.day, text: byId(game, playerId).name + " est élu Capitaine du village." });
  game.phase = "day";
  return game;
}

export function resolveCaptainSuccession(source, playerId) {
  const game = clone(source);
  if (game.phase !== "death-reaction" || currentDeathReaction(game)?.type !== "captain-succession") {
    throw new Error("Aucune succession du Capitaine n'est en attente.");
  }
  if (!byId(game, playerId)?.alive) throw new Error("Le successeur doit être un joueur encore en vie.");
  game.pendingReactions.shift();
  game.captainId = playerId;
  if (game.gardeChampetreId === playerId) { game.gardeChampetreId = null; game.gardeChampetreAppointedDay = null; }
  game.history.push({ type: "captain-succession", day: game.day, text: byId(game, playerId).name + " reprend le titre de Capitaine." });
  if (game.pendingReactions.length) return game;
  const nextPhase = game.afterDeathPhase || "day-end";
  delete game.afterDeathPhase;
  return resumePhase(game, nextPhase);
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
