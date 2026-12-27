/* p0p — File Extraction, Smart Data Parsing & Numeric Analytics */
(function () {
  window.P0P = window.P0P || {};

  const VENDOR_URLS = {
    pdfLib: 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    pdfjs: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfjsWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
    xlsx: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    exceljs: 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
    html2pdf: 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
    qrcode: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
    mammoth: 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js',
    pdfEncrypt: 'https://cdn.jsdelivr.net/npm/@pdfsmaller/pdf-encrypt/dist/pdf-encrypt.umd.js',
    jszip: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'
  };

  const ARABIC_STOPWORDS = new Set([
    'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
    'الذين', 'كان', 'كانت', 'يكون', 'تكون', 'تم', 'تمت', 'أن', 'ان', 'إن', 'أو', 'او', 'ثم',
    'لا', 'لم', 'لن', 'ما', 'هل', 'قد', 'كل', 'بعض', 'غير', 'بين', 'بعد', 'قبل', 'حتى',
    'عند', 'منذ', 'خلال', 'حول', 'دون', 'نحو', 'ضد', 'تحت', 'فوق', 'هو', 'هي', 'هم', 'نحن',
    'أنا', 'أنت', 'كما', 'لذلك', 'لكن', 'بل', 'أي', 'اي', 'فقط', 'جداً', 'جدا', 'أكثر', 'اكثر',
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'have', 'has',
    'had', 'not', 'but', 'all', 'can', 'will', 'one', 'two', 'per', 'page', 'total', 'date', 'report'
  ]);

  function getLibStatus() {
    return {
      pdfLib: typeof window.PDFLib !== 'undefined',
      pdfjs: typeof window.pdfjsLib !== 'undefined',
      xlsx: typeof window.XLSX !== 'undefined',
      exceljs: typeof window.ExcelJS !== 'undefined',
      html2pdf: typeof window.html2pdf !== 'undefined',
      qrcode: typeof window.qrcode !== 'undefined',
      mammoth: typeof window.mammoth !== 'undefined',
      pdfEncrypt: typeof window.PDFEncrypt !== 'undefined',
      jszip: typeof window.JSZip !== 'undefined'
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) existing.remove();
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(true);
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  async function reloadMissingLibs() {
    const st = getLibStatus();
    const tasks = [];
    if (!st.pdfLib) tasks.push(loadScript(VENDOR_URLS.pdfLib).catch(() => false));
    if (!st.pdfjs) {
      tasks.push(loadScript(VENDOR_URLS.pdfjs).then(() => {
        if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = VENDOR_URLS.pdfjsWorker;
        return true;
      }).catch(() => false));
    }
    if (!st.xlsx) tasks.push(loadScript(VENDOR_URLS.xlsx).catch(() => false));
    if (!st.exceljs) tasks.push(loadScript(VENDOR_URLS.exceljs).catch(() => false));
    if (!st.html2pdf) tasks.push(loadScript(VENDOR_URLS.html2pdf).catch(() => false));
    if (!st.qrcode) tasks.push(loadScript(VENDOR_URLS.qrcode).catch(() => false));
    if (!st.mammoth) tasks.push(loadScript(VENDOR_URLS.mammoth).catch(() => false));
    if (!st.pdfEncrypt) tasks.push(loadScript(VENDOR_URLS.pdfEncrypt).catch(() => false));
    if (!st.jszip) tasks.push(loadScript(VENDOR_URLS.jszip).catch(() => false));
    await Promise.all(tasks);
    return getLibStatus();
  }

  function normalizeDigits(str) {
    return String(str ?? '')
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  }

  function parseNumericValue(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    if (val === null || val === undefined) return null;
    let s = normalizeDigits(String(val)).trim();
    if (!s) return null;
    // Strip common currency symbols, percent, Arabic decimal/thousand separators, spaces
    s = s.replace(/(?:EGP|USD|SAR|AED|EUR|GBP|LE|L\.E\.?|ج\.م|جنيه|ر\.س|ريال|د\.إ|درهم|دولار|\$|€|£|%|٪)/gi, '').trim();
    s = s.replace(/[\s\u00A0٬,]/g, '');
    s = s.replace(/٫/g, '.');
    if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function computeTableStats(headers, rows) {
    const stats = [];
    if (!Array.isArray(headers) || !Array.isArray(rows) || !rows.length) return stats;
    headers.forEach((col, ci) => {
      const nums = [];
      let nonEmpty = 0;
      for (const r of rows) {
        const cell = r[ci];
        if (cell !== null && cell !== undefined && String(cell).trim() !== '') {
          nonEmpty++;
          const n = parseNumericValue(cell);
          if (n !== null) nums.push(n);
        }
      }
      // Consider column numeric if at least 60% of non-empty values are numbers (and at least 1 number)
      if (nums.length > 0 && nonEmpty > 0 && nums.length / nonEmpty >= 0.6) {
        const sum = nums.reduce((a, b) => a + b, 0);
        const avg = sum / nums.length;
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        stats.push({
          colIndex: ci,
          col: String(col || `عمود ${ci + 1}`),
          count: nums.length,
          sum: Number(sum.toFixed(2)),
          avg: Number(avg.toFixed(2)),
          min: Number(min.toFixed(2)),
          max: Number(max.toFixed(2))
        });
      }
    });
    return stats;
  }

  function extractKeywords(text, limit = 12) {
    const cleaned = normalizeDigits(String(text || ''))
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ');
    const counts = new Map();
    for (const raw of cleaned.split(/\s+/)) {
      const w = raw.trim();
      if (w.length < 3) continue;
      if (/^\d+$/.test(w)) continue;
      if (ARABIC_STOPWORDS.has(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([word, count]) => ({ word, count }));
  }

  function extractKeyNumbers(text, limit = 14) {
    const norm = normalizeDigits(String(text || ''));
    const regex = /(?:\d{1,3}(?:[,\s]\d{3})+|\d+(?:\.\d+)?)\s*(?:%|٪|ج\.م|جنيه|ر\.س|ريال|د\.إ|درهم|دولار|USD|EGP|SAR|AED|\$|€)?/gi;
    const seen = new Set();
    const results = [];
    const lines = norm.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.length > 200) continue;
      const matches = trimmed.match(regex);
      if (!matches) continue;
      for (const m of matches) {
        const val = m.trim();
        // Keep meaningful numbers (with unit/percent OR >= 100 or decimal)
        const hasUnit = /%|٪|ج\.م|جنيه|ر\.س|ريال|د\.إ|درهم|دولار|USD|EGP|SAR|AED|\$|€/.test(val);
        const rawNum = Number(val.replace(/[^\d.]/g, ''));
        if (!hasUnit && (!Number.isFinite(rawNum) || rawNum < 100 || (rawNum >= 1990 && rawNum <= 2035 && Number.isInteger(rawNum)))) continue;
        const key = val.replace(/\s+/g, '');
        if (seen.has(key)) continue;
        seen.add(key);
        const snippet = trimmed.length > 90 ? trimmed.slice(0, 90) + '…' : trimmed;
        results.push(snippet);
        if (results.length >= limit) return results;
      }
    }
    return results;
  }

  function buildSmartSummary(text, maxLines = 7) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    const lines = raw
      .split(/\r?\n+/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 16);
    if (!lines.length) return raw.slice(0, 600);
    if (lines.length <= maxLines) return lines.join('\n');

    // Score lines by presence of numbers, %, currency, headings, and summary cues
    const scored = lines.map((line, idx) => {
      let score = 0;
      if (idx === 0 || idx === 1) score += 2.5;
      if (/\d/.test(line)) score += 2;
      if (/%|٪|جنيه|ج\.م|ريال|دولار|إجمالي|مجموع|ملخص|نتيجة|توصية|نسبة|زيادة|انخفاض|total|summary|revenue|profit|growth/i.test(line)) score += 3;
      if (line.length >= 35 && line.length <= 160) score += 1.5;
      return { line, idx, score };
    });

    const picked = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, maxLines)
      .sort((a, b) => a.idx - b.idx)
      .map((x) => x.line);

    return picked.join('\n');
  }

  function detectDelimiter(text) {
    const firstLines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 8);
    if (!firstLines.length) return ',';
    const candidates = ['\t', ';', ','];
    let best = ',';
    let bestScore = -1;
    for (const d of candidates) {
      const counts = firstLines.map((l) => {
        let c = 0; let inQ = false;
        for (let i = 0; i < l.length; i++) {
          const ch = l[i];
          if (ch === '"') inQ = !inQ;
          else if (ch === d && !inQ) c++;
        }
        return c;
      });
      const total = counts.reduce((a, b) => a + b, 0);
      const consistent = counts.every((c) => c > 0 && Math.abs(c - counts[0]) <= 1);
      const score = total + (consistent ? 10 : 0);
      if (total > 0 && score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }

  function parseDelimited(text, delimiter) {
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    const src = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      const next = src[i + 1];
      if (ch === '"') {
        if (inQuotes && next === '"') { cell += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        row.push(cell.trim());
        cell = '';
      } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
        if (ch === '\r' && next === '\n') i++;
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  }

  function normalizeGrid(rows) {
    if (!rows || !rows.length) return { headers: [], rows: [] };
    const maxCols = Math.max(...rows.map((r) => r.length));
    const pad = (r) => Array.from({ length: maxCols }, (_, i) => (r[i] ?? '').toString().trim());
    const headers = pad(rows[0]).map((h, i) => h || `عمود ${i + 1}`);
    const body = rows.slice(1).map(pad);
    return { headers, rows: body };
  }

  function parseSmartData(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!text) return { format: 'فارغ', headers: ['العمود 1', 'العمود 2'], rows: [] };

    // 1. JSON
    if (text.startsWith('[') || text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed) && parsed.length) {
          if (Array.isArray(parsed[0])) {
            const norm = normalizeGrid(parsed);
            return { format: 'JSON (مصفوفة جداول)', ...norm };
          }
          if (typeof parsed[0] === 'object' && parsed[0] !== null) {
            const keys = [...new Set(parsed.flatMap((o) => (o && typeof o === 'object' ? Object.keys(o) : [])))];
            const rows = parsed.map((o) => keys.map((k) => {
              const v = o?.[k];
              if (v === null || v === undefined) return '';
              return typeof v === 'object' ? JSON.stringify(v) : String(v);
            }));
            return { format: 'JSON', headers: keys, rows };
          }
          return { format: 'JSON (قائمة)', headers: ['القيمة'], rows: parsed.map((v) => [String(v)]) };
        }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const rows = Object.entries(parsed).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')]);
          return { format: 'JSON (كائن)', headers: ['البند', 'القيمة'], rows };
        }
      } catch {}
    }

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);

    // 2. Markdown table
    if (lines.length >= 2 && lines[0].includes('|') && lines[1].includes('|')) {
      const mdLines = lines.filter((l) => !/^\|?[\s:|-]+\|?$/.test(l));
      const grid = mdLines.map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      const norm = normalizeGrid(grid);
      return { format: 'جدول Markdown', ...norm };
    }

    // 3. TSV / CSV
    const delim = detectDelimiter(text);
    const parsedGrid = parseDelimited(text, delim);
    if (parsedGrid.length >= 1 && parsedGrid[0].length >= 2 && (parsedGrid.length >= 2 || parsedGrid[0].length >= 3)) {
      const label = delim === '\t' ? 'TSV (جدول Excel)' : delim === ';' ? 'CSV (;)' : 'CSV (,)';
      return { format: label, ...normalizeGrid(parsedGrid) };
    }

    // 4. Key: Value blocks (separated by blank lines or repeated keys)
    const kvLines = lines.filter((l) => /^[^:]{1,45}\s*[:：]\s*.+$/.test(l));
    if (kvLines.length >= 2 && kvLines.length / lines.length >= 0.7) {
      const blocks = text.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).filter(Boolean);
      const parseBlock = (b) => {
        const obj = {};
        b.split(/\r?\n/).forEach((l) => {
          const m = l.match(/^([^:：]{1,45})\s*[:：]\s*(.+)$/);
          if (m) obj[m[1].trim()] = m[2].trim();
        });
        return obj;
      };
      if (blocks.length > 1) {
        const objs = blocks.map(parseBlock).filter((o) => Object.keys(o).length);
        const keys = [...new Set(objs.flatMap((o) => Object.keys(o)))];
        if (keys.length >= 2) {
          return {
            format: 'سجلات (مفتاح: قيمة)',
            headers: keys,
            rows: objs.map((o) => keys.map((k) => o[k] || ''))
          };
        }
      }
      const rows = kvLines.map((l) => {
        const idx = l.search(/[:：]/);
        return [l.slice(0, idx).trim(), l.slice(idx + 1).trim()];
      });
      return { format: 'قائمة (مفتاح: قيمة)', headers: ['البند', 'القيمة'], rows };
    }

    // 5. Free text / bullet lines
    const cleanRows = lines.map((l, i) => [String(i + 1), l.replace(/^[-*•\d.)]+\s*/, '')]);
    return { format: 'نص / قائمة بنود', headers: ['#', 'البند / الملاحظة'], rows: cleanRows };
  }

  async function analyzePDF(buffer) {
    const res = {
      status: 'partial',
      pageCount: 0,
      wordCount: 0,
      text: '',
      summary: '',
      numbers: [],
      keywords: [],
      note: ''
    };

    if (window.pdfjsLib) {
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = VENDOR_URLS.pdfjsWorker;
        const loadingTask = window.pdfjsLib.getDocument({ data: buffer.slice(0) });
        const pdf = await loadingTask.promise;
        res.pageCount = pdf.numPages;

        const maxPages = Math.min(pdf.numPages, 40);
        const pageTexts = [];
        for (let p = 1; p <= maxPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          // Group text items by rounded Y position to preserve line breaks cleanly
          const lineMap = new Map();
          for (const item of content.items) {
            if (!item || typeof item.str !== 'string') continue;
            const s = item.str.trim();
            if (!s) continue;
            const y = Math.round((item.transform?.[5] || 0) / 4) * 4;
            if (!lineMap.has(y)) lineMap.set(y, []);
            lineMap.get(y).push(item);
          }
          const ys = [...lineMap.keys()].sort((a, b) => b - a);
          const pageLines = ys.map((y) => {
            const items = lineMap.get(y);
            // If mostly Arabic, reading order is right-to-left (descending X)
            const joinedSample = items.map((i) => i.str).join('');
            const hasArabic = /[\u0600-\u06FF]/.test(joinedSample);
            items.sort((a, b) => {
              const xa = a.transform?.[4] || 0;
              const xb = b.transform?.[4] || 0;
              return hasArabic ? xb - xa : xa - xb;
            });
            return items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
          }).filter(Boolean);
          if (pageLines.length) pageTexts.push(pageLines.join('\n'));
        }

        const fullText = pageTexts.join('\n\n').slice(0, 60000);
        res.text = fullText;
        res.wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;
        res.summary = buildSmartSummary(fullText, 7);
        res.numbers = extractKeyNumbers(fullText, 12);
        res.keywords = extractKeywords(fullText, 12);
        res.status = res.wordCount > 0 ? 'ok' : 'scanned';
        if (pdf.numPages > maxPages) {
          res.note = `تم استخراج النص من أول ${maxPages} صفحة من أصل ${pdf.numPages}.`;
        } else if (res.wordCount === 0) {
          res.note = 'لم يُعثر على نص رقمي داخل الـ PDF (قد يكون مصوّراً/ممسوحاً ضوئياً، لكنه جاهز للدمج والحفظ).';
        }
        return res;
      } catch (err) {
        res.note = 'تعذّر قراءة النص بالكامل (' + (err?.message || 'ملف محمي أو غير مدعوم') + ').';
      }
    }

    // Fallback: pdf-lib page count only
    if (window.PDFLib) {
      try {
        const doc = await window.PDFLib.PDFDocument.load(buffer.slice(0), { ignoreEncryption: true });
        res.pageCount = doc.getPageCount();
        res.status = 'partial';
        res.note = res.note || 'تم حفظ الملف وقراءة عدد الصفحات. اتصل بالإنترنت مرة واحدة لتحميل محلّل النصوص PDF.js.';
        return res;
      } catch {}
    }

    res.status = 'partial';
    res.note = res.note || 'تم حفظ الملف بنجاح. عند الاتصال بالإنترنت سيتم تحميل مكتبات تحليل PDF تلقائياً.';
    return res;
  }

  async function analyzeSpreadsheet(buffer, ext, filename) {
    const res = {
      status: 'partial',
      sheetNames: [],
      sheets: [],
      rowCount: 0,
      wordCount: 0,
      text: '',
      summary: '',
      numbers: [],
      keywords: [],
      note: ''
    };

    const isCsvLike = ['csv', 'tsv', 'txt'].includes((ext || '').toLowerCase());

    if (window.XLSX && !isCsvLike) {
      try {
        const wb = window.XLSX.read(buffer.slice(0), { type: 'array', cellDates: true });
        res.sheetNames = wb.SheetNames || [];
        let totalRows = 0;
        const textChunks = [];

        for (const sName of res.sheetNames.slice(0, 10)) {
          const ws = wb.Sheets[sName];
          const rawRows = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
          const nonEmpty = rawRows.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
          if (!nonEmpty.length) continue;
          const formatted = nonEmpty.map((r) => r.map((c) => {
            if (c instanceof Date) return c.toISOString().slice(0, 10);
            return c === null || c === undefined ? '' : String(c).trim();
          }));
          const norm = normalizeGrid(formatted);
          const stats = computeTableStats(norm.headers, norm.rows);
          totalRows += norm.rows.length;

          res.sheets.push({
            name: sName,
            headers: norm.headers,
            rowCount: norm.rows.length,
            colCount: norm.headers.length,
            stats,
            previewRows: norm.rows.slice(0, 30)
          });

          const headText = norm.headers.join(' | ');
          const sampleText = norm.rows.slice(0, 40).map((r) => r.join(' | ')).join('\n');
          textChunks.push(`[ورقة: ${sName}]\n${headText}\n${sampleText}`);
          stats.forEach((st) => {
            res.numbers.push(`${sName} — ${st.col}: مجموع ${st.sum.toLocaleString('en-US')} (متوسط ${st.avg.toLocaleString('en-US')})`);
          });
        }

        res.rowCount = totalRows;
        res.text = textChunks.join('\n\n').slice(0, 60000);
        res.wordCount = res.text.split(/\s+/).filter(Boolean).length;
        res.keywords = extractKeywords(res.text, 12);
        res.summary = res.sheets.map((s) =>
          `ورقة "${s.name}": ${s.rowCount} صف × ${s.colCount} عمود` +
          (s.stats.length ? ` — أبرز الإجماليات: ${s.stats.slice(0, 3).map((st) => `${st.col}: ${st.sum.toLocaleString('en-US')}`).join('، ')}` : '')
        ).join('\n');
        res.status = 'ok';
        return res;
      } catch (err) {
        res.note = 'تعذّر تحليل ملف Excel: ' + (err?.message || 'صيغة غير مدعومة');
        return res;
      }
    }

    // Pure-JS CSV/TSV/TXT fallback (works 100% offline with zero external libraries!)
    if (isCsvLike) {
      try {
        const text = new TextDecoder('utf-8').decode(buffer);
        const parsed = parseSmartData(text);
        const stats = computeTableStats(parsed.headers, parsed.rows);
        const sheetName = (filename || 'البيانات').replace(/\.[^.]+$/, '').slice(0, 28) || 'البيانات';
        res.sheetNames = [sheetName];
        res.rowCount = parsed.rows.length;
        res.sheets = [{
          name: sheetName,
          headers: parsed.headers,
          rowCount: parsed.rows.length,
          colCount: parsed.headers.length,
          stats,
          previewRows: parsed.rows.slice(0, 30)
        }];
        res.text = text.slice(0, 60000);
        res.wordCount = res.text.split(/\s+/).filter(Boolean).length;
        res.numbers = stats.map((st) => `${st.col}: مجموع ${st.sum.toLocaleString('en-US')} (متوسط ${st.avg.toLocaleString('en-US')})`);
        res.keywords = extractKeywords(res.text, 12);
        res.summary = `جدول "${sheetName}" (${parsed.format}): ${parsed.rows.length} صف × ${parsed.headers.length} عمود` +
          (stats.length ? ` — الإجماليات: ${stats.slice(0, 3).map((st) => `${st.col}: ${st.sum.toLocaleString('en-US')}`).join('، ')}` : '');
        res.status = 'ok';
        return res;
      } catch (err) {
        res.note = 'تعذّر قراءة الملف النصي.';
        return res;
      }
    }

    res.status = 'partial';
    res.note = 'تم حفظ ملف Excel بنجاح. لتحليله داخلياً، افتح التطبيق مرة واحدة مع إنترنت لتحميل مكتبة SheetJS.';
    return res;
  }

  async function analyzeFile(meta, buffer) {
    if (!buffer) return { status: 'partial', note: 'لا توجد بيانات خام لهذا الملف.' };
    if (meta.kind === 'pdf') return analyzePDF(buffer);
    return analyzeSpreadsheet(buffer, meta.ext, meta.name);
  }

  window.P0P.Parsers = {
    VENDOR_URLS,
    getLibStatus,
    reloadMissingLibs,
    normalizeDigits,
    parseNumericValue,
    computeTableStats,
    extractKeywords,
    extractKeyNumbers,
    buildSmartSummary,
    parseSmartData,
    normalizeGrid,
    analyzeFile
  };
})();
