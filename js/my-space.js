/* =========================================================
  CINEVRA - js/my-space.js
   My Lists page: create, edit, delete custom lists
   ========================================================= */

// DOM references
let listsGrid, listDetailGrid, emptyState;
let myListsHead, listDetailHead, backupRestoreSection, wrappedSection;
let createListBtn, emptyCreateBtn;
let shareListBtn, editListBtn, backToListsBtn;
let listDetailTitle, listDetailMeta;
let currentView = 'grid'; // 'grid' or 'detail'
let currentListId = null;

// State untuk CSV import
let csvAbortController = null;
let csvPreviewState = null;

/**
 * Init: setup DOM refs dan event listeners
 */
function init() {
  listsGrid = document.getElementById('listsGrid');
  listDetailGrid = document.getElementById('listDetailGrid');
  emptyState = document.getElementById('emptyState');
  myListsHead = document.getElementById('myListsHead');
  listDetailHead = document.getElementById('listDetailHead');
  backupRestoreSection = document.getElementById('backupRestoreSection');
  wrappedSection = document.getElementById('wrappedSection');
  createListBtn = document.getElementById('createListBtn');
  emptyCreateBtn = document.getElementById('emptyCreateBtn');
  shareListBtn = document.getElementById('shareListBtn');
  editListBtn = document.getElementById('editListBtn');
  backToListsBtn = document.getElementById('backToListsBtn');
  listDetailTitle = document.getElementById('listDetailTitle');
  listDetailMeta = document.getElementById('listDetailMeta');

  // check URL parameter untuk list detail
  const params = new URLSearchParams(window.location.search);
  const listId = params.get('list');

  if (listId) {
    renderListDetail(listId);
  } else {
    renderListsGrid();
  }

  // event listeners
  if (createListBtn) createListBtn.addEventListener('click', handleCreateList);
  if (emptyCreateBtn) emptyCreateBtn.addEventListener('click', handleCreateList);
  if (shareListBtn) shareListBtn.addEventListener('click', () => handleShareList(currentListId));
  if (editListBtn) editListBtn.addEventListener('click', () => handleEditList(currentListId));
  if (backToListsBtn) backToListsBtn.addEventListener('click', () => {
    window.history.pushState(null, '', 'my-space.html');
    renderListsGrid();
  });

  // auto-refresh saat lists berubah
  window.addEventListener('lists:change', () => {
    if (currentView === 'grid') {
      renderListsGrid();
    } else if (currentView === 'detail' && currentListId) {
      renderListDetail(currentListId);
    }
  });

  initWrappedSection();
  initCsvExportButtons();
  initCsvImportSection();
}

function initCsvExportButtons() {
  const watchlistBtn = document.getElementById('csvExportWatchlistBtn');
  const diaryBtn = document.getElementById('csvExportDiaryBtn');

  if (watchlistBtn) {
    watchlistBtn.addEventListener('click', () => {
      const items = typeof getWatchlist === 'function' ? getWatchlist() : [];
      if (!items.length) {
        showToast('Your Watchlist is empty');
        return;
      }
      downloadCsvFile(buildWatchlistCsv(items), 'cinevra-watchlist.csv');
      showToast(`Exported ${items.length} ${items.length === 1 ? 'title' : 'titles'} to CSV`);
    });
  }

  if (diaryBtn) {
    diaryBtn.addEventListener('click', () => {
      const entries = typeof getDiaryEntries === 'function' ? getDiaryEntries() : [];
      if (!entries.length) {
        showToast('Your Watching Diary is empty');
        return;
      }
      downloadCsvFile(buildDiaryCsv(entries), 'cinevra-diary.csv');
      showToast(`Exported ${entries.length} diary ${entries.length === 1 ? 'entry' : 'entries'} to CSV`);
    });
  }
}

/**
 * Render grid view dengan semua lists
 */
