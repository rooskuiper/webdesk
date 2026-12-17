window.initPageTutorial = function ({ tutorialKey, storageKey, enabled, steps }) {
  if (!enabled || !Array.isArray(steps) || steps.length === 0) return;
  const resolvedKey = tutorialKey || storageKey || "";

  let currentIndex = 0;
  let activeTarget = null;

  const backdrop = document.createElement("div");
  backdrop.className = "tutorial-backdrop";

  const popover = document.createElement("div");
  popover.className = "tutorial-popover";
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-live", "polite");

  document.body.append(backdrop, popover);

  // Ruim tutorial op en markeer als gezien (voor aanpassen bitmask)
  function markSeenAndCleanup() {
    if (activeTarget) {
      activeTarget.classList.remove("tutorial-highlight");
      if (activeTarget.dataset.tutorialForcedRelative === "1") {
        activeTarget.style.position = "";
        delete activeTarget.dataset.tutorialForcedRelative;
      }
      activeTarget = null;
    }
    backdrop.remove();
    popover.remove();
    window.removeEventListener("resize", positionPopover);
    window.removeEventListener("scroll", positionPopover, true);
    document.removeEventListener("keydown", handleKeyDown);
    if (resolvedKey) {
      fetch("/api/tutorials/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tutorial: resolvedKey }),
      }).catch(() => {});
    }
  }

   // Bepaalt welk element wordt uitgelicht tijdens stap
  function resolveTarget(step) {
    if (typeof step.getTarget === "function") return step.getTarget();
    return step.selector ? document.querySelector(step.selector) : null;
  }

  function positionPopover() {
    // als geen element, pop-over midden op scherm
    if (!activeTarget) {
      popover.style.top = "50%";
      popover.style.left = "50%";
      popover.style.transform = "translate(-50%, -50%)";
      return;
    }

    popover.style.transform = "";
    const rect = activeTarget.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const gap = 12;

    // Positioneer pop-over binnen scherm (standaard middenonder element)
    let top = rect.bottom + gap;
    if (top + popRect.height > window.innerHeight - 12) {
      top = Math.max(12, rect.top - popRect.height - gap);
    }

    let left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - popRect.width - 12));

    popover.style.top = `${Math.round(top)}px`;
    popover.style.left = `${Math.round(left)}px`;
  }

  function renderStep(index) {
    if (activeTarget) {
      activeTarget.classList.remove("tutorial-highlight");
      activeTarget = null;
    }

    const step = steps[index];
    const target = resolveTarget(step);
    if (target) {
      activeTarget = target;
      if (window.getComputedStyle(activeTarget).position === "static") {
        activeTarget.dataset.tutorialForcedRelative = "1";
        activeTarget.style.position = "relative";
      }
      activeTarget.classList.add("tutorial-highlight");
    }

    const isLast = index === steps.length - 1;

    // Bouw pop-over op in HTML (stap + titel + instructie + knoppen)
    popover.innerHTML = `
      <div class="tutorial-step-counter">Stap ${index + 1} van ${steps.length}</div>
      <h3 class="tutorial-title">${step.title}</h3>
      <p class="tutorial-text">${step.text}</p>
      <div class="tutorial-actions">
        <button type="button" class="tutorial-skip" data-action="skip">Overslaan</button>
        <div class="tutorial-nav-btns">
          ${index > 0 ? `<button type="button" data-action="prev">Vorige</button>` : ""}
          <button type="button" class="tutorial-primary" data-action="next">
            ${isLast ? "Klaar" : "Volgende"}
          </button>
        </div>
      </div>
    `;

    positionPopover();
  }

  // Navigatie met keyboard toetsen
  function handleKeyDown(e) {
    if (e.key === "Escape") {
      markSeenAndCleanup();
    } else if (e.key === "ArrowRight") {
      if (currentIndex < steps.length - 1) {
        currentIndex += 1;
        renderStep(currentIndex);
      } else {
        markSeenAndCleanup();
      }
    } else if (e.key === "ArrowLeft" && currentIndex > 0) {
      currentIndex -= 1;
      renderStep(currentIndex);
    }
  }

  // Navigatie met muis
  popover.addEventListener("click", (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (!action) return;

    if (action === "skip") {
      markSeenAndCleanup();
    } else if (action === "prev" && currentIndex > 0) {
      currentIndex -= 1;
      renderStep(currentIndex);
    } else if (action === "next") {
      if (currentIndex < steps.length - 1) {
        currentIndex += 1;
        renderStep(currentIndex);
      } else {
        markSeenAndCleanup();
      }
    }
  });

  window.addEventListener("resize", positionPopover);
  window.addEventListener("scroll", positionPopover, true);
  document.addEventListener("keydown", handleKeyDown);

  renderStep(currentIndex);
};
