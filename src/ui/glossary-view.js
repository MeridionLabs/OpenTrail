function clearAndAppend(parent, ...nodes) {
  if (typeof parent.replaceChildren === "function") {
    parent.replaceChildren(...nodes);
    return;
  }
  parent.children = [...nodes];
}

function createTextCodeBlock(labelText, codeText) {
  const wrapper = document.createElement("div");
  wrapper.className = "glossary-card__example";

  const label = document.createElement("span");
  label.className = "glossary-card__label";
  label.textContent = labelText;

  const pre = document.createElement("pre");
  pre.className = "glossary-card__code";

  const code = document.createElement("code");
  code.textContent = codeText;

  pre.append(code);
  wrapper.append(label, pre);
  return wrapper;
}

function createMessageWithCommands(messagePrefix, commands, messageSuffix = "") {
  const container = document.createElement("p");
  container.className = "glossary-empty";

  const prefixNode = document.createTextNode
    ? document.createTextNode(messagePrefix)
    : messagePrefix;
  container.append(prefixNode);

  commands.forEach((cmd, index) => {
    if (index > 0) {
      const joinNode = document.createTextNode ? document.createTextNode(" and ") : " and ";
      container.append(joinNode);
    }
    const code = document.createElement("code");
    code.textContent = cmd;
    container.append(code);
  });

  if (messageSuffix) {
    const suffixNode = document.createTextNode
      ? document.createTextNode(messageSuffix)
      : messageSuffix;
    container.append(suffixNode);
  }

  return container;
}

export function safeTipHref(tipPath) {
  if (typeof tipPath !== "string") return null;
  const trimmed = tipPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("//")) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return null;

  const normalized = trimmed.replace(/^\.?\//, "");
  if (!normalized) return null;

  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "..")) return null;

  return `./${normalized}`;
}

export function normalizeGlossaryTerms(rawTerms) {
  if (!Array.isArray(rawTerms)) return [];
  return rawTerms.filter(
    (entry) =>
      entry &&
      typeof entry === "object" &&
      typeof entry.slug === "string" &&
      entry.slug.trim().length > 0 &&
      typeof entry.term === "string" &&
      entry.term.trim().length > 0 &&
      typeof entry.definition === "string" &&
      entry.definition.trim().length > 0
  );
}

export function normalizeTips(rawTips) {
  if (!Array.isArray(rawTips)) return [];
  return rawTips
    .filter(
      (tip) =>
        tip &&
        typeof tip === "object" &&
        typeof tip.title === "string" &&
        tip.title.trim().length > 0 &&
        safeTipHref(tip.path) !== null
    )
    .map((tip) => ({
      slug: typeof tip.slug === "string" ? tip.slug : "",
      title: tip.title.trim(),
      path: tip.path.trim(),
      href: safeTipHref(tip.path)
    }));
}

export function filterGlossaryTerms(terms, query) {
  const safeTerms = Array.isArray(terms) ? terms : [];
  const normalizedQuery = typeof query === "string" ? query.trim().toLowerCase() : "";

  if (!normalizedQuery) {
    return [...safeTerms];
  }

  const ranked = [];

  for (let index = 0; index < safeTerms.length; index += 1) {
    const entry = safeTerms[index];
    const termLower = (entry.term || "").toLowerCase();
    const defLower = (entry.definition || "").toLowerCase();
    const slugLower = (entry.slug || "").toLowerCase();

    let rank = -1;
    if (termLower === normalizedQuery || slugLower === normalizedQuery) {
      rank = 0;
    } else if (termLower.startsWith(normalizedQuery)) {
      rank = 1;
    } else if (termLower.includes(normalizedQuery)) {
      rank = 2;
    } else if (slugLower.includes(normalizedQuery)) {
      rank = 3;
    } else if (defLower.includes(normalizedQuery)) {
      rank = 4;
    }

    if (rank !== -1) {
      ranked.push({ entry, rank, index });
    }
  }

  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return ranked.map((item) => item.entry);
}