function renderListsGrid() {
  currentView = 'grid';
  currentListId = null;

  // show/hide sections
  if (myListsHead) myListsHead.hidden = false;
  if (listDetailHead) listDetailHead.hidden = true;
  if (listsGrid) listsGrid.hidden = false;
  if (listDetailGrid) listDetailGrid.hidden = true;
  if (wrappedSection) wrappedSection.hidden = false;
  if (backupRestoreSection) backupRestoreSection.hidden = false;

  const lists = getCustomLists();

  if (lists.length === 0) {
    if (listsGrid) listsGrid.innerHTML = '';
    if (emptyState) emptyState.hidden = false;
    return;
  }

  if (emptyState) emptyState.hidden = true;
  if (!listsGrid) return;

  listsGrid.innerHTML = '';
  lists.forEach(list => {
    const card = createListCard(list);
    listsGrid.appendChild(card);
  });
}

/**
 * Membuat card untuk satu list
 */
function createListCard(list) {
  const card = document.createElement('article');
  card.className = 'list-card';
  card.setAttribute('data-list-id', list.id);

  // preview posters
  const preview = document.createElement('div');
  preview.className = 'list-card__preview';

  if (list.items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'list-card__empty';
    empty.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path>
        <rect x="9" y="3" width="6" height="4" rx="1"></rect>
      </svg>
      <span>Empty list</span>
    `;
    preview.appendChild(empty);
  } else {
    // ambil max 4 poster
    const posters = list.items.slice(0, 4);
    posters.forEach(item => {
      const posterUrl = getImageUrl(item.posterPath, 'posterSmall');
      if (!posterUrl) {
        // item tanpa poster (misalnya hasil import list lama), isi slot kosong
        // daripada bikin <img src="null"> yang request ke /null
        const slot = document.createElement('div');
        slot.className = 'list-card__poster-empty';
        preview.appendChild(slot);
        return;
      }
      const img = document.createElement('img');
      img.src = posterUrl;
      img.alt = item.title || '';
      attachImageFallback(img);
      preview.appendChild(img);
    });
  }

  card.appendChild(preview);

  // info
  const info = document.createElement('div');
  info.className = 'list-card__info';

  const name = document.createElement('h3');
  name.className = 'list-card__name';
  name.textContent = list.name;

  const meta = document.createElement('p');
  meta.className = 'list-card__meta';
  const itemCount = list.items.length;
  const itemText = itemCount === 1 ? 'item' : 'items';
  meta.textContent = `${itemCount} ${itemText}`;

  info.appendChild(name);
  info.appendChild(meta);
  card.appendChild(info);

  // actions
  const actions = document.createElement('div');
  actions.className = 'list-card__actions';

  const shareBtn = document.createElement('button');
  shareBtn.className = 'btn-icon';
  shareBtn.setAttribute('aria-label', `Share ${list.name}`);
  shareBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <circle cx="18" cy="5" r="3"></circle>
    <circle cx="6" cy="12" r="3"></circle>
    <circle cx="18" cy="19" r="3"></circle>
    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
  </svg>`;
  shareBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handleShareList(list.id);
  });

  const editBtn = document.createElement('button');
  editBtn.className = 'btn-icon';
  editBtn.setAttribute('aria-label', `Edit ${list.name}`);
  editBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>
  </svg>`;
  editBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handleEditList(list.id);
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'btn-icon';
  deleteBtn.setAttribute('aria-label', `Delete ${list.name}`);
  deleteBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z"></path>
  </svg>`;
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handleDeleteList(list.id);
  });

  actions.appendChild(shareBtn);
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  card.appendChild(actions);

  // click card untuk buka detail
  card.addEventListener('click', (e) => {
    if (!e.target.closest('.list-card__actions')) {
      window.history.pushState(null, '', `my-space.html?list=${list.id}`);
      renderListDetail(list.id);
    }
  });

  return card;
}

/**
 * Render detail view untuk satu list
 */
