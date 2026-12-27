/* p0p — Exporters: PDF Merge, Composite Report Builder, Excel Writer & Printer */
(function () {
  window.P0P = window.P0P || {};
  const UI = () => window.P0P.UI;
  const P = () => window.P0P.Parsers;

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /** Parse page range strings like "1-3, 5, 7-end" into 0-based page indices */
  function parsePageRanges(rangeStr, totalPages) {
    const s = String(rangeStr || '').trim();
    if (!s) return Array.from({ length: totalPages }, (_, i) => i);
    const normalized = P().normalizeDigits(s).replace(/الكل|all/gi, '');
    if (!normalized.trim()) return Array.from({ length: totalPages }, (_, i) => i);

    const indices = [];
    const seen = new Set();
    const parts = normalized.split(/[,،;\s]+/).filter(Boolean);
    for (const part of parts) {
      const m = part.match(/^(\d+)\s*[-–—:]\s*(\d+|end|النهاية)$/i);
      if (m) {
        const start = Math.max(1, parseInt(m[1], 10));
        const end = /end|النهاية/i.test(m[2]) ? totalPages : Math.min(totalPages, parseInt(m[2], 10));
        if (start <= end) {
          for (let p = start; p <= end; p++) {
            const idx = p - 1;
            if (idx >= 0 && idx < totalPages && !seen.has(idx)) { seen.add(idx); indices.push(idx); }
          }
        } else {
          for (let p = Math.min(totalPages, start); p >= Math.max(1, end); p--) {
            const idx = p - 1;
            if (!seen.has(idx)) { seen.add(idx); indices.push(idx); }
          }
        }
      } else if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        const idx = p - 1;
        if (idx >= 0 && idx < totalPages && !seen.has(idx)) { seen.add(idx); indices.push(idx); }
      }
    }
    return indices.length ? indices : Array.from({ length: totalPages }, (_, i) => i);
  }

  /** Merge multiple PDFs in the exact provided order using pdf-lib */
  async function mergePDFs(items, options = {}, onProgress = null) {
    if (!window.PDFLib) {
      throw new Error('مكتبة دمج PDF (pdf-lib) غير محمّلة حالياً. اتصل بالإنترنت مرة واحدة ثم اضغط "تحديث المكتبات" من الإعدادات.');
    }
    if (!items || items.length < 1) {
      throw new Error('أضف ملف PDF واحد على الأقل للدمج.');
    }

    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const mergedDoc = await PDFDocument.create();
    mergedDoc.setCreator('p0p — مدير التقارير الذكي');
    mergedDoc.setProducer('p0p');
    mergedDoc.setTitle(options.title || 'ملف مدمج بواسطة p0p');

    const totalItems = items.length;
    for (let i = 0; i < totalItems; i++) {
      const it = items[i];
      if (onProgress) onProgress(Math.round((i / totalItems) * 85), `جاري دمج (${i + 1}/${totalItems}): ${it.name}`);
      if (!it.buffer) throw new Error(`الملف "${it.name}" لا يحتوي على بيانات PDF.`);
      let srcDoc;
      try {
        srcDoc = await PDFDocument.load(it.buffer.slice(0), { ignoreEncryption: true });
      } catch {
        throw new Error(`تعذّر قراءة الملف "${it.name}" (قد يكون مشفراً بكلمة مرور أو تالفاً).`);
      }
      const pageIndices = parsePageRanges(it.range, srcDoc.getPageCount());
      const copied = await mergedDoc.copyPages(srcDoc, pageIndices);
      copied.forEach((page) => mergedDoc.addPage(page));
    }

    const finalPages = mergedDoc.getPages();
    if (options.addPageNumbers && finalPages.length > 0) {
      if (onProgress) onProgress(92, 'جاري ترقيم الصفحات...');
      const font = await mergedDoc.embedFont(StandardFonts.Helvetica);
      const total = finalPages.length;
      finalPages.forEach((page, idx) => {
        const { width } = page.getSize();
        const label = `${idx + 1} / ${total}`;
        const textWidth = font.widthOfTextAtSize(label, 9);
        page.drawText(label, {
          x: (width - textWidth) / 2,
          y: 14,
          size: 9,
          font,
          color: rgb(0.35, 0.4, 0.48)
        });
      });
    }

    if (onProgress) onProgress(97, 'جاري تجهيز الملف النهائي...');
    const bytes = await mergedDoc.save();
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    if (onProgress) onProgress(100, 'تم الدمج بنجاح!');
    return { blob, buffer, pageCount: finalPages.length, size: blob.size };
  }

  /** Build Excel workbook (with RTL support) or fallback to UTF-8 BOM CSV */
  function exportExcelFromTables({ filename, sheets, includeTotals = false, rawFilename = false }) {
    const safeName = rawFilename
      ? (String(filename || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').trim().slice(0, 120) || 'p0p-data')
      : UI().sanitizeFilename(filename, 'p0p-data');

    if (window.XLSX) {
      const wb = window.XLSX.utils.book_new();
      sheets.forEach((sheet, idx) => {
        const sName = String(sheet.name || `ورقة ${idx + 1}`).replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || `Sheet${idx + 1}`;
        const aoa = [];
        if (sheet.title) {
          aoa.push([sheet.title]);
          if (sheet.subtitle) aoa.push([sheet.subtitle]);
          aoa.push([]);
        }
        const headerRowIdx = aoa.length;
        aoa.push(sheet.headers || []);

        const colNumericFlags = (sheet.headers || []).map(() => 0);
        const colNonEmpty = (sheet.headers || []).map(() => 0);
        const colSums = (sheet.headers || []).map(() => 0);

        (sheet.rows || []).forEach((r) => {
          const converted = (sheet.headers || []).map((_, ci) => {
            const raw = r[ci] ?? '';
            const str = String(raw).trim();
            if (!str) return '';
            colNonEmpty[ci]++;
            const num = P().parseNumericValue(str);
            // Keep ID-like values starting with 0 (like phone numbers) as strings
            const looksLikeCode = /^0\d{2,}/.test(P().normalizeDigits(str)) || /^\+/.test(str);
            if (num !== null && !looksLikeCode) {
              colNumericFlags[ci]++;
              colSums[ci] += num;
              return num;
            }
            return str;
          });
          aoa.push(converted);
        });

        if (sheet.includeTotals ?? includeTotals) {
          const totalRow = (sheet.headers || []).map((_, ci) => {
            if (ci === 0 && !(colNumericFlags[0] > 0 && colNumericFlags[0] / Math.max(1, colNonEmpty[0]) >= 0.7)) {
              return 'الإجمالي';
            }
            if (colNumericFlags[ci] > 0 && colNumericFlags[ci] / Math.max(1, colNonEmpty[ci]) >= 0.6) {
              return Number(colSums[ci].toFixed(2));
            }
            return '';
          });
          aoa.push(totalRow);
        }

        const ws = window.XLSX.utils.aoa_to_sheet(aoa);
        // Set RTL direction in Excel!
        ws['!views'] = [{ rightToLeft: true }];
        // Auto-fit column widths
        ws['!cols'] = (sheet.headers || []).map((h, ci) => {
          let maxLen = String(h || '').length;
          for (let r = headerRowIdx + 1; r < aoa.length; r++) {
            const val = aoa[r]?.[ci];
            if (val !== undefined && val !== null) {
              maxLen = Math.max(maxLen, Math.min(48, String(val).length));
            }
          }
          return { wch: Math.max(12, Math.min(42, maxLen + 5)) };
        });

        // Merge title rows across columns
        if (sheet.title && (sheet.headers || []).length > 1) {
          const lastCol = (sheet.headers || []).length - 1;
          ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } }];
          if (sheet.subtitle) ws['!merges'].push({ s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } });
        }

        window.XLSX.utils.book_append_sheet(wb, ws, sName);
      });

      const outArray = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([outArray], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      downloadBlob(blob, `${safeName}.xlsx`);
      return { blob, buffer: outArray, ext: 'xlsx', filename: `${safeName}.xlsx`, mime: blob.type };
    }

    // Pure-JS CSV fallback (UTF-8 BOM so Microsoft Excel renders Arabic seamlessly!)
    const first = sheets[0] || { headers: [], rows: [] };
    const escCsv = (v) => {
      const s = String(v ?? '');
      return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [];
    if (first.headers?.length) lines.push(first.headers.map(escCsv).join(','));
    (first.rows || []).forEach((r) => lines.push(r.map(escCsv).join(',')));
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const buffer = new TextEncoder().encode(csvContent).buffer;
    downloadBlob(blob, `${safeName}.csv`);
    return { blob, buffer, ext: 'csv', filename: `${safeName}.csv`, mime: 'text/csv;charset=utf-8', fallback: true };
  }

  /** Build rich multi-sheet Excel from a composite report */
  function exportCompositeReportExcel(config, files, aiSummary) {
    const sheets = [];
    const totalPages = files.reduce((s, f) => s + (f.analysis?.pageCount || 0), 0);
    const totalRows = files.reduce((s, f) => s + (f.analysis?.rowCount || 0), 0);
    const totalWords = files.reduce((s, f) => s + (f.analysis?.wordCount || 0), 0);

    const overviewRows = [
      ['عنوان التقرير', config.title || 'التقرير الشامل'],
      ['مُعد التقرير', config.author || 'p0p'],
      ['فترة التقرير', config.period || 'كل الفترات'],
      ['تاريخ الإنشاء', UI().formatDateAr(UI().todayISO())],
      ['إجمالي الملفات', files.length],
      ['ملفات PDF', files.filter((f) => f.kind === 'pdf').length],
      ['ملفات Excel/جداول', files.filter((f) => f.kind === 'excel').length],
      ['إجمالي صفحات PDF', totalPages],
      ['إجمالي صفوف الجداول', totalRows],
      ['إجمالي الكلمات المستخرجة', totalWords]
    ];
    if (aiSummary) overviewRows.push(['ملخص الذكاء الاصطناعي', aiSummary]);

    sheets.push({
      name: 'ملخص التقرير',
      title: config.title || 'التقرير الشامل',
      subtitle: `تقرير مُجمّع بواسطة p0p — ${UI().formatDateAr(UI().todayISO())}`,
      headers: ['البند', 'القيمة'],
      rows: overviewRows
    });

    sheets.push({
      name: 'قائمة الملفات',
      headers: ['#', 'اسم الملف', 'النوع', 'التصنيف', 'تاريخ التقرير', 'الحجم', 'الصفحات/الصفوف', 'ملاحظات'],
      rows: files.map((f, i) => [
        i + 1,
        f.name,
        f.kind === 'pdf' ? 'PDF' : 'Excel/جدول',
        f.tag || 'عام',
        f.reportDate || '',
        UI().formatBytes(f.size),
        f.kind === 'pdf' ? (f.analysis?.pageCount || 0) + ' صفحة' : (f.analysis?.rowCount || 0) + ' صف',
        f.note || f.analysis?.summary?.split('\n')[0] || ''
      ])
    });

    // Numeric stats sheet
    const statRows = [];
    files.forEach((f) => {
      (f.analysis?.sheets || []).forEach((sh) => {
        (sh.stats || []).forEach((st) => {
          statRows.push([f.name, sh.name, st.col, st.count, st.sum, st.avg, st.min, st.max]);
        });
      });
    });
    if (statRows.length) {
      sheets.push({
        name: 'الإحصائيات الرقمية',
        headers: ['الملف', 'الورقة', 'العمود', 'العدد', 'المجموع', 'المتوسط', 'الأقل', 'الأعلى'],
        rows: statRows
      });
    }

    // Add up to 6 included Excel tables directly as sheets
    let addedTables = 0;
    for (const f of files) {
      if (f.kind !== 'excel' || !Array.isArray(f.analysis?.sheets)) continue;
      for (const sh of f.analysis.sheets) {
        if (addedTables >= 6) break;
        const label = `${UI().stripExt(f.name).slice(0, 14)}-${sh.name.slice(0, 12)}`;
        sheets.push({
          name: label,
          headers: sh.headers || [],
          rows: sh.previewRows || [],
          includeTotals: true
        });
        addedTables++;
      }
    }

    return exportExcelFromTables({ filename: config.title || 'p0p-report', sheets });
  }

  /** Build crisp A4 RTL HTML for Composite Report */
  function buildCompositeReportHTML(config, files, aiSummary = '') {
    const esc = UI().escapeHtml;
    const fmt = UI().formatNumber;
    const totalPages = files.reduce((s, f) => s + (f.analysis?.pageCount || 0), 0);
    const totalRows = files.reduce((s, f) => s + (f.analysis?.rowCount || 0), 0);
    const totalWords = files.reduce((s, f) => s + (f.analysis?.wordCount || 0), 0);
    const pdfCount = files.filter((f) => f.kind === 'pdf').length;
    const excelCount = files.filter((f) => f.kind === 'excel').length;

    // Tag distribution
    const tagMap = new Map();
    files.forEach((f) => tagMap.set(f.tag || 'عام', (tagMap.get(f.tag || 'عام') || 0) + 1));
    const tagItems = [...tagMap.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({
      label, value, display: `${value} ملف`
    }));

    // Numeric stats aggregate
    const excelStats = [];
    const pdfNums = [];
    files.forEach((f) => {
      if (f.kind === 'excel') {
        (f.analysis?.sheets || []).forEach((sh) => {
          (sh.stats || []).forEach((st) => excelStats.push({ file: f.name, sheet: sh.name, ...st }));
        });
      } else {
        (f.analysis?.numbers || []).slice(0, 4).forEach((n) => pdfNums.push({ file: f.name, text: n }));
      }
    });

    // Global keywords
    const kwMap = new Map();
    files.forEach((f) => {
      (f.analysis?.keywords || []).forEach((k) => kwMap.set(k.word, (kwMap.get(k.word) || 0) + k.count));
    });
    const topKeywords = [...kwMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);

    const palette = esc(config.palette || 'teal');
    const detailMode = config.detailMode || 'summary';

    return `
      <div class="report-sheet" data-palette="${palette}">
        <div class="rpt-header">
          <div>
            <div class="rpt-brand"><span class="rpt-brand-dot"></span> p0p • التقرير الشامل المجمّع</div>
            <h1 class="rpt-title">${esc(config.title || 'التقرير الشامل')}</h1>
            ${config.subtitle ? `<p class="rpt-subtitle">${esc(config.subtitle)}</p>` : ''}
          </div>
          <div class="rpt-meta-box">
            <div><strong>تاريخ الإصدار:</strong> ${esc(UI().formatDateAr(UI().todayISO()))}</div>
            ${config.period ? `<div><strong>الفترة:</strong> ${esc(config.period)}</div>` : ''}
            ${config.author ? `<div><strong>إعداد:</strong> ${esc(config.author)}</div>` : ''}
            <div><strong>المصادر:</strong> ${files.length} ملف</div>
          </div>
        </div>

        <div class="rpt-kpis">
          <div class="rpt-kpi"><strong>${files.length}</strong><span>إجمالي الملفات</span></div>
          <div class="rpt-kpi"><strong>${pdfCount} / ${excelCount}</strong><span>PDF / Excel</span></div>
          <div class="rpt-kpi"><strong>${fmt(totalPages)}</strong><span>إجمالي صفحات PDF</span></div>
          <div class="rpt-kpi"><strong>${fmt(totalRows || totalWords)}</strong><span>${totalRows ? 'صفوف الجداول' : 'كلمة مستخرجة'}</span></div>
        </div>

        ${aiSummary ? `
          <div class="rpt-section">
            <h3>الملخص التنفيذي والتحليل الذكي (AI)</h3>
            <div class="rpt-ai-box">${esc(aiSummary)}</div>
          </div>
        ` : ''}

        ${tagItems.length ? `
          <div class="rpt-section">
            <h3>توزيع التقارير حسب التصنيف</h3>
            ${UI().renderBarChart(tagItems)}
          </div>
        ` : ''}

        <div class="rpt-section">
          <h3>فهرس الملفات المشمولة</h3>
          <table class="rpt-table">
            <thead>
              <tr>
                <th>#</th>
                <th>اسم الملف</th>
                <th>النوع</th>
                <th>التصنيف</th>
                <th>التاريخ</th>
                <th>الحجم</th>
                <th>المحتوى</th>
              </tr>
            </thead>
            <tbody>
              ${files.map((f, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><strong>${esc(f.name)}</strong>${f.note ? `<div style="font-size:0.74rem;color:#475569;">${esc(f.note)}</div>` : ''}</td>
                  <td>${f.kind === 'pdf' ? 'PDF' : 'Excel'}</td>
                  <td>${esc(f.tag || 'عام')}</td>
                  <td>${esc(UI().formatDateAr(f.reportDate))}</td>
                  <td>${esc(UI().formatBytes(f.size))}</td>
                  <td>${f.kind === 'pdf' ? `${f.analysis?.pageCount || 0} صفحة` : `${f.analysis?.rowCount || 0} صف`}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        ${(excelStats.length || pdfNums.length) ? `
          <div class="rpt-section">
            <h3>أبرز المؤشرات والأرقام المستخرجة</h3>
            ${excelStats.length ? `
              <table class="rpt-table">
                <thead>
                  <tr><th>الملف</th><th>الورقة</th><th>العمود الرقمي</th><th>عدد القيم</th><th>المجموع</th><th>المتوسط</th><th>الأدنى</th><th>الأعلى</th></tr>
                </thead>
                <tbody>
                  ${excelStats.slice(0, 24).map((st) => `
                    <tr>
                      <td>${esc(st.file)}</td>
                      <td>${esc(st.sheet)}</td>
                      <td><strong>${esc(st.col)}</strong></td>
                      <td>${fmt(st.count)}</td>
                      <td><strong>${fmt(st.sum)}</strong></td>
                      <td>${fmt(st.avg)}</td>
                      <td>${fmt(st.min)}</td>
                      <td>${fmt(st.max)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : ''}
            ${pdfNums.length ? `
              <ul style="margin:10px 0 0;padding-right:18px;font-size:0.84rem;color:#334155;">
                ${pdfNums.slice(0, 14).map((n) => `<li><strong>${esc(n.file)}:</strong> ${esc(n.text)}</li>`).join('')}
              </ul>
            ` : ''}
          </div>
        ` : ''}

        <div class="rpt-section">
          <h3>التفاصيل المستخرجة من كل ملف</h3>
          ${files.map((f, idx) => {
            const a = f.analysis || {};
            let inner = '';
            if (f.kind === 'pdf') {
              const content = detailMode === 'full' ? (a.text || a.summary || '') : (a.summary || (a.text || '').slice(0, 900));
              inner = content
                ? `<div class="rpt-excerpt">${esc(detailMode === 'full' ? content.slice(0, 6000) : content)}</div>`
                : `<p style="margin:0;font-size:0.82rem;color:#64748b;">${esc(a.note || 'لم يتم استخراج نص رقمي من هذا الملف.')}</p>`;
            } else if (Array.isArray(a.sheets) && a.sheets.length) {
              inner = a.sheets.slice(0, 3).map((sh) => {
                const showRows = detailMode === 'full' ? (sh.previewRows || []) : (sh.previewRows || []).slice(0, 8);
                return `
                  <div style="margin-top:6px;">
                    <div style="font-size:0.82rem;font-weight:700;color:#334155;margin-bottom:4px;">ورقة: ${esc(sh.name)} (${sh.rowCount} صف × ${sh.colCount} عمود)</div>
                    <table class="rpt-table">
                      <thead><tr>${(sh.headers || []).slice(0, 8).map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
                      <tbody>
                        ${showRows.map((r) => `<tr>${(sh.headers || []).slice(0, 8).map((_, ci) => `<td>${esc(r[ci] ?? '')}</td>`).join('')}</tr>`).join('')}
                      </tbody>
                    </table>
                    ${sh.rowCount > showRows.length ? `<div style="font-size:0.74rem;color:#64748b;margin-top:3px;">عرض ${showRows.length} من أصل ${sh.rowCount} صف.</div>` : ''}
                  </div>
                `;
              }).join('');
            } else {
              inner = `<p style="margin:0;font-size:0.82rem;color:#64748b;">${esc(a.note || 'لا توجد معاينة جدولية متاحة.')}</p>`;
            }
            return `
              <div class="rpt-file-block">
                <div class="rpt-file-head">
                  <h4>${idx + 1}. ${esc(f.name)}</h4>
                  <span>${f.kind === 'pdf' ? 'PDF' : 'Excel'} • ${esc(f.tag || 'عام')} • ${esc(UI().formatDateAr(f.reportDate))}</span>
                </div>
                ${f.note ? `<div style="font-size:0.8rem;color:#0f766e;margin-bottom:6px;"><strong>ملاحظة:</strong> ${esc(f.note)}</div>` : ''}
                ${inner}
              </div>
            `;
          }).join('')}
        </div>

        ${topKeywords.length ? `
          <div class="rpt-section">
            <h3>أكثر الكلمات والمصطلحات تكراراً</h3>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${topKeywords.map(([w, c]) => `<span style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:999px;padding:3px 10px;font-size:0.78rem;color:#1e293b;"><strong>${esc(w)}</strong> (${c})</span>`).join('')}
            </div>
          </div>
        ` : ''}

        <div class="rpt-footer">
          <span>تم إنشاء هذا التقرير عبر تطبيق p0p</span>
          <span>${esc(UI().formatDateAr(UI().todayISO()))}</span>
        </div>
      </div>
    `;
  }

  /** Build crisp A4 RTL HTML for Data -> PDF Generator */
  function buildDataReportHTML(config, headers, rows, stats = []) {
    const esc = UI().escapeHtml;
    const fmt = UI().formatNumber;
    const palette = esc(config.palette || 'teal');
    const includeTotals = config.includeTotals !== false;

    const totalCells = headers.map((_, ci) => {
      const st = stats.find((s) => s.colIndex === ci);
      if (st) return fmt(st.sum);
      if (ci === 0) return 'الإجمالي';
      return '';
    });

    return `
      <div class="report-sheet" data-palette="${palette}">
        <div class="rpt-header">
          <div>
            <div class="rpt-brand"><span class="rpt-brand-dot"></span> p0p • مستند بيانات</div>
            <h1 class="rpt-title">${esc(config.title || 'تقرير البيانات')}</h1>
            ${config.subtitle ? `<p class="rpt-subtitle">${esc(config.subtitle)}</p>` : ''}
          </div>
          <div class="rpt-meta-box">
            <div><strong>التاريخ:</strong> ${esc(UI().formatDateAr(UI().todayISO()))}</div>
            ${config.author ? `<div><strong>إعداد:</strong> ${esc(config.author)}</div>` : ''}
            <div><strong>الصفوف:</strong> ${rows.length} | <strong>الأعمدة:</strong> ${headers.length}</div>
          </div>
        </div>

        ${stats.length ? `
          <div class="rpt-kpis">
            <div class="rpt-kpi"><strong>${fmt(rows.length)}</strong><span>عدد السجلات</span></div>
            ${stats.slice(0, 3).map((st) => `
              <div class="rpt-kpi"><strong>${fmt(st.sum)}</strong><span>مجموع ${esc(st.col)}</span></div>
            `).join('')}
          </div>
        ` : ''}

        <div class="rpt-section" style="margin-top:10px;">
          <table class="rpt-table">
            <thead>
              <tr>
                <th style="width:38px;">#</th>
                ${headers.map((h) => `<th>${esc(h)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${rows.length ? rows.map((r, ri) => `
                <tr>
                  <td>${ri + 1}</td>
                  ${headers.map((_, ci) => `<td>${esc(r[ci] ?? '')}</td>`).join('')}
                </tr>
              `).join('') : `<tr><td colspan="${headers.length + 1}" style="text-align:center;color:#64748b;">لا توجد صفوف بعد</td></tr>`}
            </tbody>
            ${(includeTotals && stats.length && rows.length) ? `
              <tfoot>
                <tr>
                  <td>∑</td>
                  ${totalCells.map((c) => `<td>${esc(c)}</td>`).join('')}
                </tr>
              </tfoot>
            ` : ''}
          </table>
        </div>

        ${config.notes ? `
          <div class="rpt-section">
            <h3>ملاحظات</h3>
            <p style="margin:0;font-size:0.86rem;color:#334155;white-space:pre-wrap;">${esc(config.notes)}</p>
          </div>
        ` : ''}

        <div class="rpt-footer">
          <span>تم الإنشاء بواسطة تطبيق p0p</span>
          <span>${esc(UI().formatDateAr(UI().todayISO()))}</span>
        </div>
      </div>
    `;
  }

  /** Export standalone styled HTML file (opens cleanly in browser or MS Word) */
  function exportStandaloneHTML(reportInnerHtml, title) {
    const safeName = UI().sanitizeFilename(title, 'p0p-report');
    const doc = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${UI().escapeHtml(title || 'تقرير p0p')}</title>
<style>
  body { font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif; margin: 0; padding: 24px; background: #f4f7fb; color: #0f172a; direction: rtl; }
  .report-sheet { --accent: #0f766e; max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
  .report-sheet[data-palette="indigo"] { --accent: #3730a3; }
  .report-sheet[data-palette="emerald"] { --accent: #047857; }
  .report-sheet[data-palette="violet"] { --accent: #6d28d9; }
  .report-sheet[data-palette="slate"] { --accent: #1e293b; }
  .rpt-header { border-bottom: 3px solid var(--accent); padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 10px; }
  .rpt-brand { font-size: 12px; font-weight: 800; color: var(--accent); display: flex; align-items: center; gap: 6px; }
  .rpt-brand-dot { width: 10px; height: 10px; border-radius: 3px; background: var(--accent); display: inline-block; }
  .rpt-title { margin: 4px 0 0; font-size: 24px; }
  .rpt-subtitle { margin: 4px 0 0; color: #475569; font-size: 14px; }
  .rpt-meta-box { font-size: 12px; color: #334155; text-align: left; }
  .rpt-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
  .rpt-kpi { border: 1px solid #e2e8f0; border-top: 3px solid var(--accent); border-radius: 8px; padding: 10px; background: #f8fafc; }
  .rpt-kpi strong { display: block; font-size: 18px; }
  .rpt-kpi span { font-size: 11px; color: #64748b; }
  .rpt-section { margin-top: 18px; }
  .rpt-section h3 { color: var(--accent); border-right: 4px solid var(--accent); padding-right: 8px; font-size: 16px; margin: 0 0 8px; }
  .rpt-ai-box { background: #f5f3ff; border: 1px solid #ddd6fe; border-right: 4px solid #6d28d9; border-radius: 8px; padding: 12px; white-space: pre-wrap; font-size: 13px; }
  .rpt-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .rpt-table th, .rpt-table td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: right; }
  .rpt-table th { background: var(--accent); color: #fff; }
  .rpt-table tbody tr:nth-child(even) { background: #f8fafc; }
  .rpt-table tfoot td { background: #e2e8f0; font-weight: 800; }
  .rpt-bars { display: flex; flex-direction: column; gap: 6px; }
  .rpt-bar-row { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .rpt-bar-label { width: 110px; font-weight: 700; }
  .rpt-bar-track { flex: 1; height: 10px; background: #e2e8f0; border-radius: 99px; overflow: hidden; }
  .rpt-bar-fill { height: 100%; background: var(--accent); border-radius: 99px; }
  .rpt-bar-val { width: 64px; text-align: left; font-weight: 700; }
  .rpt-file-block { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 10px; page-break-inside: avoid; }
  .rpt-file-head { display: flex; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding-bottom: 6px; margin-bottom: 8px; }
  .rpt-file-head h4 { margin: 0; font-size: 14px; }
  .rpt-file-head span { font-size: 11px; color: #64748b; }
  .rpt-excerpt { white-space: pre-wrap; background: #f8fafc; padding: 8px; border-radius: 6px; font-size: 12px; }
  .rpt-footer { margin-top: 20px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
  @media print { body { background: #fff; padding: 0; } .report-sheet { border: none; padding: 0; } }
</style>
</head>
<body>${reportInnerHtml}</body>
</html>`;
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    downloadBlob(blob, `${safeName}.html`);
    return { blob, filename: `${safeName}.html` };
  }

  /** Print / Save as Vector Searchable Arabic PDF using browser engine */
  function printView(viewId, landscape = false) {
    let styleEl = document.getElementById('p0pDynamicPrintStyle');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'p0pDynamicPrintStyle';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; } }`;

    document.querySelectorAll('.view').forEach((v) => v.classList.remove('print-target'));
    const target = document.getElementById(viewId);
    if (target) target.classList.add('print-target');
    setTimeout(() => {
      window.print();
      setTimeout(() => target && target.classList.remove('print-target'), 600);
    }, 80);
  }

  /** Direct PDF file download using html2pdf (perfect Arabic shaping via browser canvas) */
  async function downloadDirectPDF(element, filename, landscape = false) {
    const safeName = UI().sanitizeFilename(filename, 'p0p-report') + '.pdf';
    if (!window.html2pdf || !element) {
      throw new Error('NO_HTML2PDF');
    }
    const opt = {
      margin: [10, 10, 10, 10],
      filename: safeName,
      image: { type: 'jpeg', quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };
    const worker = window.html2pdf().set(opt).from(element);
    const pdfBlob = await worker.outputPdf('blob');
    downloadBlob(pdfBlob, safeName);
    const buffer = await pdfBlob.arrayBuffer();
    return { blob: pdfBlob, buffer, filename: safeName, size: pdfBlob.size };
  }

  window.P0P.Exporters = {
    downloadBlob,
    parsePageRanges,
    mergePDFs,
    exportExcelFromTables,
    exportCompositeReportExcel,
    buildCompositeReportHTML,
    buildDataReportHTML,
    exportStandaloneHTML,
    printView,
    downloadDirectPDF
  };
})();
