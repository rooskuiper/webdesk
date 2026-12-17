/** Formulier voor het toevoegen van
 * een agendakoppeling aan de kalender
 */

document.addEventListener("DOMContentLoaded", () => {
  window.PlannerApp = window.PlannerApp || {};

  const icsModal = document.getElementById("ics-modal");
  const icsForm = document.getElementById("ics-import-form");
  const submitBtn = document.getElementById("ics-submit-btn");

  if (!icsModal || !icsForm) return;

  // Replace "#import-ics-btn" with the actual ID/selector of your existing button,
  // or give your existing button data-open-modal="ics-modal"
  const existingImportBtn =
    document.querySelector('[data-open-modal="ics-modal"]') ||
    document.getElementById("import-ics-btn");

  const openIcsModal = () => {
    icsModal.classList.remove("hidden");
    icsForm.querySelector('select[name="source"]')?.focus();
  };

  const closeIcsModal = () => {
    icsModal.classList.add("hidden");
  };

  existingImportBtn?.addEventListener("click", openIcsModal);

  icsModal.addEventListener("click", (e) => {
    if (e.target === icsModal || e.target.closest('[data-close-modal="ics-modal"]')) {
      closeIcsModal();
    }
  });

  const getDutchMessage = (field) => {
    if (field.validity.valueMissing) {
      return "Vul dit veld in.";
    }
    if (field.validity.typeMismatch || field.name === "icsUrl") {
      return "Voer een geldige ICS-link in (bijv. https://... of webcal://...).";
    }
    return "Controleer de ingevoerde waarde.";
  };

  const fields = Array.from(icsForm.querySelectorAll("input, select"));

  fields.forEach((field) => {
    field.addEventListener("invalid", () => {
      field.setCustomValidity(field.validity.valid ? "" : getDutchMessage(field));
    });
    field.addEventListener("input", () => field.setCustomValidity(""));
    field.addEventListener("change", () => field.setCustomValidity(""));
  });

  if (!icsForm.dataset.submitBound) {
    icsForm.dataset.submitBound = "true";

    icsForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const urlInput = icsForm.querySelector('input[name="icsUrl"]');
      if (urlInput) {
        urlInput.value = urlInput.value.trim().replace(/^webcal:\/\//i, "https://");
      }

      fields.forEach((field) => field.setCustomValidity(""));

      if (!icsForm.checkValidity()) {
        fields.forEach((field) => {
          if (!field.validity.valid) {
            field.setCustomValidity(getDutchMessage(field));
          }
        });
        icsForm.reportValidity();
        return;
      }

      const data = new FormData(icsForm);
      const source = String(data.get("source") || "").trim();
      const icsUrl = String(data.get("icsUrl") || "").trim();

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Importeren...";
      }

      try {
        const response = await fetch("/api/import-ics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source, ics_url: icsUrl }),
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({}));
          throw new Error(err.error || "Importeren van de ICS-agenda is mislukt.");
        }

        const result = await response.json();

        if (Array.isArray(result.events)) {
          result.events.forEach((ev) => window.PlannerApp.calendar?.addEvent(ev));
        } else {
          window.PlannerApp.calendar?.refetchEvents?.();
        }

        icsForm.reset();
        closeIcsModal();
      } catch (error) {
        alert(error.message || "Er is een fout opgetreden bij het importeren.");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Agenda importeren";
        }
      }
    });
  }
});
