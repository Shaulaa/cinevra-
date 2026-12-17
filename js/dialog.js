/* =========================================================
   CINEVRA - js/dialog.js
   Helper <dialog> bawaan browser dan dialog kecil (nama daftar, Save to list).
   Di-load sebelum js/main.js.
   ========================================================= */

/* =========================================================
   DIALOG (dasar buat Surprise Me dan Add to List)
   Pakai elemen <dialog> bawaan browser, jadi fokus otomatis
   terkunci di dalam dialog dan tombol Escape langsung nutup.
   ========================================================= */

/**
 * Membuat <dialog> kosong yang sudah dipasang ke body. Klik di area
 * gelap (backdrop) menutup dialog, dan elemennya dibuang dari DOM
 * begitu ditutup supaya gak numpuk.
 */
function createDialog(extraClass = '') {
  const dialog = document.createElement('dialog');
  dialog.className = `dialog ${extraClass}`.trim();

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());

  document.body.appendChild(dialog);
  return dialog;
}

function buildDialogHeader(titleText, subtitleText) {
  const header = document.createElement('div');
  header.className = 'dialog__header';

  const title = document.createElement('h2');
  title.className = 'dialog__title';
  title.textContent = titleText;
  header.appendChild(title);

  if (subtitleText) {
    const subtitle = document.createElement('p');
    subtitle.className = 'dialog__subtitle';
    subtitle.textContent = subtitleText;
    header.appendChild(subtitle);
  }

  return header;
}

// tombol X di pojok kanan atas dialog
function buildDialogCloseButton(dialog) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dialog__close';
  btn.setAttribute('aria-label', 'Close');
  btn.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  btn.addEventListener('click', () => dialog.close());
  return btn;
}


/**
 * Dialog kecil buat isi nama daftar (dipakai buat bikin dan rename).
 * @param {Object} options
 *   title        - judul dialog
 *   initial      - isi awal kolom nama
 *   confirmLabel - teks tombol utama
 *   onSubmit     - dipanggil dengan nama, return teks error kalau gagal
 *                  atau kosong kalau berhasil (dialog ditutup)
 */
function openNameDialog({
  title,
  initial = '',
  confirmLabel = 'Save',
  showMeta = false,
  initialDescription = '',
  initialCoverPath = '',
  coverCandidates = [],
  onSubmit,
}) {
  const dialog = createDialog(showMeta ? 'dialog--list-edit' : 'dialog--small');

  const form = document.createElement('form');
  form.className = 'dialog__body';
  form.noValidate = true;
  form.appendChild(buildDialogHeader(title));

  const field = document.createElement('label');
  field.className = 'dialog__field';
  const label = document.createElement('span');
  label.className = 'dialog__label';
  label.textContent = 'List name';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'dialog__input';
  input.maxLength = LIST_NAME_MAX_LENGTH;
  input.placeholder = 'Weekend Watch, Favorite Horror...';
  input.value = initial;
  field.appendChild(label);
  field.appendChild(input);
  form.appendChild(field);

  let descInput = null;
  let selectedCoverPath = typeof initialCoverPath === 'string' ? initialCoverPath : '';

  if (showMeta) {
    const descField = document.createElement('label');
    descField.className = 'dialog__field';
    const descLabel = document.createElement('span');
    descLabel.className = 'dialog__label';
    descLabel.textContent = 'Description (optional)';
    descInput = document.createElement('textarea');
    descInput.className = 'dialog__input dialog__textarea';
    descInput.rows = 3;
    descInput.maxLength = typeof LIST_DESCRIPTION_MAX_LENGTH === 'number' ? LIST_DESCRIPTION_MAX_LENGTH : 200;
    descInput.placeholder = 'Short note about this collection...';
    descInput.value = initialDescription || '';
    descField.appendChild(descLabel);
    descField.appendChild(descInput);
    form.appendChild(descField);

    const uniquePosters = [];
    const seenPosters = new Set();
    (Array.isArray(coverCandidates) ? coverCandidates : []).forEach((item) => {
      if (!item || typeof item.posterPath !== 'string' || !item.posterPath || seenPosters.has(item.posterPath)) return;
      seenPosters.add(item.posterPath);
      uniquePosters.push(item);
    });

    if (uniquePosters.length > 0) {
      const coverSection = document.createElement('div');
      coverSection.className = 'dialog__field';
      const coverLabel = document.createElement('span');
      coverLabel.className = 'dialog__label';
      coverLabel.textContent = 'Cover banner';

      const coverGrid = document.createElement('div');
      coverGrid.className = 'cover-picker';
      coverGrid.setAttribute('role', 'radiogroup');
      coverGrid.setAttribute('aria-label', 'Cover banner');

      const updateSelection = () => {
        coverGrid.querySelectorAll('.cover-picker__option').forEach((btn) => {
          const active = btn.getAttribute('data-cover-path') === selectedCoverPath;
          btn.classList.toggle('is-selected', active);
          btn.setAttribute('aria-checked', String(active));
        });
      };

      const noneBtn = document.createElement('button');
      noneBtn.type = 'button';
      noneBtn.className = 'cover-picker__option cover-picker__option--none';
      noneBtn.setAttribute('role', 'radio');
      noneBtn.setAttribute('data-cover-path', '');
      noneBtn.textContent = 'None';
      noneBtn.addEventListener('click', () => {
        selectedCoverPath = '';
        updateSelection();
      });
      coverGrid.appendChild(noneBtn);

      uniquePosters.slice(0, 12).forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cover-picker__option';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('data-cover-path', item.posterPath);
        btn.setAttribute('aria-label', `Use ${item.title} as cover`);
        btn.title = item.title || '';
        const imgUrl = typeof getImageUrl === 'function' ? getImageUrl(item.posterPath, 'posterTiny') : '';
        if (imgUrl) {
          const img = document.createElement('img');
          img.src = imgUrl;
          img.alt = '';
          img.loading = 'lazy';
          btn.appendChild(img);
        }
        btn.addEventListener('click', () => {
          selectedCoverPath = item.posterPath;
          updateSelection();
        });
        coverGrid.appendChild(btn);
      });

      updateSelection();
      coverSection.appendChild(coverLabel);
      coverSection.appendChild(coverGrid);
      form.appendChild(coverSection);
    }
  }

  const errorEl = document.createElement('p');
  errorEl.className = 'dialog__error';
  errorEl.setAttribute('role', 'alert');
  errorEl.hidden = true;
  form.appendChild(errorEl);

  const footer = document.createElement('div');
  footer.className = 'dialog__footer';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn--ghost';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => dialog.close());
  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'submit';
  confirmBtn.className = 'btn btn--primary';
  confirmBtn.textContent = confirmLabel;
  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  form.appendChild(footer);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    confirmBtn.disabled = true;
    let error;
    try {
      error = await onSubmit(input.value, {
        description: descInput ? descInput.value : undefined,
        coverPath: showMeta ? selectedCoverPath : undefined,
      });
    }
    catch (failure) { error = failure.message || 'Could not save. Please retry.'; }
    finally { confirmBtn.disabled = false; }
    if (error) {
      errorEl.textContent = error;
      errorEl.hidden = false;
      input.focus();
      return;
    }
    dialog.close();
  });

  dialog.appendChild(form);
  dialog.appendChild(buildDialogCloseButton(dialog));
  dialog.showModal();
  input.focus();
  input.select();
}

