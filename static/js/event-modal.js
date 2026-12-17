/**
 * Formulier voor het toevoegen
 * van een evenement aan de kalender
 */

document.addEventListener("DOMContentLoaded", () => {
  window.PlannerApp = window.PlannerApp || {};

  const eventForm = document.getElementById("event-form");
  if (!eventForm) return;

  const modalTitleEl = document.getElementById("event-modal-title");
  const deleteBtn = document.getElementById("delete-event-btn");

  let editingEventId = null;
  let toastTimeoutId = null;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toDateInputValue(d) {
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function toTimeInputValue(d) {
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function setCreateMode() {
    editingEventId = null;
    if (modalTitleEl) modalTitleEl.textContent = "Nieuw evenement";
    deleteBtn?.classList.add("hidden");
    eventForm.reset();
    window.PlannerApp.resetPendingNote?.();
  }

  window.PlannerApp.prepareCreateEventModal = function () {
    setCreateMode();
  };

  window.PlannerApp.openEditEventModal = function (fcEvent) {
    if (!fcEvent) return;

    editingEventId = fcEvent.id;
    if (modalTitleEl) modalTitleEl.textContent = "Evenement bewerken";
    deleteBtn?.classList.remove("hidden");

    const dateInput = eventForm.querySelector('[name="date"]');
    const startInput = eventForm.querySelector('[name="startTime"]');
    const endInput = eventForm.querySelector('[name="endTime"]');
    const titleInput = eventForm.querySelector('[name="title"]');
    const locationInput = eventForm.querySelector('[name="location"]');

    if (dateInput) dateInput.value = toDateInputValue(fcEvent.start);
    if (startInput) startInput.value = toTimeInputValue(fcEvent.start);
    if (endInput) endInput.value = toTimeInputValue(fcEvent.end);
    if (titleInput) titleInput.value = fcEvent.title || "";

    const props = fcEvent.extendedProps || {};
    if (locationInput) locationInput.value = props.location || "";

    window.PlannerApp.setPendingNoteFromEvent?.(props);
    window.openModal?.("event-modal");
  };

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

  deleteBtn?.addEventListener("click", async () => {
    if (!editingEventId) return;
    if (!confirm("Weet je zeker dat je dit evenement wilt verwijderen?")) return;

    try {
      const response = await fetch(`/api/events/${editingEventId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        alert(err.error || "Verwijderen van het evenement is mislukt.");
        return;
      }

      await window.PlannerApp.calendar?.refetchEvents();
    } catch (_) {
      alert("Kon geen verbinding maken met de server.");
      return;
    }

    setCreateMode();
    window.closeModal?.("event-modal");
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
    const startTime = String(data.get("startTime") || "").trim().slice(0, 5);
    const endTime = String(data.get("endTime") || "").trim().slice(0, 5);
    const title = String(data.get("title") || "").trim();
    const location = String(data.get("location") || "").trim();

    if (!date || !startTime || !title) return;

    if (endTime && endTime <= startTime) {
      alert("Eindtijd moet na begintijd liggen.");
      return;
    }

    const pendingNote = window.PlannerApp.pendingLinkedNote || null;

    const eventPayload = {
      title,
      start: `${date}T${startTime}:00`,
      end: endTime ? `${date}T${endTime}:00` : null,
      extendedProps: {
        location,
        note_url: pendingNote?.noteUrl || null,
        collection_name: pendingNote?.collectionName || "",
        subject_name: pendingNote?.subjectName || "",
      },
    };

    const isEditing = Boolean(editingEventId);
    const url = isEditing ? `/api/events/${editingEventId}` : "/api/events";
    const method = isEditing ? "PUT" : "POST";

    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eventPayload),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        alert(err.error || "Opslaan van het evenement is mislukt.");
        return;
      }

      if (!isEditing) {
        showEventToast("Evenement toegevoegd aan de kalender");
      }

      await window.PlannerApp.calendar?.refetchEvents();
    } catch (_) {
      alert("Kon geen verbinding maken met de server.");
      return;
    }

    setCreateMode();
    window.closeModal?.("event-modal");
  });

  function showEventToast(message) {
    let toastEl = document.getElementById("event-toast");
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.id = "event-toast";
      toastEl.className = "toast-bubble";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }

    toastEl.textContent = message;
    toastEl.classList.add("is-visible");

    clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 3000);
  }
});
