document.addEventListener("DOMContentLoaded", () => {
  window.PlannerApp = window.PlannerApp || {};

  const eventForm = document.getElementById("event-form");
  if (!eventForm) return;

  function formatDutchDate(isoDateStr) {
    if (!isoDateStr) return "";
    const [year, month, day] = isoDateStr.split("-").map(Number);
    if (!year || !month || !day) return isoDateStr;
    return new Date(year, month - 1, day).toLocaleDateString("nl-NL", {
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  window.PlannerApp.formatDutchDate = formatDutchDate;

  const getDutchMessage = (field) => {
    if (field.validity.valueMissing) {
      return "Vul dit veld in.";
    }
    if (field.type === "date") {
      return "Kies een geldige datum.";
    }
    if (field.type === "time") {
      return "Kies een geldige tijd.";
    }
    return "Controleer de ingevoerde waarde.";
  };

  const fields = Array.from(eventForm.querySelectorAll("input, select, textarea"));

  fields.forEach((field) => {
    field.addEventListener("invalid", () => {
      field.setCustomValidity(field.validity.valid ? "" : getDutchMessage(field));
    });

    field.addEventListener("input", () => {
      field.setCustomValidity("");
    });

    field.addEventListener("change", () => {
      field.setCustomValidity("");
    });
  });

  eventForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    fields.forEach((field) => field.setCustomValidity(""));

    if (!eventForm.checkValidity()) {
      fields.forEach((field) => {
        if (!field.validity.valid) {
          field.setCustomValidity(getDutchMessage(field));
        }
      });
      eventForm.reportValidity();
      return;
    }

    const data = new FormData(eventForm);
    const date = String(data.get("date") || "").trim();
    const startTime = String(data.get("startTime") || "").trim();
    const endTime = String(data.get("endTime") || "").trim();
    const title = String(data.get("title") || "").trim();
    const location = String(data.get("location") || "").trim();

    if (!date || !startTime || !endTime || !title) return;

    if (endTime <= startTime) {
      alert("Eindtijd moet na begintijd liggen.");
      return;
    }

    const pendingNote = window.PlannerApp.pendingLinkedNote || null;

    // Append note to the selected/created collection -> subject
    window.PlannerApp.commitPendingNote?.({ title, date });

    const newEvent = {
      title,
      start: `${date}T${startTime}:00`,
      end: `${date}T${endTime}:00`,
      extendedProps: {
        location,
        note_url: pendingNote?.noteUrl || null,
        note_text: pendingNote?.noteBody || "",
        collection_name: pendingNote?.collectionName || "",
        subject_name: pendingNote?.subjectName || "",
      },
    };

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newEvent),
      });

      if (!response.ok) {
        alert("Opslaan van het evenement is mislukt.");
        return;
      }

      await window.PlannerApp.calendar?.refetchEvents();
    } catch (_) {
      alert("Kon geen verbinding maken met de server.");
      return;
    }

    eventForm.reset();
    window.PlannerApp.resetPendingNote?.();
    window.closeModal?.("event-modal");
  });
});
