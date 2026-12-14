document.addEventListener("DOMContentLoaded", () => {
  window.PlannerApp = window.PlannerApp || {};

  const noteForm = document.getElementById("note-form");
  const openNoteBtn = document.getElementById("open-note-form-btn");
  const noteBadge = document.getElementById("linked-note-badge");

  const searchInput = document.getElementById("topic-search-input");
  const topicSelect = document.getElementById("topic-select");

  let allOptions = [];
  let allOptgroups = [];

  async function reloadTopics() {
    if (!topicSelect) return;
    try {
      const res = await fetch("/api/notebook");
      if (!res.ok) return;
      const { pages = {} } = await res.json();

      const currentVal = topicSelect.value;
      topicSelect.innerHTML =
        '<option value="" data-collection="" data-subject="" data-url="">-- Geen koppeling --</option>';

      let lastCol = "";
      const seen = new Set();

      Object.values(pages)
        .sort((a, b) => a.page_number - b.page_number)
        .forEach((p) => {
          const col = (p.collection || "").trim() || lastCol;
          if ((p.collection || "").trim()) lastCol = (p.collection || "").trim();
          const sub = (p.subject || "").trim();
          if (!col && !sub) return;

          const key = `${col.toLowerCase()}||${sub.toLowerCase()}`;
          if (seen.has(key)) return;
          seen.add(key);

          let group = Array.from(topicSelect.querySelectorAll("optgroup")).find(
            (g) => g.label === (col || "Zonder collectie")
          );
          if (!group) {
            group = document.createElement("optgroup");
            group.label = col || "Zonder collectie";
            topicSelect.appendChild(group);
          }

          if (sub) {
            const opt = document.createElement("option");
            opt.value = `${col}||${sub}`;
            opt.dataset.collection = col;
            opt.dataset.subject = sub;
            opt.dataset.page = p.page_number;
            opt.dataset.url = `/notitieboek/spread/${Math.ceil(p.page_number / 2)}`;
            opt.textContent = sub;
            group.appendChild(opt);
          }
        });

      allOptions = Array.from(topicSelect.querySelectorAll("option"));
      allOptgroups = Array.from(topicSelect.querySelectorAll("optgroup"));
      topicSelect.value = allOptions.some((o) => o.value === currentVal) ? currentVal : "";
      filterTopics(searchInput?.value || "");
    } catch {
      // Laat huidige lijst staan bij netwerkfout
    }
  }

  window.PlannerApp.reloadNoteTopics = reloadTopics;
  reloadTopics();

  function updateBadgeText(pending) {
    if (!noteBadge) return;
    if (!pending || (!pending.collectionName && !pending.subjectName && !pending.noteUrl)) {
      noteBadge.textContent = "Notitie koppelen";
      return;
    }
    const label =
      pending.collectionName && pending.subjectName
        ? `${pending.collectionName} › ${pending.subjectName}`
        : pending.collectionName || pending.subjectName || pending.noteUrl;
    noteBadge.textContent = label;
  }

  function filterTopics(query = "") {
    const q = query.trim().toLowerCase();

    allOptions.forEach((opt) => {
      if (!opt.value) {
        opt.hidden = Boolean(q);
        return;
      }

      const colText = (opt.dataset.collection || "").toLowerCase();
      const subText = (opt.dataset.subject || "").toLowerCase();
      const matches = !q || subText.includes(q) || colText.includes(q);
      opt.hidden = !matches;
    });

    allOptgroups.forEach((group) => {
      const hasVisibleOption = Array.from(group.querySelectorAll("option")).some((opt) => !opt.hidden);
      group.hidden = !hasVisibleOption;
    });
  }

  window.PlannerApp.setPendingNoteFromEvent = function (props = {}) {
    const collectionName = (props.collection_name || "").trim();
    const subjectName = (props.subject_name || "").trim();
    const noteUrl = (props.note_url || "").trim() || null;

    if (!collectionName && !subjectName && !noteUrl) {
      window.PlannerApp.pendingLinkedNote = null;
      updateBadgeText(null);
      return;
    }

    window.PlannerApp.pendingLinkedNote = {
      collectionName,
      subjectName,
      noteUrl,
    };
    updateBadgeText(window.PlannerApp.pendingLinkedNote);
  };

  window.PlannerApp.resetPendingNote = function () {
    window.PlannerApp.pendingLinkedNote = null;
    updateBadgeText(null);
    noteForm?.reset();
    filterTopics("");
  };

  searchInput?.addEventListener("input", () => {
    filterTopics(searchInput.value);
  });

  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const firstVisible = allOptions.find((opt) => opt.value && !opt.hidden);
      if (firstVisible && topicSelect) {
        topicSelect.value = firstVisible.value;
        noteForm?.requestSubmit();
      }
    }
  });

  openNoteBtn?.addEventListener("click", async () => {
    await reloadTopics();
    if (searchInput) searchInput.value = "";
    filterTopics("");

    const pending = window.PlannerApp.pendingLinkedNote;
    if (topicSelect) {
      if (pending?.collectionName || pending?.subjectName) {
        topicSelect.value = `${pending.collectionName || ""}||${pending.subjectName || ""}`;
      } else if (pending?.noteUrl) {
        const matchByUrl = allOptions.find((opt) => opt.dataset.url === pending.noteUrl);
        topicSelect.value = matchByUrl ? matchByUrl.value : "";
      } else {
        topicSelect.value = "";
      }
    }

    window.openModal?.("note-modal");
    searchInput?.focus();
  });

  noteForm?.addEventListener("submit", (e) => {
    e.preventDefault();

    const selectedOption = topicSelect?.selectedOptions?.[0] || null;
    const collectionName = (selectedOption?.dataset?.collection || "").trim();
    const subjectName = (selectedOption?.dataset?.subject || "").trim();
    const rawUrl = selectedOption?.dataset?.url || null;
    const page = (selectedOption?.dataset?.page || "").trim();
    const noteUrl = rawUrl
      ? (page ? `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}page=${encodeURIComponent(page)}` : rawUrl)
      : null;

    if (!topicSelect?.value) {
      window.PlannerApp.pendingLinkedNote = {
        collectionName: "",
        subjectName: "",
        noteUrl: null,
      };
      updateBadgeText(null);
      window.closeModal?.("note-modal");
      return;
    }

    window.PlannerApp.pendingLinkedNote = {
      collectionName,
      subjectName,
      noteUrl,
    };
    updateBadgeText(window.PlannerApp.pendingLinkedNote);

    window.closeModal?.("note-modal");
  });
});
