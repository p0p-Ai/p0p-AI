/* p0p AI — All-in-One Client-Side PDF Tools Studio
 * Features:
 *  1. ترقيم الصفحات (Page Numbering — Arabic & English)
 *  2. حذف صفحات من PDF (Visual Page Picker + Range)
 *  3. إضافة نصوص / علامة مائية داخل PDF (Canvas-rendered Arabic/English + Live Preview)
 *  4. ضغط PDF إلى مساحة أقل (Lossless Object-Stream OR Visual JPEG Compression)
 *  5. تقسيم PDF إلى صفحات منفصلة (ZIP bundle via pure JS CRC32 + Custom Extract)
 *  6. تدوير صفحات PDF (90° / -90° / 180°)
 *  7. تحويل PDF إلى Word (.doc RTL) و Excel (.xlsx)
 */
(function () {
  window.P0P = window.P0P || {};
  const UI = () => window.P0P.UI;
  const P = () => window.P0P.Parsers;
  const EXP = () => window.P0P.Exporters;

  const state = {
    tool: 'number', // number | delete | text | compress | split | rotate | convert
    name: '',
    size: 0,
    pageCount: 0,
    buffer: null,
    deletedPages: new Set(), // 1-based page indices marked for deletion
    rotateSelected: new Set(), // 1-based page indices (empty = all)
    busy: false
  };

  function $(id) { return document.getElementById(id); }

  function baseNameNoExt(name) {
    return UI().sanitizeFilename(UI().stripExt(name || 'document'), 'document');
  }

  function hexToRgbNorm(hex) {
    const clean = String(hex || '#111827').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;
    return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0];
  }

  function setProgress(pct, msg) {
    const wrap = $('ptProgress');
    if (!wrap) return;
    if (pct === null) { wrap.classList.add('hidden'); return; }
    wrap.classList.remove('hidden');
    if ($('ptProgressFill')) $('ptProgressFill').style.width = Math.max(2, Math.min(100, pct)) + '%';
    if ($('ptProgressPct')) $('ptProgressPct').textContent = Math.round(pct) + '%';
    if ($('ptProgressText')) $('ptProgressText').textContent = msg || 'جاري المعالجة...';
  }

  function setResult(html) {
    const el = $('ptResultBox');
    if (!el) return;
    if (!html) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = html;
  }

  function requirePdfLib() {
    if (!window.PDFLib) {
      throw new Error('مكتبة pdf-lib غير محمّلة حالياً. اتصل بالإنترنت واضغط "تحديث المكتبات" من الإعدادات.');
    }
  }

  function requirePdfJs() {
    if (!window.pdfjsLib) {
      throw new Error('مكتبة PDF.js غير محمّلة حالياً. اتصل بالإنترنت واضغط "تحديث المكتبات" من الإعدادات.');
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = P().VENDOR_URLS.pdfjsWorker;
  }

  /** Render Arabic/English text cleanly onto transparent PNG bytes for pdf-lib embedding */
  function renderTextToPng(text, { fontSize = 36, color = '#0f172a', bold = true, padding = 10, fontFamily = "Cairo, 'Segoe UI', Tahoma, Arial, sans-serif" } = {}) {
    const scale = 3;
    const probe = document.createElement('canvas').getContext('2d');
    const weight = bold ? '700' : '400';
    probe.font = `${weight} ${fontSize * scale}px ${fontFamily}`;
    const lines = String(text || '').split(/\r?\n/);
    const maxLineW = Math.max(20, ...lines.map((l) => probe.measureText(l).width));
    const lineH = fontSize * scale * 1.35;
    const w = Math.ceil(maxLineW + padding * 2 * scale);
    const h = Math.ceil(lineH * lines.length + padding * 2 * scale);

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(10, w);
    canvas.height = Math.max(10, h);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${weight} ${fontSize * scale}px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const isRtl = /[\u0600-\u06FF]/.test(text);
    if ('direction' in ctx) ctx.direction = isRtl ? 'rtl' : 'ltr';

    lines.forEach((line, i) => {
      const y = padding * scale + lineH * i + lineH / 2;
      ctx.fillText(line, canvas.width / 2, y);
    });

    const dataUrl = canvas.toDataURL('image/png');
    const bin = atob(dataUrl.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, widthPt: canvas.width / scale, heightPt: canvas.height / scale };
  }

  /** Parse 1-based page list/range string like "1, 3-5, 8" into sorted unique array */
  function parsePageSelection(str, maxPage) {
    const raw = P().normalizeDigits(String(str || '')).trim();
    if (!raw) return [];
    const set = new Set();
    raw.split(/[,،;\s]+/).filter(Boolean).forEach((part) => {
      const m = part.match(/^(\d+)\s*[-–—:]\s*(\d+|end|النهاية)$/i);
      if (m) {
        let a = Math.max(1, parseInt(m[1], 10));
        let b = /end|النهاية/i.test(m[2]) ? maxPage : Math.min(maxPage, parseInt(m[2], 10));
        if (a > b) [a, b] = [b, a];
        for (let p = a; p <= b; p++) set.add(p);
      } else if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        if (p >= 1 && p <= maxPage) set.add(p);
      }
    });
    return [...set].sort((a, b) => a - b);
  }

  /** Tiny pure-JS CRC32 + Uncompressed ZIP archive builder (zero dependencies!) */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function buildZipBlob(entries) {
    // entries: [{ name: string, data: Uint8Array }]
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
      const crc = crc32(data);
      const len = data.length;

      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true); // UTF-8 flag
      lh.setUint16(8, 0, true); // STORE
      lh.setUint16(10, 0, true);
      lh.setUint16(12, 0x5421, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, len, true);
      lh.setUint32(22, len, true);
      lh.setUint16(26, nameBytes.length, true);
      lh.setUint16(28, 0, true);
      localParts.push(new Uint8Array(lh.buffer), nameBytes, data);

      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, 0, true);
      ch.setUint16(14, 0x5421, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, len, true);
      ch.setUint32(24, len, true);
      ch.setUint16(28, nameBytes.length, true);
      ch.setUint16(30, 0, true);
      ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true);
      ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true);
      ch.setUint32(42, offset, true);
      centralParts.push(new Uint8Array(ch.buffer), nameBytes);

      offset += 30 + nameBytes.length + len;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, entries.length, true);
    eocd.setUint16(10, entries.length, true);
    eocd.setUint32(12, centralSize, true);
    eocd.setUint32(16, offset, true);
    eocd.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd.buffer)], { type: 'application/zip' });
  }

  /** Save produced PDF output into Library if user checked the option */
  async function maybeSavePdfToLib(filename, bytes, note) {
    if (!$('ptSaveToLib')?.checked) return;
    try {
      const buffer = bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes;
      const analysis = await P().analyzeFile({ kind: 'pdf', ext: 'pdf', name: filename }, buffer);
      await window.P0P.DB.saveFile({
        name: filename,
        ext: 'pdf',
        kind: 'pdf',
        mime: 'application/pdf',
        size: buffer.byteLength,
        tag: 'عام',
        note: note || 'تم التعديل بأدوات PDF في p0p AI',
        reportDate: UI().todayISO(),
        source: 'generated',
        buffer,
        analysis
      });
      if (window.P0P.refreshLibrary) await window.P0P.refreshLibrary(true);
    } catch {}
  }

  /* ---------------- Loading Input PDF ---------------- */
  async function loadPdfBuffer(name, buffer, size = null) {
    if (!buffer) return;
    let count = 0;
    if (window.PDFLib) {
      try {
        const doc = await window.PDFLib.PDFDocument.load(buffer.slice(0), { ignoreEncryption: true });
        count = doc.getPageCount();
      } catch (err) {
        UI().toast('تعذّر قراءة ملف PDF (قد يكون مشفراً بكلمة مرور أو تالفاً).', 'error');
        return;
      }
    } else if (window.pdfjsLib) {
      try {
        requirePdfJs();
        const pdf = await window.pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
        count = pdf.numPages;
      } catch {}
    }

    state.name = name || 'document.pdf';
    state.buffer = buffer;
    state.size = size || buffer.byteLength || 0;
    state.pageCount = count;
    state.deletedPages.clear();
    state.rotateSelected.clear();

    setResult(null);
    renderFileHeader();
    renderPageChips();
    renderTextLivePreview();
    UI().toast(`تم تحميل "${state.name}" (${count || '؟'} صفحة)`);
  }

  async function pickFromLibrary() {
    const all = await window.P0P.DB.getAllFiles(false);
    const pdfs = all.filter((f) => f.kind === 'pdf');
    if (!pdfs.length) {
      UI().toast('لا توجد ملفات PDF محفوظة في المكتبة بعد.', 'warn');
      return;
    }
    UI().openModal({
      title: 'اختر ملف PDF من مكتبة p0p AI',
      body: `
        <div class="picker-list">
          ${pdfs.map((f) => `
            <button type="button" class="cat-pick-item" data-pt-lib-id="${UI().escapeHtml(f.id)}">
              <div style="text-align:right;min-width:0;">
                <strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr;">${UI().escapeHtml(f.name)}</strong>
                <span class="cat-pick-desc">${f.analysis?.pageCount || '؟'} صفحة • ${UI().formatBytes(f.size)}</span>
              </div>
              <span class="badge pdf">اختيار</span>
            </button>
          `).join('')}
        </div>
      `,
      onOpen: (m) => {
        m.addEventListener('click', async (e) => {
          const btn = e.target.closest('[data-pt-lib-id]');
          if (!btn) return;
          const rec = await window.P0P.DB.getFile(btn.dataset.ptLibId);
          UI().closeModal();
          if (rec && rec.buffer) await loadPdfBuffer(rec.name, rec.buffer, rec.size);
          else UI().toast('لا توجد بيانات خام لهذا الملف.', 'warn');
        });
      }
    });
  }

  function renderFileHeader() {
    const box = $('ptLoadedInfo');
    const empty = $('ptNoFileHint');
    if (!box || !empty) return;
    if (!state.buffer) {
      box.classList.add('hidden');
      empty.classList.remove('hidden');
      return;
    }
    box.classList.remove('hidden');
    empty.classList.add('hidden');
    $('ptFileName').textContent = state.name;
    $('ptFileMeta').textContent = `${state.pageCount || '؟'} صفحة • ${UI().formatBytes(state.size)}`;
  }

  function renderPageChips() {
    const count = state.pageCount || 0;
    // Delete grid
    const delGrid = $('ptDeleteGrid');
    if (delGrid) {
      if (!count) {
        delGrid.innerHTML = '<p class="hint" style="margin:0;">حمّل ملف PDF أولاً لتظهر الصفحات.</p>';
      } else {
        delGrid.innerHTML = Array.from({ length: Math.min(count, 200) }, (_, i) => {
          const p = i + 1;
          const del = state.deletedPages.has(p);
          return `<button type="button" class="pt-page-chip ${del ? 'deleted' : ''}" data-del-page="${p}" title="${del ? 'محذوفة — اضغط للإبقاء' : 'محتفظ بها — اضغط للحذف'}">${p}</button>`;
        }).join('');
      }
      const keepCount = Math.max(0, count - state.deletedPages.size);
      if ($('ptDeleteSummary')) {
        $('ptDeleteSummary').textContent = `سيتم حذف ${state.deletedPages.size} صفحة — والإبقاء على ${keepCount} صفحة`;
      }
    }

    // Rotate grid
    const rotGrid = $('ptRotateGrid');
    if (rotGrid) {
      if (!count) {
        rotGrid.innerHTML = '<p class="hint" style="margin:0;">حمّل ملف PDF أولاً لتظهر الصفحات.</p>';
      } else {
        rotGrid.innerHTML = Array.from({ length: Math.min(count, 200) }, (_, i) => {
          const p = i + 1;
          const sel = state.rotateSelected.has(p);
          return `<button type="button" class="pt-page-chip ${sel ? 'selected' : ''}" data-rot-page="${p}">${p}</button>`;
        }).join('');
      }
      if ($('ptRotateSummary')) {
        $('ptRotateSummary').textContent = state.rotateSelected.size
          ? `سيتم تدوير ${state.rotateSelected.size} صفحة محددة`
          : 'لم تحدد صفحات = سيتم تدوير كل الصفحات';
      }
    }
  }

  /** Optional live preview of page 1 for Add Text tool */
  async function renderTextLivePreview() {
    const wrap = $('ptTextPreviewWrap');
    const canvas = $('ptTextPreviewCanvas');
    const overlay = $('ptTextPreviewOverlay');
    if (!wrap || !canvas || !overlay) return;
    if (!state.buffer || !window.pdfjsLib || state.tool !== 'text') {
      wrap.classList.add('hidden');
      return;
    }
    try {
      requirePdfJs();
      const pdf = await window.pdfjsLib.getDocument({ data: state.buffer.slice(0) }).promise;
      const page = await pdf.getPage(1);
      const vp = page.getViewport({ scale: 0.7 });
      canvas.width = vp.width;
      canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      wrap.classList.remove('hidden');
      updateTextOverlayPreview();
    } catch {
      wrap.classList.add('hidden');
    }
  }

  function updateTextOverlayPreview() {
    const overlay = $('ptTextPreviewOverlay');
    if (!overlay) return;
    const text = $('ptTextContent')?.value || '';
    const pos = $('ptTextPos')?.value || 'center';
    const color = $('ptTextColor')?.value || '#dc2626';
    const opacity = Number($('ptTextOpacity')?.value ?? 35) / 100;
    const angle = Number($('ptTextAngle')?.value ?? -30);
    const size = Math.max(10, Math.round((Number($('ptTextSize')?.value) || 32) * 0.65));

    overlay.textContent = text;
    overlay.style.color = color;
    overlay.style.opacity = String(opacity);
    overlay.style.fontSize = size + 'px';

    let top = '50%', left = '50%', tx = '-50%', ty = '-50%';
    if (pos === 'top-center') { top = '8%'; ty = '0'; }
    else if (pos === 'top-right') { top = '8%'; left = '92%'; tx = '-100%'; ty = '0'; }
    else if (pos === 'top-left') { top = '8%'; left = '8%'; tx = '0'; ty = '0'; }
    else if (pos === 'bottom-center') { top = '92%'; ty = '-100%'; }
    else if (pos === 'bottom-right') { top = '92%'; left = '92%'; tx = '-100%'; ty = '-100%'; }
    else if (pos === 'bottom-left') { top = '92%'; left = '8%'; tx = '0'; ty = '-100%'; }
    overlay.style.top = top;
    overlay.style.left = left;
    overlay.style.transform = `translate(${tx}, ${ty}) rotate(${angle}deg)`;
  }

  function setTool(toolName) {
    state.tool = toolName;
    document.querySelectorAll('[data-pt-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.ptTool === toolName);
    });
    document.querySelectorAll('.pt-pane').forEach((p) => {
      p.classList.toggle('hidden', p.id !== `pt-pane-${toolName}`);
    });
    setResult(null);
    if (toolName === 'text') renderTextLivePreview();
  }

  /* ---------------- 1. PAGE NUMBERING ---------------- */
  async function runNumberPages() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    requirePdfLib();
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pos = $('ptNumPos').value;
    const format = $('ptNumFormat').value;
    const startAt = Math.max(0, parseInt($('ptNumStart').value, 10) || 1);
    const skipFirst = $('ptNumSkipFirst').checked;
    const fontSize = Math.max(6, Math.min(48, parseInt($('ptNumSize').value, 10) || 11));
    const colorHex = $('ptNumColor').value || '#1e293b';
    const [r, g, b] = hexToRgbNorm(colorHex);

    setProgress(20, 'جاري فتح الملف...');
    const doc = await PDFDocument.load(state.buffer.slice(0), { ignoreEncryption: true });
    const pages = doc.getPages();
    const total = pages.length;
    const totalDisplay = startAt + total - 1 - (skipFirst ? 1 : 0);
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const isArabicFormat = format === 'ar';

    for (let i = 0; i < total; i++) {
      if (skipFirst && i === 0) continue;
      setProgress(20 + Math.round((i / total) * 70), `جاري ترقيم الصفحة ${i + 1} من ${total}...`);
      const page = pages[i];
      const { width, height } = page.getSize();
      const num = startAt + i - (skipFirst ? 1 : 0);
      let label = `${num} / ${totalDisplay}`;
      if (format === 'num') label = `${num}`;
      else if (format === 'en') label = `Page ${num} of ${totalDisplay}`;
      else if (format === 'ar') label = `صفحة ${num} من ${totalDisplay}`;

      const margin = 20;
      if (isArabicFormat) {
        const png = renderTextToPng(label, { fontSize, color: colorHex, bold: false, padding: 2 });
        const img = await doc.embedPng(png.bytes);
        const w = png.widthPt;
        const h = png.heightPt;
        let x = (width - w) / 2;
        let y = margin;
        if (pos.includes('right')) x = width - w - margin;
        if (pos.includes('left')) x = margin;
        if (pos.includes('top')) y = height - h - margin;
        page.drawImage(img, { x, y, width: w, height: h });
      } else {
        const tw = font.widthOfTextAtSize(label, fontSize);
        let x = (width - tw) / 2;
        let y = margin;
        if (pos.includes('right')) x = width - tw - margin;
        if (pos.includes('left')) x = margin;
        if (pos.includes('top')) y = height - fontSize - margin;
        page.drawText(label, { x, y, size: fontSize, font, color: rgb(r, g, b) });
      }
    }

    setProgress(95, 'جاري حفظ الملف المرقّم...');
    const bytes = await doc.save();
    const outName = `${baseNameNoExt(state.name)}-numbered.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await maybeSavePdfToLib(outName, bytes, `ملف مرقّم (${total} صفحة)`);
    setProgress(null);
    setResult(`<strong>تم ترقيم ${total - (skipFirst ? 1 : 0)} صفحة وتحميل الملف بنجاح!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast('تم ترقيم ملف الـ PDF وتحميله!');
  }

  /* ---------------- 2. DELETE PAGES ---------------- */
  async function runDeletePages() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    requirePdfLib();
    const { PDFDocument } = window.PDFLib;
    const src = await PDFDocument.load(state.buffer.slice(0), { ignoreEncryption: true });
    const total = src.getPageCount();
    const keep = [];
    for (let p = 1; p <= total; p++) {
      if (!state.deletedPages.has(p)) keep.push(p - 1);
    }
    if (!state.deletedPages.size) {
      UI().toast('حدد صفحة واحدة على الأقل للحذف.', 'warn');
      return;
    }
    if (!keep.length) {
      UI().toast('لا يمكن حذف جميع الصفحات — أبقِ صفحة واحدة على الأقل.', 'warn');
      return;
    }

    setProgress(35, 'جاري إنشاء الملف بعد حذف الصفحات...');
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, keep);
    copied.forEach((p) => out.addPage(p));
    const bytes = await out.save();
    const outName = `${baseNameNoExt(state.name)}-edited.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await maybeSavePdfToLib(outName, bytes, `بعد حذف ${state.deletedPages.size} صفحة`);
    setProgress(null);
    setResult(`<strong>تم حذف ${state.deletedPages.size} صفحة!</strong><div class="hint">عدد الصفحات المتبقي: ${keep.length} من أصل ${total} • الحجم: ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast(`تم حذف ${state.deletedPages.size} صفحة وتحميل الملف الجديد!`);
  }

  /* ---------------- 3. ADD TEXT / WATERMARK ---------------- */
  async function runAddText() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    requirePdfLib();
    const text = ($('ptTextContent')?.value || '').trim();
    if (!text) { UI().toast('اكتب النص المراد إضافته أولاً.', 'warn'); return; }

    const { PDFDocument, degrees } = window.PDFLib;
    const doc = await PDFDocument.load(state.buffer.slice(0), { ignoreEncryption: true });
    const pages = doc.getPages();
    const total = pages.length;

    const fontSize = Math.max(8, Math.min(120, Number($('ptTextSize').value) || 32));
    const color = $('ptTextColor').value || '#dc2626';
    const opacity = Math.max(0.05, Math.min(1, (Number($('ptTextOpacity').value) || 35) / 100));
    const angle = Number($('ptTextAngle').value) || 0;
    const pos = $('ptTextPos').value || 'center';
    const scope = $('ptTextScope').value || 'all';
    const rangeStr = $('ptTextRange')?.value || '';

    let targets = [];
    if (scope === 'all') targets = Array.from({ length: total }, (_, i) => i);
    else if (scope === 'first') targets = [0];
    else if (scope === 'last') targets = [total - 1];
    else targets = parsePageSelection(rangeStr, total).map((p) => p - 1);
    if (!targets.length) { UI().toast('حدد نطاق صفحات صحيح.', 'warn'); return; }

    setProgress(25, 'جاري تجهيز النص العربي/الإنجليزي...');
    const png = renderTextToPng(text, { fontSize, color, bold: $('ptTextBold').checked, padding: 8 });
    const img = await doc.embedPng(png.bytes);

    targets.forEach((idx, n) => {
      setProgress(30 + Math.round((n / targets.length) * 60), `جاري إضافة النص على صفحة ${idx + 1}...`);
      const page = pages[idx];
      const { width, height } = page.getSize();
      const scaleFit = Math.min(1, (width * 0.9) / png.widthPt);
      const w = png.widthPt * scaleFit;
      const h = png.heightPt * scaleFit;
      const margin = 24;

      // Compute visual center of text box
      let cx = width / 2;
      let cy = height / 2;
      if (pos === 'top-center') { cx = width / 2; cy = height - h / 2 - margin; }
      else if (pos === 'top-right') { cx = width - w / 2 - margin; cy = height - h / 2 - margin; }
      else if (pos === 'top-left') { cx = w / 2 + margin; cy = height - h / 2 - margin; }
      else if (pos === 'bottom-center') { cx = width / 2; cy = h / 2 + margin; }
      else if (pos === 'bottom-right') { cx = width - w / 2 - margin; cy = h / 2 + margin; }
      else if (pos === 'bottom-left') { cx = w / 2 + margin; cy = h / 2 + margin; }

      // pdf-lib rotates around bottom-left corner (x,y); negate CSS angle for matching direction
      const rad = (-angle * Math.PI) / 180;
      const dx = -w / 2;
      const dy = -h / 2;
      const x = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
      const y = cy + dx * Math.sin(rad) + dy * Math.cos(rad);

      page.drawImage(img, {
        x, y, width: w, height: h,
        opacity,
        rotate: degrees(-angle)
      });
    });

    setProgress(95, 'جاري حفظ الملف...');
    const bytes = await doc.save();
    const outName = `${baseNameNoExt(state.name)}-text.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await maybeSavePdfToLib(outName, bytes, `إضافة نص: ${text.slice(0, 30)}`);
    setProgress(null);
    setResult(`<strong>تم إضافة النص على ${targets.length} صفحة بنجاح!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast('تم إضافة النص وتحميل الملف!');
  }

  /* ---------------- 4. COMPRESS PDF ---------------- */
  async function runCompress() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    requirePdfLib();
    const level = $('ptCompLevel').value;
    const origSize = state.size || state.buffer.byteLength;
    const outName = `${baseNameNoExt(state.name)}-compressed.pdf`;

    if (level === 'lossless') {
      setProgress(40, 'جاري إعادة بناء وضغط بنية الملف بدون فقدان النصوص...');
      const doc = await window.PDFLib.PDFDocument.load(state.buffer.slice(0), { ignoreEncryption: true });
      doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]);
      const bytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
      const newSize = bytes.byteLength;
      const diff = origSize - newSize;
      const pct = origSize ? Math.round((diff / origSize) * 100) : 0;
      EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
      await maybeSavePdfToLib(outName, bytes, `مضغوط (حفظ النصوص) — ${UI().formatBytes(newSize)}`);
      setProgress(null);
      setResult(`<strong>تم الضغط الخفيف مع الحفاظ على النص!</strong><div class="hint">قبل: ${UI().formatBytes(origSize)} ← بعد: ${UI().formatBytes(newSize)} ${diff > 0 ? `(وفّرت ${pct}%)` : '(الملف مضغوط بالفعل — جرّب الضغط المتوازن أو القوي لحجم أصغر)'}</div>`);
      UI().toast('تم ضغط الملف وتحميله!');
      return;
    }

    // Visual JPEG compression via pdf.js + canvas + pdf-lib
    requirePdfJs();
    const presets = {
      light: { scale: 1.5, quality: 0.78 },
      balanced: { scale: 1.25, quality: 0.60 },
      strong: { scale: 1.0, quality: 0.42 }
    };
    const cfg = presets[level] || presets.balanced;
    setProgress(10, 'جاري تحليل الصفحات للضغط...');
    const pdf = await window.pdfjsLib.getDocument({ data: state.buffer.slice(0) }).promise;
    const outDoc = await window.PDFLib.PDFDocument.create();

    for (let p = 1; p <= pdf.numPages; p++) {
      setProgress(10 + Math.round((p / pdf.numPages) * 82), `جاري ضغط الصفحة ${p} من ${pdf.numPages}...`);
      const page = await pdf.getPage(p);
      const origVp = page.getViewport({ scale: 1 });
      const renderVp = page.getViewport({ scale: cfg.scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderVp.width));
      canvas.height = Math.max(1, Math.floor(renderVp.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp }).promise;

      const jpgDataUrl = canvas.toDataURL('image/jpeg', cfg.quality);
      const bin = atob(jpgDataUrl.split(',')[1]);
      const jpgBytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) jpgBytes[i] = bin.charCodeAt(i);
      const img = await outDoc.embedJpg(jpgBytes);
      const newPage = outDoc.addPage([origVp.width, origVp.height]);
      newPage.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
    }

    setProgress(95, 'جاري تجميع الملف النهائي...');
    const bytes = await outDoc.save({ useObjectStreams: true });
    const newSize = bytes.byteLength;
    const savedPct = origSize ? Math.round(((origSize - newSize) / origSize) * 100) : 0;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await maybeSavePdfToLib(outName, bytes, `مضغوط ${savedPct > 0 ? `(-${savedPct}%)` : ''} — ${UI().formatBytes(newSize)}`);
    setProgress(null);
    setResult(`<strong>تم ضغط الملف بنجاح!</strong><div class="hint">قبل: ${UI().formatBytes(origSize)} ← بعد: <strong>${UI().formatBytes(newSize)}</strong> ${savedPct > 0 ? `(تم التوفير بنسبة <strong>${savedPct}%</strong>!)` : '(الملف الأصلي كان أصغر بالفعل — جرّب مستوى الضغط القوي)'}</div>`);
    UI().toast(savedPct > 0 ? `تم تقليل حجم الملف بنسبة ${savedPct}%!` : 'تم تجهيز الملف المضغوط');
  }

  /* ---------------- 5. SPLIT PDF ---------------- */
  async function runSplit() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    requirePdfLib();
    const { PDFDocument } = window.PDFLib;
    const mode = $('ptSplitMode').value;
    const src = await PDFDocument.load(state.buffer.slice(0), { ignoreEncryption: true });
    const total = src.getPageCount();
    const base = baseNameNoExt(state.name);

    if (mode === 'extract') {
      const pages = parsePageSelection($('ptSplitRange').value, total);
      if (!pages.length) { UI().toast('اكتب أرقام الصفحات مثل: 1-3, 5', 'warn'); return; }
      setProgress(40, 'جاري استخراج الصفحات...');
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, pages.map((p) => p - 1));
      copied.forEach((pg) => out.addPage(pg));
      const bytes = await out.save();
      const outName = `${base}-pages-${pages[0]}-${pages[pages.length - 1]}.pdf`;
      EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
      await maybeSavePdfToLib(outName, bytes, `صفحات مستخرجة (${pages.length})`);
      setProgress(null);
      setResult(`<strong>تم استخراج ${pages.length} صفحة في ملف واحد!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
      UI().toast('تم استخراج الصفحات وتحميلها!');
      return;
    }

    // Split EVERY page into its own PDF inside one clean ZIP archive
    const entries = [];
    for (let i = 0; i < total; i++) {
      setProgress(Math.round(((i + 1) / total) * 88), `جاري فصل الصفحة ${i + 1} من ${total}...`);
      const single = await PDFDocument.create();
      const [copied] = await single.copyPages(src, [i]);
      single.addPage(copied);
      const bytes = await single.save();
      const pad = String(i + 1).padStart(String(total).length, '0');
      entries.push({ name: `${base}-page-${pad}.pdf`, data: bytes });
    }
    setProgress(95, 'جاري ضغط الصفحات في ملف ZIP واحد...');
    const zipBlob = buildZipBlob(entries);
    const zipName = `${base}-split-pages.zip`;
    EXP().downloadBlob(zipBlob, zipName);
    setProgress(null);
    setResult(`<strong>تم تقسيم الملف إلى ${total} ملف PDF منفصل!</strong><div class="hint">تم تنزيلها داخل ملف مضغوط واحد: <strong>${UI().escapeHtml(zipName)}</strong> (${UI().formatBytes(zipBlob.size)}) — فك الضغط لتحصل على كل صفحة منفصلة.</div>`);
    UI().toast(`تم تقسيم الملف إلى ${total} صفحة منفصلة داخل ZIP!`);
  }

  /* ---------------- 6. ROTATE PDF ---------------- */
  async function runRotate() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    requirePdfLib();
    const { PDFDocument, degrees } = window.PDFLib;
    const angle = parseInt($('ptRotateAngle').value, 10) || 90;
    setProgress(35, 'جاري تدوير الصفحات...');
    const doc = await PDFDocument.load(state.buffer.slice(0), { ignoreEncryption: true });
    const pages = doc.getPages();
    let count = 0;
    pages.forEach((pg, i) => {
      if (state.rotateSelected.size === 0 || state.rotateSelected.has(i + 1)) {
        const cur = pg.getRotation()?.angle || 0;
        pg.setRotation(degrees((cur + angle + 360) % 360));
        count++;
      }
    });
    const bytes = await doc.save();
    const outName = `${baseNameNoExt(state.name)}-rotated.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await maybeSavePdfToLib(outName, bytes, `تدوير ${angle}° لـ ${count} صفحة`);
    setProgress(null);
    setResult(`<strong>تم تدوير ${count} صفحة بنجاح (${angle}°)!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast(`تم تدوير ${count} صفحة وتحميل الملف!`);
  }

  /* ---------------- 7. CONVERT PDF -> WORD / EXCEL ---------------- */
  async function extractStructuredPages() {
    requirePdfJs();
    const pdf = await window.pdfjsLib.getDocument({ data: state.buffer.slice(0) }).promise;
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      setProgress(Math.round((p / pdf.numPages) * 85), `جاري قراءة الصفحة ${p} من ${pdf.numPages}...`);
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const rowMap = new Map();
      for (const item of content.items) {
        if (!item || typeof item.str !== 'string') continue;
        const s = item.str.trim();
        if (!s) continue;
        const y = Math.round((item.transform?.[5] || 0) / 5) * 5;
        if (!rowMap.has(y)) rowMap.set(y, []);
        rowMap.get(y).push(item);
      }
      const ys = [...rowMap.keys()].sort((a, b) => b - a);
      const lines = [];
      const tableRows = [];

      ys.forEach((y) => {
        const items = rowMap.get(y);
        const joined = items.map((i) => i.str).join('');
        const isRtl = /[\u0600-\u06FF]/.test(joined);
        items.sort((a, b) => {
          const xa = a.transform?.[4] || 0;
          const xb = b.transform?.[4] || 0;
          return isRtl ? xb - xa : xa - xb;
        });
        lines.push(items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim());

        // Column split for Excel based on horizontal gaps
        const cols = [];
        let curCell = '';
        let prevEnd = null;
        for (const it of items) {
          const x = it.transform?.[4] || 0;
          const w = it.width || 0;
          if (prevEnd !== null) {
            const gap = isRtl ? (prevEnd - (x + w)) : (x - prevEnd);
            if (gap > 14 && curCell.trim()) {
              cols.push(curCell.trim());
              curCell = it.str;
            } else {
              curCell += (curCell ? ' ' : '') + it.str;
            }
          } else {
            curCell = it.str;
          }
          prevEnd = isRtl ? x : x + w;
        }
        if (curCell.trim()) cols.push(curCell.trim());
        if (cols.length) tableRows.push(cols);
      });

      pages.push({ pageNum: p, lines: lines.filter(Boolean), tableRows });
    }
    return pages;
  }

  async function runConvertToWord() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    const pages = await extractStructuredPages();
    const esc = UI().escapeHtml;
    const totalLines = pages.reduce((s, p) => s + p.lines.length, 0);
    if (!totalLines) {
      setProgress(null);
      UI().toast('هذا الملف مصوّر (Scanned) ولا يحتوي على نص رقمي قابل للاستخراج.', 'warn', 5000);
      return;
    }

    const bodyHtml = pages.map((pg, idx) => `
      <div class="doc-page" ${idx > 0 ? 'style="page-break-before:always;"' : ''}>
        <p style="font-size:9pt;color:#64748b;border-bottom:1px solid #cbd5e1;padding-bottom:4px;">صفحة ${pg.pageNum} من ${pages.length}</p>
        ${pg.lines.map((l) => `<p style="margin:4pt 0;font-size:11pt;line-height:1.6;">${esc(l)}</p>`).join('')}
      </div>
    `).join('');

    const wordDoc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<title>${esc(baseNameNoExt(state.name))}</title>
<style>body{font-family:'Times New Roman','Cairo',Arial,sans-serif;direction:rtl;text-align:right;color:#0f172a;}</style>
</head>
<body>${bodyHtml}</body>
</html>`;

    const blob = new Blob(['\uFEFF' + wordDoc], { type: 'application/msword;charset=utf-8' });
    const outName = `${baseNameNoExt(state.name)}.doc`;
    EXP().downloadBlob(blob, outName);
    setProgress(null);
    setResult(`<strong>تم تحويل الملف إلى Word بنجاح!</strong><div class="hint">${UI().escapeHtml(outName)} • ${pages.length} صفحة • ${totalLines} سطر مستخرج (يفتح مباشرة في Microsoft Word وGoogle Docs).</div>`);
    UI().toast('تم تحويل PDF إلى Word وتحميله!');
  }

  async function runConvertToExcel() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    const pages = await extractStructuredPages();
    const totalRows = pages.reduce((s, p) => s + p.tableRows.length, 0);
    if (!totalRows) {
      setProgress(null);
      UI().toast('هذا الملف مصوّر (Scanned) ولا يحتوي على نص رقمي قابل للاستخراج.', 'warn', 5000);
      return;
    }

    const combine = $('ptExcelCombine')?.checked;
    const sheets = [];
    if (combine) {
      const allRows = [];
      let maxCols = 1;
      pages.forEach((pg) => {
        allRows.push([`--- صفحة ${pg.pageNum} ---`]);
        pg.tableRows.forEach((r) => {
          maxCols = Math.max(maxCols, r.length);
          allRows.push(r);
        });
      });
      const headers = Array.from({ length: maxCols }, (_, i) => `عمود ${i + 1}`);
      sheets.push({ name: 'بيانات PDF', headers, rows: allRows.map((r) => headers.map((_, i) => r[i] ?? '')) });
    } else {
      pages.forEach((pg) => {
        if (!pg.tableRows.length) return;
        const maxCols = Math.max(...pg.tableRows.map((r) => r.length), 1);
        const headers = pg.tableRows[0].length === maxCols
          ? pg.tableRows[0]
          : Array.from({ length: maxCols }, (_, i) => `عمود ${i + 1}`);
        const body = pg.tableRows[0].length === maxCols ? pg.tableRows.slice(1) : pg.tableRows;
        sheets.push({
          name: `صفحة ${pg.pageNum}`,
          headers,
          rows: body.map((r) => headers.map((_, i) => r[i] ?? ''))
        });
      });
    }

    const res = EXP().exportExcelFromTables({ filename: baseNameNoExt(state.name) + '-converted', sheets });
    setProgress(null);
    setResult(`<strong>تم تحويل الملف إلى Excel بنجاح!</strong><div class="hint">${UI().escapeHtml(res.filename)} • ${sheets.length} ورقة • ${totalRows} صف مستخرج.</div>`);
    UI().toast('تم تحويل PDF إلى Excel وتحميله!');
  }

  async function runPreviewExtract() {
    if (!state.buffer) { UI().toast('حمّل ملف PDF أولاً.', 'warn'); return; }
    const pages = await extractStructuredPages();
    const esc = UI().escapeHtml;
    const allText = pages.map((pg) => `=== صفحة ${pg.pageNum} ===\n${pg.lines.join('\n')}`).join('\n\n');
    const previewEl = $('ptExtractPreview');
    if (previewEl) {
      previewEl.classList.remove('hidden');
      const txtEl = $('ptExtractText');
      if (txtEl) txtEl.value = allText;
      const tblWrap = $('ptExtractTableWrap');
      if (tblWrap) {
        const firstPg = pages.find((p) => p.tableRows.length);
        if (firstPg) {
          const maxCols = Math.max(...firstPg.tableRows.map((r) => r.length), 1);
          tblWrap.innerHTML = `<table class="rpt-table" style="font-size:0.78rem;"><tbody>${firstPg.tableRows.slice(0, 25).map((r) => `<tr>${Array.from({ length: maxCols }, (_, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        } else {
          tblWrap.innerHTML = '<p class="hint" style="margin:0;">لا توجد جداول رقمية مكتشفة في هذا الملف.</p>';
        }
      }
    }
    setProgress(null);
    UI().toast('تم استخراج النصوص والجداول للمعاينة!');
  }

  async function safeRun(fn) {
    if (state.busy) return;
    state.busy = true;
    try {
      await fn();
    } catch (err) {
      setProgress(null);
      UI().toast(err.message || 'حدث خطأ أثناء معالجة الملف.', 'error', 5000);
    } finally {
      state.busy = false;
    }
  }

  function bindEvents() {
    // Tool switcher
    document.querySelectorAll('[data-pt-tool]').forEach((b) => {
      b.addEventListener('click', () => setTool(b.dataset.ptTool));
    });

    // File upload & library picker
    $('ptBtnUpload')?.addEventListener('click', () => $('ptFileInput')?.click());
    $('ptBtnFromLib')?.addEventListener('click', pickFromLibrary);
    $('ptFileInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const buf = await f.arrayBuffer();
      await loadPdfBuffer(f.name, buf, f.size);
      e.target.value = '';
    });

    // Delete page chips & quick range
    $('ptDeleteGrid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-del-page]');
      if (!btn) return;
      const p = Number(btn.dataset.delPage);
      if (state.deletedPages.has(p)) state.deletedPages.delete(p);
      else state.deletedPages.add(p);
      renderPageChips();
    });
    $('ptBtnApplyDelRange')?.addEventListener('click', () => {
      const list = parsePageSelection($('ptDeleteRange').value, state.pageCount);
      if (!list.length) { UI().toast('اكتب أرقام صفحات صحيحة مثل: 2, 5-7', 'warn'); return; }
      list.forEach((p) => state.deletedPages.add(p));
      renderPageChips();
    });
    $('ptBtnClearDel')?.addEventListener('click', () => { state.deletedPages.clear(); renderPageChips(); });

    // Rotate page chips
    $('ptRotateGrid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rot-page]');
      if (!btn) return;
      const p = Number(btn.dataset.rotPage);
      if (state.rotateSelected.has(p)) state.rotateSelected.delete(p);
      else state.rotateSelected.add(p);
      renderPageChips();
    });
    $('ptBtnClearRot')?.addEventListener('click', () => { state.rotateSelected.clear(); renderPageChips(); });

    // Text live preview sync
    ['ptTextContent', 'ptTextPos', 'ptTextColor', 'ptTextOpacity', 'ptTextAngle', 'ptTextSize'].forEach((id) => {
      $(id)?.addEventListener('input', () => {
        if ($('ptOpacityLabel') && id === 'ptTextOpacity') $('ptOpacityLabel').textContent = $(id).value + '%';
        if ($('ptAngleLabel') && id === 'ptTextAngle') $('ptAngleLabel').textContent = $(id).value + '°';
        updateTextOverlayPreview();
      });
      $(id)?.addEventListener('change', updateTextOverlayPreview);
    });
    $('ptTextScope')?.addEventListener('change', (e) => {
      $('ptTextRangeWrap')?.classList.toggle('hidden', e.target.value !== 'range');
    });

    // Split mode toggle
    $('ptSplitMode')?.addEventListener('change', (e) => {
      $('ptSplitRangeWrap')?.classList.toggle('hidden', e.target.value !== 'extract');
    });

    // Action buttons
    $('ptRunNumber')?.addEventListener('click', () => safeRun(runNumberPages));
    $('ptRunDelete')?.addEventListener('click', () => safeRun(runDeletePages));
    $('ptRunText')?.addEventListener('click', () => safeRun(runAddText));
    $('ptRunCompress')?.addEventListener('click', () => safeRun(runCompress));
    $('ptRunSplit')?.addEventListener('click', () => safeRun(runSplit));
    $('ptRunRotate')?.addEventListener('click', () => safeRun(runRotate));
    $('ptRunToWord')?.addEventListener('click', () => safeRun(runConvertToWord));
    $('ptRunToExcel')?.addEventListener('click', () => safeRun(runConvertToExcel));
    $('ptRunExtractPreview')?.addEventListener('click', () => safeRun(runPreviewExtract));
    $('ptBtnCopyExtract')?.addEventListener('click', async () => {
      const txt = $('ptExtractText')?.value || '';
      if (!txt) return;
      try { await navigator.clipboard.writeText(txt); UI().toast('تم نسخ النص المستخرج!'); }
      catch { $('ptExtractText')?.select(); document.execCommand('copy'); UI().toast('تم نسخ النص!'); }
    });
  }

  function init() {
    if (!$('view-tools')) return;
    bindEvents();
    renderFileHeader();
    renderPageChips();
    setTool('number');
  }

  window.P0P.PdfTools = {
    init,
    loadPdfBuffer,
    setTool,
    getLoaded: () => state,
    helpers: {
      setProgress,
      setResult,
      maybeSavePdfToLib,
      requirePdfLib,
      requirePdfJs,
      parsePageSelection,
      renderTextToPng,
      baseNameNoExt,
      extractStructuredPages,
      safeRun
    }
  };
})();
