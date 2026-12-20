/**
 * Interface guidée par le narrateur pour les actions secrètes.
 * Le narrateur lit la consigne, observe le geste du joueur et enregistre son choix.
 */

import { createInteractionSession } from "./interactions.js";

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

const ICONS = {
  sorciere: "✦", voyante: "◉", cupidon: "♡", renard: "⌁",
  voleur: "♜", chasseur: "⚔", "joueur-de-flute": "♫",
  corbeau: "♧", "loup-garou": "☾", salvateur: "✧",
};

export function mountRoleInteraction(root, {
  roleId,
  context = {},
  onComplete = () => {},
  onCancel = () => {},
} = {}) {
  if (!root) throw new Error("Élément racine manquant.");
  let session;
  let current;
  let selectedMultiple = [];

  const render = () => {
    const view = current;
    if (!view || view.done) return;
    const icon = ICONS[roleId] ?? "✦";
    const options = view.options.map((option) => {
      const selected = view.multiple
        ? selectedMultiple.includes(option.id)
        : view.selected === option.id;
      const tone = option.tone ? ` choice-${escapeHtml(option.tone)}` : "";
      return `<button class="lg-choice${selected ? " is-selected" : ""}${tone}" type="button" data-choice="${escapeHtml(option.id)}" ${option.disabled ? "disabled" : ""}>
        <span class="lg-choice-label">${escapeHtml(option.label)}</span>
        <span class="lg-choice-description">${escapeHtml(option.description ?? "")}</span>
        <span class="lg-choice-check" aria-hidden="true">${selected ? "✓" : "＋"}</span>
      </button>`;
    }).join("");

    root.innerHTML = `<section class="lg-private-screen" aria-label="Interaction secrète">
      <header class="lg-private-top">
        <span class="lg-night-indicator"><i></i> ACTION DU NARRATEUR</span>
        <span class="lg-step-count">${view.stepNumber} / ${view.stepCount}</span>
      </header>
      <div class="lg-private-content">
        <div class="lg-role-emblem" aria-hidden="true">${icon}</div>
        <p class="lg-private-eyebrow">${escapeHtml(view.title)}</p>
        <p class="lg-private-intro">Lis la consigne au joueur concerné, observe son geste ou sa réponse, puis sélectionne son choix ici.</p>
        <h1>${escapeHtml(view.stepTitle)}</h1>
        <p class="lg-private-description">${escapeHtml(view.description)}</p>
        <div class="lg-choice-list ${view.multiple ? "is-multiple" : ""}">${options}</div>
        <p class="lg-private-hint">${view.multiple ? "Le narrateur sélectionne les joueurs indiqués." : "Le narrateur enregistre le choix du joueur."}</p>
      </div>
      <footer class="lg-private-footer">
        <button class="lg-secondary-button" type="button" data-cancel>Annuler et revenir à la table</button>
        <button class="lg-primary-button" type="button" data-next>Valider <span aria-hidden="true">→</span></button>
      </footer>
    </section>`;

    root.querySelectorAll("[data-choice]").forEach((button) => {
      button.addEventListener("click", () => {
        try {
          const updated = session.select(button.dataset.choice);
          if (view.multiple) selectedMultiple = [...updated.selected];
          current = updated;
          render();
        } catch (error) {
          showError(error.message);
        }
      });
    });
    root.querySelector("[data-next]")?.addEventListener("click", advance);
    root.querySelector("[data-cancel]")?.addEventListener("click", cancel);
  };

  const showError = (message) => {
    const old = root.querySelector(".lg-inline-error");
    if (old) old.remove();
    const error = document.createElement("p");
    error.className = "lg-inline-error";
    error.setAttribute("role", "alert");
    error.textContent = message;
    root.querySelector(".lg-private-content")?.append(error);
  };

  const advance = () => {
    try {
      const result = session.next();
      if (result.done) {
        root.innerHTML = `<section class="lg-private-screen lg-private-finished">
          <div class="lg-finished-seal">✓</div>
          <p class="lg-private-eyebrow">ACTION ENREGISTRÉE</p>
          <h1>Merci.</h1>
          <p class="lg-private-description">${escapeHtml(result.privateMessage ?? "Le choix a bien été enregistré. Le narrateur peut poursuivre la nuit.")}</p>
          <button class="lg-primary-button" type="button" data-return>Continuer la partie →</button>
        </section>`;
        root.querySelector("[data-return]")?.addEventListener("click", () => onComplete(result));
        return;
      }
      current = result;
      selectedMultiple = [...(result.selected ?? [])];
      render();
    } catch (error) {
      showError(error.message);
    }
  };

  const cancel = () => {
    session.cancel();
    root.innerHTML = `<section class="lg-private-screen lg-private-finished">
      <div class="lg-finished-seal is-muted">↩</div>
      <p class="lg-private-eyebrow">ACTION INTERROMPUE</p>
      <h1>Retour au maître du jeu</h1>
      <p class="lg-private-description">Aucun choix n'a été validé.</p>
      <button class="lg-primary-button" type="button" data-return>Revenir à la table →</button>
    </section>`;
    root.querySelector("[data-return]")?.addEventListener("click", onCancel);
  };

  session = createInteractionSession({ roleId, context });
  current = session.snapshot();
  root.classList.add("lg-interaction-root");
  render();

  return {
    close() {
      session.cancel();
      root.classList.remove("lg-interaction-root");
      root.replaceChildren();
    },
  };
}
