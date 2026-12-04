document.addEventListener("DOMContentLoaded", () => {
  const STORAGE_KEY = "webdesk_notitieboek_v1";

  const bodyEl = document.body;
  const leftPageNumEl = document.getElementById("left-page-number");
  const rightPageNumEl = document.getElementById("right-page-number");
  const leftTextEl = document.getElementById("left-page-text");
  const rightTextEl = document.getElementById("right-page-text");

  const leftHeaderEl = document.getElementById("left-topic-header");
  const rightHeaderEl = document.getElementById("right-topic-header");

  const leftCollectionSelect = document.getElementById("collection-select");
  const leftSubjectSelect = document.getElementById("subject-select");
  const rightCollectionSelect = document.getElementById("right-collection-select");
  const rightSubjectSelect = document.getElementById("right-subject-select");

  const prevBtn = document.getElementById("prev-spread-btn");
  const nextBtn = document.getElementById("next-spread-btn");

  let currentSpread = Math.max(1, parseInt(bodyEl.dataset.spread || "1", 10));
  let notebookData = loadLocalData();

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
        1: {
          page_number: 1,
          collection: "School",
          subject: "Geschiedenis",
          content: "",
        },
        2: {
          page_number: 2,
          collection: "School",
          subject: "Geschiedenis",
          content: "",
        },
        3: {
          page_number: 3,
          collection: "School",
          subject: "Wiskunde",
          content: "",
        },
        5: {
          page_number: 5,
          collection: "Projecten",
          subject: "Webdesk",
          content: "",
        },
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
      opt.textContent = activeCollection ? entry.subject : `${entry.subject} (p. ${entry.page_number})`;
      if (entry.subject === activeSubject && entry.page_number === activeEntry?.page_number) {
        opt.selected = true;
      }
      subSelectEl.appendChild(opt);
    });
  }

  function renderPageHeader(pageNumber, entry, headerEl, colSelectEl, subSelectEl) {
    const showHeader = isStartOfSubject(pageNumber);
    headerEl.classList.toggle("hidden", !showHeader);

    if (showHeader) {
      populateDropdownPair(colSelectEl, subSelectEl, entry);
    }
  }

  function renderSpread(spread, updateUrl = true) {
    currentSpread = Math.max(1, spread);
    const { leftPage, rightPage } = getSpreadPages(currentSpread);

    leftPageNumEl.textContent = leftPage;
    rightPageNumEl.textContent = rightPage;

    const leftEntry = ensurePageEntry(leftPage);
    const rightEntry = ensurePageEntry(rightPage);

    leftTextEl.value = leftEntry.content || "";
    rightTextEl.value = rightEntry.content || "";

    renderPageHeader(leftPage, leftEntry, leftHeaderEl, leftCollectionSelect, leftSubjectSelect);
    renderPageHeader(rightPage, rightEntry, rightHeaderEl, rightCollectionSelect, rightSubjectSelect);

    prevBtn.disabled = currentSpread <= 1;

    if (updateUrl) {
      const targetUrl = `/notitieboek/spread/${currentSpread}`;
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({ spread: currentSpread }, "", targetUrl);
      }
    }
  }

  function goToPage(pageNumber) {
    const num = parseInt(pageNumber, 10);
    if (!num || num < 1) return;
    const targetSpread = Math.ceil(num / 2);
    renderSpread(targetSpread);
  }

  function syncTextToState() {
    const { leftPage, rightPage } = getSpreadPages(currentSpread);
    ensurePageEntry(leftPage).content = leftTextEl.value;
    ensurePageEntry(rightPage).content = rightTextEl.value;
    persistLocalData();
  }

  [leftCollectionSelect, rightCollectionSelect].forEach((selectEl) => {
    selectEl.addEventListener("change", () => {
      if (selectEl.value) {
        goToPage(selectEl.value);
      }
    });
  });

  [leftSubjectSelect, rightSubjectSelect].forEach((selectEl) => {
    selectEl.addEventListener("change", () => {
      if (selectEl.value) {
        goToPage(selectEl.value);
      }
    });
  });

  [leftTextEl, rightTextEl].forEach((textarea) => {
    textarea.addEventListener("input", syncTextToState);
  });

  prevBtn.addEventListener("click", () => {
    if (currentSpread > 1) {
      renderSpread(currentSpread - 1);
    }
  });

  nextBtn.addEventListener("click", () => {
    renderSpread(currentSpread + 1);
  });

  window.addEventListener("popstate", (event) => {
    const spreadFromState = event.state?.spread;
    if (spreadFromState) {
      renderSpread(spreadFromState, false);
    }
  });

  renderSpread(currentSpread, false);
});
