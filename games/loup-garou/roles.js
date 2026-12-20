import { ANNIVERSARY_ROLES } from "./roles-anniversary.js";

/**
 * Catalogue initial des rôles de TSNT Games — Loup-Garou.
 *
 * Les effets sont des résumés originaux destinés à l'aide de jeu.
 * Ce fichier décrit le catalogue, pas encore l'exécution des pouvoirs :
 * le moteur de règles devra implémenter et tester chaque interaction séparément.
 *
 * Référence de vérification des noms/éditions : livret officiel « Le Pacte »
 * (Asmodee / Zygomatic), pages 4-5, et fiches officielles des extensions.
 */

export const ROLE_CATALOG_VERSION = "0.1.0";

export const ROLE_CAMPS = Object.freeze({
  VILLAGE: "village",
  WOLVES: "loups",
  AMBIGUOUS: "ambiguous",
  SOLO: "solo",
});

export const ROLE_CATALOG = [
  // Jeu de base
  { id: "simple-villageois", name: "Simple Villageois", camp: "village", edition: "base", category: "base", count: 9, night: false, difficulty: 1, summary: "Aucun pouvoir nocturne : participe aux débats et aux votes." },
  { id: "loup-garou", name: "Loup-Garou", camp: "loups", edition: "base", category: "base", count: 4, night: true, order: 50, difficulty: 1, summary: "Se réunit secrètement avec les autres loups pour choisir une victime." },
  { id: "voyante", name: "Voyante", camp: "village", edition: "base", category: "information", count: 1, night: true, order: 20, difficulty: 1, summary: "Consulte secrètement l'identité d'un joueur chaque nuit." },
  { id: "sorciere", name: "Sorcière", camp: "village", edition: "base", category: "protection", count: 1, night: true, order: 60, difficulty: 2, summary: "Dispose d'une potion de guérison et d'une potion d'élimination, chacune utilisable une fois." },
  { id: "chasseur", name: "Chasseur", camp: "village", edition: "base", category: "reaction", count: 1, night: false, difficulty: 1, summary: "Lorsqu'il est éliminé, peut entraîner un autre joueur avec lui." },
  { id: "cupidon", name: "Cupidon", camp: "village", edition: "base", category: "liens", count: 1, night: true, firstNightOnly: true, order: 10, difficulty: 2, summary: "Désigne deux amoureux au début de la partie ; la disparition de l'un entraîne celle de l'autre." },
  { id: "petite-fille", name: "Petite Fille", camp: "village", edition: "base", category: "information", count: 1, night: true, order: 49, difficulty: 3, summary: "Peut observer discrètement le groupe des loups pendant son réveil ; si elle est repérée, elle meurt à la place de la victime choisie." },
  { id: "voleur", name: "Voleur", camp: "ambiguous", edition: "base", category: "identity", count: 1, night: true, firstNightOnly: true, order: 1, difficulty: 2, summary: "Peut choisir une nouvelle identité parmi les cartes proposées en début de partie." },

  // Nouvelle Lune
  { id: "ancien", name: "Ancien", camp: "village", edition: "nouvelle-lune", category: "survival", count: 1, night: false, difficulty: 2, summary: "Résiste à une première attaque des loups ; certaines éliminations peuvent lui faire perdre ce bénéfice." },
  { id: "bouc-emissaire", name: "Bouc Émissaire", camp: "village", edition: "nouvelle-lune", category: "vote", count: 1, night: false, difficulty: 2, summary: "Intervient lorsqu'un vote du village se termine à égalité, suivant les règles de la variante." },
  { id: "idiot-village", name: "Idiot du Village", camp: "village", edition: "nouvelle-lune", category: "vote", count: 1, night: false, difficulty: 2, summary: "Peut survivre à une élimination par vote en révélant son identité, avec une conséquence sur ses votes." },
  { id: "salvateur", name: "Salvateur", camp: "village", edition: "nouvelle-lune", category: "protection", count: 1, night: true, order: 30, difficulty: 2, summary: "Protège un joueur chaque nuit contre l'attaque des loups, avec les restrictions choisies pour la partie." },
  { id: "joueur-de-flute", name: "Joueur de Flûte", camp: "solo", edition: "nouvelle-lune", category: "solo", count: 1, night: true, order: 80, difficulty: 3, summary: "Charme progressivement les autres joueurs et poursuit sa propre condition de victoire." },
  { id: "ange", name: "Ange", camp: "solo", edition: "nouvelle-lune", category: "solo", count: 1, night: false, difficulty: 3, summary: "Cherche à remplir une condition de victoire liée à son élimination en début de partie." },

  // Personnages / Le Pacte
  { id: "villageois-villageois", name: "Villageois-Villageois", camp: "village", edition: "personnages", category: "information", count: 1, night: false, difficulty: 1, summary: "Son identité de villageois est connue publiquement dès la mise en place." },
  { id: "deux-soeurs", name: "Deux Sœurs", camp: "village", edition: "personnages", category: "information", count: 2, night: true, firstNightOnly: true, order: 15, difficulty: 1, summary: "Les deux joueuses se reconnaissent au début de la partie et savent qu'elles peuvent se faire confiance." },
  { id: "trois-freres", name: "Trois Frères", camp: "village", edition: "personnages", category: "information", count: 3, night: true, firstNightOnly: true, order: 16, difficulty: 1, summary: "Les trois joueurs se reconnaissent au début de la partie et savent qu'ils peuvent se faire confiance." },
  { id: "renard", name: "Renard", camp: "village", edition: "personnages", category: "information", count: 1, night: true, order: 25, difficulty: 2, summary: "Enquête sur un petit groupe de voisins pour détecter la présence d'un loup." },
  { id: "montreur-ours", name: "Montreur d’Ours", camp: "village", edition: "personnages", category: "information", count: 1, night: false, difficulty: 2, summary: "Un indice sonore peut signaler la présence d'un loup à proximité." },
  { id: "juge-begue", name: "Juge Bègue", camp: "village", edition: "personnages", category: "vote", count: 1, night: true, firstNightOnly: true, order: 1, difficulty: 2, summary: "Peut demander secrètement un second vote consécutif, sans nouveau débat." },
  { id: "chevalier-epee-rouillee", name: "Chevalier à l’Épée Rouillée", camp: "village", edition: "personnages", category: "reaction", count: 1, night: false, difficulty: 2, summary: "Son élimination par les loups peut avoir une conséquence différée sur l'un d'eux." },
  { id: "chien-loup", name: "Chien-Loup", camp: "ambiguous", edition: "personnages", category: "identity", count: 1, night: true, firstNightOnly: true, order: 12, difficulty: 2, summary: "Choisit définitivement dès la première nuit de rester villageois ou de rejoindre les Loups-Garous." },
  { id: "enfant-sauvage", name: "Enfant Sauvage", camp: "ambiguous", edition: "personnages", category: "identity", count: 1, night: true, firstNightOnly: true, order: 13, difficulty: 3, summary: "Choisit un modèle au début ; son camp peut évoluer si ce modèle disparaît." },
  { id: "comedien", name: "Comédien", camp: "village", edition: "personnages", category: "identity", count: 1, night: true, order: 2, difficulty: 3, summary: "Utilise temporairement l'un des rôles mis à sa disposition pour la partie." },
  { id: "servante-devouee", name: "Servante Dévouée", camp: "village", edition: "personnages", category: "identity", count: 1, night: false, difficulty: 3, summary: "Peut récupérer l'identité d'un joueur éliminé par le village, sous les conditions prévues." },
  { id: "loup-garou-blanc", name: "Loup-Garou Blanc", camp: "solo", edition: "personnages", category: "solo", count: 1, night: true, order: 55, difficulty: 3, summary: "Partage certaines phases des loups mais poursuit une victoire individuelle." },
  { id: "abominable-sectaire", name: "Abominable Sectaire", camp: "solo", edition: "personnages", category: "solo", count: 1, night: false, difficulty: 3, summary: "Cherche à faire gagner son groupe de villageois défini au début." },
  { id: "grand-mechant-loup", name: "Grand Méchant Loup", camp: "loups", edition: "personnages", category: "wolf-power", count: 1, night: true, order: 52, difficulty: 3, summary: "Peut obtenir une attaque supplémentaire tant que les conditions de son pouvoir restent réunies." },
  { id: "infect-pere-des-loups", name: "Infect Père des Loups", camp: "loups", edition: "personnages", category: "wolf-power", count: 1, night: true, order: 53, difficulty: 3, summary: "Peut convertir une victime des loups en allié, selon les limites de son pouvoir." },

  // Le Village
  { id: "corbeau", name: "Corbeau", camp: "village", edition: "le-village", category: "vote", count: 1, night: true, order: 70, difficulty: 2, summary: "Désigne une personne qui reçoit des voix supplémentaires au vote du lendemain." },
  { id: "pyromane", name: "Pyromane", camp: "village", edition: "le-village", category: "special", count: 1, night: true, order: 58, difficulty: 3, summary: "Désigne une maison à incendier une seule fois ; son occupant devient Vagabond, ou un loup est brûlé si la maison abrite la victime nocturne." },

  // Nouvelle Lune — personnages de la compilation Le Pacte
  { id: "gitane", name: "Gitane (sans philtre)", camp: "village", edition: "nouvelle-lune", category: "special", count: 1, night: true, order: 75, difficulty: 3, summary: "Permet une interaction particulière avec les événements et les questions du meneur." },
  { id: "garde-champetre", name: "Garde Champêtre", camp: "village", edition: "nouvelle-lune", category: "office", count: 0, night: false, difficulty: 2, summary: "Fonction publique attribuée par le Capitaine, en supplément de la carte personnage ; utilise les cartes Événement physiques." },
];

ROLE_CATALOG.push(...ANNIVERSARY_ROLES);

export const ROLE_EDITIONS = [
  { id: "base", label: "Jeu de base" },
  { id: "nouvelle-lune", label: "Nouvelle Lune" },
  { id: "personnages", label: "Personnages" },
  { id: "le-village", label: "Le Village" },
  { id: "anniversaire-25-ans", label: "Édition anniversaire — 25 ans" },
];

export function getRoleById(id) {
  return ROLE_CATALOG.find((role) => role.id === id) ?? null;
}

export function getRolesByEdition(edition) {
  return ROLE_CATALOG.filter((role) => role.edition === edition);
}

export function getRolesByCamp(camp) {
  return ROLE_CATALOG.filter((role) => role.camp === camp);
}

export function getNightOrder(roleIds) {
  const selected = new Set(roleIds);
  return ROLE_CATALOG
    .filter((role) => selected.has(role.id) && role.night)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}
