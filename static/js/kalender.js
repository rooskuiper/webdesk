document.addEventListener("DOMContentLoaded", () => {
  const calendarEl = document.getElementById("calendar");

  let is24Hours = false;
  let activeYear = null;
  let activeWeek = null;

  // --- ISO week helpers ---
  function getIsoWeekInfo(date) {
    const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = utcDate.getUTCDay() || 7; // maandag = 1, zondag = 7
    utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
    const isoYear = utcDate.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const week = Math.ceil((((utcDate - yearStart) / 86400000) + 1) / 7);
    return { year: isoYear, week };
  }

  function updateCalendarHeader(calendarEl, viewStartDate, dateRangeText) {
    const titleEl = calendarEl.querySelector(".fc-toolbar-title");
    if (!titleEl) return;

    const { week } = getIsoWeekInfo(viewStartDate);
    titleEl.textContent = `Week ${week}`;

    let subtitleEl = calendarEl.querySelector(".fc-week-subtitle");
    if (!subtitleEl) {
      subtitleEl = document.createElement("div");
      subtitleEl.className = "fc-week-subtitle";
      titleEl.insertAdjacentElement("afterend", subtitleEl);
    }

    subtitleEl.textContent = dateRangeText;
  }

  // --- To-do & stickynote status (per jaar & week) ---
  const MAX_LINES = 7;
  const listEl = document.getElementById("task-list");
  const addBtn = document.getElementById("add-task-btn");
  const notesInput = document.getElementById("quick-notes-input");

  let tasks = [];
  let tasksDirty = false;
  let stickyDirty = false;

  const tasksKey = (year, week) => `planner_tasks_${year}_${week}`;
  const stickyKey = (year, week) => `planner_sticky_${year}_${week}`;

  function saveTasksLocal() {
    if (!activeYear || !activeWeek) return;
    localStorage.setItem(tasksKey(activeYear, activeWeek), JSON.stringify(tasks));
  }

  function updateAddButtonState() {
    if (!addBtn) return;
    addBtn.style.display = tasks.length >= MAX_LINES ? "none" : "";
  }

  function createTaskRow(task, index) {
    const li = document.createElement("li");
    if (task.done) li.classList.add("done");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(task.done);
    checkbox.addEventListener("change", () => {
      tasks[index].done = checkbox.checked;
      li.classList.toggle("done", checkbox.checked);
      tasksDirty = true;
      saveTasksLocal();
    });

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.value = task.text || "";
    textInput.placeholder = "Nieuwe taak...";
    textInput.addEventListener("input", () => {
      while (textInput.scrollWidth > textInput.clientWidth && textInput.value.length > 0) {
        textInput.value = textInput.value.slice(0, -1);
      }
      tasks[index].text = textInput.value;
      tasksDirty = true;
      saveTasksLocal();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-task-btn";
    deleteBtn.textContent = "×";
    deleteBtn.addEventListener("click", () => {
      tasks.splice(index, 1);
      tasksDirty = true;
      renderTasks();
    });

    li.append(checkbox, textInput, deleteBtn);
    return li;
  }

  function renderTasks() {
    if (!listEl) return;
    saveTasksLocal();
    listEl.innerHTML = "";
    tasks.forEach((task, index) => {
      listEl.appendChild(createTaskRow(task, index));
    });
    updateAddButtonState();
  }

  addBtn?.addEventListener("click", () => {
    if (tasks.length >= MAX_LINES) return;
    tasks.push({ text: "", done: false });
    tasksDirty = true;
    renderTasks();
    const lastInput = listEl.querySelector("li:last-child input[type='text']");
    lastInput?.focus();
  });

  notesInput?.addEventListener("input", () => {
    const lines = notesInput.value.split("\n");
    if (lines.length >= MAX_LINES) {
      notesInput.value = lines.slice(0, MAX_LINES).join("\n");
    }
    while (notesInput.scrollHeight > notesInput.clientHeight && notesInput.value.length > 0) {
      notesInput.value = notesInput.value.slice(0, -1);
    }
    if (!activeYear || !activeWeek) return;
    stickyDirty = true;
    localStorage.setItem(stickyKey(activeYear, activeWeek), notesInput.value);
  });

  // --- Database synchronisatie & weken switchen ---
  async function syncWeekData({ useKeepalive = false } = {}) {
    if (!activeYear || !activeWeek) return;
    if (!tasksDirty && !stickyDirty) return;

    const payload = {
      year: activeYear,
      week: activeWeek,
    };

    const syncingTasks = tasksDirty;
    const syncingSticky = stickyDirty;

    if (syncingTasks) payload.tasks = tasks;
    if (syncingSticky && notesInput) payload.stickynote = notesInput.value;

    try {
      const res = await fetch("/api/calendar-week/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        keepalive: useKeepalive,
      });

      if (res.ok) {
        if (syncingTasks) tasksDirty = false;
        if (syncingSticky) stickyDirty = false;
      }
    } catch (_) {
      // Houd wijzigingsvlaggen actief tot volgende synchronisatiepoging
    }
  }

  async function loadWeekData(year, week) {
    // Wijzigingen van vorige week bewaren voor switchen
    if (activeYear && activeWeek && (activeYear !== year || activeWeek !== week)) {
      await syncWeekData();
    }

    activeYear = year;
    activeWeek = week;
    tasksDirty = false;
    stickyDirty = false;

    // gecachete gegevens laden (snellere interface reactie)
    const cachedTasks = localStorage.getItem(tasksKey(year, week));
    tasks = cachedTasks ? JSON.parse(cachedTasks) : [];
    renderTasks();

    if (notesInput) {
      notesInput.value = localStorage.getItem(stickyKey(year, week)) || "";
    }

    // Haal actuele gegevens op uit de database
    try {
      const res = await fetch(`/api/calendar-week?year=${year}&week=${week}`);
      if (!res.ok) return;
      const data = await res.json();

      // Voorkom conflicten als gebruiker intussen van week is geswitcht/begonnen is met typen
      if (activeYear !== year || activeWeek !== week) return;

      if (!tasksDirty) {
        tasks = Array.isArray(data.tasks) ? data.tasks.slice(0, MAX_LINES) : [];
        renderTasks();
      }

      if (notesInput && !stickyDirty) {
        const serverSticky = data.stickynote || "";
        notesInput.value = serverSticky;
        localStorage.setItem(stickyKey(year, week), serverSticky);
      }
    } catch (_) {
      // Keep localStorage fallback if offline
    }
  }

  // Automatisch synchroniseren (iedere 10 sec.)
  setInterval(() => {
    syncWeekData();
  }, 10000);

  // Niet-opgeslagen wijzigingen opslaan bij wisselen tabblad of sluiten pagina
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      syncWeekData({ useKeepalive: true });
    }
  });

  let isEditMode = false;

  function setEditMode(enabled) {
    isEditMode = Boolean(enabled);
    calendarEl?.classList.toggle("is-editing", isEditMode);

    const fcEditBtn = calendarEl?.querySelector(".fc-bewerkAgendaKnop-button");
    if (fcEditBtn) {
      fcEditBtn.classList.toggle("is-active", isEditMode);
      fcEditBtn.setAttribute("aria-pressed", String(isEditMode));
      fcEditBtn.setAttribute(
        "title",
        isEditMode ? "Bewerken uitschakelen" : "Evenementen bewerken"
      );
    }
  }

  // --- Event pop-up ---
  const eventPopupEl = document.getElementById("event-detail-popup");
  const eventPopupCardEl = eventPopupEl?.querySelector(".event-detail-card");
  const eventPopupBodyEl = document.getElementById("event-popup-body");
  const closeEventPopupBtn = document.getElementById("close-event-popup-btn");

  function openEventPopupFromElement(eventEl, fcEvent) {
    if (!eventPopupEl || !eventPopupCardEl || !eventPopupBodyEl || !eventEl) return;

    const sourceContent =
      eventEl.querySelector(".fc-event-custom-content") ||
      eventEl.querySelector(".fc-event-main");
    if (!sourceContent) return;

    eventPopupCardEl.className = "event-detail-card";
    const source = (fcEvent?.extendedProps?.source || "").toString().toLowerCase();
    if (source) {
      eventPopupCardEl.classList.add(`event-source-${source.replace(/[^a-z0-9_-]/g, "-")}`);
    }
    if (!fcEvent?.end) {
      eventPopupCardEl.classList.add("event-deadline");
    }

    eventPopupBodyEl.innerHTML = "";
    eventPopupBodyEl.appendChild(sourceContent.cloneNode(true));
    eventPopupEl.classList.remove("hidden");
  }

  function closeEventPopup() {
    eventPopupEl?.classList.add("hidden");
  }

  closeEventPopupBtn?.addEventListener("click", closeEventPopup);

  eventPopupEl?.addEventListener("click", (e) => {
    if (e.target === eventPopupEl) {
      closeEventPopup();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && eventPopupEl && !eventPopupEl.classList.contains("hidden")) {
      closeEventPopup();
    }
  });

  // --- FullCalendar setup ---
  const calendar = new FullCalendar.Calendar(calendarEl, {
    locale: "nl",
    firstDay: 1,
    initialView: "timeGridWeek",
    headerToolbar: {
      left: "vandaagKnop weergaveKnop",
      center: "prev title next",
      right: "voegEventToeKnop bewerkAgendaKnop verversAgendaKnop koppelAgendaKnop",
    },
    customButtons: {
      vandaagKnop: {
        text: "vandaag",
        click() {
          calendar.today();
        },
      },
      weergaveKnop: {
        text: "24-uurs weergave",
        click() {
          toggle24Hours();
        },
      },
      voegEventToeKnop: {
        text: "+",
        hint: "Evenement toevoegen",
        click() {
          window.PlannerApp.prepareCreateEventModal?.();
          openModal("event-modal");
        },
      },
      koppelAgendaKnop: {
        text: "⇆",
        hint: "Agenda koppelen",
        click() {
          openModal("ics-modal");
        },
      },
      verversAgendaKnop: {
        text: "↻",
        hint: "Koppelingen synchroniseren",
        click() {
          triggerCalendarSync(true);
        },
      },
      bewerkAgendaKnop: {
        text: "✎",
        hint: "Evenementen bewerken",
        click() {
          setEditMode(!isEditMode);
        },
      },
    },
    slotLabelFormat: {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    },
    slotMinTime: "09:00:00",
    slotMaxTime: "20:00:00",
    allDaySlot: false,
    events: "/api/events",

    datesSet(info) {
      updateHoursToggleButton() // kleine bug-fix voor dubbele toggle button tekst
      const midRangeDate = new Date(info.start.getTime() + 2 * 24 * 60 * 60 * 1000);
      updateCalendarHeader(calendarEl, midRangeDate, info.view.title);

      const { year, week } = getIsoWeekInfo(midRangeDate);
      loadWeekData(year, week);
    },

    eventClassNames(arg) {
      const classes = [];
      const source = (
        arg.event.extendedProps?.source ||
        arg.event._def?.extendedProps?.source ||
        ""
      )
        .toString()
        .toLowerCase();

      if (source) {
        classes.push(`event-source-${source.replace(/[^a-z0-9_-]/g, "-")}`);
      }

      const isDeadline = !arg.event.end;
      if (isDeadline) {
        classes.push("event-deadline");
      }

      return classes;
    },


    eventContent(arg) {
      const { location, note_url, collection_name, subject_name } = arg.event.extendedProps || {};

      const container = document.createElement("div");
      container.className = "fc-event-custom-content";

      const isDeadline = !arg.event.end;
      let displayTime = arg.timeText;

      if (isDeadline && arg.event.start) {
        const hours = String(arg.event.start.getHours()).padStart(2, "0");
        const minutes = String(arg.event.start.getMinutes()).padStart(2, "0");
        displayTime = `${hours}:${minutes}`;
      }

      if (displayTime) {
        const timeEl = document.createElement("div");
        timeEl.className = "fc-event-time-label";
        timeEl.textContent = displayTime;
        container.appendChild(timeEl);
      }



      const titleEl = document.createElement("div");
      titleEl.className = "fc-event-title-label";
      titleEl.textContent = arg.event.title;
      container.appendChild(titleEl);

      if (location) {
        const locationEl = document.createElement("div");
        locationEl.className = "fc-event-location-label";
        locationEl.textContent = location;
        container.appendChild(locationEl);
      }

      const labelParts = [collection_name, subject_name].filter(Boolean);
      if (note_url && labelParts.length > 0) {
        const linkEl = document.createElement("a");
        linkEl.href = note_url;
        linkEl.className = "fc-event-note-link";
        linkEl.textContent = labelParts.join(" › ");
        container.appendChild(linkEl);
      }

      return { domNodes: [container] };
    },

    eventDidMount(info) {
      const source = (info.event.extendedProps?.source || "").toLowerCase();
      if (source) {
        const safeClass = `event-source-${source.replace(/[^a-z0-9_-]/g, "-")}`;
        info.el.classList.add(safeClass);
      }
    },

    eventClick(info) {
      const clickedNoteLink = info.jsEvent.target?.closest?.("a.fc-event-note-link");

      if (isEditMode) {
        info.jsEvent.preventDefault();
        window.PlannerApp.openEditEventModal?.(info.event);
        return;
      }

      if (clickedNoteLink) { // Voorkomt pop-up bij klikken link
        return;
      }

      info.jsEvent.preventDefault();
      openEventPopupFromElement(info.el, info.event);
    },
  });

  calendar.render();
  if (eventPopupEl && calendarEl) {
    calendarEl.appendChild(eventPopupEl);
  }

  window.initPageTutorial?.({
    tutorialKey: "kalender",
    enabled: Boolean(window.SHOW_KALENDER_TUTORIAL),
    steps: [
      {
        selector: ".fc-vandaagKnop-button",
        title: "Vandaag",
        text: "Spring met één klik terug naar de huidige week.",
      },
      {
        selector: ".fc-weergaveKnop-button",
        title: "Toggle weergave",
        text: "Wissel tussen de standaard weergave (09:00–20:00) en een volledige 24-uurs weergave.",
      },
      {
        selector: ".fc-voegEventToeKnop-button",
        title: "Evenement toevoegen",
        text: "Maak een nieuw evenement aan en koppel eventueel een notitie met de \"+\"-knop in het formulier. Voer alleen een begintijd in voor deadlines.",
      },
      {
        selector: ".fc-bewerkAgendaKnop-button",
        title: "Evenement bewerken",
        text: "Zet de bewerkmodus aan of uit. Klik in deze modus op een evenement om het aan te passen of te verwijderen.",
      },
      {
        selector: ".fc-verversAgendaKnop-button",
        title: "Synchroniseren",
        text: "Synchroniseer je gekoppelde agenda's handmatig zodat nieuwe wijzigingen direct worden geïmporteerd.",
      },
      {
        selector: ".fc-koppelAgendaKnop-button",
        title: "Agenda koppelen",
        text: "Koppel je Google Agenda en MyTimetable rooster via een ICS-link door een bron te selecteren in het dropdown menu en de link te plakken",
      },
      {
        getTarget: () => {
          const prev = calendarEl?.querySelector(".fc-prev-button");
          const next = calendarEl?.querySelector(".fc-next-button");
          return prev?.parentElement || prev || next;
        },
        title: "Weken navigeren",
        text: "Gebruik de pijlen om naar de vorige of volgende week te navigeren.",
      },
      {
        selector: ".sticky-tasks",
        title: "To-do lijst",
        text: "Houd weektaken bij. Gebruik de \"+\"-knop om een taak toe te voegen en de \"×\"-knop naast een taak om deze te verwijderen.",
      },
      {
        selector: ".sticky-notes",
        title: "Sticky note",
        text: "Noteer hier korte notities of reminders voor de geselecteerde week.",
      },
    ],
  });

  async function triggerCalendarSync(force = false) {
    const refreshBtn = calendarEl.querySelector(".fc-verversAgendaKnop-button");
    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.classList.add("is-syncing");
    }

    try {
      const res = await fetch("/api/sync-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (force) alert(data.error || "Verversen van de agenda is mislukt.");
        return;
      }

      if (data.updated) {
        calendar.refetchEvents();
      } else if (force && data.message) {
        alert(data.message);
      }
    } catch (_) {
      if (force) alert("Geen verbinding met de server.");
    } finally {
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.classList.remove("is-syncing");
      }
    }
  }

  triggerCalendarSync(false);

  window.PlannerApp = window.PlannerApp || {};
  window.PlannerApp.calendar = calendar;

  window.openModal = window.openModal || function (modalId) {
    document.getElementById(modalId)?.classList.remove("hidden");
  };

  window.closeModal = window.closeModal || function (modalId) {
    document.getElementById(modalId)?.classList.add("hidden");
  };

  document.querySelectorAll(".close-modal").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.closest(".modal")?.classList.add("hidden");
    });
  });

  function updateHoursToggleButton() {
    const fcToggleBtn = calendarEl?.querySelector(".fc-weergaveKnop-button");
    if (!fcToggleBtn) return;

    fcToggleBtn.textContent = is24Hours ? "Standaard weergave" : "24-uurs weergave";
    fcToggleBtn.classList.toggle("is-active", is24Hours);
    fcToggleBtn.setAttribute("aria-pressed", String(is24Hours));
  }

  function toggle24Hours() {
    is24Hours = !is24Hours;

    if (is24Hours) {
      calendar.setOption("slotMinTime", "00:00:00");
      calendar.setOption("slotMaxTime", "24:00:00");
      calendarEl?.classList.add("hours-24");
    } else {
      calendar.setOption("slotMinTime", "09:00:00");
      calendar.setOption("slotMaxTime", "20:00:00");
      calendarEl?.classList.remove("hours-24");
    }

    updateHoursToggleButton();
  }

  const fullscreenBtn = document.getElementById("fullscreen-btn");
  fullscreenBtn?.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  });
});
