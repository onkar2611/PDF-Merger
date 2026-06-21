/* ============================================================
   PDF Merge — app.js
   Uses pdf-lib for merging, PDF.js for thumbnail rendering
   ============================================================ */

// ── PDF.js worker setup ──
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

// ── State ──
let files = []; // Array of { id, file, name, size, pageCount, startPage, endPage, arrayBuffer }
let dragSrcIndex = null;
let nextId = 1;

// ── DOM refs ──
const dropZone      = document.getElementById('dropZone');
const fileInput     = document.getElementById('fileInput');
const browseBtn     = document.getElementById('browseBtn');
const filesSection  = document.getElementById('filesSection');
const fileList      = document.getElementById('fileList');
const filesCount    = document.getElementById('filesCount');
const addMoreBtn    = document.getElementById('addMoreBtn');
const clearAllBtn   = document.getElementById('clearAllBtn');
const mergeBtn      = document.getElementById('mergeBtn');
const mergeBtnContent = document.getElementById('mergeBtnContent');
const mergeBtnLoader  = document.getElementById('mergeBtnLoader');
const filenameInput = document.getElementById('filenameInput');
const statsBar      = document.getElementById('statsBar');
const statFiles     = document.getElementById('statFiles');
const statPages     = document.getElementById('statPages');
const statSize      = document.getElementById('statSize');
const toastContainer = document.getElementById('toastContainer');

// ── Event Listeners ──

browseBtn.addEventListener('click', () => fileInput.click());
addMoreBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', e => handleFiles(Array.from(e.target.files)));

dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const dropped = Array.from(e.dataTransfer.files).filter(f => f.type === 'application/pdf' || f.name.endsWith('.pdf'));
  if (dropped.length === 0) { showToast('Please drop PDF files only.', 'error'); return; }
  handleFiles(dropped);
});

clearAllBtn.addEventListener('click', () => {
  files = [];
  renderList();
  updateUI();
  showToast('All files cleared.', 'info');
});

mergeBtn.addEventListener('click', mergePDFs);

// ── Handle new files ──
async function handleFiles(newFiles) {
  const pdfFiles = newFiles.filter(f => f.type === 'application/pdf' || f.name.endsWith('.pdf'));
  if (pdfFiles.length < newFiles.length) {
    showToast(`${newFiles.length - pdfFiles.length} non-PDF file(s) skipped.`, 'error');
  }
  if (pdfFiles.length === 0) return;

  const promises = pdfFiles.map(file => loadFileEntry(file));
  const results = await Promise.all(promises);
  const valid = results.filter(Boolean);
  files.push(...valid);

  if (valid.length > 0) {
    showToast(`${valid.length} file${valid.length > 1 ? 's' : ''} added.`, 'success');
  }

  renderList();
  updateUI();
  // Reset input so same file can be re-added if needed
  fileInput.value = '';
}

async function loadFileEntry(file) {
  try {
    const arrayBuffer = await file.arrayBuffer();
    // Validate with pdf-lib
    const pdfDoc = await PDFLib.PDFDocument.load(arrayBuffer, { ignoreEncryption: false });
    const pageCount = pdfDoc.getPageCount();
    return {
      id: nextId++,
      file,
      name: file.name,
      size: file.size,
      pageCount,
      startPage: 1,
      endPage: pageCount,
      arrayBuffer
    };
  } catch (err) {
    showToast(`"${file.name}" could not be read — it may be corrupted or encrypted.`, 'error');
    return null;
  }
}

// ── Render file list ──
function renderList() {
  fileList.innerHTML = '';
  files.forEach((entry, index) => {
    const li = createFileCard(entry, index);
    fileList.appendChild(li);
    // Render thumbnail async
    renderThumbnail(entry, li.querySelector('.file-thumb'));
  });
  updateOrderBadges();
}

