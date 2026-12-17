document.addEventListener("DOMContentLoaded", () => {
  const STORAGE_KEY = "webdesk_notitieboek_v1";
  const INDEX_LINES_PER_PAGE = 16;

  const bodyEl = document.body;
  const leftPageNumEl = document.getElementById("left-page-number");
  const rightPageNumEl = document.getElementById("right-page-number");

  const leftHeaderEl = document.getElementById("left-topic-header");
  const rightHeaderEl = document.getElementById("right-topic-header");

  const leftIndexEl = document.getElementById("left-index-view");
  const rightIndexEl = document.getElementById("right-index-view");
  const leftEditorEl = document.getElementById("left-page-editor");
  const rightEditorEl = document.getElementById("right-page-editor");

  const leftCollectionInput = document.getElementById("left-collection-input");
  const leftSubjectInput = document.getElementById("left-subject-input");
  const rightCollectionInput = document.getElementById("right-collection-input");
  const rightSubjectInput = document.getElementById("right-subject-input");

  const leftCollectionDropdown = document.getElementById("left-collection-dropdown");
  const rightCollectionDropdown = document.getElementById("right-collection-dropdown");

  const prevBtn = document.getElementById("prev-spread-btn");
  const nextBtn = document.getElementById("next-spread-btn");

  const formatToggleBtn = document.getElementById("format-toggle-btn");
  const formatDropdown = document.getElementById("format-dropdown");
  const formatButtons = Array.from(document.querySelectorAll(".format-dropdown button"));

  const fullscreenBtn = document.getElementById("fullscreen-btn");

  const indexToggleBtn = document.getElementById("index-toggle-btn");
  const indexDropdown = document.getElementById("index-dropdown");

  const INDEX_OPEN_KEY = "webdesk_notebook_index_open";

  function isNotebookPathname(pathname = window.location.pathname) {
    return pathname === "/notitieboek" || pathname.startsWith("/notitieboek/");
  }

  // Houd navigatiemenu open zolang gebruiker op notitieboekpagina is
  function saveIndexOpenState(isOpen) {
    try {
      if (isOpen && isNotebookPathname()) {
        sessionStorage.setItem(INDEX_OPEN_KEY, "1");
      } else {
        sessionStorage.removeItem(INDEX_OPEN_KEY);
      }
    } catch {
      // Negeer storage-fouten
    }
  }

  const insertPageLeftBtn = document.getElementById("insert-page-left-btn");
  const insertPageRightBtn = document.getElementById("insert-page-right-btn");

  const deletePageLeftBtn = document.getElementById("delete-page-left-btn");
  const deletePageRightBtn = document.getElementById("delete-page-right-btn");

  const leftQuill = new Quill("#left-page-editor", { modules: { toolbar: false } });
  const rightQuill = new Quill("#right-page-editor", { modules: { toolbar: false } });

  let activeQuill = leftQuill;

  let currentSpread = Math.max(1, parseInt(bodyEl.dataset.spread || "1", 10));
  let notebookData = loadLocalData();
  let isRenderingSpread = false;
  let isSyncing = false;
  let isRevertingTopicInput = false;

  let renderedLeftPage = null;
  let renderedRightPage = null;

  const dirtyPages = new Set();
  const persistedPages = new Set();
  const pendingDeletes = new Set();

  leftQuill.root.addEventListener("focus", () => {
    activeQuill = leftQuill;
    updateActiveFormatButtons();
  });

  rightQuill.root.addEventListener("focus", () => {
    activeQuill = rightQuill;
    updateActiveFormatButtons();
  });

  leftQuill.root.addEventListener("blur", () => {
    if (!isRenderingSpread && renderedLeftPage !== null) {
      handlePageBlur("left", renderedLeftPage);
    }
  });

  rightQuill.root.addEventListener("blur", () => {
    if (!isRenderingSpread && renderedRightPage !== null) {
      handlePageBlur("right", renderedRightPage);
    }
  });

  function isEmptyHtml(html) {
    if (!html) return true;
    const cleaned = html
      .replaceAll("&nbsp;", " ")
      .replace(/<[^>]+>/g, "")
      .trim();
    return cleaned === "";
  }

  function normalizeHtmlContent(html) {
    return isEmptyHtml(html) ? "" : html;
  }

  function hasMeaningfulContent(entry) {
    if (!entry) return false;
    const hasText = !isEmptyHtml(entry.content);
    const hasCol = Boolean((entry.collection || "").trim());
    const hasSub = Boolean((entry.subject || "").trim());
    return hasText || hasCol || hasSub;
  }

  function getSortedPageNumbers(maxPage = Infinity) {
    return Object.keys(notebookData.pages)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n) && n >= 1 && n <= maxPage)
      .sort((a, b) => a - b);
  }

  function loadLocalData() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (parsed && parsed.pages && typeof parsed.pages === "object") {
        return { pages: parsed.pages };
      }
    } catch {
      // Gebruik lege standaardstructuur bij ongeldige data
    }

    return { pages: {} };
  }

  function persistLocalData(data = notebookData) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Negeer storage-quota fouten (opslaglimiet)
    }
  }

  async function loadNotebookFromBackend() {
    try {
      const resp = await fetch("/api/notebook", {
        headers: { Accept: "application/json" },
      });

      if (!resp.ok) {
        return loadLocalData();
      }

      const data = await resp.json();
      if (data && data.pages && typeof data.pages === "object") {
        const normalizedPages = {};
        persistedPages.clear();

        Object.entries(data.pages).forEach(([key, entry]) => {
          const pageNum = parseInt(entry?.page_number ?? key, 10);
          if (!Number.isNaN(pageNum) && pageNum >= 1) {
            const cleanContent = normalizeHtmlContent(entry?.content || "");
            const cleanCol = (entry?.collection || "").trim();
            const cleanSub = (entry?.subject || "").trim();

            if (cleanContent || cleanCol || cleanSub) {
              normalizedPages[pageNum] = {
                page_number: pageNum,
                collection: cleanCol,
                subject: cleanSub,
                content: cleanContent,
              };
              persistedPages.add(pageNum);
            }
          }
        });

        const backendData = { pages: normalizedPages };
        persistLocalData(backendData);
        return backendData;
      }
    } catch {
      // Bij netwerkfout terugvallen op lokale data
    }

    return loadLocalData();
  }

  function getSpreadPages(spread) {
    const rightPage = spread * 2;
    const leftPage = rightPage - 1;
    return { leftPage, rightPage };
  }

  function ensurePageEntry(pageNumber) {
    const num = parseInt(pageNumber, 10);
    if (!notebookData.pages[num]) {
      notebookData.pages[num] = {
        page_number: num,
        collection: "",
        subject: "",
        content: "",
      };
    }
    return notebookData.pages[num];
  }

  function getEffectiveTopicAtPage(pageNumber) {
    const pageNums = getSortedPageNumbers(pageNumber);
    let currentCollection = "";
    let currentSubject = "";

    for (const p of pageNums) {
      const entry = notebookData.pages[p];
      if (!entry || !hasMeaningfulContent(entry)) continue;

      const col = (entry.collection || "").trim();
      const sub = (entry.subject || "").trim();

      if (col) {
        currentCollection = col;
        currentSubject = sub;
      } else if (sub) {
        currentSubject = sub;
      }
    }

    return { collection: currentCollection, subject: currentSubject };
  }

  function findFirstPageWithTopic(collection, subject, excludePage = null) {
    const targetCol = (collection || "").trim();
    const targetSub = (subject || "").trim();
    if (!targetCol && !targetSub) return null;

    for (const p of getSortedPageNumbers()) {
      if (excludePage !== null && p === excludePage) continue;
      const entry = notebookData.pages[p];
      if (!entry || !hasMeaningfulContent(entry)) continue;

      const entryCol = (entry.collection || "").trim();
      const entrySub = (entry.subject || "").trim();

      if (targetCol && targetSub) {
        if (entryCol === targetCol && entrySub === targetSub) return p;
      } else if (targetSub && entrySub === targetSub) {
        return p;
      } else if (targetCol && !targetSub && entryCol === targetCol) {
        return p;
      }
    }

    return null;
  }

  // Check of pagina begin is van onderwerp of collectie
  function isStartOfSubject(pageNumber) {
    const entry = notebookData.pages[pageNumber];
    if (!entry || !hasMeaningfulContent(entry)) return false;

    const subject = (entry.subject || "").trim();
    const collection = (entry.collection || "").trim();
    if (!subject && !collection) return false;

    const earlierMatch = findFirstPageWithTopic(collection, subject, pageNumber);
    if (earlierMatch !== null && earlierMatch < pageNumber) {
      return false;
    }

    const prevPageNums = getSortedPageNumbers(pageNumber - 1).reverse();
    for (const prevNum of prevPageNums) {
      const prevEntry = notebookData.pages[prevNum];
      if (!prevEntry || !hasMeaningfulContent(prevEntry)) continue;

      const prevSubject = (prevEntry.subject || "").trim();
      const prevCollection = (prevEntry.collection || "").trim();

      if (prevSubject || prevCollection) {
        return !(prevSubject === subject && prevCollection === collection);
      }
    }

    return true;
  }

  function getSubjectStartPages() {
    return getSortedPageNumbers()
      .filter((pageNum) => isStartOfSubject(pageNum))
      .map((pageNum) => notebookData.pages[pageNum]);
  }

  // Returnt indexregels met collecties en onderwerpen op volgorde pagina's
  function buildIndexRows() {
    const startEntries = getSubjectStartPages()
      .slice()
      .sort((a, b) => {
        const pageA = parseInt(a.page_number, 10) || 0;
        const pageB = parseInt(b.page_number, 10) || 0;
        if (pageA !== pageB) return pageA - pageB;
        return (a.id || 0) - (b.id || 0);
      });

    const rows = [];
    const seenCollections = new Set();

    startEntries.forEach((entry) => {
      const rawPage = parseInt(entry.page_number, 10);
      if (!rawPage || Number.isNaN(rawPage)) return;

      const effectiveTopic = getEffectiveTopicAtPage(rawPage);
      const col = (entry.collection || "").trim() || effectiveTopic.collection.trim();
      const sub = (entry.subject || "").trim();

      if (col && !seenCollections.has(col)) {
        seenCollections.add(col);
        rows.push({
          type: "collection",
          label: col,
          rawPage,
        });
      }

      if (sub) {
        rows.push({
          type: "subject",
          label: sub,
          rawPage,
        });
      }
    });

    return rows;
  }

  // Verdeelt indexregels over pagina's
  function getIndexPages() {
    const rows = buildIndexRows();
    if (rows.length === 0) {
      return [[{ type: "empty", label: "Nog geen collecties of onderwerpen", rawPage: null }]];
    }

    const pages = [];
    for (let i = 0; i < rows.length; i += INDEX_LINES_PER_PAGE) {
      pages.push(rows.slice(i, i + INDEX_LINES_PER_PAGE));
    }
    return pages;
  }

  // Rond aantal indexpagina's af naar volledige spreads
  function getIndexReservedBookPages(indexCount) {
    return indexCount % 2 === 1 ? indexCount + 1 : indexCount;
  }

  // Checkt of collectie al bestaat
  function findCollectionOccurrence(collectionName, excludePage = null) {
    const target = (collectionName || "").trim().toLowerCase();
    if (!target) return null;

    for (const p of getSortedPageNumbers()) {
      if (excludePage !== null && p === excludePage) continue;
      const entry = notebookData.pages[p];
      if (!entry || !hasMeaningfulContent(entry)) continue;

      const explicitCol = (entry.collection || "").trim().toLowerCase();
      const effectiveCol = getEffectiveTopicAtPage(p).collection.trim().toLowerCase();

      if (explicitCol === target || effectiveCol === target) {
        return {
          notePage: p,
          displayPage: p,
        };
      }
    }
    return null;
  }

  // Controleert of pagina binnen bepaalde collectie valt
  function isPageInsideCollection(pageNumber, collectionName) {
    const target = (collectionName || "").trim().toLowerCase();
    if (!target || !pageNumber) return false;

    const entry = notebookData.pages[pageNumber];
    const explicitCol = (entry?.collection || "").trim().toLowerCase();
    const effectiveCol = getEffectiveTopicAtPage(pageNumber).collection.trim().toLowerCase();

    return explicitCol === target || effectiveCol === target;
  }

  // Checkt of onderwerp al bestaat
  function findSubjectOccurrence(subjectName, withinCollection = "", excludePage = null) {
    const targetSub = (subjectName || "").trim().toLowerCase();
    const targetCol = (withinCollection || "").trim().toLowerCase();
    if (!targetSub) return null;

    for (const p of getSortedPageNumbers()) {
      if (excludePage !== null && p === excludePage) continue;
      const entry = notebookData.pages[p];
      if (!entry || !hasMeaningfulContent(entry)) continue;

      const explicitSub = (entry.subject || "").trim().toLowerCase();
      const effectiveTopic = getEffectiveTopicAtPage(p);
      const effectiveSub = (effectiveTopic.subject || "").trim().toLowerCase();
      const effectiveCol = (effectiveTopic.collection || "").trim().toLowerCase();

      if (
        (explicitSub === targetSub || effectiveSub === targetSub) &&
        (!targetCol || effectiveCol === targetCol)
      ) {
        return {
          notePage: p,
          displayPage: p,
        };
      }
    }
    return null;
  }

  // Controleert of pagina binnen bepaald onderwerp valt
  function isPageInsideSubject(pageNumber, subjectName) {
    const targetSub = (subjectName || "").trim().toLowerCase();
    if (!targetSub || !pageNumber) return false;

    const entry = notebookData.pages[pageNumber];
    const explicitSub = (entry?.subject || "").trim().toLowerCase();
    const effectiveSub = getEffectiveTopicAtPage(pageNumber).subject.trim().toLowerCase();

    return explicitSub === targetSub || effectiveSub === targetSub;
  }

  function renderCurrentCollectionDropdown(side, pageNumber) {
    const dropdownEl = side === "left" ? leftCollectionDropdown : rightCollectionDropdown;
    const inputEl = side === "left" ? leftCollectionInput : rightCollectionInput;
    if (!dropdownEl || !inputEl || !pageNumber) return;

    const effective = getEffectiveTopicAtPage(pageNumber);
    const entry = notebookData.pages[pageNumber];
    const currentCol = (entry?.collection || "").trim() || effective.collection || "";

    dropdownEl.innerHTML = "";

    if (!currentCol) {
      dropdownEl.classList.add("hidden");
      return;
    }

    const li = document.createElement("li");
    li.className = "topic-dropdown-item";
    li.setAttribute("role", "option");
    li.textContent = currentCol;
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      inputEl.value = currentCol;
      dropdownEl.classList.add("hidden");
      handleTopicInputSubmit(side);
    });

    dropdownEl.appendChild(li);
    dropdownEl.classList.remove("hidden");
  }

  function hideCollectionDropdown(side) {
    const dropdownEl = side === "left" ? leftCollectionDropdown : rightCollectionDropdown;
    dropdownEl?.classList.add("hidden");
  }

  function renderIndexPage(containerEl, pageRows, reservedBookPages, showTitle) {
    if (!containerEl) return;

    const itemsHtml = pageRows
      .map((row) => {
        if (row.type === "empty") {
          return `<li class="index-empty">${row.label}</li>`;
        }

        const targetSpread = Math.ceil((row.rawPage + reservedBookPages) / 2);
        const rowClass =
          row.type === "collection"
            ? "index-row index-row--collection"
            : "index-row index-row--subject";

        return `
          <li class="${rowClass}">
            <button type="button" class="index-link-btn" data-target-spread="${targetSpread}">
              <span class="index-bullet-text">${row.label}</span>
            </button>
          </li>
        `;
      })
      .join("");

    containerEl.innerHTML = `
      ${showTitle ? `<h2 class="index-title">Index</h2>` : ""}
      <ul class="index-list">${itemsHtml}</ul>
    `;

    containerEl.querySelectorAll(".index-link-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetSpread = parseInt(btn.dataset.targetSpread, 10);
        if (targetSpread) {
          renderSpread(targetSpread);
        }
      });
    });
  }

  function renderIndexMenu() {
    if (!indexDropdown) return;

    const indexCount = getIndexPages().length;
    const reservedBookPages = getIndexReservedBookPages(indexCount);

    renderIndexPage(
      indexDropdown,
      buildIndexRows(),
      reservedBookPages,
      false
    );

    indexDropdown.querySelectorAll(".index-link-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        saveIndexOpenState(true);
        setIndexMenuOpen(true);
      });
    });
  }

  function setIndexMenuOpen(isOpen, { persist = true, rebuild = true } = {}) {
    if (!indexDropdown || !indexToggleBtn) return;
    if (isOpen && rebuild) {
      renderIndexMenu();
    }
    indexDropdown.classList.toggle("hidden", !isOpen);
    indexToggleBtn.closest(".index-menu")?.classList.toggle("is-open", isOpen);
    indexToggleBtn.setAttribute("aria-expanded", String(isOpen));
    if (persist) {
      saveIndexOpenState(isOpen);
    }
  }

  function renderPageHeader(side, pageNumber, entry, headerEl) {
    if (!headerEl) return;
    headerEl.classList.remove("hidden");
    hideCollectionDropdown(side);

    const colInput = side === "left" ? leftCollectionInput : rightCollectionInput;
    const subInput = side === "left" ? leftSubjectInput : rightSubjectInput;
    if (!colInput || !subInput) return;

    const showStartTopic = pageNumber ? isStartOfSubject(pageNumber) : false;
    if (!showStartTopic) {
      colInput.value = "";
      subInput.value = "";
      colInput.dataset.prevValue = "";
      subInput.dataset.prevValue = "";
      return;
    }

    const effective = getEffectiveTopicAtPage(pageNumber);
    const colVal = (entry?.collection || "").trim() || effective.collection || "";
    const subVal = (entry?.subject || "").trim() || "";

    colInput.value = colVal;
    subInput.value = subVal;
    colInput.dataset.prevValue = colVal;
    subInput.dataset.prevValue = subVal;
  }

  function setQuillHtml(quill, html) {
    quill.setContents([], "silent");
    const clean = normalizeHtmlContent(html);
    if (clean) {
      quill.clipboard.dangerouslyPasteHTML(clean, "silent");
    }
  }

  // Verwerk wijzigingen in collectie of onderwerp en synchroniseer met backend
  async function handleTopicInputSubmit(side) {
    if (isRevertingTopicInput) return;

    const isLeft = side === "left";
    const pageNum = isLeft ? renderedLeftPage : renderedRightPage;
    const colInput = isLeft ? leftCollectionInput : rightCollectionInput;
    const subInput = isLeft ? leftSubjectInput : rightSubjectInput;
    const quill = isLeft ? leftQuill : rightQuill;

    if (!pageNum || !colInput || !subInput) return;

    const typedCol = (colInput.value || "").trim();
    const typedSub = (subInput.value || "").trim();

    const prevCol = (colInput.dataset.prevValue ?? "").trim();
    const prevSub = (subInput.dataset.prevValue ?? "").trim();

    const currentEntry = notebookData.pages[pageNum] || null;
    const savedCol = (currentEntry?.collection || "").trim();
    const savedSub = (currentEntry?.subject || "").trim();
    const effectiveBefore = getEffectiveTopicAtPage(pageNum);
    const contextCol = typedCol || savedCol || effectiveBefore.collection || "";

    function revertInputs(focusTarget = null) {
      isRevertingTopicInput = true;
      colInput.value = prevCol;
      subInput.value = prevSub;
      queueMicrotask(() => {
        isRevertingTopicInput = false;
        focusTarget?.focus();
      });
    }

    // Als collectie en onderwerp hetzelfde zijn gebleven alleen header renderen
    if (
      typedCol.toLowerCase() === savedCol.toLowerCase() &&
      typedSub.toLowerCase() === savedSub.toLowerCase() &&
      typedCol.toLowerCase() === prevCol.toLowerCase() &&
      typedSub.toLowerCase() === prevSub.toLowerCase()
    ) {
      renderPageHeader(side, pageNum, currentEntry, isLeft ? leftHeaderEl : rightHeaderEl);
      return;
    }

    // Als de collectienaam is verwijderd, check of het onderwerp al bestaat in de vorige collectie
    if (!typedCol && prevCol && typedSub) {
      const fallbackCol = getEffectiveTopicAtPage(pageNum - 1).collection.trim();
      const existingSubInFallback = findSubjectOccurrence(typedSub, fallbackCol, pageNum);
      if (existingSubInFallback) {
        alert(
          `De collectie kan niet worden verwijderd omdat het onderwerp "${typedSub}" al bestaat in ${
            fallbackCol ? `de collectie "${fallbackCol}"` : "de vorige collectie"
          } op pagina ${existingSubInFallback.displayPage}.`
        );
        revertInputs(colInput);
        return;
      }
    }

    // Voorkom dubbele collectienamen in notitieboek
    if (typedCol) {
      const existingCol = findCollectionOccurrence(typedCol, pageNum);
      const alreadyInCol = isPageInsideCollection(pageNum, typedCol);
      if (existingCol && !alreadyInCol) {
        alert(`Deze collectie bestaat al op pagina ${existingCol.displayPage}.`);
        revertInputs(colInput);
        return;
      }
    }

    // Voorkom dubbele onderwerpnamen binnen zelfde collectie
    if (typedSub) {
      const existingSub = findSubjectOccurrence(typedSub, contextCol, pageNum);
      const alreadyInSub = isPageInsideSubject(pageNum, typedSub);
      if (existingSub && !alreadyInSub) {
        alert(
          `Dit onderwerp bestaat al op pagina ${existingSub.displayPage}. Vul een andere onderwerpnaam in om op te slaan.`
        );
        revertInputs(subInput);
        return;
      }
    }

    const cleanHtml = normalizeHtmlContent(quill.getSemanticHTML());

    // Bewaar onopgeslagen collectie lokaal tot er tekst of onderwerp is
    if (!cleanHtml && !typedSub) {
      if (typedCol && !persistedPages.has(pageNum)) {
        notebookData.pages[pageNum] = {
          page_number: pageNum,
          content: "",
          collection: typedCol,
          subject: "",
        };
        pendingDeletes.delete(pageNum);
        persistLocalData();
      } else {
        delete notebookData.pages[pageNum];
        dirtyPages.delete(pageNum);
        pendingDeletes.add(pageNum);
        persistLocalData();
      }
    } else {
      const entry = ensurePageEntry(pageNum);
      entry.page_number = pageNum;
      entry.content = cleanHtml;
      entry.collection = typedCol;
      entry.subject = typedSub;
      notebookData.pages[pageNum] = entry;
      dirtyPages.add(pageNum);
      pendingDeletes.delete(pageNum);
      persistLocalData();
    }

    if (dirtyPages.size > 0 || pendingDeletes.size > 0) {
      await syncChangesAndRenumber({ refreshAfterDelete: true });
    }

    await renderSpread(currentSpread, false);
    window.PlannerApp.reloadNoteTopics?.();
  }

  function updatePageStateFromHtml(pageNumber, rawHtml, { markForDeleteIfCleared = false } = {}) {
    if (!pageNumber) return;

    const cleanHtml = normalizeHtmlContent(rawHtml);
    const existingEntry = notebookData.pages[pageNumber];
    const previousHtml = normalizeHtmlContent(existingEntry?.content || "");
    const existingCol = (existingEntry?.collection || "").trim();
    const existingSub = (existingEntry?.subject || "").trim();

    if (!cleanHtml && !existingCol && !existingSub) {
      delete notebookData.pages[pageNumber];
      dirtyPages.delete(pageNumber);

      if (markForDeleteIfCleared && persistedPages.has(pageNumber)) {
        pendingDeletes.add(pageNumber);
      }
      return;
    }

    notebookData.pages[pageNumber] = {
      page_number: pageNumber,
      collection: existingCol,
      subject: existingSub,
      content: cleanHtml,
    };

    pendingDeletes.delete(pageNumber);

    if (!cleanHtml && !existingSub && existingCol && !persistedPages.has(pageNumber)) {
          dirtyPages.delete(pageNumber);
          return;
    }

    if (previousHtml !== cleanHtml || !persistedPages.has(pageNumber)) {
      if (hasMeaningfulContent(notebookData.pages[pageNumber])) {
        dirtyPages.add(pageNumber);
      }
    }
  }

  // Lees huidige inhoud van zichtbare editors in en sla lokaal op
  function captureVisiblePagesToState(
    leftPage = renderedLeftPage,
    rightPage = renderedRightPage,
    { markForDeleteIfCleared = false } = {}
  ) {
    if (leftPage !== null) {
      updatePageStateFromHtml(leftPage, leftQuill.getSemanticHTML(), { markForDeleteIfCleared });
    }
    if (rightPage !== null) {
      updatePageStateFromHtml(rightPage, rightQuill.getSemanticHTML(), { markForDeleteIfCleared });
    }
    if (leftPage !== null || rightPage !== null) {
      persistLocalData();
    }
  }

    // --- Tutorial ---
    let hasTriggeredSpreadTutorial = false;
    let hasClickedNextSpreadBtn = false;

    function isElementVisibleForTutorial(selector) {
      const el = document.querySelector(selector);
      if (!el) return false;
      if (el.closest('.hidden') || el.classList.contains('hidden')) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        return false;
      }
      return true;
    }

    function startNotebookTutorial() {
      window.initPageTutorial?.({
        tutorialKey: "notitieboek",
        enabled: Boolean(window.SHOW_NOTITIEBOEK_TUTORIAL),
        steps: [
          {
            selector: "#format-toggle-btn",
            title: "Tekstopmaak",
            text: "Open hier het opmaakmenu voor vet, cursief, doorhalen, lijsten en koppen.",
          },
          {
            selector: "#add-event-menu-btn",
            title: "Evenement toevoegen",
            text: "Voeg direct een nieuw kalender-evenement toe vanuit de actieve notitiepagina.",
          },
          {
            selector: "#index-toggle-btn",
            title: "Indexmenu",
            text: "Open de index om snel naar een collectie of onderwerp te springen.",
          },
          {
            getTarget: () => {
              const prev = document.getElementById("prev-spread-btn");
              const next = document.getElementById("next-spread-btn");
              return next || prev;
            },
            title: "Bladeren door spreads",
            text: "Gebruik de pijlen links en rechts om tussen index- en notitiepagina's te bladeren.",
          },
        ],
      });
    }

    function maybeStartSpreadTutorial() {
      if (hasTriggeredSpreadTutorial) return;
      if (!hasClickedNextSpreadBtn) return;
      if (!window.SHOW_NOTITIEBOEK_SPREAD_TUTORIAL) return;
      if (renderedLeftPage !== 1 && renderedRightPage !== 1) return;
      if (!isElementVisibleForTutorial('#left-collection-input')) return;

      hasTriggeredSpreadTutorial = true;

      window.initPageTutorial?.({
        tutorialKey: "notitieboek_spread",
        enabled: true,
        steps: [
          {
            selector: "#left-collection-input",
            title: "Collectienaam",
            text: "Vul hier de naam van de collectie in om je notities te groeperen.",
          },
          {
            selector: "#left-subject-input",
            title: "Onderwerp",
            text: "Geef hier het onderwerp van deze notitiepagina op; dit verschijnt ook in de index en bij het koppelen aan een evenement.",
          },
          {
            selector: "#delete-page-left-btn",
            title: "Pagina verwijderen",
            text: "Verwijder hiermee de huidige notitiepagina en schuif latere pagina's weer op.",
          },
          {
            selector: "#insert-page-left-btn",
            title: "Pagina invoegen",
            text: "Gebruik deze knop om een lege notitiepagina in te voegen en volgende pagina's automatisch door te schuiven.",
          },
        ],
      });
    }

    startNotebookTutorial();
    maybeStartSpreadTutorial();

  // Rendert twee pagina's van index of notities
  async function renderSpread(spread, updateUrl = true) {
    if (spread !== currentSpread) {
      let removedDraft = false;
      [renderedLeftPage, renderedRightPage].forEach((p) => {
        const e = p && notebookData.pages[p];
        if (
          p &&
          !persistedPages.has(p) &&
          e &&
          isEmptyHtml(e.content) &&
          !(e.subject || "").trim() &&
          (e.collection || "").trim()
        ) {
          delete notebookData.pages[p];
          dirtyPages.delete(p);
          removedDraft = true;
        }
      });
      if (removedDraft) persistLocalData();
    }
    if (!isRenderingSpread && (renderedLeftPage !== null || renderedRightPage !== null)) {
      captureVisiblePagesToState(renderedLeftPage, renderedRightPage, { markForDeleteIfCleared: true });
      if (dirtyPages.size > 0 || pendingDeletes.size > 0) {
        await syncChangesAndRenumber();
      }
    }

    isRenderingSpread = true;
    try {
      currentSpread = Math.max(1, spread);
      const { leftPage: leftBookPage, rightPage: rightBookPage } = getSpreadPages(currentSpread);

      const indexPages = getIndexPages();
      const indexCount = indexPages.length;
      const hasOddIndexCount = indexCount % 2 === 1;
      const reservedBookPages = getIndexReservedBookPages(indexCount);

      // Rendert een pagina (kant) van een spread
      function renderSide(side, bookPage) {
        const isLeft = side === "left";
        const indexEl = isLeft ? leftIndexEl : rightIndexEl;
        const editorEl = isLeft ? leftEditorEl : rightEditorEl;
        const headerEl = isLeft ? leftHeaderEl : rightHeaderEl;
        const insertBtn = isLeft ? insertPageLeftBtn : insertPageRightBtn;
        const deleteBtn = isLeft ? deletePageLeftBtn : deletePageRightBtn;
        const pageNumEl = isLeft ? leftPageNumEl : rightPageNumEl;
        const quill = isLeft ? leftQuill : rightQuill;

        // Indexpagina tonen
        if (bookPage <= indexCount) {
          indexEl?.classList.remove("hidden");
          editorEl?.classList.add("hidden");
          headerEl?.classList.add("hidden");
          if (insertBtn) insertBtn.style.visibility = "hidden";
          if (deleteBtn) deleteBtn.style.visibility = "hidden";
          if (pageNumEl) pageNumEl.textContent = "";

          renderIndexPage(
            indexEl,
            indexPages[bookPage - 1],
            reservedBookPages,
            bookPage === 1
          );
          return null;
        }

        const isBlankRightAfterOddIndex =
          !isLeft && hasOddIndexCount && bookPage === indexCount + 1;

        if (isBlankRightAfterOddIndex) {
          indexEl?.classList.add("hidden");
          if (indexEl) indexEl.innerHTML = "";
          editorEl?.classList.add("hidden");
          headerEl?.classList.add("hidden");
          if (insertBtn) insertBtn.style.visibility = "hidden";
          if (deleteBtn) deleteBtn.style.visibility = "hidden";
          if (pageNumEl) pageNumEl.textContent = "";
          return null;
        }

        indexEl?.classList.add("hidden");
        editorEl?.classList.remove("hidden");
        if (insertBtn) insertBtn.style.visibility = "visible";
        if (deleteBtn) deleteBtn.style.visibility = "visible";

        const notePageNum = bookPage - reservedBookPages;
        if (pageNumEl) pageNumEl.textContent = notePageNum;

        const entry = notebookData.pages[notePageNum] || null;
        setQuillHtml(quill, entry?.content || "");
        renderPageHeader(side, notePageNum, entry, headerEl);
        return notePageNum;
      }

      renderedLeftPage = renderSide("left", leftBookPage);
      renderedRightPage = renderSide("right", rightBookPage);
      maybeStartSpreadTutorial();

      if (prevBtn) prevBtn.disabled = currentSpread <= 1;

      if (updateUrl) {
        const targetUrl = `/notitieboek/spread/${currentSpread}`;
        if (window.location.pathname !== targetUrl) {
          window.history.pushState({ spread: currentSpread }, "", targetUrl);
        }
      }
      renderIndexMenu();
      const shouldBeOpen =
        isNotebookPathname() && sessionStorage.getItem(INDEX_OPEN_KEY) === "1";
      setIndexMenuOpen(shouldBeOpen, { persist: shouldBeOpen, rebuild: false });
    } finally {
      isRenderingSpread = false;
    }
  }

  async function sendPageToBackend(entry, { useKeepalive = false } = {}) {
    if (!hasMeaningfulContent(entry)) return false;

    const cleanContent = normalizeHtmlContent(entry.content);
    const res = await fetch("/api/notebook/page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page_number: entry.page_number,
        collection: (entry.collection || "").trim(),
        subject: (entry.subject || "").trim(),
        content: cleanContent,
      }),
      keepalive: useKeepalive,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    persistedPages.add(entry.page_number);
    return true;
  }

  async function deleteClearedPageInBackend(pageNumber, { useKeepalive = false } = {}) {
    const res = await fetch("/api/notebook/page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page_number: pageNumber,
        collection: "",
        subject: "",
        content: "",
      }),
      keepalive: useKeepalive,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
  }

  async function syncChangesAndRenumber({ useKeepalive = false, refreshAfterDelete = true } = {}) {
    if (isSyncing) return;
    if (dirtyPages.size === 0 && pendingDeletes.size === 0) return;

    isSyncing = true;
    let deletedAny = false;

    try {
      const pagesToSave = Array.from(dirtyPages).sort((a, b) => a - b);
      for (const pageNum of pagesToSave) {
        const entry = notebookData.pages[pageNum];
        if (!entry || !hasMeaningfulContent(entry)) {
          dirtyPages.delete(pageNum);
          delete notebookData.pages[pageNum];
          if (persistedPages.has(pageNum)) {
            pendingDeletes.add(pageNum);
          }
          continue;
        }

        try {
          await sendPageToBackend({ ...entry, page_number: pageNum }, { useKeepalive });
          dirtyPages.delete(pageNum);
        } catch {
          // Blijf in dirtyPages staan voor een volgende poging
        }
      }

      const pagesToDelete = Array.from(pendingDeletes).sort((a, b) => b - a);
      for (const pageNum of pagesToDelete) {
        try {
          await deleteClearedPageInBackend(pageNum, { useKeepalive });
          pendingDeletes.delete(pageNum);
          persistedPages.delete(pageNum);
          deletedAny = true;
        } catch {
          // Blijf in pendingDeletes staan voor een volgende poging
        }
      }

      persistLocalData();

      if (deletedAny && refreshAfterDelete && !useKeepalive) {
        notebookData = await loadNotebookFromBackend();
        dirtyPages.clear();
        pendingDeletes.clear();
        await renderSpread(currentSpread, false);
      }
    } finally {
      isSyncing = false;
    }
  }

  // Synchroniseer wijzigingen wanneer editor focus verliest
  async function handlePageBlur(side, pageNumber) {
    if (!pageNumber) return;
    const quill = side === "left" ? leftQuill : rightQuill;
    updatePageStateFromHtml(pageNumber, quill.getSemanticHTML(), { markForDeleteIfCleared: true });
    persistLocalData();

    if (dirtyPages.size > 0 || pendingDeletes.size > 0) {
      await syncChangesAndRenumber();
    }
  }

  function markPageDirty(side) {
    const pageNumber = side === "left" ? renderedLeftPage : renderedRightPage;
    if (!pageNumber) return;
    const quill = side === "left" ? leftQuill : rightQuill;

    updatePageStateFromHtml(pageNumber, quill.getSemanticHTML(), { markForDeleteIfCleared: false });
    persistLocalData();
  }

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

  const MAX_PAGE_LINES = 20;

  function limitPage(quill) {
    while (quill.getLines().length > MAX_PAGE_LINES && quill.getLength() > 1) {
      quill.deleteText(quill.getLength() - 2, 1, "user");
    }
    while (quill.root.scrollHeight > quill.root.clientHeight + 1 && quill.getLength() > 1) {
      quill.deleteText(quill.getLength() - 2, 1, "user");
    }
  }

  leftQuill.on("selection-change", updateActiveFormatButtons);
  rightQuill.on("selection-change", updateActiveFormatButtons);

  leftQuill.on("text-change", async (_delta, _old, source) => {
    if (isRenderingSpread || source !== "user" || !renderedLeftPage) return;
    limitPage(leftQuill);
    updateActiveFormatButtons();
    markPageDirty("left");
  });

  rightQuill.on("text-change", async (_delta, _old, source) => {
    if (isRenderingSpread || source !== "user" || !renderedRightPage) return;
    limitPage(rightQuill);
    updateActiveFormatButtons();
    markPageDirty("right");
  });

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

  document.addEventListener("click", (e) => {
    if (
      formatDropdown &&
      !formatDropdown.classList.contains("hidden") &&
      !formatDropdown.contains(e.target) &&
      e.target !== formatToggleBtn
    ) {
      setMenuOpen(false);
    }

    if (!leftCollectionInput?.contains(e.target) && !leftCollectionDropdown?.contains(e.target)) {
      hideCollectionDropdown("left");
    }
    if (!rightCollectionInput?.contains(e.target) && !rightCollectionDropdown?.contains(e.target)) {
      hideCollectionDropdown("right");
    }

    if (
      indexDropdown &&
      !indexDropdown.classList.contains("hidden") &&
      !indexDropdown.contains(e.target) &&
      e.target !== indexToggleBtn
    ) {
      setIndexMenuOpen(false);
    }

    const clickedLink = e.target.closest("a[href]");

    if (clickedLink) {
      const url = new URL(clickedLink.href, window.location.origin);
      if (url.origin === window.location.origin && !isNotebookPathname(url.pathname)) {
        saveIndexOpenState(false);
        setIndexMenuOpen(false, { persist: false });
      }
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setIndexMenuOpen(false);
      setMenuOpen(false);
      hideCollectionDropdown("left");
      hideCollectionDropdown("right");
    }
  });

  indexToggleBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = !indexDropdown.classList.contains("hidden");
    setIndexMenuOpen(!isOpen);
  });

  leftCollectionInput?.addEventListener("focus", () => {
    if (renderedLeftPage) {
      renderCurrentCollectionDropdown("left", renderedLeftPage);
    }
  });

  rightCollectionInput?.addEventListener("focus", () => {
    if (renderedRightPage) {
      renderCurrentCollectionDropdown("right", renderedRightPage);
    }
  });

  [leftCollectionInput, leftSubjectInput].forEach((inputEl) => {
    inputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleTopicInputSubmit("left");
      }
    });
    inputEl?.addEventListener("change", () => {
      handleTopicInputSubmit("left");
    });
  });

  [rightCollectionInput, rightSubjectInput].forEach((inputEl) => {
    inputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleTopicInputSubmit("right");
      }
    });
    inputEl?.addEventListener("change", () => {
      handleTopicInputSubmit("right");
    });
  });

  prevBtn?.addEventListener("click", (e) => {
    if (currentSpread > 1) {
      const wasOpen = indexDropdown && !indexDropdown.classList.contains("hidden");
      if (wasOpen) {
        e.stopPropagation();
        setIndexMenuOpen(true);
      }
      renderSpread(currentSpread - 1);
    }
  });

  nextBtn?.addEventListener("click", async (e) => {
    hasClickedNextSpreadBtn = true;
    const wasOpen = indexDropdown && !indexDropdown.classList.contains("hidden");
    if (wasOpen) {
      e.stopPropagation();
      setIndexMenuOpen(true);
    }
    await renderSpread(currentSpread + 1);
    maybeStartSpreadTutorial();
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

  // lege pagina invoegen
  async function insertBlankPageAfterSide(side) {
    if (isRenderingSpread) return;

    const anchorNotePage = side === "left" ? renderedLeftPage : renderedRightPage;
    if (!anchorNotePage) return;

    captureVisiblePagesToState(renderedLeftPage, renderedRightPage, { markForDeleteIfCleared: true });
    await syncChangesAndRenumber({ refreshAfterDelete: false });

    // Voorkom dat renderSpread() straks de oude Quill-inhoud terugschrijft op de verschoven paginanummers
    renderedLeftPage = null;
    renderedRightPage = null;

    const targetNotePage = anchorNotePage + 1;

    const sortedPageNums = Object.keys(notebookData.pages)
      .map((n) => parseInt(n, 10))
      .filter((n) => !Number.isNaN(n) && n >= targetNotePage)
      .sort((a, b) => b - a);

    const hasShiftedPages = sortedPageNums.length > 0;

    sortedPageNums.forEach((pageNum) => {
      const movedEntry = notebookData.pages[pageNum];
      movedEntry.page_number = pageNum + 1;
      notebookData.pages[pageNum + 1] = movedEntry;
      delete notebookData.pages[pageNum];

      if (dirtyPages.has(pageNum)) {
        dirtyPages.delete(pageNum);
        dirtyPages.add(pageNum + 1);
      }
      if (persistedPages.has(pageNum)) {
        persistedPages.delete(pageNum);
        persistedPages.add(pageNum + 1);
      }
      if (pendingDeletes.has(pageNum)) {
        pendingDeletes.delete(pageNum);
        pendingDeletes.add(pageNum + 1);
      }
    });

    // Zorg dat ingevoegde pagina leeg is
    delete notebookData.pages[targetNotePage];
    dirtyPages.delete(targetNotePage);
    pendingDeletes.delete(targetNotePage);

    persistLocalData();

    if (hasShiftedPages) {
      try {
        await fetch("/api/notebook/insert-page", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: targetNotePage }),
        });
      } catch {
        // Blijf lokaal werken als de backend nog niet draait
      }
    }

    const reserved = getIndexReservedBookPages(getIndexPages().length);
    const targetSpread = Math.ceil((targetNotePage + reserved) / 2);
    await renderSpread(targetSpread);
  }

  insertPageLeftBtn?.addEventListener("click", () => insertBlankPageAfterSide("left"));
  insertPageRightBtn?.addEventListener("click", () => insertBlankPageAfterSide("right"));

  async function deletePageSide(side) {
    const page = side === "left" ? renderedLeftPage : renderedRightPage;
    if (isRenderingSpread || !page) return;

    captureVisiblePagesToState(renderedLeftPage, renderedRightPage, { markForDeleteIfCleared: true });
    if (hasMeaningfulContent(notebookData.pages[page]) && !window.confirm(`Pagina ${page} verwijderen?`)) return;

    await syncChangesAndRenumber({ refreshAfterDelete: false });
    renderedLeftPage = renderedRightPage = null;

    const wasPersisted = persistedPages.has(page);
    delete notebookData.pages[page];
    [dirtyPages, persistedPages, pendingDeletes].forEach((s) => s.delete(page));

    const higher = getSortedPageNumbers().filter((n) => n > page);
    higher.forEach((n) => {
      notebookData.pages[n - 1] = { ...notebookData.pages[n], page_number: n - 1 };
      delete notebookData.pages[n];
      [dirtyPages, persistedPages, pendingDeletes].forEach((s) => {
        if (s.delete(n)) s.add(n - 1);
      });
    });

    persistLocalData();

    if (higher.length || wasPersisted) {
      await fetch("/api/notebook/delete-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page }),
      }).catch(() => {});
      notebookData = await loadNotebookFromBackend();
      dirtyPages.clear();
      pendingDeletes.clear();
    }

    await syncChangesAndRenumber({ refreshAfterDelete: false });
    await renderSpread(Math.max(1, Math.ceil((page + getIndexReservedBookPages(getIndexPages().length)) / 2)));
  }

  deletePageLeftBtn?.addEventListener("click", () => deletePageSide("left"));
  deletePageRightBtn?.addEventListener("click", () => deletePageSide("right"));

  // Periodiek synchroniseren, wijzigingen vastleggen en lege pagina's markeren
  setInterval(() => {
    syncChangesAndRenumber({ refreshAfterDelete: false });
  }, 10000);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      captureVisiblePagesToState(renderedLeftPage, renderedRightPage, { markForDeleteIfCleared: true });
      syncChangesAndRenumber({ useKeepalive: true, refreshAfterDelete: false });
    }
  });

  window.addEventListener("pagehide", () => {
    captureVisiblePagesToState(renderedLeftPage, renderedRightPage, { markForDeleteIfCleared: true });
    syncChangesAndRenumber({ useKeepalive: true, refreshAfterDelete: false });
  });

  // Kalender evenement toevoegen
  const addEventMenuBtn = document.getElementById("add-event-menu-btn");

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

  addEventMenuBtn?.addEventListener("click", async () => {
    setMenuOpen(false);
    captureVisiblePagesToState(renderedLeftPage, renderedRightPage, { markForDeleteIfCleared: true });
    if (dirtyPages.size > 0 || pendingDeletes.size > 0) {
      await syncChangesAndRenumber({ refreshAfterDelete: false });
    }

    window.PlannerApp = window.PlannerApp || {};
    window.PlannerApp.prepareCreateEventModal?.();

    const activePageNum =
      activeQuill === rightQuill
        ? (renderedRightPage || renderedLeftPage)
        : (renderedLeftPage || renderedRightPage);

    if (activePageNum) {
      const topic = getEffectiveTopicAtPage(activePageNum);
      const col = (topic.collection || "").trim();
      const sub = (topic.subject || "").trim();
      if (col || sub) {
        const reserved = getIndexReservedBookPages(getIndexPages().length);
        const spread = Math.ceil((activePageNum + reserved) / 2);
        window.PlannerApp.setPendingNoteFromEvent?.({
          collection_name: col,
          subject_name: sub,
          note_url: `/notitieboek/spread/${spread}?page=${activePageNum}`,
        });
      }
    }

    window.openModal?.("event-modal");
  });

  // data laden, eerste spread renderen en indexmenu-status herstellen
  (async function initNotebook() {
    notebookData = await loadNotebookFromBackend();
    await renderSpread(currentSpread, false);

    const shouldKeepIndexOpen =
      isNotebookPathname() && sessionStorage.getItem(INDEX_OPEN_KEY) === "1";
    setIndexMenuOpen(shouldKeepIndexOpen, { persist: shouldKeepIndexOpen });
  })();
});