/**
 * Dialog "Save to list" buat satu judul. Isinya watchlist utama dan semua
 * daftar buatan user dalam bentuk checkbox, plus kolom buat bikin daftar baru.
 * Perubahan langsung tersimpan begitu checkbox diklik.
 * @param {Object} item - { id, type, title, posterPath, rating, year }
 * @param {Function} [onClose] - dipanggil saat dialog ditutup, buat update tombol di halaman
 */
function openListPicker(item, onClose) {
  const dialog = createDialog('dialog--small');
  const body = document.createElement('div');
  body.className = 'dialog__body';
  dialog.appendChild(body);

  function render() {
    body.innerHTML = '';
    body.appendChild(buildDialogHeader('Save to list', item.title));

    const options = document.createElement('div');
    options.className = 'list-picker';

    const rows = [
      {
        name: 'Watchlist',
        count: getWatchlist().length,
        checked: isInWatchlist(item.id, item.type),
        toggle: async (on) => (on ? await addToWatchlist(item) : await removeFromWatchlist(item.id, item.type)),
      },
      ...getCustomLists().map((list) => ({
        name: list.name,
        count: list.items.length,
        checked: list.items.some((i) => i.id === item.id && i.type === item.type),
        toggle: async (on) => (on ? await addToCustomList(list.id, item) : await removeFromCustomList(list.id, item.id, item.type)),
      })),
    ];

    rows.forEach((row) => {
      const label = document.createElement('label');
      label.className = 'check list-picker__row';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = row.checked;
      checkbox.addEventListener('change', async () => {
        const rowIndex = rows.indexOf(row);
        checkbox.disabled = true;
        try { await row.toggle(checkbox.checked); }
        catch (error) { checkbox.checked = !checkbox.checked; showToast(error.message); }
        finally { checkbox.disabled = false; }
        render();
        // fokus dikembalikan ke checkbox yang sama setelah render ulang
        const same = body.querySelectorAll('.list-picker input')[rowIndex];
        if (same) same.focus();
      });

      const name = document.createElement('span');
      name.className = 'list-picker__name';
      name.textContent = row.name;

      const count = document.createElement('span');
      count.className = 'list-picker__count';
      count.textContent = row.count;

      label.appendChild(checkbox);
      label.appendChild(name);
      label.appendChild(count);
      options.appendChild(label);
    });
    body.appendChild(options);

    const createForm = document.createElement('form');
    createForm.className = 'list-picker__create';
    createForm.noValidate = true;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dialog__input';
    input.maxLength = LIST_NAME_MAX_LENGTH;
    input.placeholder = 'New list name';
    input.setAttribute('aria-label', 'New list name');

    const createBtn = document.createElement('button');
    createBtn.type = 'submit';
    createBtn.className = 'btn btn--outline';
    createBtn.textContent = 'Create';

    createForm.appendChild(input);
    createForm.appendChild(createBtn);
    body.appendChild(createForm);

    const errorEl = document.createElement('p');
    errorEl.className = 'dialog__error';
    errorEl.setAttribute('role', 'alert');
    errorEl.hidden = true;
    body.appendChild(errorEl);

    createForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const result = await createCustomList(input.value, [item]);
      if (result.error) {
        errorEl.textContent = result.error;
        errorEl.hidden = false;
        input.focus();
        return;
      }
      render();
    });

    const footer = document.createElement('div');
    footer.className = 'dialog__footer';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn--primary';
    doneBtn.textContent = 'Done';
    doneBtn.addEventListener('click', () => dialog.close());
    footer.appendChild(doneBtn);
    body.appendChild(footer);
  }

  render();
  dialog.addEventListener('close', () => {
    if (typeof onClose === 'function') onClose();
  });
  dialog.appendChild(buildDialogCloseButton(dialog));
  dialog.showModal();
}
