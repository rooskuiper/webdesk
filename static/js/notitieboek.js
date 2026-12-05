document.addEventListener("DOMContentLoaded", () => {
  const STORAGE_KEY = "webdesk_notitieboek_v1";

  const bodyEl = document.body;
  const leftPageNumEl = document.getElementById("left-page-number");
  const rightPageNumEl = document.getElementById("right-page-number");

  const leftHeaderEl = document.getElementById("left-topic-header");
  const rightHeaderEl = document.getElementById("right-topic-header");

  const leftCollectionSelect = document.getElementById("collection-select");
  const leftSubjectSelect = document.getElementById("subject-select");
  const rightCollectionSelect = document.getElementById("right-collection-select");
  const rightSubjectSelect = document.getElementById("right-subject-select");

  const prevBtn = document.getElementById("prev-spread-btn");
  const nextBtn = document.getElementById("next-spread-btn");

  const formatToggleBtn = document.getElementById("format-toggle-btn");
  const formatDropdown = document.getElementById("format-dropdown");
  const formatButtons = Array.from(document.querySelectorAll(".format-dropdown button"));
  const fullscreenBtn = document.getElementById("fullscreen-btn");

  // Quill-editors voor linker- en rechterpagina
  const leftQuill = new Quill("#left-page-editor", { modules: { toolbar: false } });
  const rightQuill = new Quill("#right-page-editor", { modules: { toolbar: false } });

  let activeSide = "left";
  let activeQuill = leftQuill;

  let currentSpread = Math.max(1, parseInt(bodyEl.dataset.spread || "1", 10));
  let notebookData = loadLocalData();
  let isRenderingSpread = false;
  let isPaginating = false;

  const saveTimers = { left: null, right: null };

  leftQuill.root.addEventListener("focus", () => {
    activeSide = "left";
    activeQuill = leftQuill;
    updateActiveFormatButtons();
  });

  rightQuill.root.addEventListener("focus", () => {
    activeSide = "right";
    activeQuill = rightQuill;
    updateActiveFormatButtons();
  });

  function loadLocalData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (parsed && parsed.pages && Object.keys(parsed.pages).length > 0) {
        return parsed;
      }
    } catch {
      // Gebruik standaardstructuur bij ongeldige data
    }

    return {
      pages: {
        1: { page_number: 1, collection: "School", subject: "Geschiedenis", content: "" },
        2: { page_number: 2, collection: "School", subject: "Geschiedenis", content: "" },
        3: { page_number: 3, collection: "School", subject: "Wiskunde", content: "" },
        5: { page_number: 5, collection: "Projecten", subject: "Webdesk", content: "" },
      },
    };
  }

  function persistLocalData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notebookData));
  }

  function getSpreadPages(spread) {
    const rightPage = spread * 2;
    const leftPage = rightPage - 1;
    return { leftPage, rightPage };
  }

  function ensurePageEntry(pageNumber) {
    if (!notebookData.pages[pageNumber]) {
      notebookData.pages[pageNumber] = {
        page_number: pageNumber,
        collection: "",
        subject: "",
        content: "",
      };
    }
    return notebookData.pages[pageNumber];
  }

  function isStartOfSubject(pageNumber) {
    const entry = notebookData.pages[pageNumber];
    if (!entry || !entry.subject) return false;

    const prevEntry = pageNumber > 1 ? notebookData.pages[pageNumber - 1] : null;
    if (!prevEntry) return true;

    const sameCollection = (prevEntry.collection || "") === (entry.collection || "");
    const sameSubject = (prevEntry.subject || "") === (entry.subject || "");

    return !(sameCollection && sameSubject);
  }

  function getSubjectStartPages() {
    const pageNumbers = Object.keys(notebookData.pages)
      .map((n) => parseInt(n, 10))
      .filter((n) => n >= 1)
      .sort((a, b) => a - b);

    return pageNumbers
      .filter((pageNum) => isStartOfSubject(pageNum))
      .map((pageNum) => notebookData.pages[pageNum]);
  }

  function populateDropdownPair(colSelectEl, subSelectEl, activeEntry) {
    if (!colSelectEl || !subSelectEl) return;

    const startEntries = getSubjectStartPages();

    const collectionToPage = new Map();
    startEntries.forEach((entry) => {
      if (entry.collection && !collectionToPage.has(entry.collection)) {
        collectionToPage.set(entry.collection, entry.page_number);
      }
    });

    const activeCollection = activeEntry?.collection || "";
    const activeSubject = activeEntry?.subject || "";

    colSelectEl.innerHTML = `<option value="">Collectie</option>`;
    collectionToPage.forEach((pageNum, colName) => {
      const opt = document.createElement("option");
      opt.value = String(pageNum);
      opt.textContent = colName;
      if (colName === activeCollection) {
        opt.selected = true;
      }
      colSelectEl.appendChild(opt);
    });

    const filteredSubjects = startEntries.filter((entry) => {
      if (!entry.subject) return false;
      if (activeCollection) return entry.collection === activeCollection;
      return true;
    });

    subSelectEl.innerHTML = `<option value="">Onderwerp</option>`;
    filteredSubjects.forEach((entry) => {
      const opt = document.createElement("option");
      opt.value = String(entry.page_number);
      opt.textContent = activeCollection
        ? entry.subject
        : `${entry.subject} (p. ${entry.page_number})`;
      if (entry.subject === activeSubject && entry.page_number === activeEntry?.page_number) {
        opt.selected = true;
      }
      subSelectEl.appendChild(opt);
    });
  }

  function renderPageHeader(pageNumber, entry, headerEl, colSelectEl, subSelectEl) {
    if (!headerEl) return;
    const showHeader = isStartOfSubject(pageNumber);
    headerEl.classList.toggle("hidden", !showHeader);

    if (showHeader) {
      populateDropdownPair(colSelectEl, subSelectEl, entry);
    }
  }

  function setQuillHtml(quill, html) {
    quill.setContents([]);
    if (html) {
      quill.clipboard.dangerouslyPasteHTML(html, "silent");
    }
  }

  function renderSpread(spread, updateUrl = true) {
    isRenderingSpread = true;
    currentSpread = Math.max(1, spread);
    const { leftPage, rightPage } = getSpreadPages(currentSpread);

    if (leftPageNumEl) leftPageNumEl.textContent = leftPage;
    if (rightPageNumEl) rightPageNumEl.textContent = rightPage;

    const leftEntry = ensurePageEntry(leftPage);
    const rightEntry = ensurePageEntry(rightPage);

    setQuillHtml(leftQuill, leftEntry.content || "");
    setQuillHtml(rightQuill, rightEntry.content || "");

    renderPageHeader(leftPage, leftEntry, leftHeaderEl, leftCollectionSelect, leftSubjectSelect);
    renderPageHeader(rightPage, rightEntry, rightHeaderEl, rightCollectionSelect, rightSubjectSelect);

    if (prevBtn) prevBtn.disabled = currentSpread <= 1;

    if (updateUrl) {
      const targetUrl = `/notitieboek/spread/${currentSpread}`;
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({ spread: currentSpread }, "", targetUrl);
      }
    }

    isRenderingSpread = false;
  }

  function goToPage(pageNumber) {
    const num = parseInt(pageNumber, 10);
    if (!num || num < 1) return;
    const targetSpread = Math.ceil(num / 2);
    renderSpread(targetSpread);
  }

  async function sendPageToBackend(entry) {
    try {
      await fetch("/api/notebook/page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });
    } catch {
      // Negeer netwerkfouten tijdens lokaal testen totdat de backend-route staat
    }
  }

  function scheduleSave(side) {
    const { leftPage, rightPage } = getSpreadPages(currentSpread);
    const pageNumber = side === "left" ? leftPage : rightPage;
    const quill = side === "left" ? leftQuill : rightQuill;
    const entry = ensurePageEntry(pageNumber);

    entry.content = quill.getSemanticHTML();
    persistLocalData();

    clearTimeout(saveTimers[side]);
    saveTimers[side] = setTimeout(() => {
      sendPageToBackend(entry);
    }, 500);
  }

  function isOverflowing(quill) {
    const el = quill.root;
    return el.scrollHeight > el.clientHeight + 1;
  }

  async function moveOverflowToNextPage(side, pageNumber) {
    if (isPaginating || isRenderingSpread) return;

    const quill = side === "left" ? leftQuill : rightQuill;
    if (!isOverflowing(quill)) return;

    isPaginating = true;
    try {
      const currentEntry = ensurePageEntry(pageNumber);
      const nextPageNumber = pageNumber + 1;
      const nextEntry = ensurePageEntry(nextPageNumber);

      // Neem collectie/onderwerp over als de volgende pagina nog leeg is in meta-data
      if (!nextEntry.collection && currentEntry.collection) {
        nextEntry.collection = currentEntry.collection;
      }
      if (!nextEntry.subject && currentEntry.subject) {
        nextEntry.subject = currentEntry.subject;
      }

      const length = quill.getLength();
      if (length <= 1) return;

      const [lastLine] = quill.getLine(Math.max(0, length - 2));
      if (!lastLine) return;

      const lineStart = quill.getIndex(lastLine);
      const lineLength = lastLine.length();
      if (lineStart <= 0 || lineLength <= 0) return;

      const deltaSlice = quill.getContents(lineStart, lineLength);
      const tempDiv = document.createElement("div");
      const tempQuill = new Quill(tempDiv, { modules: { toolbar: false } });
      tempQuill.setContents(deltaSlice);
      const movedHtml = tempQuill.getSemanticHTML().trim();

      if (!movedHtml || movedHtml === "<p></p>" || movedHtml === "<p><br></p>") return;

      // Verwijder het verplaatste blok uit de huidige pagina
      quill.deleteText(lineStart, lineLength, "silent");
      currentEntry.content = quill.getSemanticHTML();

      const existingNextHtml = (nextEntry.content || "").trim();
      nextEntry.content =
        existingNextHtml && existingNextHtml !== "<p></p>"
          ? `${movedHtml}${existingNextHtml}`
          : movedHtml;

      persistLocalData();
      await sendPageToBackend(currentEntry);
      await sendPageToBackend(nextEntry);

      const { rightPage } = getSpreadPages(currentSpread);
      if (side === "left" && rightPage === nextPageNumber) {
        isRenderingSpread = true;
        setQuillHtml(rightQuill, nextEntry.content);
        isRenderingSpread = false;

        if (isOverflowing(rightQuill)) {
          await moveOverflowToNextPage("right", nextPageNumber);
        }
      }
    } finally {
      isPaginating = false;
    }
  }

  // Opmaakknoppen in het hamburger-dropdownmenu
  function updateActiveFormatButtons() {
    const range = activeQuill.getSelection();
    const current = range ? activeQuill.getFormat(range) : {};

    formatButtons.forEach((btn) => {
      const format = btn.dataset.format;
      const value = btn.dataset.value;

      let active = false;
      if (format === "list") {
        active = current.list === value;
      } else if (format === "header") {
        active = Number(current.header) === Number(value);
      } else {
        active = Boolean(current[format]);
      }

      btn.classList.toggle("is-active", active);
    });
  }

  formatButtons.forEach((btn) => {
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();

      const range = activeQuill.getSelection(true);
      if (!range) return;

      const format = btn.dataset.format;
      const value = btn.dataset.value || true;
      const current = activeQuill.getFormat(range);

      if (format === "list") {
        const isActive = current.list === value;
        activeQuill.format("list", isActive ? false : value, "user");
      } else if (format === "header") {
        const targetHeader = Number(value);
        const isActive = Number(current.header) === targetHeader;
        activeQuill.format("header", isActive ? false : targetHeader, "user");
      } else {
        const isActive = Boolean(current[format]);
        activeQuill.format(format, !isActive, "user");
      }

      updateActiveFormatButtons();
    });
  });

  leftQuill.on("selection-change", updateActiveFormatButtons);
  rightQuill.on("selection-change", updateActiveFormatButtons);

  leftQuill.on("text-change", async (_delta, _old, source) => {
    if (isRenderingSpread || isPaginating || source !== "user") return;
    updateActiveFormatButtons();
    const { leftPage } = getSpreadPages(currentSpread);
    scheduleSave("left");
    await moveOverflowToNextPage("left", leftPage);
  });

  rightQuill.on("text-change", async (_delta, _old, source) => {
    if (isRenderingSpread || isPaginating || source !== "user") return;
    updateActiveFormatButtons();
    const { rightPage } = getSpreadPages(currentSpread);
    scheduleSave("right");
    await moveOverflowToNextPage("right", rightPage);
  });

  // Hamburger-dropdownmenu openen/sluiten
  function setMenuOpen(isOpen) {
    if (!formatDropdown || !formatToggleBtn) return;
    formatDropdown.classList.toggle("hidden", !isOpen);
    formatToggleBtn.setAttribute("aria-expanded", String(isOpen));
  }

  formatToggleBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = !formatDropdown.classList.contains("hidden");
    setMenuOpen(!isOpen);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setMenuOpen(false);
    }
  });

  [leftCollectionSelect, rightCollectionSelect].forEach((selectEl) => {
    selectEl?.addEventListener("change", () => {
      if (selectEl.value) {
        goToPage(selectEl.value);
      }
    });
  });

  [leftSubjectSelect, rightSubjectSelect].forEach((selectEl) => {
    selectEl?.addEventListener("change", () => {
      if (selectEl.value) {
        goToPage(selectEl.value);
      }
    });
  });

  prevBtn?.addEventListener("click", () => {
    if (currentSpread > 1) {
      renderSpread(currentSpread - 1);
    }
  });

  nextBtn?.addEventListener("click", () => {
    renderSpread(currentSpread + 1);
  });

  window.addEventListener("popstate", (event) => {
    const spreadFromState = event.state?.spread;
    if (spreadFromState) {
      renderSpread(spreadFromState, false);
    }
  });

  fullscreenBtn?.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  });

  const insertPageLeftBtn = document.getElementById("insert-page-left-btn");
  const insertPageRightBtn = document.getElementById("insert-page-right-btn");

  async function insertBlankPageAfterSide(side) {
    if (isRenderingSpread || isPaginating) return;

    // Sla lopende wijzigingen direct op voordat pagina's verschuiven
    clearTimeout(saveTimers.left);
    clearTimeout(saveTimers.right);

    const { leftPage, rightPage } = getSpreadPages(currentSpread);
    const anchorPage = side === "left" ? leftPage : rightPage;
    const anchorQuill = side === "left" ? leftQuill : rightQuill;
    const targetPage = anchorPage + 1;

    const anchorEntry = ensurePageEntry(anchorPage);
    anchorEntry.content = anchorQuill.getSemanticHTML();

    // Schuif in notebookData alle pagina's >= targetPage één plek op (van hoog naar laag)
    const sortedPageNums = Object.keys(notebookData.pages)
      .map((n) => parseInt(n, 10))
      .filter((n) => n >= targetPage)
      .sort((a, b) => b - a);

    sortedPageNums.forEach((pageNum) => {
      const movedEntry = notebookData.pages[pageNum];
      movedEntry.page_number = pageNum + 1;
      notebookData.pages[pageNum + 1] = movedEntry;
    });

    // Maak de nieuwe lege pagina op targetPage
    notebookData.pages[targetPage] = {
      page_number: targetPage,
      collection: anchorEntry.collection || "",
      subject: anchorEntry.subject || "",
      content: "",
    };

    persistLocalData();

    try {
      await sendPageToBackend(anchorEntry);
      await fetch("/api/notebook/insert-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: targetPage,
          collection: anchorEntry.collection || "",
          subject: anchorEntry.subject || "",
        }),
      });
    } catch {
      // Blijf lokaal werken als de backend nog niet draait
    }

    // Blader direct naar de spread waar de nieuwe lege pagina op staat
    const targetSpread = Math.ceil(targetPage / 2);
    renderSpread(targetSpread);
  }

  insertPageLeftBtn?.addEventListener("click", () => insertBlankPageAfterSide("left"));
  insertPageRightBtn?.addEventListener("click", () => insertBlankPageAfterSide("right"));

  renderSpread(currentSpread, false);
});
