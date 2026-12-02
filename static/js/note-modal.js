document.addEventListener("DOMContentLoaded", () => {
  const COLLECTIONS_KEY = "planner_collections_v1";
  window.PlannerApp = window.PlannerApp || {};

  let collections = JSON.parse(localStorage.getItem(COLLECTIONS_KEY) || "[]");

  const noteForm = document.getElementById("note-form");
  const openNoteBtn = document.getElementById("open-note-form-btn");
  const noteBadge = document.getElementById("linked-note-badge");

  const collectionSelect = document.getElementById("collection-select");
  const newCollectionBtn = document.getElementById("new-collection-btn");
  const newCollectionInput = document.getElementById("new-collection-input");

  const subjectSelect = document.getElementById("subject-select");
  const newSubjectBtn = document.getElementById("new-subject-btn");
  const newSubjectInput = document.getElementById("new-subject-input");
  const noteBodyInput = document.getElementById("note-body-input");

  function saveCollections() {
    localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(collections));
  }

  function renderCollectionOptions(selectedId = "") {
    if (!collectionSelect) return;
    collectionSelect.innerHTML = `<option value="">-- Kies collectie --</option>`;

    collections.forEach((col) => {
      const opt = document.createElement("option");
      opt.value = col.id;
      opt.textContent = col.name;
      if (col.id === selectedId) opt.selected = true;
      collectionSelect.appendChild(opt);
    });

    renderSubjectOptions(collectionSelect.value);
  }

  function renderSubjectOptions(collectionId, selectedSubjectId = "") {
    if (!subjectSelect) return;
    subjectSelect.innerHTML = `<option value="">-- Kies onderwerp --</option>`;

    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;

    col.subjects.forEach((sub) => {
      const opt = document.createElement("option");
      opt.value = sub.id;
      opt.textContent = sub.name;
      if (sub.id === selectedSubjectId) opt.selected = true;
      subjectSelect.appendChild(opt);
    });
  }

  // Expose helper so event-modal.js can commit the note to the collection/subject when saved
  window.PlannerApp.commitPendingNote = function (eventMeta) {
    const pending = window.PlannerApp.pendingLinkedNote;
    if (!pending) return;

    const col = collections.find((c) => c.id === pending.collectionId);
    const sub = col?.subjects.find((s) => s.id === pending.subjectId);

    if (sub && pending.noteBody) {
      sub.notes.push({
        eventTitle: eventMeta.title,
        date: eventMeta.date,
        text: pending.noteBody,
        createdAt: new Date().toISOString(),
      });
      saveCollections();
    }
  };

  window.PlannerApp.resetPendingNote = function () {
    window.PlannerApp.pendingLinkedNote = null;
    if (noteBadge) noteBadge.textContent = "Notitie toevoegen";
    noteForm?.reset();
    newCollectionInput?.classList.add("hidden");
    newSubjectInput?.classList.add("hidden");
  };

  collectionSelect?.addEventListener("change", () => {
    renderSubjectOptions(collectionSelect.value);
  });

  newCollectionBtn?.addEventListener("click", () => {
    newCollectionInput?.classList.toggle("hidden");
    if (!newCollectionInput?.classList.contains("hidden")) {
      newCollectionInput.focus();
    }
  });

  newSubjectBtn?.addEventListener("click", () => {
    newSubjectInput?.classList.toggle("hidden");
    if (!newSubjectInput?.classList.contains("hidden")) {
      newSubjectInput.focus();
    }
  });

  openNoteBtn?.addEventListener("click", () => {
    const pending = window.PlannerApp.pendingLinkedNote;
    renderCollectionOptions(pending?.collectionId || "");
    if (pending?.subjectId) {
      renderSubjectOptions(pending.collectionId, pending.subjectId);
    }
    if (noteBodyInput) noteBodyInput.value = pending?.noteBody || "";
    window.openModal?.("note-modal");
  });

  noteForm?.addEventListener("submit", (e) => {
    e.preventDefault();

    // 1. Resolve existing or newly entered collection
    let col;
    const newColName = newCollectionInput?.value.trim();
    if (newColName) {
      col = { id: `col_${Date.now()}`, name: newColName, subjects: [] };
      collections.push(col);
      newCollectionInput.value = "";
      newCollectionInput.classList.add("hidden");
    } else {
      col = collections.find((c) => c.id === collectionSelect?.value);
    }

    if (!col) {
      alert("Kies of maak eerst een collectie.");
      return;
    }

    // 2. Resolve existing or newly entered subject
    let sub;
    const newSubName = newSubjectInput?.value.trim();
    if (newSubName) {
      sub = { id: `sub_${Date.now()}`, name: newSubName, notes: [] };
      col.subjects.push(sub);
      newSubjectInput.value = "";
      newSubjectInput.classList.add("hidden");
    } else {
      sub = col.subjects.find((s) => s.id === subjectSelect?.value);
    }

    if (!sub) {
      alert("Kies of maak eerst een onderwerp.");
      return;
    }

    // 3. Stage linked note for event-modal.js
    const noteBody = noteBodyInput?.value.trim() || "";
    window.PlannerApp.pendingLinkedNote = {
      collectionId: col.id,
      collectionName: col.name,
      subjectId: sub.id,
      subjectName: sub.name,
      noteBody,
      noteUrl: `/notes/${col.id}/${sub.id}`,
    };

    saveCollections();

    if (noteBadge) {
      const preview = noteBody ? `: "${noteBody.slice(0, 24)}${noteBody.length > 24 ? "..." : ""}"` : "";
      noteBadge.textContent = `${col.name} › ${sub.name}${preview}`;
    }

    window.closeModal?.("note-modal");
  });
});