function createFileCard(entry, index) {
  const li = document.createElement('li');
  li.className = 'file-card';
  li.dataset.id = entry.id;
  li.dataset.index = index;
  li.draggable = true;

  li.innerHTML = `
    <div class="drag-handle" title="Drag to reorder">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <circle cx="9" cy="5" r="1.5" fill="currentColor"/>
        <circle cx="15" cy="5" r="1.5" fill="currentColor"/>
        <circle cx="9" cy="12" r="1.5" fill="currentColor"/>
        <circle cx="15" cy="12" r="1.5" fill="currentColor"/>
        <circle cx="9" cy="19" r="1.5" fill="currentColor"/>
        <circle cx="15" cy="19" r="1.5" fill="currentColor"/>
      </svg>
    </div>
    <div class="file-thumb" id="thumb-${entry.id}">
      <div class="file-thumb-placeholder">
        <svg width="22" height="28" viewBox="0 0 24 30" fill="none">
          <rect x="1" y="1" width="22" height="28" rx="3" fill="rgba(167,139,250,0.1)" stroke="rgba(167,139,250,0.3)" stroke-width="1.5"/>
          <path d="M6 9h12M6 13h12M6 17h8" stroke="rgba(167,139,250,0.5)" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </div>
    </div>
    <div class="file-info">
      <div class="file-name" title="${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</div>
      <div class="file-meta">
        <span>${entry.pageCount} page${entry.pageCount !== 1 ? 's' : ''}</span>
        <span class="file-meta-dot"></span>
        <span>${formatSize(entry.size)}</span>
      </div>
    </div>
    <div class="page-range" title="Select page range to include">
      <span class="page-range-label">Pages</span>
      <div class="page-range-inputs">
        <input type="number" class="page-range-input" id="start-${entry.id}"
          value="${entry.startPage}" min="1" max="${entry.pageCount}" title="Start page" />
        <span class="page-range-sep">–</span>
        <input type="number" class="page-range-input" id="end-${entry.id}"
          value="${entry.endPage}" min="1" max="${entry.pageCount}" title="End page" />
      </div>
    </div>
    <div class="order-badge">${index + 1}</div>
    <button class="btn-remove" data-id="${entry.id}" title="Remove file">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    </button>
  `;

  // Page range change handlers
  const startInput = li.querySelector(`#start-${entry.id}`);
  const endInput   = li.querySelector(`#end-${entry.id}`);

  startInput.addEventListener('change', () => {
    let val = parseInt(startInput.value, 10);
    val = clamp(val, 1, entry.pageCount);
    if (val > entry.endPage) val = entry.endPage;
    entry.startPage = val;
    startInput.value = val;
  });
  endInput.addEventListener('change', () => {
    let val = parseInt(endInput.value, 10);
    val = clamp(val, 1, entry.pageCount);
    if (val < entry.startPage) val = entry.startPage;
    entry.endPage = val;
    endInput.value = val;
  });

  // Remove handler
  li.querySelector('.btn-remove').addEventListener('click', e => {
    e.stopPropagation();
    removeFile(entry.id);
  });

  // Drag-and-drop reorder
  li.addEventListener('dragstart', e => {
    dragSrcIndex = index;
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  });
  li.addEventListener('dragend', () => {
    li.classList.remove('dragging');
    document.querySelectorAll('.file-card').forEach(c => c.classList.remove('drag-target'));
  });
  li.addEventListener('dragover', e => {
    e.preventDefault();
    if (dragSrcIndex !== index) {
      document.querySelectorAll('.file-card').forEach(c => c.classList.remove('drag-target'));
      li.classList.add('drag-target');
    }
  });
  li.addEventListener('drop', e => {
    e.preventDefault();
    li.classList.remove('drag-target');
    if (dragSrcIndex !== null && dragSrcIndex !== index) {
      const moved = files.splice(dragSrcIndex, 1)[0];
      files.splice(index, 0, moved);
      dragSrcIndex = null;
      renderList();
      updateUI();
    }
  });

  return li;
}

