document.addEventListener("DOMContentLoaded", () => {
  window.PlannerApp = window.PlannerApp || {};

  const noteForm = document.getElementById("note-form");
  const openNoteBtn = document.getElementById("open-note-form-btn");
  const noteBadge = document.getElementById("linked-note-badge");

  const searchInput = document.getElementById("topic-search-input");
  const topicSelect = document.getElementById("topic-select");

  const allOptions = topicSelect ? Array.from(topicSelect.querySelectorAll("option")) : [];
  const allOptgroups = topicSelect ? Array.from(topicSelect.querySelectorAll("optgroup")) : [];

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

  openNoteBtn?.addEventListener("click", () => {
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