export function GlossaryCard(entry, options = {}) {
  const {
    termMap = new Map(),
    isHighlighted = false,
    idPrefix = "glossary",
    onSelectRelated
  } = options;

  const headingId = `${idPrefix}-heading-${entry.slug}`;
  const card = document.createElement("article");
  card.id = `${idPrefix}-term-${entry.slug}`;
  card.className = isHighlighted ? "glossary-card glossary-card--highlighted" : "glossary-card";
  card.dataset.termSlug = entry.slug;
  card.setAttribute("aria-labelledby", headingId);

  const heading = document.createElement("h3");
  heading.id = headingId;
  heading.className = "glossary-card__term";
  heading.tabIndex = -1;
  heading.textContent = entry.term;

  const definition = document.createElement("p");
  definition.className = "glossary-card__definition";
  definition.textContent = entry.definition;

  card.append(heading, definition);

  if (typeof entry.example === "string" && entry.example.trim().length > 0) {
    card.append(createTextCodeBlock("Example", entry.example.trim()));
  }

  const relatedSlugs = Array.isArray(entry.related)
    ? [...new Set(entry.related.filter((slug) => typeof slug === "string" && slug.trim().length > 0))]
    : [];

  if (relatedSlugs.length > 0) {
    const relatedSection = document.createElement("div");
    relatedSection.className = "glossary-card__related";

    const relatedLabel = document.createElement("span");
    relatedLabel.className = "glossary-card__label";
    relatedLabel.textContent = "Related terms";

    const chipList = document.createElement("ul");
    chipList.className = "glossary-card__chips";
    chipList.setAttribute("aria-label", `Related terms for ${entry.term}`);

    for (const relatedSlug of relatedSlugs) {
      const target = termMap.get(relatedSlug);
      const item = document.createElement("li");
      const chip = document.createElement("button");
      chip.type = "button";
      chip.dataset.termSlug = relatedSlug;

      if (target) {
        chip.className = "glossary-chip";
        chip.textContent = target.term;
        chip.setAttribute("aria-label", `Jump to related term: ${target.term}`);
      } else {
        chip.className = "glossary-chip glossary-chip--unindexed";
        chip.textContent = relatedSlug;
        chip.setAttribute(
          "aria-label",
          `Search glossary for related term: ${relatedSlug} (no dedicated entry yet)`
        );
        chip.setAttribute("title", "No dedicated entry yet — click to search mentions");
      }

      if (typeof onSelectRelated === "function") {
        chip.addEventListener("click", () => onSelectRelated(relatedSlug));
      }

      item.append(chip);
      chipList.append(item);
    }

    relatedSection.append(relatedLabel, chipList);
    card.append(relatedSection);
  }

  const authorText =
    typeof entry.author === "string" && entry.author.trim().length > 0
      ? entry.author.trim().replace(/^@/, "")
      : "";

  if (authorText) {
    const author = document.createElement("p");
    author.className = "glossary-card__author";
    author.textContent = `Author: @${authorText}`;
    card.append(author);
  }

  return card;
}