async function renderThumbnail(entry, thumbEl) {
  try {
    const pdfData = new Uint8Array(entry.arrayBuffer.slice(0));
    const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: ctx, viewport }).promise;
    thumbEl.innerHTML = '';
    thumbEl.appendChild(canvas);
  } catch {
    // Keep placeholder silently
  }
}

function updateOrderBadges() {
  document.querySelectorAll('.order-badge').forEach((badge, i) => {
    badge.textContent = i + 1;
  });
  document.querySelectorAll('.file-card').forEach((card, i) => {
    card.dataset.index = i;
  });
}

function removeFile(id) {
  files = files.filter(f => f.id !== id);
  renderList();
  updateUI();
}

// ── Update UI state ──
function updateUI() {
  const hasFiles = files.length > 0;

  if (hasFiles) {
    filesSection.style.display = 'block';
    statsBar.style.display = 'flex';
    dropZone.style.display = 'none';
  } else {
    filesSection.style.display = 'none';
    statsBar.style.display = 'none';
    dropZone.style.display = 'block';
  }

  filesCount.textContent = `${files.length} file${files.length !== 1 ? 's' : ''}`;
  statFiles.textContent = files.length;
  statPages.textContent = files.reduce((s, f) => {
    const pages = Math.max(0, f.endPage - f.startPage + 1);
    return s + pages;
  }, 0);
  statSize.textContent = formatSize(files.reduce((s, f) => s + f.size, 0));
}

// ── Merge PDFs ──
async function mergePDFs() {
  if (files.length === 0) return;
  if (files.length === 1) {
    showToast('Add at least 2 PDFs to merge!', 'info');
    return;
  }

  setMerging(true);

  try {
    const mergedPdf = await PDFLib.PDFDocument.create();

    for (const entry of files) {
      const srcDoc = await PDFLib.PDFDocument.load(entry.arrayBuffer);
      const totalPages = srcDoc.getPageCount();

      const start = clamp(entry.startPage - 1, 0, totalPages - 1);  // 0-indexed
      const end   = clamp(entry.endPage - 1, 0, totalPages - 1);

      const pageIndices = [];
      for (let i = start; i <= end; i++) pageIndices.push(i);

      if (pageIndices.length === 0) {
        showToast(`"${entry.name}" had no valid pages in range — skipped.`, 'info');
        continue;
      }

      const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
      copiedPages.forEach(page => mergedPdf.addPage(page));
    }

    if (mergedPdf.getPageCount() === 0) {
      showToast('No pages to merge. Check your page ranges.', 'error');
      setMerging(false);
      return;
    }

    const pdfBytes = await mergedPdf.save();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    const fileName = (filenameInput.value.trim() || 'merged').replace(/\.pdf$/i, '') + '.pdf';

    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    showToast(`✓ "${fileName}" downloaded — ${mergedPdf.getPageCount()} pages.`, 'success');

  } catch (err) {
    console.error(err);
    showToast('An error occurred while merging. Please try again.', 'error');
  }

  setMerging(false);
}

function setMerging(merging) {
  mergeBtn.disabled = merging;
  mergeBtnContent.style.display = merging ? 'none' : 'flex';
  mergeBtnLoader.style.display  = merging ? 'flex' : 'none';
}

// ── Toast ──
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  const icons = {
    success: `<svg class="toast-icon" width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(52,211,153,0.2)"/><path d="M8 12l3 3 5-5" stroke="#34d399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    error:   `<svg class="toast-icon" width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(248,113,113,0.2)"/><path d="M15 9l-6 6M9 9l6 6" stroke="#f87171" stroke-width="2" stroke-linecap="round"/></svg>`,
    info:    `<svg class="toast-icon" width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" fill="rgba(167,139,250,0.2)"/><path d="M12 8v4M12 16h.01" stroke="#a78bfa" stroke-width="2" stroke-linecap="round"/></svg>`
  };

  toast.innerHTML = `${icons[type] || icons.info}<span>${message}</span>`;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-exit');
    toast.addEventListener('animationend', () => toast.remove());
  }, 4000);
}

// ── Helpers ──
function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
