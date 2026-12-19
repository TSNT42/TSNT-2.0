/**
 * Rôles inédits de l'édition anniversaire 25 ans.
 * Résumés d'aide de jeu rédigés pour TSNT Games, sans reproduction du livret.
 * Importé dans le catalogue principal ; les pouvoirs restent à valider et à implémenter dans le moteur.
 */
export const ANNIVERSARY_ROLES = [
  {
    id: "colosse",
    name: "Colosse",
    camp: "village",
    edition: "anniversaire-25-ans",
    category: "reaction",
    count: 1,
    night: false,
    difficulty: 2,
    summary: "S'il est éliminé par les loups, le meneur lui permet d'identifier les loups concernés et d'en choisir un à éliminer."
  },
  {
    id: "singe-savant",
    name: "Singe Savant",
    camp: "village",
    edition: "anniversaire-25-ans",
    category: "information",
    count: 1,
    night: true,
    order: 26,
    difficulty: 3,
    summary: "Une nuit de son choix, il peut examiner plusieurs identités successivement ; découvrir un loup met fin à sa recherche."
  },
  {
    id: "marionnettiste",
    name: "Marionnettiste",
    camp: "village",
    edition: "anniversaire-25-ans",
    category: "survival",
    count: 1,
    night: false,
    difficulty: 3,
    summary: "La première attaque nocturne est absorbée par sa marionnette ; il survit mais subit une contrainte de communication. Une nouvelle élimination le fait quitter la partie."
  },
  {
    id: "puissante-mere-des-loups",
    name: "Puissante Mère des Loups",
    camp: "loups",
    edition: "anniversaire-25-ans",
    category: "wolf-power",
    count: 1,
    night: true,
    order: 54,
    difficulty: 3,
    summary: "En plus de participer à l'attaque collective, elle peut neutraliser le pouvoir d'un villageois pendant les premières nuits, sous conditions."
  }
];

export const ANNIVERSARY_EDITION = {
  id: "anniversaire-25-ans",
  label: "Édition anniversaire — 25 ans",
};