export function createGlossaryView(options = {}) {
  const { idPrefix = "glossary" } = options;

  let terms = normalizeGlossaryTerms(options.terms);
  let tips = normalizeTips(options.tips);
  let glossaryError = typeof options.glossaryError === "string" ? options.glossaryError : "";
  let tipsError = typeof options.tipsError === "string" ? options.tipsError : "";
  let highlightedSlug = null;

  const termMap = new Map();
  const cardHeadingBySlug = new Map();

  function rebuildTermMap() {
    termMap.clear();
    for (const entry of terms) {
      termMap.set(entry.slug, entry);
    }
  }
  rebuildTermMap();

  const root = document.createElement("div");
  root.className = "glossary-view";

  const controls = document.createElement("div");
  controls.className = "glossary-controls";

  const searchLabel = document.createElement("label");
  searchLabel.className = "glossary-search__label";
  searchLabel.htmlFor = `${idPrefix}-search`;
  searchLabel.setAttribute("for", `${idPrefix}-search`);
  searchLabel.textContent = "Search Git glossary terms";

  const searchRow = document.createElement("div");
  searchRow.className = "glossary-search__row";

  const searchInput = document.createElement("input");
  searchInput.id = `${idPrefix}-search`;
  searchInput.className = "glossary-search__input";
  searchInput.type = "search";
  searchInput.name = "glossary-search";
  searchInput.autocomplete = "off";
  searchInput.setAttribute("placeholder", "Search by term or definition...");
  searchInput.setAttribute("aria-describedby", `${idPrefix}-count`);

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "glossary-search__clear";
  clearButton.textContent = "Clear";
  clearButton.hidden = true;
  clearButton.setAttribute("aria-label", "Clear glossary search");

  searchRow.append(searchInput, clearButton);

  const countElement = document.createElement("p");
  countElement.id = `${idPrefix}-count`;
  countElement.className = "glossary-controls__count";
  countElement.setAttribute("role", "status");
  countElement.setAttribute("aria-live", "polite");

  controls.append(searchLabel, searchRow, countElement);

  const resultsContainer = document.createElement("div");
  resultsContainer.className = "glossary-results";

  const tipsSection = document.createElement("section");
  tipsSection.className = "tips-section";
  tipsSection.setAttribute("aria-labelledby", `${idPrefix}-tips-heading`);

  const tipsHeading = document.createElement("h3");
  tipsHeading.id = `${idPrefix}-tips-heading`;
  tipsHeading.className = "tips-section__heading";
  tipsHeading.textContent = "Contributor Tips";

  const tipsBody = document.createElement("div");
  tipsBody.className = "tips-section__body";
  tipsSection.append(tipsHeading, tipsBody);

  root.append(controls, resultsContainer, tipsSection);

  function renderTips() {
    if (tipsError) {
      clearAndAppend(
        tipsBody,
        createMessageWithCommands(
          "Contributor tips index not built yet. Run ",
          ["npm run build:index", "npm run serve"],
          "."
        )
      );
      return;
    }

    if (tips.length === 0) {
      clearAndAppend(
        tipsBody,
        createMessageWithCommands("No contributor tips indexed yet. Run ", ["npm run build:index"], ".")
      );
      return;
    }

    const list = document.createElement("ul");
    list.className = "tips-list";

    for (const tip of tips) {
      const item = document.createElement("li");
      item.className = "tips-list__item";

      const link = document.createElement("a");
      link.className = "tips-list__link";
      link.href = tip.href;
      link.setAttribute("href", tip.href);

      const titleSpan = document.createElement("span");
      titleSpan.className = "tips-list__title";
      titleSpan.textContent = tip.title;

      const arrow = document.createElement("span");
      arrow.className = "tips-list__arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";

      link.append(titleSpan, arrow);
      item.append(link);
      list.append(item);
    }

    clearAndAppend(tipsBody, list);
  }

  function renderResults(customAnnouncement = "") {
    cardHeadingBySlug.clear();
    const rawQuery = typeof searchInput.value === "string" ? searchInput.value : "";
    const trimmedQuery = rawQuery.trim();
    clearButton.hidden = trimmedQuery.length === 0;

    if (glossaryError) {
      searchInput.disabled = true;
      clearButton.hidden = true;
      countElement.textContent = "Glossary index is not available yet.";
      clearAndAppend(
        resultsContainer,
        createMessageWithCommands(
          "Glossary index not built yet. Run ",
          ["npm run build:index", "npm run serve"],
          "."
        )
      );
      return [];
    }

    searchInput.disabled = false;

    if (terms.length === 0) {
      countElement.textContent = "0 glossary terms indexed.";
      clearAndAppend(
        resultsContainer,
        createMessageWithCommands("No glossary terms indexed yet. Run ", ["npm run build:index"], ".")
      );
      return [];
    }

    const matches = filterGlossaryTerms(terms, trimmedQuery);

    if (customAnnouncement) {
      countElement.textContent = customAnnouncement;
    } else if (!trimmedQuery) {
      const noun = terms.length === 1 ? "term" : "terms";
      countElement.textContent = `Showing ${terms.length} of ${terms.length} glossary ${noun}.`;
    } else if (matches.length === 0) {
      countElement.textContent = `No glossary terms match "${trimmedQuery}".`;
    } else {
      const noun = terms.length === 1 ? "term" : "terms";
      countElement.textContent = `Showing ${matches.length} of ${terms.length} glossary ${noun} for "${trimmedQuery}".`;
    }

    if (matches.length === 0) {
      const emptyBox = document.createElement("div");
      emptyBox.className = "glossary-empty";

      const emptyText = document.createElement("p");
      emptyText.textContent = `No glossary terms match "${trimmedQuery}". Try another keyword or clear your search.`;

      const resetButton = document.createElement("button");
      resetButton.type = "button";
      resetButton.className = "glossary-empty__reset";
      resetButton.textContent = "Show all terms";
      resetButton.addEventListener("click", () => clearSearch(true));

      emptyBox.append(emptyText, resetButton);
      clearAndAppend(resultsContainer, emptyBox);
      return matches;
    }

    const grid = document.createElement("div");
    grid.className = "glossary-grid";

    for (const entry of matches) {
      const card = GlossaryCard(entry, {
        termMap,
        isHighlighted: entry.slug === highlightedSlug,
        idPrefix,
        onSelectRelated: selectRelated
      });
      const heading = card.children?.find?.((child) => child.className === "glossary-card__term");
      if (heading) {
        cardHeadingBySlug.set(entry.slug, heading);
      }
      grid.append(card);
    }

    clearAndAppend(resultsContainer, grid);
    return matches;
  }

  function clearSearch(focusInput = false) {
    searchInput.value = "";
    lastInputValue = "";
    highlightedSlug = null;
    renderResults();
    if (focusInput && typeof searchInput.focus === "function") {
      searchInput.focus();
    }
  }

  function setSearch(query) {
    const nextValue = typeof query === "string" ? query : "";
    searchInput.value = nextValue;
    lastInputValue = nextValue;
    highlightedSlug = null;
    return renderResults();
  }

  function selectRelated(slug) {
    if (typeof slug !== "string" || !slug.trim()) return [];
    const target = termMap.get(slug);

    if (target) {
      searchInput.value = target.term;
      lastInputValue = target.term;
      highlightedSlug = target.slug;
      const matches = filterGlossaryTerms(terms, target.term);
      const noun = terms.length === 1 ? "term" : "terms";
      renderResults(
        `Jumped to ${target.term}. Showing ${matches.length} of ${terms.length} glossary ${noun}.`
      );
      const heading = cardHeadingBySlug.get(target.slug);
      if (heading) {
        if (typeof heading.scrollIntoView === "function") {
          heading.scrollIntoView({ block: "nearest" });
        }
        if (typeof heading.focus === "function") {
          heading.focus();
        }
      }
      return matches;
    }

    const fallbackQuery = slug.replaceAll("-", " ");
    searchInput.value = fallbackQuery;
    lastInputValue = fallbackQuery;
    highlightedSlug = null;
    const matches = filterGlossaryTerms(terms, fallbackQuery);
    const noun = terms.length === 1 ? "term" : "terms";
    renderResults(
      `No dedicated entry for "${slug}" yet. Showing ${matches.length} of ${terms.length} glossary ${noun}.`
    );
    if (matches.length > 0) {
      const firstHeading = cardHeadingBySlug.get(matches[0].slug);
      if (firstHeading) {
        if (typeof firstHeading.scrollIntoView === "function") {
          firstHeading.scrollIntoView({ block: "nearest" });
        }
        if (typeof firstHeading.focus === "function") {
          firstHeading.focus();
        }
      }
    } else if (typeof searchInput.focus === "function") {
      searchInput.focus();
    }
    return matches;
  }

  function updateData(nextData = {}) {
    if (Object.hasOwn(nextData, "terms")) {
      terms = normalizeGlossaryTerms(nextData.terms);
      rebuildTermMap();
    }
    if (Object.hasOwn(nextData, "tips")) {
      tips = normalizeTips(nextData.tips);
    }
    if (Object.hasOwn(nextData, "glossaryError")) {
      glossaryError = typeof nextData.glossaryError === "string" ? nextData.glossaryError : "";
    }
    if (Object.hasOwn(nextData, "tipsError")) {
      tipsError = typeof nextData.tipsError === "string" ? nextData.tipsError : "";
    }
    highlightedSlug = null;
    renderResults();
    renderTips();
  }

  let lastInputValue = "";
  function handleSearchChange() {
    const current = typeof searchInput.value === "string" ? searchInput.value : "";
    if (current === lastInputValue && highlightedSlug === null) return;
    lastInputValue = current;
    highlightedSlug = null;
    renderResults();
  }

  searchInput.addEventListener("input", handleSearchChange);
  searchInput.addEventListener("search", handleSearchChange);
  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && searchInput.value) {
      event.preventDefault?.();
      lastInputValue = "";
      clearSearch(true);
    }
  });
  clearButton.addEventListener("click", () => {
    lastInputValue = "";
    clearSearch(true);
  });

  renderResults();
  renderTips();

  return {
    element: root,
    searchInput,
    countElement,
    clearButton,
    setSearch,
    clearSearch,
    selectRelated,
    updateData
  };
}

