/* p0p — Main Application Controller */
(function () {
  const { DB, UI, Parsers, Exporters, AI } = window.P0P;

  const state = {
    view: 'library',
    files: [],
    selectedIds: new Set(),
    filterKind: 'all',
    filterTag: 'all',
    search: '',
    sortBy: 'newest',

    // Composite Report
    reportSelectedIds: new Set(),
    reportPalette: 'teal',
    reportAiSummary: '',
    reportGeneratedHtml: '',

    // PDF Merge Queue: [{ id, sourceId, name, size, pageCount, buffer, range }]
    mergeQueue: [],
    dragIndex: null,

    // Data -> Excel / PDF
    dataMode: 'paste',
    dataFormatLabel: '—',
    dataHeaders: ['الصنف', 'الكمية', 'السعر', 'الإجمالي'],
    dataRows: [
      ['منتج أ', '5', '250', '1250'],
      ['منتج ب', '3', '400', '1200'],
      ['منتج ج', '10', '90', '900']
    ],
    dataPalette: 'teal',

    // PWA Install Prompt
    deferredPrompt: null,
    settings: DB.getSettings()
  };

  const TEMPLATES = {
    sales: {
      title: 'تقرير المبيعات اليومي',
      headers: ['المنتج / الخدمة', 'الكمية', 'سعر الوحدة', 'الإجمالي'],
      rows: [
        ['باقة أساسية', '12', '350', '4200'],
        ['باقة احترافية', '7', '650', '4550'],
        ['استشارة فنية', '4', '500', '2000'],
        ['دعم شهري', '9', '200', '1800']
      ]
    },
    expenses: {
      title: 'كشف المصروفات الشهرية',
      headers: ['البند', 'التصنيف', 'التاريخ', 'المبلغ'],
      rows: [
        ['إيجار المكتب', 'ثابت', UI.todayISO(), '6500'],
        ['إنترنت واتصالات', 'تشغيل', UI.todayISO(), '850'],
        ['إعلانات ممولة', 'تسويق', UI.todayISO(), '3200'],
        ['مستلزمات مكتبية', 'متنوع', UI.todayISO(), '450']
      ]
    },
    clients: {
      title: 'قاعدة بيانات العملاء',
      headers: ['اسم العميل', 'الهاتف', 'المدينة', 'الحالة'],
      rows: [
        ['أحمد علي', '01012345678', 'القاهرة', 'نشط'],
        ['سارة محمد', '01198765432', 'الإسكندرية', 'متابعة'],
        ['محمود حسن', '01255544433', 'المنصورة', 'عميل جديد']
      ]
    },
    inventory: {
      title: 'جرد المخزون',
      headers: ['الكود', 'اسم الصنف', 'المتوفر', 'حد الطلب', 'التكلفة'],
      rows: [
        ['P-101', 'شاشة 24 بوصة', '18', '5', '3400'],
        ['P-102', 'لوحة مفاتيح', '42', '10', '420'],
        ['P-103', 'فأرة لاسلكية', '8', '12', '280']
      ]
    },
    tasks: {
      title: 'خطة المهام والمتابعة',
      headers: ['المهمة', 'المسؤول', 'الأولوية', 'موعد التسليم', 'الحالة'],
      rows: [
        ['مراجعة تقرير الشهر', 'أحمد', 'عالية', UI.todayISO(), 'قيد التنفيذ'],
        ['تحديث قائمة الأسعار', 'منى', 'متوسطة', UI.todayISO(), 'لم تبدأ'],
        ['إرسال الفواتير', 'خالد', 'عالية', UI.todayISO(), 'مكتملة']
      ]
    }
  };

  /* ---------------- Helper ---------------- */
  function $(id) { return document.getElementById(id); }

  function detectFileKind(fileName) {
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    if (ext === 'pdf') return { kind: 'pdf', ext: 'pdf' };
    if (['xlsx', 'xls', 'xlsm', 'ods', 'csv', 'tsv', 'txt'].includes(ext)) return { kind: 'excel', ext };
    return null;
  }

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    const iconHtml = t === 'dark' ? UI.icons.sun : UI.icons.moon;
    const btnDesk = $('themeToggleDesk');
    const btnMob = $('themeToggleMob');
    if (btnDesk) btnDesk.innerHTML = iconHtml + '<span>' + (t === 'dark' ? 'فاتح' : 'داكن') + '</span>';
    if (btnMob) btnMob.innerHTML = iconHtml;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', t === 'dark' ? '#0b1120' : '#0f766e');
  }

  function switchView(viewName) {
    const isOffer = viewName === 'offer' || viewName === 'offer-gpi';
    const targetView = isOffer ? 'offer' : viewName;
    state.view = targetView;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + targetView));
    document.querySelectorAll('[data-nav]').forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === viewName));
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (viewName === 'report') renderReportPicker();
    if (isOffer && window.P0P.Offer) window.P0P.Offer.setMode(viewName === 'offer-gpi' ? 'gpi' : 'ece');
    if (viewName === 'assistant' && window.P0P.Assistant) window.P0P.Assistant.refreshBadge();
    if (viewName === 'merge') renderMergeQueue();
    if (viewName === 'data') { renderDataEditor(); renderDataPreview(); }
    if (viewName === 'settings') renderSettings();
  }

  async function refreshFiles(silent = false) {
    try {
      state.files = await DB.getAllFiles(false);
    } catch (err) {
      if (!silent) UI.toast('تعذّر قراءة قاعدة البيانات المحلية: ' + err.message, 'error');
      state.files = [];
    }
    // Keep selection IDs valid
    const valid = new Set(state.files.map((f) => f.id));
    state.selectedIds = new Set([...state.selectedIds].filter((id) => valid.has(id)));
    state.reportSelectedIds = new Set([...state.reportSelectedIds].filter((id) => valid.has(id)));

    renderLibrary();
    updateSidebarStats();
    if (state.view === 'report') renderReportPicker();
  }

  async function updateSidebarStats() {
    const stats = await DB.getStorageStats();
    const badge = $('navLibCount');
    if (badge) badge.textContent = stats.count;
    const kpiTotal = $('kpiTotal');
    const kpiPdf = $('kpiPdf');
    const kpiExcel = $('kpiExcel');
    const kpiSize = $('kpiSize');
    if (kpiTotal) kpiTotal.textContent = stats.count;
    if (kpiPdf) kpiPdf.textContent = stats.pdfCount;
    if (kpiExcel) kpiExcel.textContent = stats.excelCount;
    if (kpiSize) kpiSize.textContent = UI.formatBytes(stats.totalBytes);

    const storLabel = $('storageUsedLabel');
    const storFill = $('storageFill');
    if (storLabel) storLabel.textContent = UI.formatBytes(stats.totalBytes);
    if (storFill) {
      const pct = stats.quota ? Math.min(100, Math.max(2, (stats.usage / stats.quota) * 100)) : Math.min(100, (stats.totalBytes / (50 * 1024 * 1024)) * 100);
      storFill.style.width = (stats.totalBytes ? Math.max(4, pct) : 0) + '%';
    }
  }

  function renderLibStatusBanner() {
    const st = Parsers.getLibStatus();
    const banner = $('libStatusBanner');
    if (!banner) return;
    const missing = [];
    if (!st.pdfLib) missing.push('PDF-lib (الدمج)');
    if (!st.pdfjs) missing.push('PDF.js (قراءة النصوص)');
    if (!st.xlsx) missing.push('SheetJS (Excel)');
    if (missing.length === 0) {
      banner.classList.add('hidden');
    } else {
      banner.classList.remove('hidden');
      const txt = $('libStatusText');
      if (txt) {
        txt.textContent = `بعض المكتبات المساعدة غير محمّلة حالياً (${missing.join('، ')}). التطبيق يعمل ويحفظ ملفاتك، واتصل بالإنترنت مرة واحدة لتحميلها وتخزينها أوفلاين.`;
      }
    }
  }

  /* ---------------- LIBRARY VIEW ---------------- */
  async function handleLibraryUpload(fileList) {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;

    const progWrap = $('uploadProgress');
    const progText = $('uploadProgressText');
    const progPct = $('uploadProgressPct');
    const progFill = $('uploadProgressFill');
    progWrap.classList.remove('hidden');

    const defaultTag = $('uploadDefaultTag')?.value || 'عام';
    const defaultNote = ($('uploadDefaultNote')?.value || '').trim();
    const defaultDate = UI.dmyToISO($('uploadDefaultDate')?.value) || UI.todayISO();

    let added = 0;
    let skipped = 0;
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      const info = detectFileKind(f.name);
      if (!info) { skipped++; continue; }

      const pct = Math.round(((i) / arr.length) * 100);
      progText.textContent = `جاري إضافة وتحليل (${i + 1}/${arr.length}): ${f.name}`;
      progPct.textContent = pct + '%';
      progFill.style.width = Math.max(8, pct) + '%';

      try {
        const buffer = await f.arrayBuffer();
        const analysis = await Parsers.analyzeFile({ kind: info.kind, ext: info.ext, name: f.name }, buffer);
        await DB.saveFile({
          name: f.name,
          ext: info.ext,
          kind: info.kind,
          mime: f.type || (info.kind === 'pdf' ? 'application/pdf' : 'application/octet-stream'),
          size: f.size,
          tag: defaultTag,
          note: defaultNote,
          reportDate: defaultDate,
          source: 'upload',
          buffer,
          analysis
        });
        added++;
      } catch (err) {
        UI.toast(`تعذّر حفظ "${f.name}": ${err.message}`, 'error');
      }
    }

    progFill.style.width = '100%';
    progPct.textContent = '100%';
    progText.textContent = `تمت إضافة ${added} ملف بنجاح.`;
    setTimeout(() => progWrap.classList.add('hidden'), 1400);

    if ($('uploadDefaultNote')) $('uploadDefaultNote').value = '';
    if ($('libFileInput')) $('libFileInput').value = '';

    await refreshFiles();
    if (added > 0) UI.toast(`تم حفظ ${added} ملف في مكتبة p0p${skipped ? ` (تم تخطي ${skipped} غير مدعوم)` : ''}`);
    else if (skipped > 0) UI.toast('الصيغ المدعومة فقط: PDF, XLSX, XLS, CSV, TSV, TXT', 'warn');
  }

  function renderTagOptions(selectEl, includeAll = false, selectedValue = '') {
    if (!selectEl) return;
    const tags = state.settings.tags || [];
    let html = includeAll ? `<option value="all">كل التصنيفات</option>` : '';
    html += tags.map((t) => `<option value="${UI.escapeHtml(t)}" ${t === selectedValue ? 'selected' : ''}>${UI.escapeHtml(t)}</option>`).join('');
    selectEl.innerHTML = html;
  }

  function renderLibrary() {
    renderTagOptions($('uploadDefaultTag'), false, $('uploadDefaultTag')?.value || state.settings.tags[0] || 'عام');

    // Filter chips
    const chipsEl = $('filterChips');
    if (chipsEl) {
      const usedTags = [...new Set(state.files.map((f) => f.tag || 'عام'))];
      const allTags = [...new Set([...state.settings.tags, ...usedTags])].slice(0, 10);
      const chip = (label, active, dataAttr) => `<button type="button" class="chip ${active ? 'active' : ''}" ${dataAttr}>${UI.escapeHtml(label)}</button>`;
      chipsEl.innerHTML = [
        chip('الكل', state.filterKind === 'all' && state.filterTag === 'all', 'data-filter-reset="1"'),
        chip('PDF', state.filterKind === 'pdf', 'data-filter-kind="pdf"'),
        chip('Excel / جداول', state.filterKind === 'excel', 'data-filter-kind="excel"'),
        ...allTags.map((t) => chip(t, state.filterTag === t, `data-filter-tag="${UI.escapeHtml(t)}"`))
      ].join('');
    }

    // Apply search & filters
    const q = state.search.trim().toLowerCase();
    let list = state.files.filter((f) => {
      if (state.filterKind !== 'all' && f.kind !== state.filterKind) return false;
      if (state.filterTag !== 'all' && (f.tag || 'عام') !== state.filterTag) return false;
      if (q) {
        const hay = [f.name, f.tag, f.note, f.reportDate, f.analysis?.summary, f.analysis?.text].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (state.sortBy === 'oldest') return (a.reportDate || a.createdAt).localeCompare(b.reportDate || b.createdAt);
      if (state.sortBy === 'name') return a.name.localeCompare(b.name, 'ar');
      if (state.sortBy === 'size') return (b.size || 0) - (a.size || 0);
      return (b.reportDate || b.createdAt).localeCompare(a.reportDate || a.createdAt);
    });

    // Selection bar
    const selBar = $('selectionBar');
    if (selBar) {
      if (state.selectedIds.size > 0) {
        selBar.classList.remove('hidden');
        $('selectionCount').textContent = `تم تحديد ${state.selectedIds.size} ملف`;
      } else {
        selBar.classList.add('hidden');
      }
    }

    const grid = $('fileGrid');
    const empty = $('libraryEmpty');
    if (!grid || !empty) return;

    if (!list.length) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      empty.querySelector('h3').textContent = state.files.length ? 'لا توجد نتائج مطابقة للبحث' : 'مكتبة p0p فارغة حالياً';
      empty.querySelector('p').textContent = state.files.length ? 'جرّب تغيير كلمة البحث أو الفلاتر.' : 'أضف تقارير PDF أو Excel من الأعلى لتحفظها وتسترجعها وتعمل منها تقارير شاملة في أي وقت.';
      return;
    }
    empty.classList.add('hidden');

    grid.innerHTML = list.map((f) => {
      const a = f.analysis || {};
      const sel = state.selectedIds.has(f.id);
      const countBadge = f.kind === 'pdf'
        ? (a.pageCount ? `${a.pageCount} صفحة` : 'PDF')
        : (a.rowCount ? `${a.rowCount} صف` : 'جدول');
      const statusBadge = a.status === 'ok'
        ? '<span class="badge ok">محلّل ✓</span>'
        : a.status === 'scanned'
          ? '<span class="badge warn">ممسوح/بدون نص</span>'
          : '<span class="badge warn">محفوظ فقط</span>';
      const sourceBadge = f.source === 'merged'
        ? '<span class="badge ai">مدمج</span>'
        : f.source === 'generated'
          ? '<span class="badge ai">مُنشأ بـ p0p</span>'
          : '';

      return `
        <article class="file-card ${sel ? 'selected' : ''}" data-file-id="${UI.escapeHtml(f.id)}">
          <div class="file-card-top">
            <input type="checkbox" class="file-check" data-action="toggle-select" ${sel ? 'checked' : ''} aria-label="تحديد ${UI.escapeHtml(f.name)}">
            <div class="file-type-icon ${f.kind}">${f.kind === 'pdf' ? 'PDF' : UI.escapeHtml((f.ext || 'XLS').toUpperCase().slice(0, 4))}</div>
            <div class="file-info">
              <h3 class="file-title" title="${UI.escapeHtml(f.name)}">${UI.escapeHtml(f.name)}</h3>
              <div class="file-meta">
                <span>${UI.escapeHtml(UI.formatDateAr(f.reportDate))}</span>
                <span>•</span>
                <span>${UI.escapeHtml(UI.formatBytes(f.size))}</span>
                <span>•</span>
                <span>${UI.escapeHtml(countBadge)}</span>
              </div>
            </div>
          </div>
          ${f.note ? `<p class="file-note">${UI.escapeHtml(f.note)}</p>` : ''}
          <div class="file-badges">
            <span class="badge tag">${UI.escapeHtml(f.tag || 'عام')}</span>
            ${statusBadge}
            ${sourceBadge}
          </div>
          <div class="file-actions">
            <button type="button" class="btn btn-sm" data-action="preview">${UI.icons.eye} تفاصيل</button>
            <button type="button" class="btn btn-sm" data-action="download">${UI.icons.download}</button>
            ${f.kind === 'pdf' ? `<button type="button" class="btn btn-sm" data-action="to-merge" title="إرسال للدمج">${UI.icons.merge} دمج</button>` : ''}
            <span class="spacer"></span>
            <button type="button" class="btn btn-sm btn-ghost" data-action="edit" title="تعديل البيانات">${UI.icons.edit}</button>
            <button type="button" class="btn btn-sm btn-danger btn-del-explicit" data-action="delete" title="حذف">${UI.icons.trash} حذف</button>
          </div>
        </article>
      `;
    }).join('');
  }

  async function openFileDetails(id) {
    const rec = await DB.getFile(id);
    if (!rec) return;
    const a = rec.analysis || {};
    let contentHtml = '';
    if (rec.kind === 'pdf') {
      contentHtml = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <span class="badge pdf">PDF</span>
          <span class="badge tag">${a.pageCount || 0} صفحة</span>
          <span class="badge tag">${UI.formatNumber(a.wordCount || 0)} كلمة</span>
          <span class="badge tag">${UI.formatBytes(rec.size)}</span>
        </div>
        ${a.note ? `<div class="status-banner" style="margin-bottom:12px;"><span>${UI.escapeHtml(a.note)}</span></div>` : ''}
        ${a.numbers?.length ? `<h4 style="margin:10px 0 6px;font-size:0.9rem;">أبرز الأرقام المستخرجة</h4><ul style="margin:0 0 12px;padding-right:18px;font-size:0.84rem;">${a.numbers.slice(0, 10).map((n) => `<li>${UI.escapeHtml(n)}</li>`).join('')}</ul>` : ''}
        <h4 style="margin:10px 0 6px;font-size:0.9rem;">الملخص / النص المستخرج</h4>
        <div class="rpt-excerpt" style="max-height:280px;overflow-y:auto;background:var(--surface-2);color:var(--text);border-color:var(--border);">${UI.escapeHtml(a.text || a.summary || 'لا يوجد نص مستخرج حالياً.')}</div>
      `;
    } else {
      const sheets = a.sheets || [];
      contentHtml = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <span class="badge excel">${UI.escapeHtml((rec.ext || 'XLSX').toUpperCase())}</span>
          <span class="badge tag">${sheets.length} ورقة</span>
          <span class="badge tag">${UI.formatNumber(a.rowCount || 0)} صف</span>
          <span class="badge tag">${UI.formatBytes(rec.size)}</span>
        </div>
        ${a.note ? `<div class="status-banner" style="margin-bottom:12px;"><span>${UI.escapeHtml(a.note)}</span></div>` : ''}
        ${sheets.map((sh) => `
          <div style="margin-bottom:14px;">
            <h4 style="margin:0 0 6px;font-size:0.92rem;">ورقة: ${UI.escapeHtml(sh.name)} (${sh.rowCount} صف × ${sh.colCount} عمود)</h4>
            ${sh.stats?.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">${sh.stats.slice(0, 6).map((st) => `<span class="badge ok">${UI.escapeHtml(st.col)}: مجموع ${UI.formatNumber(st.sum)}</span>`).join('')}</div>` : ''}
            <div class="table-scroll">
              <table class="rpt-table" style="font-size:0.78rem;">
                <thead><tr>${(sh.headers || []).slice(0, 10).map((h) => `<th>${UI.escapeHtml(h)}</th>`).join('')}</tr></thead>
                <tbody>
                  ${(sh.previewRows || []).slice(0, 12).map((r) => `<tr>${(sh.headers || []).slice(0, 10).map((_, ci) => `<td>${UI.escapeHtml(r[ci] ?? '')}</td>`).join('')}</tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `).join('') || '<p style="color:var(--text-soft);">لا توجد معاينة جدولية متاحة. اضغط "إعادة التحليل" بعد تحميل المكتبات.</p>'}
      `;
    }

    UI.openModal({
      title: rec.name,
      wide: true,
      body: contentHtml,
      footer: `
        <button type="button" class="btn" id="mdlReanalyze">${UI.icons.refresh} إعادة التحليل</button>
        <button type="button" class="btn" id="mdlSendReport">${UI.icons.report} إرسال للتقرير الشامل</button>
        <button type="button" class="btn btn-primary" id="mdlDownloadFile">${UI.icons.download} تحميل الملف</button>
      `,
      onOpen: (m) => {
        m.querySelector('#mdlDownloadFile').onclick = () => downloadStoredFile(rec);
        m.querySelector('#mdlSendReport').onclick = () => {
          state.reportSelectedIds.add(rec.id);
          UI.closeModal();
          switchView('report');
          UI.toast('تمت إضافة الملف إلى التقرير الشامل');
        };
        m.querySelector('#mdlReanalyze').onclick = async () => {
          if (!rec.buffer) { UI.toast('لا توجد بيانات خام لهذا الملف (استعادة بيانات فقط).', 'warn'); return; }
          const next = await Parsers.analyzeFile(rec, rec.buffer);
          await DB.updateFileMeta(rec.id, { analysis: next });
          await refreshFiles();
          UI.closeModal();
          UI.toast('تمت إعادة تحليل الملف بنجاح');
          openFileDetails(rec.id);
        };
      }
    });
  }

  function openEditFileModal(id) {
    const f = state.files.find((x) => x.id === id);
    if (!f) return;
    const tagOpts = [...new Set([...state.settings.tags, f.tag || 'عام'])]
      .map((t) => `<option value="${UI.escapeHtml(t)}" ${t === f.tag ? 'selected' : ''}>${UI.escapeHtml(t)}</option>`).join('');
    UI.openModal({
      title: 'تعديل بيانات الملف',
      body: `
        <div class="form-grid">
          <div class="field full">
            <label>اسم الملف</label>
            <input type="text" class="input" id="editFileName" value="${UI.escapeHtml(f.name)}">
          </div>
          <div class="field">
            <label>التصنيف</label>
            <select class="select" id="editFileTag">${tagOpts}</select>
          </div>
          <div class="field">
            <label>تاريخ التقرير (يوم/شهر/سنة)</label>
            <div class="date-dmy-wrap">
              <input type="text" class="input date-dmy-input" id="editFileDate" inputmode="numeric" placeholder="DD/MM/YYYY" value="${UI.escapeHtml(UI.isoToDMY(f.reportDate || UI.todayISO()))}" autocomplete="off">
              <input type="date" class="date-dmy-native" tabindex="-1" aria-hidden="true">
              <button type="button" class="date-dmy-btn" title="اختيار من التقويم" aria-label="اختيار من التقويم">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              </button>
            </div>
          </div>
          <div class="field full">
            <label>ملاحظة / وصف مختصر</label>
            <textarea class="textarea" id="editFileNote" style="min-height:80px;">${UI.escapeHtml(f.note || '')}</textarea>
          </div>
        </div>
      `,
      footer: `
        <button type="button" class="btn" data-modal-close>إلغاء</button>
        <button type="button" class="btn btn-primary" id="saveFileMetaBtn">${UI.icons.save} حفظ التعديلات</button>
      `,
      onOpen: (m) => {
        UI.bindDateControl(m.querySelector('#editFileDate'));
        m.querySelector('#saveFileMetaBtn').onclick = async () => {
          const name = m.querySelector('#editFileName').value.trim() || f.name;
          const tag = m.querySelector('#editFileTag').value;
          const reportDate = UI.dmyToISO(m.querySelector('#editFileDate').value) || f.reportDate;
          const note = m.querySelector('#editFileNote').value.trim();
          await DB.updateFileMeta(f.id, { name, tag, reportDate, note });
          await refreshFiles();
          UI.closeModal();
          UI.toast('تم تحديث بيانات الملف');
        };
      }
    });
  }

  async function downloadStoredFile(recOrId) {
    const rec = typeof recOrId === 'string' ? await DB.getFile(recOrId) : recOrId;
    if (!rec || !rec.buffer) { UI.toast('لا توجد بيانات خام لتحميل هذا الملف.', 'warn'); return; }
    Exporters.downloadBlob(new Blob([rec.buffer], { type: rec.mime || 'application/octet-stream' }), rec.name);
  }

  /* ---------------- COMPOSITE REPORT VIEW ---------------- */
  function renderReportPicker() {
    const listEl = $('reportPickerList');
    if (!listEl) return;
    if (!state.files.length) {
      listEl.innerHTML = `<div class="empty-state" style="padding:20px;"><p style="margin:0;">أضف تقارير PDF أو Excel في "المكتبة" أولاً.</p></div>`;
      $('reportSelBadge').textContent = '0 ملف';
      return;
    }
    if (state.settings.author && !$('rptAuthor').value) $('rptAuthor').value = state.settings.author;
    $('reportSelBadge').textContent = `${state.reportSelectedIds.size} ملف`;
    listEl.innerHTML = state.files.map((f) => {
      const checked = state.reportSelectedIds.has(f.id);
      return `
        <label class="picker-item ${checked ? 'selected' : ''}">
          <input type="checkbox" data-rpt-id="${UI.escapeHtml(f.id)}" ${checked ? 'checked' : ''}>
          <div class="picker-item-info">
            <div class="picker-item-title">${UI.escapeHtml(f.name)}</div>
            <div class="picker-item-sub">${f.kind === 'pdf' ? 'PDF' : 'Excel'} • ${UI.escapeHtml(f.tag || 'عام')} • ${UI.escapeHtml(UI.formatDateAr(f.reportDate))}</div>
          </div>
        </label>
      `;
    }).join('');
  }

  function applyReportPreset(preset) {
    const now = new Date();
    const daysAgo = (d) => {
      const x = new Date(now); x.setDate(x.getDate() - d);
      return x.toISOString().slice(0, 10);
    };
    const monthPrefix = UI.todayISO().slice(0, 7);
    state.reportSelectedIds.clear();
    state.files.forEach((f) => {
      const d = (f.reportDate || f.createdAt || '').slice(0, 10);
      if (preset === 'all') state.reportSelectedIds.add(f.id);
      else if (preset === '7d' && d >= daysAgo(7)) state.reportSelectedIds.add(f.id);
      else if (preset === '30d' && d >= daysAgo(30)) state.reportSelectedIds.add(f.id);
      else if (preset === 'month' && d.startsWith(monthPrefix)) state.reportSelectedIds.add(f.id);
      else if (preset === 'pdf' && f.kind === 'pdf') state.reportSelectedIds.add(f.id);
      else if (preset === 'excel' && f.kind === 'excel') state.reportSelectedIds.add(f.id);
    });
    renderReportPicker();
  }

  function getSelectedReportFiles() {
    return state.files.filter((f) => state.reportSelectedIds.has(f.id));
  }

  function getReportConfig() {
    return {
      title: $('rptTitle').value.trim() || 'التقرير الشامل',
      subtitle: $('rptSubtitle').value.trim(),
      period: $('rptPeriod').value.trim(),
      author: $('rptAuthor').value.trim() || state.settings.author || '',
      detailMode: $('rptDetailMode').value,
      palette: state.reportPalette,
      landscape: $('rptLandscape').checked
    };
  }

  function generateCompositeReport(keepAi = false) {
    const files = getSelectedReportFiles();
    if (!files.length) {
      UI.toast('اختر ملفاً واحداً على الأقل لإنشاء التقرير الشامل.', 'warn');
      return;
    }
    if (!keepAi) state.reportAiSummary = '';
    const html = Exporters.buildCompositeReportHTML(getReportConfig(), files, state.reportAiSummary);
    state.reportGeneratedHtml = html;
    $('reportPreview').innerHTML = html;
    $('reportExportBar').classList.remove('hidden');
    UI.toast(keepAi ? 'تم دمج التحليل الذكي داخل التقرير!' : 'تم توليد التقرير الشامل بنجاح');
  }

  async function runAiReportSummary() {
    const files = getSelectedReportFiles();
    if (!files.length) { UI.toast('اختر الملفات أولاً.', 'warn'); return; }
    if (!state.settings.geminiKey) {
      UI.toast('أضف مفتاح Gemini API في الإعدادات أولاً، أو استخدم التقرير الأوفلاين.', 'warn', 4500);
      switchView('settings');
      setTimeout(() => $('settingGeminiKey')?.focus(), 200);
      return;
    }
    const btn = $('btnGenerateAI');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = 'جاري التحليل بالذكاء الاصطناعي...';
    try {
      const cfg = getReportConfig();
      const summary = await AI.summarizeWithGemini({
        apiKey: state.settings.geminiKey,
        model: state.settings.geminiModel,
        title: cfg.title,
        period: cfg.period,
        files,
        customInstructions: $('rptAiNotes').value.trim()
      });
      state.reportAiSummary = summary;
      generateCompositeReport(true);
    } catch (err) {
      UI.toast(err.message, 'error', 5000);
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }

  /* ---------------- PDF MERGE VIEW ---------------- */
  async function addFilesToMerge(fileList) {
    const arr = Array.from(fileList || []);
    const saveCopy = $('mergeSaveInputCopy')?.checked;
    let added = 0;
    for (const f of arr) {
      if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') continue;
      const buffer = await f.arrayBuffer();
      const analysis = await Parsers.analyzeFile({ kind: 'pdf', ext: 'pdf', name: f.name }, buffer);
      let sourceId = null;
      if (saveCopy) {
        const saved = await DB.saveFile({
          name: f.name, ext: 'pdf', kind: 'pdf', mime: 'application/pdf',
          size: f.size, tag: state.settings.tags[0] || 'عام', reportDate: UI.todayISO(),
          source: 'upload', buffer, analysis
        });
        sourceId = saved.id;
      }
      state.mergeQueue.push({
        id: DB.uid(),
        sourceId,
        name: f.name,
        size: f.size,
        pageCount: analysis.pageCount || 0,
        buffer,
        range: ''
      });
      added++;
    }
    if (saveCopy && added) await refreshFiles(true);
    if ($('mergeFileInput')) $('mergeFileInput').value = '';
    renderMergeQueue();
    if (added) UI.toast(`تمت إضافة ${added} ملف PDF إلى قائمة الدمج`);
    else UI.toast('يرجى اختيار ملفات PDF فقط.', 'warn');
  }

  async function addStoredPdfsToMerge(ids) {
    let added = 0;
    for (const id of ids) {
      const rec = await DB.getFile(id);
      if (!rec || rec.kind !== 'pdf' || !rec.buffer) continue;
      state.mergeQueue.push({
        id: DB.uid(),
        sourceId: rec.id,
        name: rec.name,
        size: rec.size,
        pageCount: rec.analysis?.pageCount || 0,
        buffer: rec.buffer,
        range: ''
      });
      added++;
    }
    renderMergeQueue();
    return added;
  }

  function openMergeLibraryPicker() {
    const pdfs = state.files.filter((f) => f.kind === 'pdf');
    if (!pdfs.length) {
      UI.toast('لا توجد ملفات PDF محفوظة في المكتبة بعد.', 'warn');
      return;
    }
    UI.openModal({
      title: 'اختر ملفات PDF من مكتبة p0p',
      body: `
        <div class="picker-list">
          ${pdfs.map((f) => `
            <label class="picker-item">
              <input type="checkbox" value="${UI.escapeHtml(f.id)}">
              <div class="picker-item-info">
                <div class="picker-item-title">${UI.escapeHtml(f.name)}</div>
                <div class="picker-item-sub">${f.analysis?.pageCount || 0} صفحة • ${UI.escapeHtml(UI.formatBytes(f.size))} • ${UI.escapeHtml(f.tag || 'عام')}</div>
              </div>
            </label>
          `).join('')}
        </div>
      `,
      footer: `
        <button type="button" class="btn" data-modal-close>إلغاء</button>
        <button type="button" class="btn btn-primary" id="mdlAddPdfsBtn">${UI.icons.plus} إضافة للدمج</button>
      `,
      onOpen: (m) => {
        m.querySelector('#mdlAddPdfsBtn').onclick = async () => {
          const ids = [...m.querySelectorAll('input[type="checkbox"]:checked')].map((i) => i.value);
          if (!ids.length) { UI.toast('اختر ملفاً واحداً على الأقل.', 'warn'); return; }
          const n = await addStoredPdfsToMerge(ids);
          UI.closeModal();
          UI.toast(`تمت إضافة ${n} ملف PDF للدمج`);
        };
      }
    });
  }

  function renderMergeQueue() {
    const listEl = $('mergeList');
    const emptyEl = $('mergeEmpty');
    const summaryEl = $('mergeSummary');
    if (!listEl || !emptyEl) return;

    const totalSize = state.mergeQueue.reduce((s, x) => s + (x.size || 0), 0);
    const totalPages = state.mergeQueue.reduce((s, x) => s + (x.pageCount || 0), 0);
    if (summaryEl) {
      summaryEl.textContent = `${state.mergeQueue.length} ملف • ${totalPages || '؟'} صفحة • ${UI.formatBytes(totalSize)}`;
    }
    const mergeBtn = $('btnRunMerge');
    if (mergeBtn) mergeBtn.disabled = state.mergeQueue.length < 1;

    if (!state.mergeQueue.length) {
      listEl.innerHTML = '';
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    listEl.innerHTML = state.mergeQueue.map((item, idx) => `
      <div class="merge-item" draggable="true" data-idx="${idx}">
        <span class="drag-handle" title="اسحب لتغيير الترتيب">${UI.icons.grip}</span>
        <input type="number" min="1" max="${state.mergeQueue.length}" class="order-num-input" value="${idx + 1}" data-action="order-num" data-idx="${idx}" aria-label="ترتيب الملف">
        <div class="merge-item-info">
          <div class="merge-item-title" title="${UI.escapeHtml(item.name)}">${UI.escapeHtml(item.name)}</div>
          <div class="merge-item-sub">
            <span>${item.pageCount ? item.pageCount + ' صفحة' : 'PDF'}</span>
            <span>•</span>
            <span>${UI.escapeHtml(UI.formatBytes(item.size))}</span>
            <input type="text" class="range-input" placeholder="الصفحات (الكل)" value="${UI.escapeHtml(item.range || '')}" data-action="range" data-idx="${idx}" title="مثال: 1-3, 5 (اتركه فارغاً لدمج كل الصفحات)">
          </div>
        </div>
        <div class="merge-controls">
          <button type="button" class="btn btn-icon-sm btn-ghost" data-action="move-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="أعلى">${UI.icons.up}</button>
          <button type="button" class="btn btn-icon-sm btn-ghost" data-action="move-down" data-idx="${idx}" ${idx === state.mergeQueue.length - 1 ? 'disabled' : ''} title="أسفل">${UI.icons.down}</button>
          <button type="button" class="btn btn-icon-sm btn-ghost" data-action="remove" data-idx="${idx}" style="color:var(--danger)" title="إزالة">${UI.icons.x}</button>
        </div>
      </div>
    `).join('');
  }

  function applyQuickMergeOrder() {
    const raw = Parsers.normalizeDigits($('mergeOrderBox').value.trim());
    if (!raw) {
      // Apply numbers entered inside each row
      const inputs = [...document.querySelectorAll('#mergeList .order-num-input')];
      if (!inputs.length) return;
      const keyed = inputs.map((inp) => ({
        idx: parseInt(inp.dataset.idx, 10),
        target: parseFloat(Parsers.normalizeDigits(inp.value)) || 9999
      })).sort((a, b) => a.target - b.target || a.idx - b.idx);
      state.mergeQueue = keyed.map((k) => state.mergeQueue[k.idx]);
      renderMergeQueue();
      UI.toast('تم تطبيق الترتيب الجديد');
      return;
    }

    const nums = raw.split(/[,،\s-]+/).map((n) => parseInt(n, 10)).filter((n) => n >= 1 && n <= state.mergeQueue.length);
    if (!nums.length) {
      UI.toast(`اكتب أرقاماً بين 1 و ${state.mergeQueue.length} مثل: 2, 1, 3`, 'warn');
      return;
    }
    const used = new Set();
    const reordered = [];
    for (const n of nums) {
      if (!used.has(n - 1)) { used.add(n - 1); reordered.push(state.mergeQueue[n - 1]); }
    }
    state.mergeQueue.forEach((item, i) => { if (!used.has(i)) reordered.push(item); });
    state.mergeQueue = reordered;
    $('mergeOrderBox').value = '';
    renderMergeQueue();
    UI.toast('تم إعادة ترتيب الملفات حسب اختيارك!');
  }

  async function runMerge() {
    if (!state.mergeQueue.length) return;
    const progWrap = $('mergeProgress');
    const progText = $('mergeProgressText');
    const progPct = $('mergeProgressPct');
    const progFill = $('mergeProgressFill');
    const btn = $('btnRunMerge');

    progWrap.classList.remove('hidden');
    btn.disabled = true;
    try {
      const outNameRaw = $('mergeOutputName').value.trim() || `p0p-merged-${UI.todayISO()}`;
      const safeName = UI.sanitizeFilename(outNameRaw, 'p0p-merged').replace(/\.pdf$/i, '') + '.pdf';
      const result = await Exporters.mergePDFs(
        state.mergeQueue,
        {
          title: outNameRaw,
          addPageNumbers: $('mergePageNumbers').checked
        },
        (pct, msg) => {
          progFill.style.width = pct + '%';
          progPct.textContent = pct + '%';
          progText.textContent = msg;
        }
      );

      Exporters.downloadBlob(result.blob, safeName);

      if ($('mergeSaveOutput').checked) {
        const analysis = await Parsers.analyzeFile({ kind: 'pdf', ext: 'pdf', name: safeName }, result.buffer);
        await DB.saveFile({
          name: safeName, ext: 'pdf', kind: 'pdf', mime: 'application/pdf',
          size: result.size, tag: state.settings.tags[0] || 'عام',
          note: `ملف مدمج من ${state.mergeQueue.length} ملفات بترتيب مخصص`,
          reportDate: UI.todayISO(), source: 'merged',
          buffer: result.buffer, analysis
        });
        await refreshFiles(true);
      }

      UI.toast(`تم دمج ${state.mergeQueue.length} ملفات (${result.pageCount} صفحة) وتحميلها!`);
    } catch (err) {
      UI.toast(err.message, 'error', 5000);
      progText.textContent = err.message;
    } finally {
      btn.disabled = state.mergeQueue.length < 1;
      setTimeout(() => progWrap.classList.add('hidden'), 2200);
    }
  }

  /* ---------------- DATA -> EXCEL / PDF VIEW ---------------- */
  function setDataMode(mode) {
    state.dataMode = mode;
    document.querySelectorAll('[data-data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.dataMode === mode));
    $('dataPastePane').classList.toggle('hidden', mode !== 'paste');
    $('dataTablePane').classList.toggle('hidden', mode !== 'table');
    if (mode === 'table') renderDataEditor();
  }

  function parsePasteAndLoad(showToast = true) {
    const raw = $('dataRawInput').value;
    const parsed = Parsers.parseSmartData(raw);
    state.dataFormatLabel = parsed.format;
    state.dataHeaders = parsed.headers.length ? parsed.headers : ['العمود 1'];
    state.dataRows = parsed.rows;
    $('dataFormatPill').textContent = `الصيغة المكتشفة: ${parsed.format} (${parsed.rows.length} صف × ${state.dataHeaders.length} عمود)`;
    renderDataPreview();
    if (showToast && raw.trim()) UI.toast(`تم تحليل البيانات كـ ${parsed.format}`);
  }

  function renderDataEditor() {
    const tbl = $('dataEditTable');
    if (!tbl) return;
    const headHtml = `
      <tr>
        <th class="row-idx">#</th>
        ${state.dataHeaders.map((h, ci) => `
          <th>
            <div style="display:flex;align-items:center;gap:2px;">
              <input type="text" data-col-header="${ci}" value="${UI.escapeHtml(h)}" aria-label="اسم العمود ${ci + 1}">
              ${state.dataHeaders.length > 1 ? `<button type="button" class="btn btn-ghost btn-icon-sm" data-del-col="${ci}" title="حذف العمود" style="width:24px;height:24px;min-height:24px;color:var(--danger);">${UI.icons.x}</button>` : ''}
            </div>
          </th>
        `).join('')}
        <th style="width:36px;"></th>
      </tr>
    `;
    const bodyHtml = state.dataRows.map((row, ri) => `
      <tr>
        <td class="row-idx">${ri + 1}</td>
        ${state.dataHeaders.map((_, ci) => `
          <td><input type="text" data-row="${ri}" data-col="${ci}" value="${UI.escapeHtml(row[ci] ?? '')}"></td>
        `).join('')}
        <td style="text-align:center;">
          <button type="button" class="btn btn-ghost btn-icon-sm" data-del-row="${ri}" title="حذف الصف" style="width:26px;height:26px;min-height:26px;color:var(--danger);">${UI.icons.trash}</button>
        </td>
      </tr>
    `).join('');
    tbl.innerHTML = `<thead>${headHtml}</thead><tbody>${bodyHtml}</tbody>`;
  }

  function getDataConfig() {
    return {
      title: $('dataTitle').value.trim() || 'تقرير البيانات',
      subtitle: $('dataSubtitle').value.trim(),
      sheetName: $('dataSheetName').value.trim() || 'البيانات',
      author: state.settings.author || '',
      notes: $('dataNotes').value.trim(),
      palette: state.dataPalette,
      includeTotals: $('dataIncludeTotals').checked,
      landscape: $('dataLandscape').checked
    };
  }

  function renderDataPreview() {
    const stats = Parsers.computeTableStats(state.dataHeaders, state.dataRows);
    const html = Exporters.buildDataReportHTML(getDataConfig(), state.dataHeaders, state.dataRows, stats);
    $('dataPreview').innerHTML = html;
  }

  function loadTemplate(key) {
    const tpl = TEMPLATES[key];
    if (!tpl) return;
    $('dataTitle').value = tpl.title;
    state.dataHeaders = [...tpl.headers];
    state.dataRows = tpl.rows.map((r) => [...r]);
    // Also populate paste box as TSV for instant visibility
    $('dataRawInput').value = [tpl.headers.join('\t'), ...tpl.rows.map((r) => r.join('\t'))].join('\n');
    state.dataFormatLabel = 'قالب جاهز';
    $('dataFormatPill').textContent = `تم تحميل قالب: ${tpl.title}`;
    renderDataEditor();
    renderDataPreview();
    UI.toast(`تم تحميل قالب "${tpl.title}"`);
  }

  async function importFileIntoDataEditor(file) {
    if (!file) return;
    const info = detectFileKind(file.name);
    if (!info || info.kind !== 'excel') {
      // Try JSON
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        $('dataRawInput').value = text;
        parsePasteAndLoad(true);
        setDataMode('paste');
        return;
      }
      UI.toast('يدعم الاستيراد هنا: CSV, TSV, TXT, JSON, XLSX, XLS', 'warn');
      return;
    }
    const buf = await file.arrayBuffer();
    const analysis = await Parsers.analyzeFile({ kind: 'excel', ext: info.ext, name: file.name }, buf);
    const sh = analysis.sheets?.[0];
    if (sh && sh.headers?.length) {
      $('dataTitle').value = UI.stripExt(file.name);
      state.dataHeaders = sh.headers;
      state.dataRows = sh.previewRows || [];
      $('dataFormatPill').textContent = `تم الاستيراد من "${file.name}" (${sh.rowCount} صف)`;
      setDataMode('table');
      renderDataPreview();
      UI.toast('تم استيراد الجدول إلى المحرر!');
    } else {
      UI.toast(analysis.note || 'تعذّر قراءة الجدول.', 'warn');
    }
  }

  /* ---------------- SETTINGS VIEW ---------------- */
  function renderSettings() {
    $('settingAuthor').value = state.settings.author || '';
    $('settingGeminiKey').value = state.settings.geminiKey || '';
    $('settingGeminiModel').value = state.settings.geminiModel || 'gemini-2.5-flash';

    // Tags manager
    const tagsEl = $('tagsManager');
    if (tagsEl) {
      tagsEl.innerHTML = (state.settings.tags || []).map((t) => `
        <span class="badge tag" style="padding:5px 10px;font-size:0.82rem;gap:6px;">
          ${UI.escapeHtml(t)}
          <button type="button" data-remove-tag="${UI.escapeHtml(t)}" style="border:none;background:none;padding:0;color:var(--danger);font-weight:800;line-height:1;">×</button>
        </span>
      `).join('');
    }

    // Library status pills
    const st = Parsers.getLibStatus();
    const grid = $('libStatusGrid');
    if (grid) {
      const items = [
        { name: 'PDF-lib (دمج PDF)', ok: st.pdfLib },
        { name: 'PDF.js (استخراج النصوص)', ok: st.pdfjs },
        { name: 'SheetJS (Excel)', ok: st.xlsx },
        { name: 'ExcelJS (تصميم عرض السعر)', ok: st.exceljs },
        { name: 'html2pdf (تصدير مباشر)', ok: st.html2pdf },
        { name: 'QR Generator (رمز QR)', ok: st.qrcode },
        { name: 'Mammoth (Word ← PDF)', ok: st.mammoth },
        { name: 'PDFEncrypt (كلمة سر PDF)', ok: st.pdfEncrypt },
        { name: 'JSZip (قالب عرض سعر GPI)', ok: st.jszip }
      ];
      grid.innerHTML = items.map((i) => `
        <div class="lib-pill">
          <span>${i.name}</span>
          <span class="dot ${i.ok ? 'ok' : 'miss'}" title="${i.ok ? 'جاهزة' : 'غير محمّلة'}"></span>
        </div>
      `).join('');
    }

    const installBtn = $('btnInstallPwa');
    if (installBtn) installBtn.classList.toggle('hidden', !state.deferredPrompt);
  }

  /* ---------------- EVENT BINDINGS ---------------- */
  function bindEvents() {
    // Navigation
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.nav));
    });

    // Theme toggle
    const toggleTheme = () => {
      const next = state.settings.theme === 'dark' ? 'light' : 'dark';
      state.settings = DB.saveSettings({ theme: next });
      applyTheme(next);
    };
    $('themeToggleDesk')?.addEventListener('click', toggleTheme);
    $('themeToggleMob')?.addEventListener('click', toggleTheme);

    // Fullscreen toggle for mobile/desktop
    const toggleFullscreen = async () => {
      try {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch {
        UI.toast('لتشغيل التطبيق بملء الشاشة على الموبايل: اضغط ⋮ ← الإضافة إلى الشاشة الرئيسية.', 'warn', 4000);
      }
    };
    $('btnFullscreenMob')?.addEventListener('click', toggleFullscreen);
    $('btnFullscreenDesk')?.addEventListener('click', toggleFullscreen);

    // Reload missing vendor libs banner button
    $('btnReloadLibsBanner')?.addEventListener('click', async () => {
      UI.toast('جاري تحميل المكتبات المساعدة...');
      await Parsers.reloadMissingLibs();
      renderLibStatusBanner();
      if (state.view === 'settings') renderSettings();
      const st = Parsers.getLibStatus();
      if (st.pdfLib && st.pdfjs && st.xlsx) UI.toast('تم تحميل وتخزين جميع المكتبات أوفلاين!');
      else UI.toast('تحقق من اتصالك بالإنترنت وحاول مرة أخرى.', 'warn');
    });

    // Library upload
    const dz = $('libDropzone');
    const fileInput = $('libFileInput');
    if (dz && fileInput) {
      dz.addEventListener('click', (e) => {
        if (!e.target.closest('button')) fileInput.click();
      });
      $('btnPickFiles')?.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
      fileInput.addEventListener('change', (e) => handleLibraryUpload(e.target.files));
      ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); }));
      ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); }));
      dz.addEventListener('drop', (e) => handleLibraryUpload(e.dataTransfer.files));
    }

    // Search & sort
    $('libSearch')?.addEventListener('input', (e) => { state.search = e.target.value; renderLibrary(); });
    $('libSort')?.addEventListener('change', (e) => { state.sortBy = e.target.value; renderLibrary(); });

    // Filter chips
    $('filterChips')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      if (btn.dataset.filterReset) { state.filterKind = 'all'; state.filterTag = 'all'; }
      else if (btn.dataset.filterKind) { state.filterKind = state.filterKind === btn.dataset.filterKind ? 'all' : btn.dataset.filterKind; }
      else if (btn.dataset.filterTag) { state.filterTag = state.filterTag === btn.dataset.filterTag ? 'all' : btn.dataset.filterTag; }
      renderLibrary();
    });

    // Selection bar
    $('btnSelAll')?.addEventListener('click', () => {
      document.querySelectorAll('#fileGrid .file-card').forEach((card) => {
        if (card.dataset.fileId) state.selectedIds.add(card.dataset.fileId);
      });
      renderLibrary();
    });
    $('btnSelClear')?.addEventListener('click', () => { state.selectedIds.clear(); renderLibrary(); });
    $('btnSelToReport')?.addEventListener('click', () => {
      state.reportSelectedIds = new Set(state.selectedIds);
      switchView('report');
      generateCompositeReport(false);
    });
    $('btnSelToMerge')?.addEventListener('click', async () => {
      const added = await addStoredPdfsToMerge([...state.selectedIds]);
      if (added) { switchView('merge'); UI.toast(`تم إرسال ${added} ملف PDF للدمج`); }
      else UI.toast('لم يتم تحديد أي ملف PDF.', 'warn');
    });
    $('btnSelDelete')?.addEventListener('click', async () => {
      const ok = await UI.confirmDialog(`هل أنت متأكد من حذف ${state.selectedIds.size} ملف نهائياً من p0p؟`, 'حذف نهائي', true);
      if (!ok) return;
      for (const id of state.selectedIds) await DB.deleteFile(id);
      state.selectedIds.clear();
      await refreshFiles();
      UI.toast('تم حذف الملفات المحددة');
    });

    // File card actions
    $('fileGrid')?.addEventListener('click', async (e) => {
      const card = e.target.closest('.file-card');
      if (!card) return;
      const id = card.dataset.fileId;
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (!action) return;
      if (action === 'toggle-select') {
        if (state.selectedIds.has(id)) state.selectedIds.delete(id);
        else state.selectedIds.add(id);
        renderLibrary();
      } else if (action === 'preview') openFileDetails(id);
      else if (action === 'download') downloadStoredFile(id);
      else if (action === 'edit') openEditFileModal(id);
      else if (action === 'to-merge') {
        await addStoredPdfsToMerge([id]);
        switchView('merge');
        UI.toast('تمت إضافة الملف إلى قائمة الدمج');
      } else if (action === 'delete') {
        const f = state.files.find((x) => x.id === id);
        const ok = await UI.confirmDialog(`حذف الملف "${f?.name || ''}" من مكتبة p0p؟`, 'حذف', true);
        if (!ok) return;
        await DB.deleteFile(id);
        await refreshFiles();
        UI.toast('تم حذف الملف');
      }
    });

    // Composite Report View
    document.querySelectorAll('[data-rpt-preset]').forEach((b) => {
      b.addEventListener('click', () => applyReportPreset(b.dataset.rptPreset));
    });
    $('reportPickerList')?.addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-rpt-id]');
      if (!cb) return;
      if (cb.checked) state.reportSelectedIds.add(cb.dataset.rptId);
      else state.reportSelectedIds.delete(cb.dataset.rptId);
      renderReportPicker();
    });
    $('rptPalettes')?.addEventListener('click', (e) => {
      const sw = e.target.closest('.swatch');
      if (!sw) return;
      state.reportPalette = sw.dataset.palette;
      $('rptPalettes').querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s === sw));
      if (state.reportGeneratedHtml) generateCompositeReport(Boolean(state.reportAiSummary));
    });
    $('btnGenerateReport')?.addEventListener('click', () => generateCompositeReport(false));
    $('btnGenerateAI')?.addEventListener('click', runAiReportSummary);

    // Report exports
    $('btnRptPrint')?.addEventListener('click', () => {
      if (!state.reportGeneratedHtml) generateCompositeReport(false);
      Exporters.printView('view-report', $('rptLandscape').checked);
    });
    $('btnRptDownloadPdf')?.addEventListener('click', async () => {
      if (!state.reportGeneratedHtml) generateCompositeReport(false);
      const sheet = $('reportPreview').querySelector('.report-sheet');
      if (!sheet) return;
      try {
        UI.toast('جاري تجهيز ملف PDF...');
        const cfg = getReportConfig();
        await Exporters.downloadDirectPDF(sheet, cfg.title, cfg.landscape);
        UI.toast('تم تحميل ملف PDF بنجاح!');
      } catch (err) {
        if (err.message === 'NO_HTML2PDF') {
          UI.toast('تم فتح وضع الحفظ كـ PDF بجودة فائقة ونص عربي قابل للبحث!', 'warn', 4000);
          Exporters.printView('view-report', $('rptLandscape').checked);
        } else {
          UI.toast('تعذّر التصدير المباشر: ' + err.message, 'error');
        }
      }
    });
    $('btnRptExportExcel')?.addEventListener('click', () => {
      const files = getSelectedReportFiles();
      if (!files.length) { UI.toast('اختر ملفات التقرير أولاً.', 'warn'); return; }
      const res = Exporters.exportCompositeReportExcel(getReportConfig(), files, state.reportAiSummary);
      UI.toast(res.fallback ? 'تم التصدير كـ CSV متوافق مع Excel العربي!' : `تم تصدير ${res.filename} بنجاح!`);
    });
    $('btnRptExportHtml')?.addEventListener('click', () => {
      if (!state.reportGeneratedHtml) generateCompositeReport(false);
      if (!state.reportGeneratedHtml) return;
      const res = Exporters.exportStandaloneHTML(state.reportGeneratedHtml, getReportConfig().title);
      UI.toast(`تم حفظ ${res.filename}`);
    });
    $('btnRptSaveToLib')?.addEventListener('click', async () => {
      if (!state.reportGeneratedHtml) generateCompositeReport(false);
      const sheet = $('reportPreview').querySelector('.report-sheet');
      if (!sheet) return;
      const cfg = getReportConfig();
      if (window.html2pdf) {
        try {
          UI.toast('جاري حفظ نسخة PDF في المكتبة...');
          const opt = {
            margin: [10, 10, 10, 10],
            image: { type: 'jpeg', quality: 0.94 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
            jsPDF: { unit: 'mm', format: 'a4', orientation: cfg.landscape ? 'landscape' : 'portrait' }
          };
          const blob = await window.html2pdf().set(opt).from(sheet).outputPdf('blob');
          const buffer = await blob.arrayBuffer();
          const fname = UI.sanitizeFilename(cfg.title, 'p0p-report') + '.pdf';
          const analysis = await Parsers.analyzeFile({ kind: 'pdf', ext: 'pdf', name: fname }, buffer);
          await DB.saveFile({
            name: fname, ext: 'pdf', kind: 'pdf', mime: 'application/pdf', size: blob.size,
            tag: state.settings.tags[0] || 'عام', note: 'تقرير شامل مُنشأ بواسطة p0p',
            reportDate: UI.todayISO(), source: 'generated', buffer, analysis
          });
          await refreshFiles(true);
          UI.toast('تم حفظ نسخة التقرير داخل مكتبة p0p!');
          return;
        } catch {}
      }
      // Fallback: save Excel snapshot into library
      const files = getSelectedReportFiles();
      const res = Exporters.exportCompositeReportExcel(cfg, files, state.reportAiSummary);
      const analysis = await Parsers.analyzeFile({ kind: 'excel', ext: res.ext, name: res.filename }, res.buffer);
      await DB.saveFile({
        name: res.filename, ext: res.ext, kind: 'excel', mime: res.mime, size: res.blob.size,
        tag: state.settings.tags[0] || 'عام', note: 'تقرير شامل مُنشأ بواسطة p0p',
        reportDate: UI.todayISO(), source: 'generated', buffer: res.buffer, analysis
      });
      await refreshFiles(true);
      UI.toast('تم حفظ نسخة التقرير داخل مكتبة p0p!');
    });

    // PDF Merge View
    $('btnMergeFromLib')?.addEventListener('click', openMergeLibraryPicker);
    $('btnMergeUpload')?.addEventListener('click', () => $('mergeFileInput')?.click());
    $('mergeFileInput')?.addEventListener('change', (e) => addFilesToMerge(e.target.files));
    $('btnMergeClear')?.addEventListener('click', () => { state.mergeQueue = []; renderMergeQueue(); });
    $('btnApplyMergeOrder')?.addEventListener('click', applyQuickMergeOrder);
    $('mergeOrderBox')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); applyQuickMergeOrder(); }
    });
    $('btnReverseMergeOrder')?.addEventListener('click', () => { state.mergeQueue.reverse(); renderMergeQueue(); UI.toast('تم عكس الترتيب'); });
    $('btnRunMerge')?.addEventListener('click', runMerge);

    const mergeList = $('mergeList');
    if (mergeList) {
      mergeList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.idx, 10);
        const action = btn.dataset.action;
        if (action === 'move-up' && idx > 0) {
          [state.mergeQueue[idx - 1], state.mergeQueue[idx]] = [state.mergeQueue[idx], state.mergeQueue[idx - 1]];
          renderMergeQueue();
        } else if (action === 'move-down' && idx < state.mergeQueue.length - 1) {
          [state.mergeQueue[idx + 1], state.mergeQueue[idx]] = [state.mergeQueue[idx], state.mergeQueue[idx + 1]];
          renderMergeQueue();
        } else if (action === 'remove') {
          state.mergeQueue.splice(idx, 1);
          renderMergeQueue();
        }
      });
      mergeList.addEventListener('input', (e) => {
        const inp = e.target.closest('[data-action="range"]');
        if (inp) {
          const idx = parseInt(inp.dataset.idx, 10);
          if (state.mergeQueue[idx]) state.mergeQueue[idx].range = inp.value;
        }
      });
      mergeList.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.closest('.order-num-input')) {
          e.preventDefault();
          applyQuickMergeOrder();
        }
      });
      // Drag & drop reorder
      mergeList.addEventListener('dragstart', (e) => {
        const row = e.target.closest('.merge-item');
        if (!row) return;
        state.dragIndex = parseInt(row.dataset.idx, 10);
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      mergeList.addEventListener('dragend', (e) => {
        e.target.closest('.merge-item')?.classList.remove('dragging');
        mergeList.querySelectorAll('.drag-over').forEach((x) => x.classList.remove('drag-over'));
        state.dragIndex = null;
      });
      mergeList.addEventListener('dragover', (e) => {
        e.preventDefault();
        const row = e.target.closest('.merge-item');
        mergeList.querySelectorAll('.drag-over').forEach((x) => x.classList.remove('drag-over'));
        if (row) row.classList.add('drag-over');
      });
      mergeList.addEventListener('drop', (e) => {
        e.preventDefault();
        const row = e.target.closest('.merge-item');
        if (!row || state.dragIndex === null) return;
        const targetIdx = parseInt(row.dataset.idx, 10);
        if (targetIdx !== state.dragIndex) {
          const [moved] = state.mergeQueue.splice(state.dragIndex, 1);
          state.mergeQueue.splice(targetIdx, 0, moved);
          renderMergeQueue();
        }
      });
    }

    // Data -> Excel / PDF View
    document.querySelectorAll('[data-data-mode]').forEach((b) => {
      b.addEventListener('click', () => setDataMode(b.dataset.dataMode));
    });
    $('btnParseData')?.addEventListener('click', () => parsePasteAndLoad(true));
    $('dataRawInput')?.addEventListener('input', () => {
      clearTimeout(state._parseTimer);
      state._parseTimer = setTimeout(() => parsePasteAndLoad(false), 350);
    });
    $('dataTemplateSelect')?.addEventListener('change', (e) => {
      if (e.target.value) { loadTemplate(e.target.value); e.target.value = ''; }
    });
    $('btnDataImportFile')?.addEventListener('click', () => $('dataImportInput')?.click());
    $('dataImportInput')?.addEventListener('change', (e) => importFileIntoDataEditor(e.target.files[0]));

    $('btnAddRow')?.addEventListener('click', () => {
      state.dataRows.push(state.dataHeaders.map(() => ''));
      renderDataEditor(); renderDataPreview();
    });
    $('btnAddCol')?.addEventListener('click', () => {
      state.dataHeaders.push(`عمود ${state.dataHeaders.length + 1}`);
      state.dataRows.forEach((r) => r.push(''));
      renderDataEditor(); renderDataPreview();
    });
    $('dataEditTable')?.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.colHeader !== undefined) {
        state.dataHeaders[parseInt(t.dataset.colHeader, 10)] = t.value;
      } else if (t.dataset.row !== undefined) {
        state.dataRows[parseInt(t.dataset.row, 10)][parseInt(t.dataset.col, 10)] = t.value;
      }
      renderDataPreview();
    });
    $('dataEditTable')?.addEventListener('click', (e) => {
      const delRow = e.target.closest('[data-del-row]');
      if (delRow) {
        state.dataRows.splice(parseInt(delRow.dataset.delRow, 10), 1);
        renderDataEditor(); renderDataPreview();
        return;
      }
      const delCol = e.target.closest('[data-del-col]');
      if (delCol && state.dataHeaders.length > 1) {
        const ci = parseInt(delCol.dataset.delCol, 10);
        state.dataHeaders.splice(ci, 1);
        state.dataRows.forEach((r) => r.splice(ci, 1));
        renderDataEditor(); renderDataPreview();
      }
    });

    ['dataTitle', 'dataSubtitle', 'dataNotes', 'dataIncludeTotals'].forEach((id) => {
      $(id)?.addEventListener('input', renderDataPreview);
      $(id)?.addEventListener('change', renderDataPreview);
    });
    $('dataPalettes')?.addEventListener('click', (e) => {
      const sw = e.target.closest('.swatch');
      if (!sw) return;
      state.dataPalette = sw.dataset.palette;
      $('dataPalettes').querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s === sw));
      renderDataPreview();
    });

    $('btnDataExportExcel')?.addEventListener('click', () => {
      const cfg = getDataConfig();
      const res = Exporters.exportExcelFromTables({
        filename: cfg.title,
        sheets: [{
          name: cfg.sheetName,
          title: cfg.title,
          subtitle: cfg.subtitle,
          headers: state.dataHeaders,
          rows: state.dataRows,
          includeTotals: cfg.includeTotals
        }]
      });
      UI.toast(res.fallback ? 'تم تحميل الملف بصيغة CSV متوافق مع Excel العربي!' : `تم تحميل ${res.filename} بنجاح!`);
    });
    $('btnDataPrintPdf')?.addEventListener('click', () => {
      renderDataPreview();
      Exporters.printView('view-data', $('dataLandscape').checked);
    });
    $('btnDataDownloadPdf')?.addEventListener('click', async () => {
      renderDataPreview();
      const sheet = $('dataPreview').querySelector('.report-sheet');
      if (!sheet) return;
      try {
        UI.toast('جاري تجهيز ملف PDF...');
        const cfg = getDataConfig();
        await Exporters.downloadDirectPDF(sheet, cfg.title, cfg.landscape);
        UI.toast('تم تحميل ملف PDF بنجاح!');
      } catch (err) {
        if (err.message === 'NO_HTML2PDF') {
          UI.toast('تم فتح وضع الحفظ كـ PDF بنص عربي قابل للبحث!', 'warn', 4000);
          Exporters.printView('view-data', $('dataLandscape').checked);
        } else {
          UI.toast('تعذّر التصدير: ' + err.message, 'error');
        }
      }
    });
    $('btnDataExportHtml')?.addEventListener('click', () => {
      renderDataPreview();
      const res = Exporters.exportStandaloneHTML($('dataPreview').innerHTML, getDataConfig().title);
      UI.toast(`تم حفظ ${res.filename}`);
    });
    $('btnDataSaveLib')?.addEventListener('click', async () => {
      const cfg = getDataConfig();
      const res = Exporters.exportExcelFromTables({
        filename: cfg.title,
        sheets: [{ name: cfg.sheetName, headers: state.dataHeaders, rows: state.dataRows, includeTotals: cfg.includeTotals }]
      });
      const analysis = await Parsers.analyzeFile({ kind: 'excel', ext: res.ext, name: res.filename }, res.buffer);
      await DB.saveFile({
        name: res.filename, ext: res.ext, kind: 'excel', mime: res.mime, size: res.blob.size,
        tag: state.settings.tags[0] || 'عام', note: 'جدول بيانات مُنشأ بواسطة p0p',
        reportDate: UI.todayISO(), source: 'generated', buffer: res.buffer, analysis
      });
      await refreshFiles(true);
      UI.toast('تم حفظ الملف في مكتبة p0p وتحميل نسخة منه!');
    });

    // Settings
    $('btnSaveSettings')?.addEventListener('click', () => {
      state.settings = DB.saveSettings({
        author: $('settingAuthor').value.trim(),
        geminiKey: $('settingGeminiKey').value.trim(),
        geminiModel: $('settingGeminiModel').value
      });
      UI.toast('تم حفظ الإعدادات محلياً على جهازك');
    });
    $('btnToggleKeyVis')?.addEventListener('click', () => {
      const inp = $('settingGeminiKey');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    $('btnAddTag')?.addEventListener('click', () => {
      const val = $('newTagInput').value.trim();
      if (!val) return;
      if (!state.settings.tags.includes(val)) {
        state.settings = DB.saveSettings({ tags: [...state.settings.tags, val] });
        $('newTagInput').value = '';
        renderSettings();
        renderLibrary();
        UI.toast(`تمت إضافة التصنيف "${val}"`);
      }
    });
    $('tagsManager')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-tag]');
      if (!btn) return;
      const t = btn.dataset.removeTag;
      if (state.settings.tags.length <= 1) { UI.toast('يجب إبقاء تصنيف واحد على الأقل.', 'warn'); return; }
      state.settings = DB.saveSettings({ tags: state.settings.tags.filter((x) => x !== t) });
      renderSettings(); renderLibrary();
    });
    $('btnReloadLibsSettings')?.addEventListener('click', async () => {
      UI.toast('جاري تحديث المكتبات...');
      await Parsers.reloadMissingLibs();
      renderSettings();
      renderLibStatusBanner();
      UI.toast('تم تحديث حالة المكتبات');
    });
    $('btnExportBackup')?.addEventListener('click', async () => {
      const data = await DB.exportMetadataBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      Exporters.downloadBlob(blob, `p0p-backup-${UI.todayISO()}.json`);
      UI.toast('تم تصدير النسخة الاحتياطية');
    });
    $('btnImportBackup')?.addEventListener('click', () => $('backupImportInput')?.click());
    $('backupImportInput')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        const n = await DB.importMetadataBackup(parsed);
        state.settings = DB.getSettings();
        applyTheme(state.settings.theme);
        await refreshFiles();
        renderSettings();
        UI.toast(`تمت استعادة ${n} سجل بنجاح!`);
      } catch (err) {
        UI.toast('تعذّر استعادة النسخة: ' + err.message, 'error');
      }
      e.target.value = '';
    });
    $('btnClearAllData')?.addEventListener('click', async () => {
      const ok = await UI.confirmDialog('سيتم حذف جميع التقارير والملفات المحفوظة محلياً داخل p0p بشكل نهائي. هل أنت متأكد؟', 'مسح الكل', true);
      if (!ok) return;
      await DB.clearAllFiles();
      state.mergeQueue = [];
      state.reportSelectedIds.clear();
      state.selectedIds.clear();
      await refreshFiles();
      UI.toast('تم مسح جميع البيانات');
    });
    $('btnInstallPwa')?.addEventListener('click', async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      renderSettings();
    });
  }

  /* ---------------- INIT ---------------- */
  async function init() {
    applyTheme(state.settings.theme);
    if ($('uploadDefaultDate')) {
      $('uploadDefaultDate').value = UI.todayDMY();
      UI.bindDateControl('uploadDefaultDate');
    }
    if ($('mergeOutputName')) $('mergeOutputName').value = `p0p-merged-${UI.todayISO()}`;
    if ($('dataTitle')) $('dataTitle').value = 'تقرير البيانات';

    bindEvents();

    // Seed sample TSV text into paste box for first-time friendliness
    if ($('dataRawInput')) {
      $('dataRawInput').value = [
        state.dataHeaders.join('\t'),
        ...state.dataRows.map((r) => r.join('\t'))
      ].join('\n');
    }

    await refreshFiles(true);
    window.P0P.refreshLibrary = refreshFiles;
    if (window.P0P.Offer) window.P0P.Offer.init();
    if (window.P0P.PdfTools) window.P0P.PdfTools.init();
    if (window.P0P.PdfSuite) window.P0P.PdfSuite.init();
    if (window.P0P.Assistant) window.P0P.Assistant.init();
    // Select all files for composite report by default if any exist
    if (state.files.length) state.files.forEach((f) => state.reportSelectedIds.add(f.id));

    renderLibStatusBanner();
    setTimeout(renderLibStatusBanner, 2500);

    // PWA Install Event
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      if (state.view === 'settings') renderSettings();
    });

    // Register Service Worker only on http/https (avoids file:// errors)
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
