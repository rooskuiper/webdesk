document.addEventListener("DOMContentLoaded", () => {
  const calendarEl = document.getElementById("calendar");
  const toggleBtn = document.getElementById("toggle-hours-btn");

  let is24Hours = false;

  const calendar = new FullCalendar.Calendar(calendarEl, {
    locale: "nl",
    firstDay: 1,
    initialView: "timeGridWeek",
      headerToolbar: {
        left: "vandaagKnop prev",
        center: "title",
        right: "next voegEventToeKnop koppelAgendaKnop",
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
              openModal("feed-modal");
            },
          },
        },
    slotLabelFormat: {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      },
    slotMinTime: "06:00:00",
    slotMaxTime: "22:00:00",
    allDaySlot: false,
    events: "/api/events",

    datesSet(info) {
      const midRangeDate = new Date(info.start.getTime() + 2 * 24 * 60 * 60 * 1000);
      updateCalendarHeader(calendarEl, midRangeDate, info.view.title);
    },

    eventClick(info) {
      const { note_url, location, note_text, collection_name, subject_name } = info.event.extendedProps;
      const details = [
        info.event.title,
        location ? `Locatie: ${location}` : "",
        collection_name ? `Map: ${collection_name} › ${subject_name}` : "",
        note_text ? `Notitie: ${note_text}` : "",
      ].filter(Boolean).join("\n");

      if (note_url && !note_text) {
        window.location.href = note_url;
      } else {
        alert(details);
      }
    },
  });

  calendar.render();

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

  toggleBtn.addEventListener("click", () => {
    is24Hours = !is24Hours;

    if (is24Hours) {
      calendar.setOption("slotMinTime", "00:00:00");
      calendar.setOption("slotMaxTime", "24:00:00");
      calendarEl.classList.add("hours-24");
      toggleBtn.textContent = "Standaard weergave";
    } else {
      calendar.setOption("slotMinTime", "06:00:00");
      calendar.setOption("slotMaxTime", "22:00:00");
      calendarEl.classList.remove("hours-24");
      toggleBtn.textContent = "24-uurs weergave";
    }
  });

  function getIsoWeekNumber(date) {
    const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = utcDate.getUTCDay() || 7; // Monday = 1, Sunday = 7
    utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
    return Math.ceil((((utcDate - yearStart) / 86400000) + 1) / 7);
  }

  function updateCalendarHeader(calendarEl, viewStartDate, dateRangeText) {
    const titleEl = calendarEl.querySelector(".fc-toolbar-title");
    if (!titleEl) return;

    titleEl.textContent = `Week ${getIsoWeekNumber(viewStartDate)}`;

    let subtitleEl = calendarEl.querySelector(".fc-week-subtitle");
    if (!subtitleEl) {
      subtitleEl = document.createElement("div");
      subtitleEl.className = "fc-week-subtitle";
      titleEl.insertAdjacentElement("afterend", subtitleEl);
    }

    subtitleEl.textContent = dateRangeText;
  }

  const btn = document.getElementById('fullscreen-btn');
  const target = document.documentElement; // Or document.getElementById('my-element')

  btn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      target.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  });

  const MAX_TASKS = 7;
  const listEl = document.getElementById("task-list");
  const addBtn = document.getElementById("add-task-btn");

  let tasks = JSON.parse(localStorage.getItem("tasks") || "[]");

  function createTaskRow(task, index) {
    const li = document.createElement("li");
    if (task.done) li.classList.add("done");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(task.done);
    checkbox.addEventListener("change", () => {
      tasks[index].done = checkbox.checked;
      li.classList.toggle("done", checkbox.checked);
      localStorage.setItem("tasks", JSON.stringify(tasks));
    });

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.value = task.text;
    textInput.placeholder = "Nieuwe taak...";
    textInput.addEventListener("input", () => {
      tasks[index].text = textInput.value;
      localStorage.setItem("tasks", JSON.stringify(tasks));
    });

    const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "delete-task-btn";
        deleteBtn.textContent = "×";
        deleteBtn.addEventListener("click", () => {
          tasks.splice(index, 1);
          render();
        });

    li.append(checkbox, textInput, deleteBtn);

    return li;
  }

  function render() {
    localStorage.setItem("tasks", JSON.stringify(tasks));
    listEl.innerHTML = "";
    tasks.forEach((task, index) => {
      listEl.appendChild(createTaskRow(task, index));
    });
    updateAddButtonState();
  }

  function updateAddButtonState() {
    if (!addBtn) return;
    const atLimit = tasks.length >= MAX_TASKS;
    addBtn.style.display = atLimit ? "none" : "";
  }

  addBtn.addEventListener("click", () => {
    if (tasks.length >= MAX_TASKS) return;

    tasks.push({ text: "", done: false });
    render();
    const lastInput = listEl.querySelector("li:last-child input[type='text']");
    lastInput?.focus();
  });

  render();

  const notesInput = document.getElementById("quick-notes-input");
  const NOTES_KEY = "planner_sticky_notes_v1";

  if (notesInput) {
    notesInput.value = localStorage.getItem(NOTES_KEY) || "";
    notesInput.addEventListener("input", () => {
      localStorage.setItem(NOTES_KEY, notesInput.value);
    });
  }
});
