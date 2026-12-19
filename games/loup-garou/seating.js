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

export function getLivingPlayers(players = []) {
  return players.filter((player) => player && player.alive !== false);
}

/**
 * Renvoie les deux voisins encore en jeu d'un joueur.
 * La table est circulaire et les joueurs éliminés sont ignorés.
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
 * Montreur d'Ours : vérifie les deux voisins vivants.
 * isWerewolf et isInfected sont fournis par le moteur de partie.
 * Un Montreur d'Ours infecté fait grogner l'ours tant qu'il est en jeu.
 */
export function checkBearGrowl(
  players = [],
  bearId,
  isWerewolf = () => false,
  isInfected = () => false
) {
  const bear = getLivingPlayers(players).find((player) => player.id === bearId);
  const neighbors = getLivingNeighbors(players, bearId);
  if (!bear || !neighbors) {
    return { canCheck: false, growl: false, neighbors: [] };
  }

  const adjacent = [neighbors.left, neighbors.right];
  return {
    canCheck: true,
    growl: isInfected(bear) || adjacent.some((player) => isWerewolf(player)),
    neighbors: adjacent,
  };
}

/**
 * Renard : groupe de trois joueurs vivants consécutifs, le joueur choisi
 * étant au centre. Les joueurs éliminés ne comptent pas.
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

export function checkFoxGroup(group = [], isWerewolf = () => false) {
  if (!Array.isArray(group) || group.length !== 3) {
    return { canCheck: false, containsWerewolf: false };
  }

  return {
    canCheck: true,
    containsWerewolf: group.some((player) => isWerewolf(player)),
  };
}

/** Déplace un joueur dans l'ordre autour de la table sans muter la liste. */
export function movePlayer(players = [], playerId, targetIndex) {
  const currentIndex = players.findIndex((player) => player.id === playerId);
  if (currentIndex < 0 || !Number.isInteger(targetIndex)) return [...players];

  const next = [...players];
  const [player] = next.splice(currentIndex, 1);
  next.splice(Math.max(0, Math.min(targetIndex, next.length)), 0, player);
  return next;
}
