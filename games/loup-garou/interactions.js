/**
 * Moteur des interactions privées de rôle — TSNT Games / Loup-Garou.
 *
 * Ce module décrit les choix présentés au joueur lorsque le maître du jeu
 * lui tend le téléphone. Il ne révèle jamais la table complète.
 * Les effets définitifs seront appliqués par engine.js (à venir).
 */

export const INTERACTION_VERSION = "0.1.0";

const playerChoices = (players, { excludeIds = [], includeDead = false } = {}) =>
  (players ?? []).filter((player) =>
    player && !excludeIds.includes(player.id) &&
    (includeDead || player.alive !== false)
  );

const choice = (id, label, description, extra = {}) => ({
  id, label, description, ...extra,
});

export const ROLE_INTERACTIONS = Object.freeze({
  sorciere: {
    title: "La Sorcière",
    intro: "Les Loups-Garous ont attaqué. Vous pouvez encore agir sur le destin du village.",
    steps: [
      {
        id: "save",
        title: "Potion de vie",
        description: context => context.victimName ? "La victime des loups est " + context.victimName + ". Voulez-vous la sauver ?" : "Aucune victime des loups à sauver cette nuit.",
        options: (context) => [
          choice("save", "SAUVER", context.victimName ? "Utiliser votre potion de vie" : "Aucune victime à sauver", { tone: "good", disabled: !context.canSave }),
          choice("no-save", "NE PAS SAUVER", "Conserver ou ne pas utiliser cette potion."),
        ],
      },
      {
        id: "kill",
        title: "Potion de mort",
        description: "Souhaitez-vous utiliser votre seconde potion pour éliminer un joueur ?",
        options: (context) => [
          choice("kill", "TUER", "Choisir une victime avec la potion de mort", { tone: "danger", disabled: !context.canKill }),
          choice("no-kill", "NE PAS TUER", "Conserver ou ne pas utiliser cette potion."),
        ],
      },
      {
        id: "victim",
        title: "Qui souhaitez-vous éliminer ?",
        description: "Choisissez une personne encore en vie.",
        visibleWhen: (answers) => answers.kill === "kill",
        options: (context) => playerChoices(context.players, {
          excludeIds: context.excludeTargetIds ?? [],
        }).map((player) => choice(player.id, player.name, "Cette personne sera visée par la potion.")),
      },
    ],
    complete: (answers) => Boolean(answers.save && answers.kill) &&
      (answers.kill !== "kill" || Boolean(answers.victim)),
    result: (answers) => ({
      roleId: "sorciere",
      action: "brew",
      save: answers.save === "save",
      targetId: answers.kill === "kill" ? answers.victim : null,
    }),
  },

  voyante: {
    title: "La Voyante",
    intro: "Choisissez une personne dont vous souhaitez découvrir l'identité.",
    steps: [{
      id: "target",
      title: "Qui souhaitez-vous sonder ?",
      description: "Le résultat sera affiché uniquement sur cet écran.",
      options: (context) => playerChoices(context.players, {
        excludeIds: [context.actorId],
      }).map((player) => choice(player.id, player.name, "Découvrir secrètement son rôle.")),
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers, context) => {
      const target = (context.players ?? []).find((player) => player.id === answers.target);
      const roleName = target?.roleName ?? target?.role_name ?? target?.role?.name ?? "Rôle non renseigné";
      return {
        roleId: "voyante", action: "reveal-role", targetId: answers.target,
        privateMessage: target
          ? `Votre vision révèle : ${roleName}.`
          : "Le rôle de cette personne n'est pas disponible dans les données de la partie.",
      };
    },
  },

  cupidon: {
    title: "Cupidon",
    intro: "Désignez les deux personnes qui tomberont amoureuses.",
    steps: [{
      id: "lovers",
      title: "Choisissez les deux amoureux",
      description: "Touchez deux joueurs différents.",
      multiple: true,
      min: 2,
      max: 2,
      options: (context) => playerChoices(context.players).map((player) =>
        choice(player.id, player.name, "Ajouter à la paire d'amoureux.")
      ),
    }],
    complete: (answers) => Array.isArray(answers.lovers) && answers.lovers.length === 2,
    result: (answers) => ({ roleId: "cupidon", action: "link-lovers", targetIds: answers.lovers }),
  },

  renard: {
    title: "Le Renard",
    intro: "Choisissez le joueur placé au centre du groupe que vous souhaitez flairer.",
    steps: [{
      id: "center",
      title: "Quel groupe souhaitez-vous flairer ?",
      description: "Le groupe est formé de ce joueur et de ses deux voisins vivants.",
      options: (context) => playerChoices(context.players).map((player) =>
        choice(player.id, player.name, "Le joueur central du groupe de trois.")
      ),
    }],
    complete: (answers) => Boolean(answers.center),
    result: (answers, context) => {
      const living = (context.players ?? []).filter((player) => player.alive !== false);
      const index = living.findIndex((player) => player.id === answers.center);
      if (index < 0 || living.length < 3) {
        return { roleId: "renard", action: "sniff-group", centerPlayerId: answers.center, privateMessage: "Impossible de déterminer les trois voisins vivants." };
      }
      const group = [
        living[(index - 1 + living.length) % living.length],
        living[index],
        living[(index + 1) % living.length],
      ];
      const isWolf = context.isWerewolf ?? ((player) =>
        player.camp === "loups" || player.roleId === "loup-garou" || player.role?.camp === "loups"
      );
      const containsWerewolf = group.some(isWolf);
      return {
        roleId: "renard", action: "sniff-group", centerPlayerId: answers.center,
        groupPlayerIds: group.map((player) => player.id),
        containsWerewolf,
        privateMessage: containsWerewolf
          ? "Votre flair détecte une présence suspecte dans ce groupe."
          : "Votre flair ne détecte aucun Loup-Garou dans ce groupe.",
      };
    },
  },

  voleur: {
    title: "Le Voleur",
    intro: "Regardez discrètement les deux cartes au centre, puis choisissez votre nouvelle identité.",
    steps: [{
      id: "role",
      title: "Quelle carte choisissez-vous ?",
      description: (context) => context.hiddenCardsAreWolves ? "Les deux cartes sont des Loups-Garous : vous devez en prendre une." : "Vous pouvez prendre une carte ou conserver votre identité.",
      options: (context) => [
        ...(context.hiddenCardsAreWolves ? [] : [choice("keep", "GARDER MA CARTE", "Rester Voleur.")]),
        ...(context.availableRoles ?? []).map((item) => choice(String(item.index), item.name, item.summary || "Échanger votre carte contre celle-ci.")),
      ],
    }],
    complete: (answers) => answers.role !== undefined,
    result: (answers) => ({ roleId: "voleur", action: "exchange-role", reserveIndex: answers.role === "keep" ? null : Number(answers.role), keep: answers.role === "keep" }),
  },
  gitane: {
    title: "La Gitane (sans philtre)",
    intro: "Vous pouvez utiliser une carte Spiritisme de l’extension Nouvelle Lune. Le meneur de jeu doit disposer des cartes physiques.",
    steps: [
      {
        id: "use",
        title: "Souhaitez-vous faire du Spiritisme ?",
        description: (context) => "Cartes encore disponibles : " + context.spiritismCardsRemaining + " sur 5.",
        options: (context) => [
          choice("yes", "UTILISER UNE CARTE", context.spiritismPending ? "Terminez d’abord la séance précédente." : "Choisir un Spirite qui posera la question demain.", { disabled: context.spiritismCardsRemaining <= 0 || context.spiritismPending }),
          choice("no", "PASSER CETTE NUIT", "Conserver vos cartes pour une prochaine nuit."),
        ],
      },
      {
        id: "spirite",
        title: "Qui sera le Spirite ?",
        description: "Cette personne posera publiquement la question de la carte choisie par le meneur.",
        visibleWhen: (answers) => answers.use === "yes",
        options: (context) => playerChoices(context.players).map((player) => choice(player.id, player.name, "Confier la carte Spiritisme à cette personne.")),
      },
    ],
    complete: (answers) => answers.use === "no" || (answers.use === "yes" && Boolean(answers.spirite)),
    result: (answers) => ({ roleId: "gitane", action: answers.use === "yes" ? "use-spiritism" : "pass", targetId: answers.use === "yes" ? answers.spirite : null }),
  },
  pyromane: {
    title: "Le Pyromane",
    intro: "Désignez une maison à incendier. Son occupant deviendra Vagabond ; si les loups ont choisi cette maison, l'un des attaquants sera brûlé à sa place.",
    steps: [{
      id: "target",
      title: "Quelle maison allez-vous incendier ?",
      description: "Le pouvoir est unique. Une maison déjà abandonnée ne peut pas être ciblée.",
      options: (context) => playerChoices(context.players).filter((player) => !player.vagabond).map((player) => choice(player.id, player.name, "Mettre le feu à cette maison.")),
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers) => ({ roleId: "pyromane", action: "mark-building", targetId: answers.target }),
  },
  "singe-savant": {
    title: "Le Singe Savant",
    intro: "Menez votre enquête avec prudence. Si vous découvrez un Loup-Garou, vous êtes immédiatement éliminé.",
    steps: [{
      id: "target",
      title: "Quelle maison souhaitez-vous visiter ?",
      description: (context) => context.singeHasStarted ? "Vous avez déjà observé des villageois. Vous pouvez continuer ou arrêter votre enquête." : "Choisissez un joueur pour découvrir son rôle.",
      options: (context) => [
        ...playerChoices(context.players, { excludeIds: [context.actorId, ...(context.singeSeenIds || [])] }).map((player) => choice(player.id, player.name, "Découvrir secrètement son identité.")),
        ...(context.singeHasStarted ? [choice("stop", "ARRÊTER L’ENQUÊTE", "Conserver les informations obtenues et ne plus prendre de risque.")] : []),
      ],
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers) => ({ roleId: "singe-savant", action: answers.target === "stop" ? "stop-investigation" : "inspect", targetId: answers.target === "stop" ? null : answers.target }),
  },
  "puissante-mere-des-loups": {
    title: "La Puissante Mère des Loups",
    intro: "Pendant les deux premières nuits, choisissez un villageois pour neutraliser secrètement son pouvoir spécial.",
    steps: [{
      id: "target",
      title: "Quel pouvoir souhaitez-vous faire disparaître ?",
      description: "Les amoureux restent amoureux ; seule l'identité spéciale du joueur peut être neutralisée.",
      options: (context) => playerChoices(context.players).filter((player) => player.camp === "village").map((player) => choice(player.id, player.name, player.roleId === "simple-villageois" ? "Aucun pouvoir spécial à neutraliser." : "Le joueur deviendra Simple Villageois.")),
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers) => ({ roleId: "puissante-mere-des-loups", action: "remove-power", targetId: answers.target }),
  },
  comedien: {
    title: "Le Comédien",
    intro: "Choisissez l’un des pouvoirs mis de côté pour cette partie. Vous pourrez utiliser chaque rôle temporaire une seule fois.",
    steps: [{
      id: "temporaryRole", title: "Quel rôle souhaitez-vous incarner cette nuit ?",
      description: "Le jeton choisi sera retiré de votre réserve après utilisation.",
      options: (context) => (context.comedianRoles || []).map((item) => choice(item.roleId, item.roleName, "Utiliser ce pouvoir une fois.")),
    }],
    complete: (answers) => Boolean(answers.temporaryRole),
    result: (answers) => ({ roleId: "comedien", action: "choose-temporary-role", temporaryRoleId: answers.temporaryRole }),
  },
  "juge-begue": {
    title: "Le Juge Bègue",
    intro: "Pendant cette première nuit, indiquez discrètement au maître du jeu le signe que vous utiliserez pour demander un second vote.",
    steps: [{ id: "ready", title: "Avez-vous mémorisé votre signal ?", description: "Pendant un vote du village, faites ce signe discret au maître du jeu. Si vous l’utilisez, un second vote sera lancé immédiatement après la première élimination, sans débat.", options: () => [choice("ready", "J’AI COMPRIS", "Mémoriser le signal secret.")] }],
    complete: (answers) => Boolean(answers.ready),
    result: () => ({ roleId: "juge-begue", action: "signal-ready" }),
  },
  "chien-loup": {
    title: "Le Chien-Loup",
    intro: "Votre premier choix détermine définitivement votre camp pour toute la partie.",
    steps: [{
      id: "camp",
      title: "Quel chemin choisissez-vous ?",
      description: "Ce choix est secret et ne pourra plus être modifié.",
      options: () => [
        choice("village", "RESTER VILLAGEOIS", "Aider le village à démasquer les loups."),
        choice("loups", "REJOINDRE LES LOUPS", "Participer aux attaques nocturnes du groupe.", { tone: "danger" }),
      ],
    }],
    complete: (answers) => Boolean(answers.camp),
    result: (answers) => ({ roleId: "chien-loup", action: "choose-camp", camp: answers.camp }),
  },
  "deux-soeurs": {
    title: "Les Deux Sœurs",
    intro: "Les deux joueuses se reconnaissent au début de la partie.",
    steps: [{
      id: "confirm",
      title: "Voici les personnes de votre groupe",
      description: (context) => (context.relatedPlayers || []).map(player => player.name).join(" · "),
      options: () => [choice("seen", "NOUS NOUS RECONNAISSONS", "Confirmer que le groupe a pris connaissance des identités.")],
    }],
    complete: (answers) => Boolean(answers.confirm),
    result: () => ({ roleId: "deux-soeurs", action: "recognize-siblings" }),
  },
  "trois-freres": {
    title: "Les Trois Frères",
    intro: "Les trois joueurs se reconnaissent au début de la partie.",
    steps: [{
      id: "confirm",
      title: "Voici les personnes de votre groupe",
      description: (context) => (context.relatedPlayers || []).map(player => player.name).join(" · "),
      options: () => [choice("seen", "NOUS NOUS RECONNAISSONS", "Confirmer que le groupe a pris connaissance des identités.")],
    }],
    complete: (answers) => Boolean(answers.confirm),
    result: () => ({ roleId: "trois-freres", action: "recognize-siblings" }),
  },
  "petite-fille-detection": {
    title: "La Petite Fille",
    intro: "Les Loups-Garous viennent de se concerter. Le maître du jeu indique si la Petite Fille a été repérée.",
    steps: [{
      id: "detection",
      title: "A-t-elle été repérée ?",
      description: "Si les loups l'ont surprise, elle est éliminée à la place de la victime choisie.",
      options: () => [
        choice("safe", "NON, ELLE RESTE CACHÉE", "La victime choisie par les loups reste la cible."),
        choice("spotted", "OUI, ELLE A ÉTÉ REPÉRÉE", "La Petite Fille est éliminée à la place de la victime.", { tone: "danger" }),
      ],
    }],
    complete: (answers) => Boolean(answers.detection),
    result: (answers) => ({ roleId: "petite-fille-detection", action: answers.detection }),
  },
  "enfant-sauvage": {
    title: "L'Enfant Sauvage",
    intro: "Choisissez secrètement un joueur qui sera votre modèle pour toute la partie.",
    steps: [{
      id: "model",
      title: "Qui sera votre modèle ?",
      description: "Si cette personne est éliminée, vous rejoindrez le camp des Loups-Garous.",
      options: (context) => playerChoices(context.players, { excludeIds: [context.actorId] }).map((player) => choice(player.id, player.name, "Choisir cette personne comme modèle.")),
    }],
    complete: (answers) => Boolean(answers.model),
    result: (answers) => ({ roleId: "enfant-sauvage", action: "choose-model", targetId: answers.model }),
  },

  "chasseur": {
    title: "Le Chasseur",
    intro: "Votre dernier pouvoir vous permet d'entraîner une personne avec vous.",
    steps: [{
      id: "target",
      title: "Qui emportez-vous ?",
      description: "Choisissez une personne encore en vie.",
      options: (context) => playerChoices(context.players, {
        excludeIds: [context.actorId],
      }).map((player) => choice(player.id, player.name, "Cette personne sera également éliminée.")),
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers) => ({ roleId: "chasseur", action: "take-down", targetId: answers.target }),
  },

  "joueur-de-flute": {
    title: "Le Joueur de Flûte",
    intro: "Choisissez les personnes que vous souhaitez charmer.",
    steps: [{
      id: "targets",
      title: "Qui souhaitez-vous charmer ?",
      description: "Sélectionnez jusqu'au nombre de cibles autorisé pour cette nuit.",
      multiple: true,
      min: 0,
      maxFromContext: "maxTargets",
      options: (context) => playerChoices(context.players, {
        excludeIds: context.alreadyCharmedIds ?? [],
      }).map((player) => choice(player.id, player.name, "Ajouter ou retirer cette cible.")),
    }],
    complete: (answers) => Array.isArray(answers.targets),
    result: (answers) => ({ roleId: "joueur-de-flute", action: "charm", targetIds: answers.targets ?? [] }),
  },

  corbeau: {
    title: "Le Corbeau",
    intro: "Désignez la personne sur laquelle vous souhaitez faire peser votre accusation.",
    steps: [{
      id: "target",
      title: "Qui désignez-vous ?",
      description: "Cette personne recevra des voix supplémentaires au prochain vote.",
      options: (context) => playerChoices(context.players).filter((player) => !player.vagabond).map((player) =>
        choice(player.id, player.name, "Ajouter les voix du Corbeau.")
      ),
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers) => ({ roleId: "corbeau", action: "mark-vote", targetId: answers.target }),
  },

  "loup-garou": {
    title: "Les Loups-Garous",
    intro: "Les loups choisissent ensemble leur victime.",
    steps: [{
      id: "victim",
      title: "Qui attaquez-vous ?",
      description: "Le choix est commun au groupe des Loups-Garous.",
      options: (context) => playerChoices(context.players, {
        excludeIds: context.wolfPlayerIds ?? [],
      }).map((player) => choice(player.id, player.name, "Désigner comme victime de la nuit.")),
    }],
    complete: (answers) => Boolean(answers.victim),
    result: (answers) => ({ roleId: "loup-garou", action: "wolf-attack", targetId: answers.victim }),
  },


  "infect-pere-des-loups": {
    title: "L'Infect Père des Loups",
    intro: "La victime de l'attaque peut être transformée en alliée.",
    steps: [{
      id: "infect",
      title: "Utiliser l'infection ?",
      description: context => context.victimName ? "La victime est " + context.victimName + "." : "Aucune victime à infecter.",
      options: context => [
        choice("infect", "INFECTER", "La victime rejoint le camp des loups.", { tone: "danger", disabled: !context.canInfect }),
        choice("pass", "NE PAS INFECTER", "Laisser l'attaque suivre son cours."),
      ],
    }],
    complete: answers => Boolean(answers.infect),
    result: answers => ({ roleId: "infect-pere-des-loups", action: answers.infect === "infect" ? "infect" : "pass" }),
  },

  "grand-mechant-loup": {
    title: "Le Grand Méchant Loup",
    intro: "Vous pouvez effectuer une attaque supplémentaire si votre pouvoir est encore disponible.",
    steps: [{
      id: "target",
      title: "Choisir une seconde victime",
      description: "Cette attaque est indépendante de celle du groupe.",
      options: context => context.canExtraAttack ? [
        ...playerChoices(context.players, { excludeIds: context.wolfPlayerIds ?? [] }).map(player => choice(player.id, player.name, "Cible de l'attaque supplémentaire.")),
        choice("pass", "NE PAS ATTAQUER", "Conserver votre pouvoir cette nuit."),
      ] : [choice("pass", "CONTINUER", "Le pouvoir supplémentaire n’est plus disponible.")],
    }],
    complete: answers => Boolean(answers.target),
    result: answers => ({ roleId: "grand-mechant-loup", action: answers.target === "pass" ? "pass" : "extra-attack", targetId: answers.target === "pass" ? null : answers.target }),
  },

  "loup-garou-blanc": {
    title: "Le Loup-Garou Blanc",
    intro: "Vous poursuivez votre objectif individuel.",
    steps: [{
      id: "target",
      title: "Choisir une cible",
      description: "Choisissez un autre membre du camp des loups.",
      options: context => playerChoices(context.players).filter(player => (context.wolfPlayerIds ?? []).includes(player.id) && player.id !== context.actorId).map(player =>
        choice(player.id, player.name, "Cible de votre action individuelle.")
      ),
    }],
    complete: answers => Boolean(answers.target),
    result: answers => ({ roleId: "loup-garou-blanc", action: "white-wolf-attack", targetId: answers.target }),
  },

  salvateur: {
    title: "Le Salvateur",
    intro: "Choisissez la personne que vous souhaitez protéger cette nuit.",
    steps: [{
      id: "target",
      title: "Qui protégez-vous ?",
      description: "Les restrictions de protection sont appliquées par les règles de la partie.",
      options: (context) => playerChoices(context.players, {
        excludeIds: context.forbiddenTargetIds ?? [],
      }).map((player) => choice(player.id, player.name, "Protéger cette personne cette nuit.")),
    }],
    complete: (answers) => Boolean(answers.target),
    result: (answers) => ({ roleId: "salvateur", action: "protect", targetId: answers.target }),
  },
});

export function getRoleInteraction(roleId) {
  return ROLE_INTERACTIONS[roleId] ?? null;
}

/**
 * Crée une session d'interaction indépendante.
 * onComplete reçoit un choix brut : le moteur de partie doit encore le valider
 * et appliquer ses effets avant de modifier l'état officiel de la partie.
 */
export function createInteractionSession({ roleId, context = {}, onComplete = () => {} }) {
  const definition = getRoleInteraction(roleId);
  if (!definition) throw new Error(`Aucune interaction configurée pour le rôle : ${roleId}`);

  let stepIndex = 0;
  let answers = {};
  let completed = false;

  const getVisibleSteps = () => definition.steps.filter((step) =>
    !step.visibleWhen || step.visibleWhen(answers)
  );

  const getCurrentStep = () => getVisibleSteps()[stepIndex] ?? null;

  const snapshot = () => {
    const step = getCurrentStep();
    if (!step) return { roleId, title: definition.title, intro: definition.intro, done: true };
    const options = step.options(context);
    return {
      roleId,
      title: definition.title,
      intro: definition.intro,
      stepId: step.id,
      stepTitle: step.title,
      description: typeof step.description === "function" ? step.description(context, answers) : step.description,
      multiple: Boolean(step.multiple),
      min: step.min ?? 1,
      max: step.maxFromContext ? Number(context[step.maxFromContext] ?? 2) : (step.max ?? 1),
      selected: answers[step.id] ?? (step.multiple ? [] : null),
      options,
      stepNumber: stepIndex + 1,
      stepCount: getVisibleSteps().length,
      done: false,
    };
  };

  const select = (value) => {
    if (completed) throw new Error("Cette interaction est déjà terminée.");
    const step = getCurrentStep();
    if (!step) throw new Error("Aucune étape active.");
    if (step.multiple) {
      const current = [...(answers[step.id] ?? [])];
      const next = current.includes(value)
        ? current.filter((id) => id !== value)
        : [...current, value];
      const max = step.maxFromContext ? Number(context[step.maxFromContext] ?? 2) : (step.max ?? Infinity);
      if (next.length > max) return snapshot();
      answers[step.id] = next;
    } else {
      const valid = step.options(context).some((option) => option.id === value && !option.disabled);
      if (!valid) throw new Error("Choix invalide.");
      answers[step.id] = value;
    }
    return snapshot();
  };

  const next = () => {
    if (completed) throw new Error("Cette interaction est déjà terminée.");
    const step = getCurrentStep();
    if (!step) return finish();
    const value = answers[step.id];
    const valid = step.multiple
      ? Array.isArray(value) && value.length >= (step.min ?? 0)
      : Boolean(value);
    if (!valid) throw new Error("Effectuez votre choix avant de continuer.");
    stepIndex += 1;
    if (!getCurrentStep()) return finish();
    return snapshot();
  };

  const finish = () => {
    if (!definition.complete(answers)) throw new Error("L'interaction n'est pas complète.");
    completed = true;
    const result = definition.result(answers, context);
    onComplete(result);
    return { ...result, done: true };
  };

  const cancel = () => {
    if (completed) return;
    completed = true;
    return { roleId, cancelled: true };
  };

  return { snapshot, select, next, cancel };
}