async function renderListDetail(listId) {
  const list = getCustomList(listId);
  if (!list) {
    // list tidak ditemukan, redirect ke grid
    window.location.href = 'my-space.html';
    return;
  }

  currentView = 'detail';
  currentListId = listId;

  // show/hide sections
  if (myListsHead) myListsHead.hidden = true;
  if (listDetailHead) listDetailHead.hidden = false;
  if (listsGrid) listsGrid.hidden = true;
  if (listDetailGrid) listDetailGrid.hidden = false;
  if (emptyState) emptyState.hidden = true;
  if (wrappedSection) wrappedSection.hidden = true;
  if (backupRestoreSection) backupRestoreSection.hidden = true;

  // update header
  if (listDetailTitle) listDetailTitle.textContent = list.name;
  if (listDetailMeta) {
    const itemCount = list.items.length;
    const itemText = itemCount === 1 ? 'item' : 'items';
    listDetailMeta.textContent = `${itemCount} ${itemText}`;
  }

  if (!listDetailGrid) return;

  // show loading
  renderCardSkeletons(listDetailGrid, Math.min(list.items.length, 8));

  // fetch movie data dari TMDB
  const itemsWithData = await Promise.all(
    list.items.map(async item => {
      try {
        const data = item.type === 'movie' 
          ? await fetchMovieDetails(item.id)
          : await fetchTVDetails(item.id);
        return { ...item, ...data };
      } catch (error) {
        console.error(`Failed to fetch ${item.type} ${item.id}:`, error);
        return item; // fallback ke data yang ada
      }
    })
  );

  // render cards
  listDetailGrid.innerHTML = '';
  itemsWithData.forEach(item => {
    const card = createMovieCard(item);
    
    // tambahkan remove button
    const removeBtn = document.createElement('button');
    removeBtn.className = 'movie-card__watch-btn';
    removeBtn.setAttribute('aria-label', `Remove ${item.title || item.name} from list`);
    removeBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <line x1="18" y1="6" x2="6" y2="18"></line>
      <line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>`;
    
    removeBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await removeFromCustomList(listId, item.id, item.type);
      showToast('Removed from list', { actionLabel: 'Undo', onAction: async () => { await addToCustomList(listId, item); } });
    });

    const posterWrap = card.querySelector('.movie-card__poster');
    if (posterWrap) {
      posterWrap.appendChild(removeBtn);
    }

    listDetailGrid.appendChild(card);
  });

  // empty state jika tidak ada items
  if (itemsWithData.length === 0) {
    const emptyMessage = document.createElement('div');
    emptyMessage.className = 'state-block';
    emptyMessage.style.gridColumn = '1 / -1';
    emptyMessage.innerHTML = `
      <svg class="state-block__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path>
        <rect x="9" y="3" width="6" height="4" rx="1"></rect>
      </svg>
      <h2 class="state-block__title">This list is empty</h2>
      <p class="state-block__desc">Add movies and shows from detail pages to fill this list.</p>
    `;
    listDetailGrid.appendChild(emptyMessage);
  }
}

/**
 * Handle create list
 */
function handleCreateList() {
  openNameDialog({
    title: 'Create New List',
    confirmLabel: 'Create',
    onSubmit: async (name) => {
      const result = await createCustomList(name);
      if (result.error) return result.error;
      showToast(`List "${result.list.name}" created`);
      return null; // success, close dialog
    }
  });
}

/**
 * Handle edit list name
 */
function handleEditList(listId) {
  const list = getCustomList(listId);
  if (!list) return;

  openNameDialog({
    title: 'Rename List',
    initial: list.name,
    confirmLabel: 'Save',
    onSubmit: async (name) => {
      const result = await renameCustomList(listId, name);
      if (result.error) return result.error;
      showToast('List renamed');
      return null;
    }
  });
}

/**
 * Handle delete list
 */
async function handleDeleteList(listId) {
  const list = getCustomList(listId);
  if (!list) return;

  if (!confirm(`Delete "${list.name}"? This cannot be undone.`)) return;

  const snapshot = await deleteCustomList(listId);
  showToast(`List "${list.name}" deleted`, {
    actionLabel: 'Undo',
    onAction: async () => { await restoreCustomLists(snapshot); },
  });

  // jika sedang di detail view list yang dihapus, redirect ke grid
  if (currentListId === listId) {
    window.history.pushState(null, '', 'my-space.html');
    renderListsGrid();
  }
}

/**
 * Handle share list
 */
function handleShareList(listId) {
  openShareModal(listId);
}

/* =========================================================
   BACKUP & RESTORE — IMPORT CSV (LETTERBOXD / IMDB)
   ========================================================= */

function initCsvImportSection() {
  const fileInput = document.getElementById('csvImportFile');
  if (!fileInput || typeof parseImportCsv !== 'function') return;

  const noticeEl = document.getElementById('csvImportNotice');
  const progressWrap = document.getElementById('csvImportProgress');
  const progressText = document.getElementById('csvImportProgressText');
  const barFill = document.getElementById('csvImportBarFill');
  const cancelBtn = document.getElementById('csvImportCancelBtn');
  const previewWrap = document.getElementById('csvImportPreview');
  const formatBadge = document.getElementById('csvImportFormatBadge');
  const matchedCountEl = document.getElementById('csvImportMatchedCount');
  const unmatchedCountEl = document.getElementById('csvImportUnmatchedCount');
  const sampleList = document.getElementById('csvImportSampleList');
  const unmatchedDetails = document.getElementById('csvImportUnmatchedDetails');
  const unmatchedSummary = document.getElementById('csvImportUnmatchedSummary');
  const unmatchedList = document.getElementById('csvImportUnmatchedList');
  const destWatchlist = document.getElementById('csvDestWatchlist');
  const destList = document.getElementById('csvDestList');
  const listNameWrap = document.getElementById('csvImportListNameWrap');
  const listNameInput = document.getElementById('csvImportListName');
  const personalCheckbox = document.getElementById('csvImportPersonal');
  const errorEl = document.getElementById('csvImportError');
  const applyBtn = document.getElementById('csvImportApplyBtn');
  const resetBtn = document.getElementById('csvImportResetBtn');

  function setNotice(text, isWarning = false) {
    if (!noticeEl) return;
    noticeEl.textContent = text || '';
    noticeEl.hidden = !text;
    noticeEl.classList.toggle('csv-import__notice--warn', Boolean(isWarning));
  }

  function setError(text) {
    if (!errorEl) return;
    errorEl.textContent = text || '';
    errorEl.hidden = !text;
  }

  function resetUi(keepNotice = false) {
    if (csvAbortController) {
      csvAbortController.abort();
      csvAbortController = null;
    }
    csvPreviewState = null;
    fileInput.value = '';
    if (!keepNotice) setNotice('');
    setError('');
    if (progressWrap) progressWrap.hidden = true;
    if (previewWrap) previewWrap.hidden = true;
    if (barFill) barFill.style.width = '0%';
  }

  function syncDestinationUi() {
    const isList = Boolean(destList && destList.checked);
    if (listNameWrap) listNameWrap.hidden = !isList;
  }

  if (destWatchlist) destWatchlist.addEventListener('change', syncDestinationUi);
  if (destList) destList.addEventListener('change', syncDestinationUi);

  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      if (csvAbortController) {
        csvAbortController.abort();
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => resetUi(false));
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    // batalkan proses sebelumnya kalau masih jalan
    if (csvAbortController) csvAbortController.abort();
    csvPreviewState = null;
    setNotice('');
    setError('');
    if (previewWrap) previewWrap.hidden = true;

    let text = '';
    try {
      text = await file.text();
    } catch {
      setNotice('Could not read the selected file. Please try again.', true);
      fileInput.value = '';
      return;
    }

    const parsed = parseImportCsv(text, { fileName: file.name });
    if (parsed.error) {
      setNotice(parsed.error, true);
      fileInput.value = '';
      return;
    }

    if (parsed.truncated) {
      setNotice(
        `This file has ${parsed.totalRows.toLocaleString()} rows. Only the first ${parsed.maxRows.toLocaleString()} rows will be matched and imported.`,
        true
      );
    }

    const total = parsed.entries.length;
    if (progressWrap) progressWrap.hidden = false;
    if (progressText) progressText.textContent = `Matching 0 of ${total}...`;
    if (barFill) barFill.style.width = '0%';

    const controller = new AbortController();
    csvAbortController = controller;

    const matchResult = await matchCsvEntries(parsed.entries, {
      concurrency: 4,
      signal: controller.signal,
      onProgress: ({ completed, total: count }) => {
        if (controller.signal.aborted) return;
        if (progressText) progressText.textContent = `Matching ${completed} of ${count}...`;
        if (barFill) {
          const pct = count ? Math.round((completed / count) * 100) : 100;
          barFill.style.width = `${pct}%`;
        }
      },
    });

    if (csvAbortController === controller) csvAbortController = null;
    if (progressWrap) progressWrap.hidden = true;

    if (matchResult.aborted) {
      setNotice('Import cancelled.');
      fileInput.value = '';
      return;
    }

    csvPreviewState = {
      parsed,
      matched: matchResult.matched,
      unmatched: matchResult.unmatched,
    };

    renderCsvPreview();
  });

  function renderCsvPreview() {
    if (!csvPreviewState || !previewWrap) return;
    const { parsed, matched, unmatched } = csvPreviewState;

    const sourceLabel = parsed.format === 'letterboxd' ? 'Letterboxd' : 'IMDb';
    const subLabel = parsed.subType
      ? parsed.subType.charAt(0).toUpperCase() + parsed.subType.slice(1)
      : 'CSV';
    if (formatBadge) formatBadge.textContent = `${sourceLabel} · ${subLabel}`;
    if (matchedCountEl) matchedCountEl.textContent = String(matched.length);
    if (unmatchedCountEl) unmatchedCountEl.textContent = String(unmatched.length);

    if (listNameInput) {
      listNameInput.value = `${sourceLabel} Import`;
    }
    if (destWatchlist) destWatchlist.checked = true;
    syncDestinationUi();

    // render maksimal 8 contoh baris yang cocok pakai textContent (aman dari XSS)
    if (sampleList) {
      sampleList.replaceChildren();
      const sampleRows = matched.slice(0, 8);
      if (sampleRows.length === 0) {
        const li = document.createElement('li');
        li.className = 'csv-import__row csv-import__row--empty';
        li.textContent = 'No titles from this file could be matched on TMDB.';
        sampleList.appendChild(li);
      } else {
        sampleRows.forEach(({ entry, item }) => {
          const li = document.createElement('li');
          li.className = 'csv-import__row';

          const main = document.createElement('span');
          main.className = 'csv-import__row-title';
          main.textContent = item.title;

          const meta = document.createElement('span');
          meta.className = 'csv-import__row-meta';
          const parts = [
            item.type === 'movie' ? 'Movie' : 'TV',
            item.year || entry.year,
            entry.rating ? `${entry.rating}/10` : '',
            entry.watchedOn || '',
          ].filter(Boolean);
          meta.textContent = parts.join(' · ');

          li.append(main, meta);
          sampleList.appendChild(li);
        });
        if (matched.length > sampleRows.length) {
          const more = document.createElement('li');
          more.className = 'csv-import__row csv-import__row--more';
          more.textContent = `+ ${matched.length - sampleRows.length} more matched titles`;
          sampleList.appendChild(more);
        }
      }
    }

    if (unmatchedDetails && unmatchedList && unmatchedSummary) {
      unmatchedDetails.hidden = unmatched.length === 0;
      unmatchedDetails.open = false;
      unmatchedSummary.textContent = `Show ${unmatched.length} unmatched ${unmatched.length === 1 ? 'title' : 'titles'}`;
      unmatchedList.replaceChildren();
      unmatched.slice(0, 50).forEach(({ entry }) => {
        const li = document.createElement('li');
        li.textContent = entry.year ? `${entry.title} (${entry.year})` : entry.title;
        unmatchedList.appendChild(li);
      });
      if (unmatched.length > 50) {
        const li = document.createElement('li');
        li.textContent = `+ ${unmatched.length - 50} more`;
        unmatchedList.appendChild(li);
      }
    }

    if (applyBtn) {
      applyBtn.disabled = matched.length === 0;
      applyBtn.textContent = matched.length === 1
        ? 'Import 1 title'
        : `Import ${matched.length} titles`;
    }

    previewWrap.hidden = false;
  }

  if (applyBtn) {
    applyBtn.addEventListener('click', async () => {
      if (!csvPreviewState || !csvPreviewState.matched.length) return;
      setError('');

      const destination = destList && destList.checked ? 'list' : 'watchlist';
      const listName = listNameInput ? listNameInput.value.trim() : '';
      const importPersonal = Boolean(personalCheckbox && personalCheckbox.checked);

      applyBtn.disabled = true;
      const originalLabel = applyBtn.textContent;
      applyBtn.textContent = 'Importing...';

      try {
        const result = await applyCsvImport(csvPreviewState.matched, {
          destination,
          listName,
          importPersonal,
        });

        if (result.error) {
          setError(result.error);
          applyBtn.disabled = false;
          applyBtn.textContent = originalLabel;
          return;
        }

        const targetDesc = result.destination === 'list' && result.list
          ? `list "${result.list.name}"`
          : 'Watchlist';
        const personalSuffix = result.personalUpdated
          ? ` and merged ${result.personalUpdated} diary ${result.personalUpdated === 1 ? 'entry' : 'entries'}`
          : '';
        const summary = `Imported ${result.totalUnique} ${result.totalUnique === 1 ? 'title' : 'titles'} to ${targetDesc}${personalSuffix}.`;

        resetUi(true);
        setNotice(summary);
        if (typeof refreshWrappedSection === 'function') refreshWrappedSection();
        if (typeof showToast === 'function') showToast(summary);
      } catch (error) {
        setError(error?.message || 'Could not complete import. Please try again.');
        applyBtn.disabled = false;
        applyBtn.textContent = originalLabel;
      }
    });
  }
}

/* =========================================================
   YEAR IN REVIEW (CINEVRA WRAPPED)
   ========================================================= */

let wrappedCurrentSummary = null;

function initWrappedSection() {
  const yearSelect = document.getElementById('wrappedYearSelect');
  const downloadBtn = document.getElementById('wrappedDownloadBtn');
  if (!yearSelect || typeof getAvailableWrappedYears !== 'function' || typeof computeYearInReview !== 'function') {
    return;
  }

  yearSelect.addEventListener('change', () => {
    renderWrappedForYear(yearSelect.value);
  });

  if (downloadBtn) {
    downloadBtn.addEventListener('click', async () => {
      if (!wrappedCurrentSummary || wrappedCurrentSummary.totalWatched === 0) return;
      const labelSpan = downloadBtn.querySelector('span');
      const originalText = labelSpan ? labelSpan.textContent : downloadBtn.textContent;
      downloadBtn.disabled = true;
      if (labelSpan) labelSpan.textContent = 'Generating PNG\u2026';

      try {
        await downloadWrappedPng(wrappedCurrentSummary);
      } catch (error) {
        console.error('Failed to generate Wrapped PNG:', error);
        if (typeof showToast === 'function') {
          showToast('Could not generate Wrapped PNG. Please try again.');
        }
      } finally {
        if (labelSpan) labelSpan.textContent = originalText;
        downloadBtn.disabled = !wrappedCurrentSummary || wrappedCurrentSummary.totalWatched === 0;
      }
    });
  }

  refreshWrappedSection();
}

function refreshWrappedSection() {
  const yearSelect = document.getElementById('wrappedYearSelect');
  if (!yearSelect || typeof getAvailableWrappedYears !== 'function') return;

  const personalMap = typeof readWrappedPersonalMap === 'function' ? readWrappedPersonalMap() : {};
  const watchlist = typeof getWatchlist === 'function' ? getWatchlist() : [];
  const years = getAvailableWrappedYears(personalMap, watchlist);
  const previousValue = yearSelect.value;

  yearSelect.replaceChildren();
  years.forEach(yr => {
    const option = document.createElement('option');
    option.value = yr;
    option.textContent = yr;
    yearSelect.appendChild(option);
  });

  // Pilih tahun yang sama kalau masih tersedia; jika tidak, ambil tahun terbaru yang punya data
  let selectedYear = years.includes(previousValue) ? previousValue : years[0];
  if (!previousValue && years.length > 1) {
    const firstWithData = years.find(yr => computeYearInReview(yr, { personalMap, watchlist }).totalWatched > 0);
    if (firstWithData) selectedYear = firstWithData;
  }

  yearSelect.value = selectedYear;
  renderWrappedForYear(selectedYear);
}

function renderWrappedForYear(year) {
  const cardEl = document.getElementById('wrappedCard');
  const emptyEl = document.getElementById('wrappedEmpty');
  const emptyTextEl = document.getElementById('wrappedEmptyText');
  const downloadBtn = document.getElementById('wrappedDownloadBtn');
  const badgeEl = document.getElementById('wrappedCardBadge');
  const splitEl = document.getElementById('wrappedCardSplit');
  const totalEl = document.getElementById('wrappedStatTotal');
  const totalMetaEl = document.getElementById('wrappedStatTotalMeta');
  const hoursEl = document.getElementById('wrappedStatHours');
  const hoursMetaEl = document.getElementById('wrappedStatHoursMeta');
  const ratingEl = document.getElementById('wrappedStatRating');
  const ratingMetaEl = document.getElementById('wrappedStatRatingMeta');
  const monthEl = document.getElementById('wrappedStatMonth');
  const monthMetaEl = document.getElementById('wrappedStatMonthMeta');
  const chartEl = document.getElementById('wrappedChart');
  const topListEl = document.getElementById('wrappedTopList');

  const personalMap = typeof readWrappedPersonalMap === 'function' ? readWrappedPersonalMap() : {};
  const watchlist = typeof getWatchlist === 'function' ? getWatchlist() : [];
  const summary = computeYearInReview(year, { personalMap, watchlist });
  wrappedCurrentSummary = summary;

  if (downloadBtn) {
    downloadBtn.disabled = summary.totalWatched === 0;
  }

  if (summary.totalWatched === 0) {
    if (cardEl) cardEl.hidden = true;
    if (emptyEl) emptyEl.hidden = false;
    if (emptyTextEl) {
      emptyTextEl.textContent = `Log watch dates in your Diary or title pages to unlock your ${summary.year} Year in Review.`;
    }
    return;
  }

  if (emptyEl) emptyEl.hidden = true;
  if (cardEl) cardEl.hidden = false;

  const moviesLabel = `${summary.moviesCount} ${summary.moviesCount === 1 ? 'Movie' : 'Movies'}`;
  const tvLabel = `${summary.tvCount} ${summary.tvCount === 1 ? 'TV Show' : 'TV Shows'}`;

  if (badgeEl) badgeEl.textContent = `CINEVRA WRAPPED \u00b7 ${summary.year}`;
  if (splitEl) splitEl.textContent = `${moviesLabel} \u00b7 ${tvLabel}`;

  if (totalEl) totalEl.textContent = String(summary.totalWatched);
  if (totalMetaEl) totalMetaEl.textContent = `${moviesLabel} \u00b7 ${tvLabel}`;

  if (hoursEl) hoursEl.textContent = formatWrappedHours(summary.estimatedMinutes);
  if (hoursMetaEl) hoursMetaEl.textContent = `${summary.estimatedMinutes.toLocaleString()} minutes`;

  if (ratingEl) {
    ratingEl.textContent = summary.averageRating !== null ? `${summary.averageRating.toFixed(1)} / 10` : '\u2014';
  }
  if (ratingMetaEl) {
    ratingMetaEl.textContent = summary.averageRating !== null ? 'Personal diary average' : 'No ratings logged yet';
  }

  if (monthEl) {
    monthEl.textContent = summary.mostActiveMonth ? summary.mostActiveMonth.label : '\u2014';
  }
  if (monthMetaEl) {
    monthMetaEl.textContent = summary.mostActiveMonth
      ? `${summary.mostActiveMonth.count} ${summary.mostActiveMonth.count === 1 ? 'title' : 'titles'} watched`
      : 'No activity logged';
  }

  // Render 12-month CSS activity bar chart
  if (chartEl) {
    chartEl.replaceChildren();
    const maxCount = Math.max(1, ...summary.monthlyCounts);
    const peakIdx = summary.mostActiveMonth ? summary.mostActiveMonth.monthIndex : -1;

    summary.monthlyCounts.forEach((count, idx) => {
      const col = document.createElement('div');
      col.className = 'wrapped-bar-col';
      if (idx === peakIdx && count > 0) col.classList.add('is-peak');
      col.title = `${WRAPPED_MONTH_LABELS[idx]}: ${count} ${count === 1 ? 'title' : 'titles'}`;

      const countSpan = document.createElement('span');
      countSpan.className = 'wrapped-bar-count';
      countSpan.textContent = count > 0 ? String(count) : '';

      const track = document.createElement('div');
      track.className = 'wrapped-bar-track';

      const fill = document.createElement('div');
      fill.className = 'wrapped-bar-fill';
      fill.style.height = count > 0 ? `${Math.max(10, Math.round((count / maxCount) * 100))}%` : '4px';
      if (count === 0) fill.classList.add('is-empty');

      track.appendChild(fill);

      const labelSpan = document.createElement('span');
      labelSpan.className = 'wrapped-bar-label';
      labelSpan.textContent = WRAPPED_MONTH_SHORT[idx];

      col.append(countSpan, track, labelSpan);
      chartEl.appendChild(col);
    });
  }

  // Render Top Favorites list (aman dari XSS via textContent)
  if (topListEl) {
    topListEl.replaceChildren();
    if (summary.topRated.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'wrapped-top-empty';
      emptyLi.textContent = 'Rate titles in your Diary to highlight your top favorites.';
      topListEl.appendChild(emptyLi);
    } else {
      summary.topRated.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'wrapped-top-item';

        const rank = document.createElement('span');
        rank.className = 'wrapped-top-rank';
        rank.textContent = `#${index + 1}`;

        const main = document.createElement('div');
        main.className = 'wrapped-top-main';

        const link = document.createElement('a');
        link.className = 'wrapped-top-title';
        link.href = `detail.html?type=${encodeURIComponent(item.type)}&id=${encodeURIComponent(item.id)}`;
        link.textContent = item.title;

        const meta = document.createElement('span');
        meta.className = 'wrapped-top-meta';
        meta.textContent = [
          item.type === 'tv' ? 'TV Show' : 'Movie',
          item.year,
        ].filter(Boolean).join(' \u00b7 ');

        main.append(link, meta);

        const ratingBadge = document.createElement('span');
        ratingBadge.className = 'wrapped-top-rating';
        ratingBadge.textContent = `\u2605 ${item.rating}/10`;

        li.append(rank, main, ratingBadge);
        topListEl.appendChild(li);
      });
    }
  }
}

// Initialize saat page load
CinevraCloud.boot(init);

// Handle browser back/forward
window.addEventListener('popstate', () => {
  const params = new URLSearchParams(window.location.search);
  const listId = params.get('list');
  if (listId) {
    renderListDetail(listId);
  } else {
    renderListsGrid();
  }
});
