/**
 * Gestion de la disposition circulaire des joueurs.
 *
 * Les joueurs éliminés restent dans la liste pour conserver l'historique
 * des places, mais sont ignorés dans le calcul des voisinages.
 * Aucune donnée de rôle n'est révélée par ce module.
 */

/**
 * @typedef {Object} SeatingPlayer
 * @property {string} id
 * @property {string} name
 * @property {boolean} [alive=true]
 */

/** Retourne les joueurs encore en jeu, dans l'ordre autour de la table. */
export function getLivingPlayers(players = []) {
  return players.filter((player) => player && player.alive !== false);
}

/**
 * Renvoie les deux voisins encore en jeu d'un joueur, en tenant compte
 * du caractère circulaire de la table et en sautant les joueurs éliminés.
 * Renvoie null si le joueur n'est pas en jeu ou s'il reste moins de 3 joueurs.
 */
export function getLivingNeighbors(players = [], playerId) {
  const living = getLivingPlayers(players);
  const index = living.findIndex((player) => player.id === playerId);

  if (index < 0 || living.length < 3) return null;

  return {
    left: living[(index - 1 + living.length) % living.length],
    right: living[(index + 1) % living.length],
  };
}

/**
 * Montreur d'Ours : vérifie si au moins un voisin vivant est un Loup-Garou.
 * isWerewolf est fourni par le moteur de partie afin que ce module reste
 * indépendant du format des cartes et des rôles.
 */
export function checkBearGrowl(players = [], bearId, isWerewolf = () => false) {
  const neighbors = getLivingNeighbors(players, bearId);
  if (!neighbors) {
    return { canCheck: false, growl: false, neighbors: [] };
  }

  const adjacent = [neighbors.left, neighbors.right];
  return {
    canCheck: true,
    growl: adjacent.some((player) => isWerewolf(player)),
    neighbors: adjacent,
  };
}

/**
 * Renard : renvoie le groupe de trois joueurs vivants consécutifs dont
 * le joueur choisi est au centre. Les éliminés ne comptent pas.
 * La liste est circulaire : le dernier et le premier sont voisins.
 */
export function getFoxGroup(players = [], centerPlayerId) {
  const living = getLivingPlayers(players);
  const index = living.findIndex((player) => player.id === centerPlayerId);

  if (index < 0 || living.length < 3) return null;

  return [
    living[(index - 1 + living.length) % living.length],
    living[index],
    living[(index + 1) % living.length],
  ];
}

/** Indique si le groupe sélectionné par le Renard contient un Loup-Garou. */
export function checkFoxGroup(group = [], isWerewolf = () => false) {
  if (!Array.isArray(group) || group.length !== 3) {
    return { canCheck: false, containsWerewolf: false };
  }

  return {
    canCheck: true,
    containsWerewolf: group.some((player) => isWerewolf(player)),
  };
}

/**
 * Déplace un joueur à une nouvelle position dans l'ordre circulaire.
 * Les identifiants doivent être uniques. Les joueurs éliminés gardent
 * également leur place relative dans la disposition.
 */
export function movePlayer(players = [], playerId, targetIndex) {
  const currentIndex = players.findIndex((player) => player.id === playerId);
  if (currentIndex < 0 || !Number.isInteger(targetIndex)) return [...players];

  const next = [...players];
  const [player] = next.splice(currentIndex, 1);
  const safeIndex = Math.max(0, Math.min(targetIndex, next.length));
  next.splice(safeIndex, 0, player);
  return next;
}
