document.addEventListener("DOMContentLoaded", () => {
  const calendarEl = document.getElementById("calendar");
  const toggleBtn = document.getElementById("toggle-hours-btn");

  let is24Hours = false;
  let activeYear = null;
  let activeWeek = null;

  // --- ISO Week Helpers ---
  function getIsoWeekInfo(date) {
    const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = utcDate.getUTCDay() || 7; // Monday = 1, Sunday = 7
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

  // --- Tasks & Stickynote State (per year & week) ---
  const MAX_TASKS = 7;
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
    addBtn.style.display = tasks.length >= MAX_TASKS ? "none" : "";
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
    if (tasks.length >= MAX_TASKS) return;
    tasks.push({ text: "", done: false });
    tasksDirty = true;
    renderTasks();
    const lastInput = listEl.querySelector("li:last-child input[type='text']");
    lastInput?.focus();
  });

  notesInput?.addEventListener("input", () => {
    if (!activeYear || !activeWeek) return;
    stickyDirty = true;
    localStorage.setItem(stickyKey(activeYear, activeWeek), notesInput.value);
  });

  // --- Database Sync & Week Switching ---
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
      // Keeps dirty flags true so the next interval retries
    }
  }

  async function loadWeekData(year, week) {
    // Save any pending edits from the previous week before switching
    if (activeYear && activeWeek && (activeYear !== year || activeWeek !== week)) {
      await syncWeekData();
    }

    activeYear = year;
    activeWeek = week;
    tasksDirty = false;
    stickyDirty = false;

    // 1. Load cached values immediately so the UI feels instant
    const cachedTasks = localStorage.getItem(tasksKey(year, week));
    tasks = cachedTasks ? JSON.parse(cachedTasks) : [];
    renderTasks();

    if (notesInput) {
      notesInput.value = localStorage.getItem(stickyKey(year, week)) || "";
    }

    // 2. Fetch authoritative data from the database
    try {
      const res = await fetch(`/api/calendar-week?year=${year}&week=${week}`);
      if (!res.ok) return;
      const data = await res.json();

      // Guard against race conditions if the user already switched weeks or started typing
      if (activeYear !== year || activeWeek !== week) return;

      if (!tasksDirty) {
        tasks = Array.isArray(data.tasks) ? data.tasks.slice(0, MAX_TASKS) : [];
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

  // Periodic background sync every 10 seconds (only sends if something changed)
  setInterval(() => {
    syncWeekData();
  }, 10000);

  // Flush unsaved edits when switching tabs or closing the page
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      syncWeekData({ useKeepalive: true });
    }
  });

  // --- FullCalendar Setup ---
  const calendar = new FullCalendar.Calendar(calendarEl, {
    locale: "nl",
    firstDay: 1,
    initialView: "timeGridWeek",
    headerToolbar: {
      left: "vandaagKnop prev",
      center: "title",
      right: "next verversAgendaKnop voegEventToeKnop koppelAgendaKnop",
    },
    customButtons: {
      vandaagKnop: {
        text: "vandaag",
        click() {
          calendar.today();
        },
      },
      voegEventToeKnop: {
        text: "+",
        click() {
          openModal("event-modal");
        },
      },
      koppelAgendaKnop: {
        text: "⇆",
        click() {
          openModal("ics-modal");
        },
      },
      verversAgendaKnop: {
        text: "↻",
        hint: "Agenda's verversen",
        click() {
          triggerCalendarSync(true);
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
      const midRangeDate = new Date(info.start.getTime() + 2 * 24 * 60 * 60 * 1000);
      updateCalendarHeader(calendarEl, midRangeDate, info.view.title);

      const { year, week } = getIsoWeekInfo(midRangeDate);
      loadWeekData(year, week);
    },

    eventClick(info) {
      const { note_url, location, collection_name, subject_name } = info.event.extendedProps;

      if (note_url) {
        window.location.href = note_url;
        return;
      }

      const details = [
        info.event.title,
        location ? `Locatie: ${location}` : "",
        collection_name ? `Map: ${collection_name} › ${subject_name}` : "",
      ].filter(Boolean).join("\n");

      alert(details);
    },
  });

  calendar.render();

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

  toggleBtn?.addEventListener("click", () => {
    is24Hours = !is24Hours;

    if (is24Hours) {
      calendar.setOption("slotMinTime", "00:00:00");
      calendar.setOption("slotMaxTime", "24:00:00");
      calendarEl.classList.add("hours-24");
      toggleBtn.textContent = "Standaard weergave";
    } else {
      calendar.setOption("slotMinTime", "09:00:00");
      calendar.setOption("slotMaxTime", "20:00:00");
      calendarEl.classList.remove("hours-24");
      toggleBtn.textContent = "24-uurs weergave";
    }
  });

  const fullscreenBtn = document.getElementById("fullscreen-btn");
  fullscreenBtn?.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  });

  fetch("/api/sync-subscriptions", { method: "POST" })
    .then((res) => res.json())
    .then((data) => {
      if (data.updated) {
        window.PlannerApp.calendar?.refetchEvents();
      }
    })
    .catch(() => { }); // Stille foutafhandeling op de achtergrond

});
