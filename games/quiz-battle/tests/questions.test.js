import test from "node:test";
import assert from "node:assert/strict";
import { QUESTION_BANK, CATEGORIES, buildQuestions } from "../questions.js";

test("la banque intégrée contient des questions dans de nombreuses catégories", () => {
  assert.ok(QUESTION_BANK.length >= 45);
  assert.ok(CATEGORIES.length >= 12);
});

test("chaque question de la banque a une réponse valide", () => {
  for (const q of QUESTION_BANK) {
    assert.ok(q.prompt.length > 5, q.prompt);
    assert.ok(q.correctAnswer.length > 0, q.prompt);
    assert.ok(q.options.includes(q.correctAnswer), q.prompt);
  }
});

test("la génération crée les cinq types de manches", () => {
  const questions = buildQuestions([], 30);
  const types = new Set(questions.map(q => q.type));
  for (const type of ["classic", "true_false", "buzzer", "mystery", "final"]) assert.ok(types.has(type));
  for (const q of questions.filter(q => q.type === "true_false")) {
    assert.deepEqual(q.options, ["Vrai", "Faux"]);
    assert.ok(q.options.includes(q.correctAnswer));
  }
});

test("les questions mystère ont trois indices progressifs", () => {
  const questions = buildQuestions([], 30);
  const mystery = questions.find(q => q.type === "mystery");
  assert.equal(mystery.hints.length, 3);
  assert.ok(mystery.hints[0].includes("caractère"));
});

test("les questions personnelles peuvent être ajoutées à la sélection", () => {
  const custom = { category: "Association", difficulty: "facile", prompt: "Quel est le nom du jeu ?", options: ["Quiz Battle", "Cache-cache", "Loup-Garou", "Tarot"], correctAnswer: "Quiz Battle" };
  const questions = buildQuestions(["Association"], 10, [custom]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].correctAnswer, "Quiz Battle");
});