export async function loadGlossaryData(fetchImpl = globalThis.fetch, options = {}) {
  const {
    glossaryUrl = "./generated/glossary-index.json",
    tipsUrl = "./generated/tips-index.json"
  } = options;

  if (typeof fetchImpl !== "function") {
    return {
      terms: [],
      tips: [],
      glossaryError: "Fetch API is unavailable.",
      tipsError: "Fetch API is unavailable."
    };
  }

  const [glossaryOutcome, tipsOutcome] = await Promise.allSettled([
    fetchJson(fetchImpl, glossaryUrl),
    fetchJson(fetchImpl, tipsUrl)
  ]);

  let terms = [];
  let glossaryError = "";
  if (glossaryOutcome.status === "fulfilled") {
    if (glossaryOutcome.value && Array.isArray(glossaryOutcome.value.terms)) {
      terms = normalizeGlossaryTerms(glossaryOutcome.value.terms);
    } else {
      glossaryError = "Glossary index format is invalid.";
    }
  } else {
    glossaryError = glossaryOutcome.reason?.message || "Glossary index could not be loaded.";
  }

  let tips = [];
  let tipsError = "";
  if (tipsOutcome.status === "fulfilled") {
    if (tipsOutcome.value && Array.isArray(tipsOutcome.value.tips)) {
      tips = normalizeTips(tipsOutcome.value.tips);
    } else {
      tipsError = "Tips index format is invalid.";
    }
  } else {
    tipsError = tipsOutcome.reason?.message || "Tips index could not be loaded.";
  }

  return { terms, tips, glossaryError, tipsError };
}

async function fetchJson(fetchImpl, url) {
  const response = await fetchImpl(url);
  if (!response || !response.ok) {
    throw new Error(`HTTP ${response?.status ?? "error"}`);
  }
  return response.json();
}

export async function mountGlossaryView(container, options = {}) {
  if (!container) return null;
  const data = await loadGlossaryData(options.fetch, options);
  const view = createGlossaryView({
    ...data,
    idPrefix: options.idPrefix || "glossary"
  });
  clearAndAppend(container, view.element);
  return view;
}
