/* p0p AI — Extended PDF Suite
 *  - img2pdf   : تحويل صورة / عدة صور إلى PDF
 *  - stamp     : إضافة ختم رسمي (مدفوع / معتمد / سري / أصل / نسخة / مرفوض أو صورة ختم)
 *  - qr        : إضافة رمز QR للملف (يمسح بالكاميرا فيفتح رابط الملف فوراً)
 *  - protect   : إضافة كلمة سر حقيقية للملف (PDFEncrypt)
 *  - excel2pdf : تحويل Excel (.xlsx/.xls/.csv) إلى PDF
 *  - word2pdf  : تحويل Word (.docx) إلى PDF (Mammoth)
 *  - compare   : مقارنة ملفين PDF واستخراج الفروقات (PDF / Excel / HTML)
 *  - scan      : تحويل صورة / كاميرا أو نص إلى سكان (CamScanner) ثم PDF
 */
(function () {
  window.P0P = window.P0P || {};
  const UI = () => window.P0P.UI;
  const P = () => window.P0P.Parsers;
  const EXP = () => window.P0P.Exporters;
  const H = () => window.P0P.PdfTools.helpers;
  const loaded = () => window.P0P.PdfTools.getLoaded();

  const s = {
    // Image -> PDF
    images: [], // [{ id, name, size, dataUrl, width, height, type }]
    // Stamp
    stampImgDataUrl: null,
    stampImgName: '',
    // Excel -> PDF
    excelWorkbook: null,
    excelFileName: '',
    excelSheets: [], // [{ name, headers, rows }]
    // Word -> PDF
    wordFileName: '',
    wordHtml: '',
    // Compare 2 PDFs
    cmpA: null, // { name, buffer }
    cmpB: null, // { name, buffer }
    cmpDiff: null, // [{ type, lineA, lineB, text }]
    cmpFilter: 'diff',
    // Scan -> PDF
    scanMode: 'image',
    scanItems: [] // [{ id, name, img, rotation }]
  };

  function $(id) { return document.getElementById(id); }

  function dataUrlToUint8(dataUrl) {
    const bin = atob(dataUrl.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error('تعذّر قراءة الصورة'));
      fr.readAsDataURL(file);
    });
  }

  function loadImageEl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('صيغة الصورة غير مدعومة'));
      img.src = src;
    });
  }

  /* ---------------- Helper: Target Pages ---------------- */
  function getTargetPages(scopeVal, rangeStr, total) {
    if (scopeVal === 'all') return Array.from({ length: total }, (_, i) => i);
    if (scopeVal === 'first') return [0];
    if (scopeVal === 'last') return [Math.max(0, total - 1)];
    return H().parsePageSelection(rangeStr, total).map((p) => p - 1);
  }

  /* ---------------- 1. IMAGE -> PDF ---------------- */
  async function addImagesToPdfList(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) { UI().toast('اختر صوراً فقط (JPG / PNG / WEBP).', 'warn'); return; }
    for (const f of files) {
      const dataUrl = await readFileAsDataUrl(f);
      const img = await loadImageEl(dataUrl);
      s.images.push({
        id: 'im_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: f.name,
        size: f.size,
        dataUrl,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        type: f.type
      });
    }
    renderImagesList();
    UI().toast(`تمت إضافة ${files.length} صورة`);
  }

  function renderImagesList() {
    const wrap = $('psImgList');
    if (!wrap) return;
    if (!s.images.length) {
      wrap.innerHTML = '<p class="hint" style="margin:6px 0 0;">لم تُضف أي صور بعد.</p>';
      return;
    }
    wrap.innerHTML = s.images.map((im, i) => `
      <div class="pt-img-row" data-img-idx="${i}">
        <img class="pt-img-thumb" src="${im.dataUrl}" alt="">
        <div class="pt-img-info">
          <div class="pt-img-name">${i + 1}. ${UI().escapeHtml(im.name)}</div>
          <div class="pt-img-meta">${im.width}×${im.height} • ${UI().formatBytes(im.size)}</div>
        </div>
        <div style="display:flex;gap:4px;">
          <button type="button" class="btn btn-icon-sm btn-ghost" data-im-act="up" ${i === 0 ? 'disabled' : ''}>${UI().icons.up}</button>
          <button type="button" class="btn btn-icon-sm btn-ghost" data-im-act="down" ${i === s.images.length - 1 ? 'disabled' : ''}>${UI().icons.down}</button>
          <button type="button" class="btn btn-icon-sm btn-ghost" data-im-act="del" style="color:var(--danger);">${UI().icons.trash}</button>
        </div>
      </div>
    `).join('');
  }

  async function runImg2Pdf() {
    if (!s.images.length) { UI().toast('أضف صورة واحدة على الأقل.', 'warn'); return; }
    H().requirePdfLib();
    const { PDFDocument } = window.PDFLib;
    const doc = await PDFDocument.create();
    const pageMode = $('psImgPageSize').value; // a4 | fit
    const orient = $('psImgOrient').value; // auto | portrait | landscape
    const margin = Number($('psImgMargin').value) || 0;

    for (let i = 0; i < s.images.length; i++) {
      const im = s.images[i];
      H().setProgress(Math.round(((i + 1) / s.images.length) * 90), `جاري إضافة الصورة ${i + 1} من ${s.images.length}...`);
      let embedded;
      if (im.type === 'image/png') {
        embedded = await doc.embedPng(dataUrlToUint8(im.dataUrl));
      } else if (im.type === 'image/jpeg' || im.type === 'image/jpg') {
        embedded = await doc.embedJpg(dataUrlToUint8(im.dataUrl));
      } else {
        // Convert WEBP/BMP/GIF via canvas to crisp JPEG
        const imgEl = await loadImageEl(im.dataUrl);
        const cv = document.createElement('canvas');
        cv.width = imgEl.naturalWidth; cv.height = imgEl.naturalHeight;
        const cx = cv.getContext('2d');
        cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(imgEl, 0, 0);
        embedded = await doc.embedJpg(dataUrlToUint8(cv.toDataURL('image/jpeg', 0.92)));
      }

      if (pageMode === 'fit') {
        const w = embedded.width * 0.75 + margin * 2;
        const h = embedded.height * 0.75 + margin * 2;
        const page = doc.addPage([w, h]);
        page.drawImage(embedded, { x: margin, y: margin, width: embedded.width * 0.75, height: embedded.height * 0.75 });
      } else {
        const isLand = orient === 'landscape' || (orient === 'auto' && embedded.width > embedded.height);
        const pw = isLand ? 841.89 : 595.28;
        const ph = isLand ? 595.28 : 841.89;
        const page = doc.addPage([pw, ph]);
        const maxW = pw - margin * 2;
        const maxH = ph - margin * 2;
        const ratio = Math.min(maxW / embedded.width, maxH / embedded.height);
        const dw = embedded.width * ratio;
        const dh = embedded.height * ratio;
        page.drawImage(embedded, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      }
    }

    const bytes = await doc.save({ useObjectStreams: true });
    const outName = UI().sanitizeFilename($('psImgOutName').value.trim() || `images-${UI().todayISO()}`, 'images') + '.pdf';
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await H().maybeSavePdfToLib(outName, bytes, `محوّل من ${s.images.length} صورة`);
    H().setProgress(null);
    H().setResult(`<strong>تم تحويل ${s.images.length} صورة إلى ملف PDF!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast('تم إنشاء وتحميل ملف PDF من الصور!');
  }

  /* ---------------- 2. STAMP (PAID / APPROVED / CUSTOM / IMAGE) ---------------- */
  function generateVectorStampPng({ text, subText = '', color = '#dc2626', shape = 'rect', sizePx = 420 }) {
    const cv = document.createElement('canvas');
    cv.width = sizePx;
    cv.height = shape === 'circle' ? sizePx : Math.round(sizePx * 0.46);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    const cx = cv.width / 2;
    const cy = cv.height / 2;
    const isRtl = /[\u0600-\u06FF]/.test(text);

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (shape === 'circle') {
      const r = sizePx * 0.44;
      ctx.lineWidth = sizePx * 0.032;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = sizePx * 0.012;
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2); ctx.stroke();
      if ('direction' in ctx) ctx.direction = isRtl ? 'rtl' : 'ltr';
      const fontSz = Math.round(sizePx * (text.length > 10 ? 0.11 : 0.15));
      ctx.font = `800 ${fontSz}px Cairo, Arial, sans-serif`;
      ctx.fillText(text, cx, subText ? cy - sizePx * 0.06 : cy);
      if (subText) {
        ctx.font = `700 ${Math.round(sizePx * 0.065)}px Arial, sans-serif`;
        ctx.fillText(subText, cx, cy + sizePx * 0.13);
      }
    } else {
      const pad = 10;
      ctx.lineWidth = 10;
      ctx.strokeRect(pad, pad, cv.width - pad * 2, cv.height - pad * 2);
      ctx.lineWidth = 3;
      ctx.strokeRect(pad + 12, pad + 12, cv.width - (pad + 12) * 2, cv.height - (pad + 12) * 2);
      if ('direction' in ctx) ctx.direction = isRtl ? 'rtl' : 'ltr';
      const fontSz = Math.round(cv.height * (text.length > 12 ? 0.25 : 0.34));
      ctx.font = `800 ${fontSz}px Cairo, Arial, sans-serif`;
      ctx.fillText(text, cx, subText ? cy - cv.height * 0.1 : cy);
      if (subText) {
        ctx.font = `700 ${Math.round(cv.height * 0.14)}px Arial, sans-serif`;
        ctx.fillText(subText, cx, cy + cv.height * 0.21);
      }
    }
    return cv.toDataURL('image/png');
  }

  function updateStampPreview() {
    const img = $('psStampPreviewImg');
    if (!img) return;
    if (s.stampImgDataUrl) {
      img.src = s.stampImgDataUrl;
    } else {
      img.src = generateVectorStampPng({
        text: $('psStampText').value.trim() || 'PAID • مدفوع',
        subText: $('psStampSub').value.trim(),
        color: $('psStampColor').value || '#dc2626',
        shape: $('psStampShape').value || 'rect'
      });
    }
    img.style.opacity = String((Number($('psStampOpacity').value) || 75) / 100);
    img.style.transform = `rotate(${Number($('psStampAngle').value) || -18}deg)`;
  }

  async function runStampPdf() {
    const pdfState = loaded();
    if (!pdfState.buffer) { UI().toast('حمّل ملف PDF أولاً من أعلى قسم أدوات PDF.', 'warn'); return; }
    H().requirePdfLib();
    const { PDFDocument, degrees } = window.PDFLib;
    const doc = await PDFDocument.load(pdfState.buffer.slice(0), { ignoreEncryption: true });
    const pages = doc.getPages();
    const targets = getTargetPages($('psStampScope').value, $('psStampRange').value, pages.length);
    if (!targets.length) { UI().toast('حدد نطاق صفحات صحيح.', 'warn'); return; }

    let stampUrl = s.stampImgDataUrl;
    if (!stampUrl) {
      stampUrl = generateVectorStampPng({
        text: $('psStampText').value.trim() || 'PAID • مدفوع',
        subText: $('psStampSub').value.trim(),
        color: $('psStampColor').value || '#dc2626',
        shape: $('psStampShape').value || 'rect'
      });
    }

    const isPng = stampUrl.startsWith('data:image/png');
    const embedded = isPng ? await doc.embedPng(dataUrlToUint8(stampUrl)) : await doc.embedJpg(dataUrlToUint8(stampUrl));
    const widthPct = Math.max(10, Math.min(60, Number($('psStampSize').value) || 26)) / 100;
    const opacity = Math.max(0.1, Math.min(1, (Number($('psStampOpacity').value) || 75) / 100));
    const angle = Number($('psStampAngle').value) || 0;
    const pos = $('psStampPos').value || 'bottom-right';
    const margin = 24;

    targets.forEach((idx, n) => {
      H().setProgress(Math.round(((n + 1) / targets.length) * 90), `جاري إضافة الختم على صفحة ${idx + 1}...`);
      const pg = pages[idx];
      const { width, height } = pg.getSize();
      const w = width * widthPct;
      const h = (embedded.height / embedded.width) * w;

      let cx = width / 2, cy = height / 2;
      if (pos === 'top-right') { cx = width - w / 2 - margin; cy = height - h / 2 - margin; }
      else if (pos === 'top-left') { cx = w / 2 + margin; cy = height - h / 2 - margin; }
      else if (pos === 'top-center') { cx = width / 2; cy = height - h / 2 - margin; }
      else if (pos === 'bottom-right') { cx = width - w / 2 - margin; cy = h / 2 + margin; }
      else if (pos === 'bottom-left') { cx = w / 2 + margin; cy = h / 2 + margin; }
      else if (pos === 'bottom-center') { cx = width / 2; cy = h / 2 + margin; }

      const rad = (-angle * Math.PI) / 180;
      const x = cx + (-w / 2) * Math.cos(rad) - (-h / 2) * Math.sin(rad);
      const y = cy + (-w / 2) * Math.sin(rad) + (-h / 2) * Math.cos(rad);
      pg.drawImage(embedded, { x, y, width: w, height: h, opacity, rotate: degrees(-angle) });
    });

    const bytes = await doc.save();
    const outName = `${H().baseNameNoExt(pdfState.name)}-stamped.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await H().maybeSavePdfToLib(outName, bytes, `مختوم (${targets.length} صفحة)`);
    H().setProgress(null);
    H().setResult(`<strong>تم إضافة الختم إلى ${targets.length} صفحة بنجاح!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast('تم ختم الملف وتحميله!');
  }

  /* ---------------- 3. QR CODE -> OPENS FILE ON SCAN ---------------- */
  function buildQrCanvas(content, label = '', pxSize = 320) {
    if (!window.qrcode) throw new Error('مكتبة QR غير محمّلة حالياً. اتصل بالإنترنت واضغط "تحديث المكتبات" من الإعدادات.');
    const qr = window.qrcode(0, 'M');
    qr.addData(String(content || '').trim());
    qr.make();
    const count = qr.getModuleCount();
    const padModules = 2;
    const cell = Math.max(2, Math.floor(pxSize / (count + padModules * 2)));
    const qrSide = cell * (count + padModules * 2);
    const labelH = label ? 36 : 0;

    const cv = document.createElement('canvas');
    cv.width = qrSide;
    cv.height = qrSide + labelH;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect((c + padModules) * cell, (r + padModules) * cell, cell, cell);
        }
      }
    }
    if (label) {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16px Cairo, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if ('direction' in ctx) ctx.direction = /[\u0600-\u06FF]/.test(label) ? 'rtl' : 'ltr';
      ctx.fillText(label, cv.width / 2, qrSide + labelH / 2);
    }
    return cv;
  }

  function updateQrPreview() {
    const cvTarget = $('psQrCanvas');
    const lblTarget = $('psQrPreviewLabel');
    if (!cvTarget) return;
    const url = ($('psQrUrl')?.value || '').trim();
    const label = ($('psQrLabel')?.value || '').trim();
    if (!url || !window.qrcode) {
      const cx = cvTarget.getContext('2d');
      cvTarget.width = 180; cvTarget.height = 180;
      cx.fillStyle = '#f1f5f9'; cx.fillRect(0, 0, 180, 180);
      cx.fillStyle = '#64748b'; cx.font = '13px Cairo, Arial'; cx.textAlign = 'center';
      cx.fillText(window.qrcode ? 'أدخل رابط الملف بالأسفل' : 'مكتبة QR غير محمّلة', 90, 94);
      if (lblTarget) lblTarget.textContent = label || '';
      return;
    }
    try {
      const gen = buildQrCanvas(url, '', 200);
      cvTarget.width = gen.width; cvTarget.height = gen.height;
      cvTarget.getContext('2d').drawImage(gen, 0, 0);
      if (lblTarget) lblTarget.textContent = label;
    } catch {}
  }

  async function runAddQrToPdf() {
    const pdfState = loaded();
    if (!pdfState.buffer) { UI().toast('حمّل ملف PDF أولاً من أعلى قسم أدوات PDF.', 'warn'); return; }
    const url = ($('psQrUrl')?.value || '').trim();
    if (!url) { UI().toast('أدخل رابط الملف المباشر الذي سيفتحه الـ QR.', 'warn'); return; }
    H().requirePdfLib();
    const label = ($('psQrLabel')?.value || '').trim();
    const qrCv = buildQrCanvas(url, label, 360);
    const pngBytes = dataUrlToUint8(qrCv.toDataURL('image/png'));

    const { PDFDocument } = window.PDFLib;
    const doc = await PDFDocument.load(pdfState.buffer.slice(0), { ignoreEncryption: true });
    const img = await doc.embedPng(pngBytes);
    const pages = doc.getPages();
    const targets = getTargetPages($('psQrScope').value, '', pages.length);
    const qrSizePt = Math.max(48, Math.min(200, Number($('psQrSize').value) || 88));
    const qrH = (img.height / img.width) * qrSizePt;
    const pos = $('psQrPos').value || 'bottom-left';
    const margin = 18;

    targets.forEach((idx) => {
      const pg = pages[idx];
      const { width, height } = pg.getSize();
      let x = margin, y = margin;
      if (pos === 'bottom-right') { x = width - qrSizePt - margin; y = margin; }
      else if (pos === 'top-right') { x = width - qrSizePt - margin; y = height - qrH - margin; }
      else if (pos === 'top-left') { x = margin; y = height - qrH - margin; }
      else if (pos === 'bottom-center') { x = (width - qrSizePt) / 2; y = margin; }
      pg.drawImage(img, { x, y, width: qrSizePt, height: qrH });
    });

    const bytes = await doc.save();
    const outName = `${H().baseNameNoExt(pdfState.name)}-qr.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await H().maybeSavePdfToLib(outName, bytes, 'مزود برمز QR لفتح الملف');
    H().setResult(`<strong>تم إضافة رمز QR داخل ${targets.length} صفحة بنجاح!</strong><div class="hint">${UI().escapeHtml(outName)} — عند مسح الكود بكاميرا الموبايل سيفتح الرابط مباشرة.</div>`);
    UI().toast('تم إضافة QR وتحميل ملف PDF!');
  }

  /* ---------------- 4. PROTECT PDF WITH PASSWORD ---------------- */
  async function runProtectPdf() {
    const pdfState = loaded();
    if (!pdfState.buffer) { UI().toast('حمّل ملف PDF أولاً من أعلى قسم أدوات PDF.', 'warn'); return; }
    const pw = $('psProtectPass').value;
    const pw2 = $('psProtectPass2').value;
    if (!pw || pw.length < 1) { UI().toast('اكتب كلمة السر المطلوبة.', 'warn'); return; }
    if (pw !== pw2) { UI().toast('كلمتا السر غير متطابقتين!', 'warn'); return; }
    if (!window.PDFEncrypt || typeof window.PDFEncrypt.encryptPDF !== 'function') {
      UI().toast('مكتبة تشفير PDF غير محمّلة حالياً. اتصل بالإنترنت واضغط "تحديث المكتبات" من الإعدادات.', 'error', 5000);
      return;
    }

    H().setProgress(35, 'جاري تشفير الملف بكلمة سر...');
    H().requirePdfLib();
    const doc = await window.PDFLib.PDFDocument.load(pdfState.buffer.slice(0), { ignoreEncryption: true });
    const rawBytes = await doc.save();
    const ownerPass = $('psProtectOwner').value.trim() || pw;
    const encrypted = await window.PDFEncrypt.encryptPDF(rawBytes, pw, {
      ownerPassword: ownerPass,
      permissions: {
        printing: $('psAllowPrint').checked ? 'high' : false,
        copying: $('psAllowCopy').checked,
        modifying: $('psAllowModify').checked
      }
    });
    const outName = `${H().baseNameNoExt(pdfState.name)}-protected.pdf`;
    EXP().downloadBlob(new Blob([encrypted], { type: 'application/pdf' }), outName);
    H().setProgress(null);
    H().setResult(`<strong>تم قفل الملف بكلمة سر وتحميله بنجاح!</strong><div class="hint">${UI().escapeHtml(outName)} (${UI().formatBytes(encrypted.byteLength)}) — احتفظ بكلمة السر في مكان آمن لأنه لا يمكن فتح الملف بدونها.</div>`);
    UI().toast('تم تشفير PDF بكلمة سر بنجاح!');
  }

  /* ---------------- 5. EXCEL -> PDF ---------------- */
  async function loadExcelFileForPdf(file) {
    if (!file) return;
    const buf = await file.arrayBuffer();
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const analysis = await P().analyzeFile({ kind: 'excel', ext, name: file.name }, buf);
    if (!analysis.sheets || !analysis.sheets.length) {
      UI().toast(analysis.note || 'تعذّر قراءة ملف Excel.', 'warn');
      return;
    }
    s.excelFileName = file.name;
    s.excelSheets = analysis.sheets;
    if (window.XLSX && !['csv', 'tsv', 'txt'].includes(ext)) {
      try {
        const wb = window.XLSX.read(buf.slice(0), { type: 'array', cellDates: true });
        s.excelSheets = wb.SheetNames.map((name) => {
          const raw = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' })
            .filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
          if (!raw.length) return null;
          const norm = P().normalizeGrid(raw.map((r) => r.map((c) => c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ''))));
          return { name, headers: norm.headers, rows: norm.rows };
        }).filter(Boolean);
      } catch {}
    } else {
      s.excelSheets = analysis.sheets.map((sh) => ({ name: sh.name, headers: sh.headers, rows: sh.previewRows || [] }));
    }

    const sel = $('psExcelSheet');
    if (sel) {
      sel.innerHTML = `<option value="__ALL__">كل الأوراق (${s.excelSheets.length})</option>` +
        s.excelSheets.map((sh, i) => `<option value="${i}">${UI().escapeHtml(sh.name)} (${sh.rows.length} صف)</option>`).join('');
    }
    renderExcelToPdfPreview();
    UI().toast(`تم تحميل "${file.name}" (${s.excelSheets.length} ورقة)`);
  }

  function buildExcelPreviewHtml() {
    if (!s.excelSheets.length) return '';
    const esc = UI().escapeHtml;
    const choice = $('psExcelSheet')?.value || '__ALL__';
    const picked = choice === '__ALL__' ? s.excelSheets : [s.excelSheets[Number(choice)]].filter(Boolean);
    const title = ($('psExcelTitle')?.value || '').trim() || UI().stripExt(s.excelFileName);

    return `
      <div class="report-sheet" style="padding:18px;box-shadow:none;border:none;">
        <div style="border-bottom:3px solid #0f766e;padding-bottom:8px;margin-bottom:12px;">
          <h2 style="margin:0;color:#0f766e;font-size:18pt;">${esc(title)}</h2>
          <div style="font-size:9pt;color:#64748b;">تم التحويل من Excel بواسطة p0p AI — ${esc(UI().formatDateAr(UI().todayISO()))}</div>
        </div>
        ${picked.map((sh, idx) => `
          <div style="margin-bottom:16px;${idx > 0 ? 'page-break-before:always;' : ''}">
            <h3 style="margin:0 0 6px;font-size:12pt;color:#0f172a;">${esc(sh.name)}</h3>
            <table class="rpt-table" style="font-size:8.5pt;">
              <thead><tr>${sh.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
              <tbody>
                ${sh.rows.slice(0, 250).map((r) => `<tr>${sh.headers.map((_, ci) => `<td>${esc(r[ci] ?? '')}</td>`).join('')}</tr>`).join('')}
              </tbody>
            </table>
            ${sh.rows.length > 250 ? `<div style="font-size:8pt;color:#64748b;margin-top:4px;">عرض أول 250 صف من أصل ${sh.rows.length}.</div>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderExcelToPdfPreview() {
    const box = $('psExcelPreview');
    if (!box) return;
    const html = buildExcelPreviewHtml();
    box.classList.toggle('hidden', !html);
    box.innerHTML = html;
  }

  async function runExcelToPdf() {
    if (!s.excelSheets.length) { UI().toast('ارفع ملف Excel أولاً.', 'warn'); return; }
    const box = $('psExcelPreview');
    const el = box?.querySelector('.report-sheet');
    if (!el) return;
    const land = $('psExcelLand').checked;
    const fname = H().baseNameNoExt(s.excelFileName) + '.pdf';
    if (!window.html2pdf) {
      EXP().printView('view-tools', land);
      return;
    }
    H().setProgress(35, 'جاري تحويل جدول Excel إلى PDF...');
    const opt = {
      margin: [8, 8, 8, 8],
      filename: fname,
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: land ? 'landscape' : 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] }
    };
    const blob = await window.html2pdf().set(opt).from(el).outputPdf('blob');
    const buf = await blob.arrayBuffer();
    EXP().downloadBlob(blob, fname);
    await H().maybeSavePdfToLib(fname, new Uint8Array(buf), `محوّل من Excel: ${s.excelFileName}`);
    H().setProgress(null);
    H().setResult(`<strong>تم تحويل Excel إلى PDF بنجاح!</strong><div class="hint">${UI().escapeHtml(fname)} • ${UI().formatBytes(blob.size)}</div>`);
    UI().toast('تم تحميل ملف PDF من Excel!');
  }

  /* ---------------- 6. WORD (.DOCX) -> PDF ---------------- */
  async function loadWordFileForPdf(file) {
    if (!file) return;
    if (!window.mammoth) {
      UI().toast('مكتبة Mammoth (تحويل Word) غير محمّلة حالياً. اتصل بالإنترنت واضغط "تحديث المكتبات" من الإعدادات.', 'error', 5000);
      return;
    }
    H().setProgress(30, 'جاري قراءة مستند Word...');
    const buf = await file.arrayBuffer();
    const res = await window.mammoth.convertToHtml({ arrayBuffer: buf });
    s.wordFileName = file.name;
    s.wordHtml = res.value || '';
    renderWordPreview();
    H().setProgress(null);
    UI().toast(`تم تحميل مستند "${file.name}"`);
  }

  function renderWordPreview() {
    const box = $('psWordPreview');
    if (!box) return;
    if (!s.wordHtml) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const dir = $('psWordDir')?.value || 'rtl';
    box.classList.remove('hidden');
    box.innerHTML = `<div class="word-doc-render" dir="${dir}" style="direction:${dir};text-align:${dir === 'rtl' ? 'right' : 'left'};font-family:'Times New Roman','Cairo',serif;line-height:1.65;color:#0f172a;">${s.wordHtml}</div>`;
  }

  async function runWordToPdf() {
    if (!s.wordHtml) { UI().toast('ارفع ملف Word (.docx) أولاً.', 'warn'); return; }
    const el = $('psWordPreview')?.querySelector('.word-doc-render');
    if (!el) return;
    const fname = H().baseNameNoExt(s.wordFileName) + '.pdf';
    if (!window.html2pdf) {
      EXP().printView('view-tools', false);
      return;
    }
    H().setProgress(35, 'جاري تحويل Word إلى PDF...');
    const opt = {
      margin: [12, 12, 12, 12],
      filename: fname,
      image: { type: 'jpeg', quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };
    const blob = await window.html2pdf().set(opt).from(el).outputPdf('blob');
    const buf = await blob.arrayBuffer();
    EXP().downloadBlob(blob, fname);
    await H().maybeSavePdfToLib(fname, new Uint8Array(buf), `محوّل من Word: ${s.wordFileName}`);
    H().setProgress(null);
    H().setResult(`<strong>تم تحويل Word إلى PDF بنجاح!</strong><div class="hint">${UI().escapeHtml(fname)} • ${UI().formatBytes(blob.size)}</div>`);
    UI().toast('تم تحميل ملف PDF من Word!');
  }

  /* ---------------- 7. COMPARE 2 PDFS (LINE DIFF) ---------------- */
  async function extractLinesFromBuffer(buffer) {
    H().requirePdfJs();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
    const lines = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 60); p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const rowMap = new Map();
      for (const item of content.items) {
        if (!item || typeof item.str !== 'string') continue;
        const st = item.str.trim();
        if (!st) continue;
        const y = Math.round((item.transform?.[5] || 0) / 5) * 5;
        if (!rowMap.has(y)) rowMap.set(y, []);
        rowMap.get(y).push(item);
      }
      const ys = [...rowMap.keys()].sort((a, b) => b - a);
      ys.forEach((y) => {
        const items = rowMap.get(y);
        const isRtl = /[\u0600-\u06FF]/.test(items.map((i) => i.str).join(''));
        items.sort((a, b) => isRtl ? (b.transform[4] - a.transform[4]) : (a.transform[4] - b.transform[4]));
        const line = items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
        if (line) lines.push(line);
      });
    }
    return lines;
  }

  /** Fast LCS diff (falls back to multiset diff if documents > 700 lines to stay instant on mobile) */
  function diffLines(a, b) {
    if (a.length * b.length <= 490000) {
      const n = a.length, m = b.length;
      const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      const out = [];
      let i = 0, j = 0;
      while (i < n && j < m) {
        if (a[i] === b[j]) { out.push({ type: 'same', lineA: i + 1, lineB: j + 1, text: a[i] }); i++; j++; }
        else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'removed', lineA: i + 1, lineB: '', text: a[i] }); i++; }
        else { out.push({ type: 'added', lineA: '', lineB: j + 1, text: b[j] }); j++; }
      }
      while (i < n) { out.push({ type: 'removed', lineA: i + 1, lineB: '', text: a[i++] }); }
      while (j < m) { out.push({ type: 'added', lineA: '', lineB: j + 1, text: b[j++] }); }
      return out;
    }
    // Large-doc fast set diff
    const setA = new Set(a), setB = new Set(b);
    const out = [];
    a.forEach((l, i) => out.push({ type: setB.has(l) ? 'same' : 'removed', lineA: i + 1, lineB: '', text: l }));
    b.forEach((l, j) => { if (!setA.has(l)) out.push({ type: 'added', lineA: '', lineB: j + 1, text: l }); });
    return out;
  }

  function renderCompareResult() {
    const wrap = $('psCmpResult');
    if (!wrap || !s.cmpDiff) return;
    const same = s.cmpDiff.filter((d) => d.type === 'same').length;
    const added = s.cmpDiff.filter((d) => d.type === 'added').length;
    const removed = s.cmpDiff.filter((d) => d.type === 'removed').length;
    const total = Math.max(1, same + added + removed);
    const matchPct = Math.round((same / total) * 100);
    const shown = s.cmpFilter === 'all' ? s.cmpDiff : s.cmpDiff.filter((d) => d.type !== 'same');

    wrap.classList.remove('hidden');
    wrap.innerHTML = `
      <div class="diff-summary">
        <div class="diff-kpi"><strong>${matchPct}%</strong><span>نسبة التطابق</span></div>
        <div class="diff-kpi"><strong>${same}</strong><span>سطر متطابق</span></div>
        <div class="diff-kpi added"><strong>+${added}</strong><span>مضاف في الثاني</span></div>
        <div class="diff-kpi removed"><strong>-${removed}</strong><span>محذوف من الأول</span></div>
      </div>
      <div class="diff-list">
        ${shown.length ? shown.slice(0, 400).map((d) => `
          <div class="diff-row ${d.type}">
            <span class="diff-tag">${d.type === 'added' ? '+' : d.type === 'removed' ? '−' : '='}</span>
            <span>${UI().escapeHtml(d.text)}</span>
          </div>
        `).join('') : '<div style="padding:18px;text-align:center;color:var(--excel);font-weight:700;">الملفان متطابقان تماماً! لا توجد فروقات نصية.</div>'}
      </div>
    `;
    $('psCmpExportBar')?.classList.remove('hidden');
  }

  async function runComparePdfs() {
    if (!s.cmpA || !s.cmpB) { UI().toast('اختر الملفين (الأصلي والمعدّل) للمقارنة.', 'warn'); return; }
    H().setProgress(25, `جاري استخراج نصوص الملف الأول: ${s.cmpA.name}...`);
    const linesA = await extractLinesFromBuffer(s.cmpA.buffer);
    H().setProgress(60, `جاري استخراج نصوص الملف الثاني: ${s.cmpB.name}...`);
    const linesB = await extractLinesFromBuffer(s.cmpB.buffer);
    if (!linesA.length && !linesB.length) {
      H().setProgress(null);
      UI().toast('الملفان مصوّران (بدون نص رقمي قابل للمقارنة).', 'warn', 5000);
      return;
    }
    H().setProgress(85, 'جاري مقارنة السطور واستخراج المختلف...');
    s.cmpDiff = diffLines(linesA, linesB);
    H().setProgress(null);
    renderCompareResult();
    const diffCount = s.cmpDiff.filter((d) => d.type !== 'same').length;
    UI().toast(diffCount ? `تم العثور على ${diffCount} اختلاف بين الملفين!` : 'الملفان متطابقان تماماً!');
  }

  /* ---------------- 8. SCAN (PHOTO/CAMERA OR TEXT -> SCANNER PDF) ---------------- */
  function applyScanFilter(img, filter, contrast, brightness, rotation) {
    const rot = ((rotation % 360) + 360) % 360;
    const maxDim = 1400;
    const sc = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const iw = Math.max(1, Math.round((img.naturalWidth || img.width) * sc));
    const ih = Math.max(1, Math.round((img.naturalHeight || img.height) * sc));
    const cv = document.createElement('canvas');
    cv.width = rot % 180 === 0 ? iw : ih;
    cv.height = rot % 180 === 0 ? ih : iw;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.save();
    ctx.translate(cv.width / 2, cv.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();

    if (filter !== 'original') {
      const id = ctx.getImageData(0, 0, cv.width, cv.height);
      const d = id.data;
      const cFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
      for (let i = 0; i < d.length; i += 4) {
        let r = cFactor * (d[i] + brightness - 128) + 128;
        let g = cFactor * (d[i + 1] + brightness - 128) + 128;
        let b = cFactor * (d[i + 2] + brightness - 128) + 128;
        if (filter === 'bw') {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const v = lum > 152 ? 255 : lum < 90 ? 0 : Math.round(((lum - 90) / 62) * 255);
          d[i] = d[i + 1] = d[i + 2] = v;
        } else if (filter === 'gray') {
          const lum = Math.max(0, Math.min(255, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
          d[i] = d[i + 1] = d[i + 2] = lum;
        } else {
          // magic color
          d[i] = Math.max(0, Math.min(255, Math.round(r)));
          d[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
          d[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
        }
      }
      ctx.putImageData(id, 0, 0);
    }
    return cv;
  }

  function renderScanGrid() {
    const grid = $('psScanGrid');
    if (!grid) return;
    if (!s.scanItems.length) {
      grid.innerHTML = '';
      return;
    }
    const filter = $('psScanFilter').value;
    const contrast = Number($('psScanContrast').value) || 35;
    const brightness = Number($('psScanBright').value) || 15;
    grid.innerHTML = '';
    s.scanItems.forEach((it, idx) => {
      const card = document.createElement('div');
      card.className = 'scan-card';
      const cv = applyScanFilter(it.img, filter, contrast, brightness, it.rotation);
      card.appendChild(cv);
      const act = document.createElement('div');
      act.className = 'scan-card-actions';
      act.innerHTML = `
        <button type="button" class="btn btn-sm btn-ghost" data-sc-rot="${idx}" title="تدوير 90°">↻ 90°</button>
        <button type="button" class="btn btn-sm btn-ghost" data-sc-del="${idx}" style="color:var(--danger);" title="حذف">${UI().icons.trash}</button>
      `;
      card.appendChild(act);
      grid.appendChild(card);
    });
  }

  async function runScanToPdf() {
    H().requirePdfLib();
    const { PDFDocument } = window.PDFLib;
    const doc = await PDFDocument.create();

    if (s.scanMode === 'text') {
      const text = ($('psScanText')?.value || '').trim();
      if (!text) { UI().toast('اكتب النص أولاً لتحويله إلى ورقة سكان PDF.', 'warn'); return; }
      const title = ($('psScanTextTitle')?.value || '').trim();
      H().setProgress(40, 'جاري تحويل النص إلى ورقة سكان...');
      const W = 1240, Hpx = 1754; // A4 @ 150dpi
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = Hpx;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fcfcfb';
      ctx.fillRect(0, 0, W, Hpx);
      // Subtle paper border like scanned sheet
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, W - 72, Hpx - 72);

      let y = 110;
      const isRtl = /[\u0600-\u06FF]/.test(text + title);
      if ('direction' in ctx) ctx.direction = isRtl ? 'rtl' : 'ltr';
      ctx.textAlign = isRtl ? 'right' : 'left';
      const xStart = isRtl ? W - 96 : 96;
      const maxW = W - 192;

      if (title) {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 42px Cairo, "Times New Roman", Arial, sans-serif';
        ctx.fillText(title, xStart, y);
        y += 28;
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(96, y); ctx.lineTo(W - 96, y); ctx.stroke();
        y += 48;
      }

      ctx.fillStyle = '#111827';
      ctx.font = '30px Cairo, "Times New Roman", Arial, sans-serif';
      const lineH = 48;
      const paragraphs = text.split(/\r?\n/);
      let page = null;
      const flushPage = async () => {
        const jpg = dataUrlToUint8(cv.toDataURL('image/jpeg', 0.88));
        const img = await doc.embedJpg(jpg);
        page = doc.addPage([595.28, 841.89]);
        page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
      };

      for (const para of paragraphs) {
        if (!para.trim()) { y += lineH * 0.6; continue; }
        const words = para.split(/\s+/);
        let cur = '';
        for (const w of words) {
          const test = cur ? cur + ' ' + w : w;
          if (ctx.measureText(test).width > maxW && cur) {
            ctx.fillText(cur, xStart, y);
            y += lineH;
            cur = w;
            if (y > Hpx - 100) {
              await flushPage();
              ctx.fillStyle = '#fcfcfb'; ctx.fillRect(0, 0, W, Hpx);
              ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 4; ctx.strokeRect(36, 36, W - 72, Hpx - 72);
              ctx.fillStyle = '#111827'; ctx.font = '30px Cairo, "Times New Roman", Arial, sans-serif';
              y = 110;
            }
          } else { cur = test; }
        }
        if (cur) { ctx.fillText(cur, xStart, y); y += lineH; }
      }
      await flushPage();

      const bytes = await doc.save({ useObjectStreams: true });
      const outName = UI().sanitizeFilename(title || `scan-${UI().todayISO()}`, 'scan') + '.pdf';
      EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
      await H().maybeSavePdfToLib(outName, bytes, 'نص محوّل إلى سكان PDF');
      H().setProgress(null);
      H().setResult(`<strong>تم تحويل النص إلى مستند سكان PDF!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
      UI().toast('تم إنشاء مستند السكان وتحميله!');
      return;
    }

    if (!s.scanItems.length) { UI().toast('صوّر أو اختر صورة واحدة على الأقل.', 'warn'); return; }
    const filter = $('psScanFilter').value;
    const contrast = Number($('psScanContrast').value) || 35;
    const brightness = Number($('psScanBright').value) || 15;
    for (let i = 0; i < s.scanItems.length; i++) {
      H().setProgress(Math.round(((i + 1) / s.scanItems.length) * 90), `جاري معالجة سكان صفحة ${i + 1}...`);
      const cv = applyScanFilter(s.scanItems[i].img, filter, contrast, brightness, s.scanItems[i].rotation);
      const jpg = dataUrlToUint8(cv.toDataURL('image/jpeg', 0.85));
      const emb = await doc.embedJpg(jpg);
      const isLand = emb.width > emb.height;
      const pw = isLand ? 841.89 : 595.28;
      const ph = isLand ? 595.28 : 841.89;
      const pg = doc.addPage([pw, ph]);
      const sc = Math.min((pw - 24) / emb.width, (ph - 24) / emb.height);
      const dw = emb.width * sc, dh = emb.height * sc;
      pg.drawImage(emb, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
    }
    const bytes = await doc.save({ useObjectStreams: true });
    const outName = `scan-${UI().todayISO()}.pdf`;
    EXP().downloadBlob(new Blob([bytes], { type: 'application/pdf' }), outName);
    await H().maybeSavePdfToLib(outName, bytes, `مستند سكان (${s.scanItems.length} صفحة)`);
    H().setProgress(null);
    H().setResult(`<strong>تم إنشاء ملف سكان PDF من ${s.scanItems.length} صورة!</strong><div class="hint">${UI().escapeHtml(outName)} • ${UI().formatBytes(bytes.byteLength)}</div>`);
    UI().toast('تم تحويل الصور إلى سكان PDF!');
  }

  /* ---------------- EVENT BINDINGS ---------------- */
  function bindEvents() {
    // IMG -> PDF
    $('psBtnPickImgs')?.addEventListener('click', () => $('psImgInput')?.click());
    $('psImgInput')?.addEventListener('change', async (e) => { await addImagesToPdfList(e.target.files); e.target.value = ''; });
    $('psImgList')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-im-act]');
      if (!btn) return;
      const idx = Number(btn.closest('[data-img-idx]').dataset.imgIdx);
      const act = btn.dataset.imAct;
      if (act === 'up' && idx > 0) [s.images[idx - 1], s.images[idx]] = [s.images[idx], s.images[idx - 1]];
      else if (act === 'down' && idx < s.images.length - 1) [s.images[idx + 1], s.images[idx]] = [s.images[idx], s.images[idx + 1]];
      else if (act === 'del') s.images.splice(idx, 1);
      renderImagesList();
    });
    $('psBtnClearImgs')?.addEventListener('click', () => { s.images = []; renderImagesList(); });
    $('psRunImg2Pdf')?.addEventListener('click', () => H().safeRun(runImg2Pdf));

    // STAMP
    $('psStampPresets')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-stamp-text]');
      if (!b) return;
      s.stampImgDataUrl = null;
      $('psStampText').value = b.dataset.stampText;
      $('psStampColor').value = b.dataset.stampColor || '#dc2626';
      $('psStampPresets').querySelectorAll('.pt-stamp-btn').forEach((x) => x.classList.toggle('active', x === b));
      updateStampPreview();
    });
    $('psBtnUploadStamp')?.addEventListener('click', () => $('psStampFileInput')?.click());
    $('psStampFileInput')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      s.stampImgDataUrl = await readFileAsDataUrl(f);
      s.stampImgName = f.name;
      updateStampPreview();
      UI().toast('تم تحميل صورة الختم!');
    });
    $('psBtnClearStampImg')?.addEventListener('click', () => { s.stampImgDataUrl = null; updateStampPreview(); });
    ['psStampText', 'psStampSub', 'psStampColor', 'psStampShape', 'psStampOpacity', 'psStampAngle', 'psStampSize'].forEach((id) => {
      $(id)?.addEventListener('input', () => {
        if (id === 'psStampText' || id === 'psStampSub') s.stampImgDataUrl = null;
        if ($('psStampOpLbl') && id === 'psStampOpacity') $('psStampOpLbl').textContent = $(id).value + '%';
        if ($('psStampAngLbl') && id === 'psStampAngle') $('psStampAngLbl').textContent = $(id).value + '°';
        if ($('psStampSizeLbl') && id === 'psStampSize') $('psStampSizeLbl').textContent = $(id).value + '%';
        updateStampPreview();
      });
      $(id)?.addEventListener('change', updateStampPreview);
    });
    $('psStampScope')?.addEventListener('change', (e) => $('psStampRangeWrap')?.classList.toggle('hidden', e.target.value !== 'range'));
    $('psRunStamp')?.addEventListener('click', () => H().safeRun(runStampPdf));

    // QR
    ['psQrUrl', 'psQrLabel'].forEach((id) => $(id)?.addEventListener('input', updateQrPreview));
    $('psBtnDownloadQrPng')?.addEventListener('click', () => {
      const url = ($('psQrUrl')?.value || '').trim();
      if (!url) { UI().toast('أدخل رابط الملف أولاً.', 'warn'); return; }
      try {
        const cv = buildQrCanvas(url, ($('psQrLabel')?.value || '').trim(), 480);
        cv.toBlob((blob) => blob && EXP().downloadBlob(blob, 'p0p-qr.png'));
        UI().toast('تم تحميل صورة QR بنجاح!');
      } catch (err) { UI().toast(err.message, 'error'); }
    });
    $('psRunQr')?.addEventListener('click', () => H().safeRun(runAddQrToPdf));

    // PROTECT
    $('psRunProtect')?.addEventListener('click', () => H().safeRun(runProtectPdf));

    // EXCEL -> PDF
    $('psBtnPickExcel')?.addEventListener('click', () => $('psExcelInput')?.click());
    $('psExcelInput')?.addEventListener('change', async (e) => { await loadExcelFileForPdf(e.target.files?.[0]); e.target.value = ''; });
    $('psBtnExcelFromLib')?.addEventListener('click', async () => {
      const files = (await window.P0P.DB.getAllFiles(false)).filter((f) => f.kind === 'excel');
      if (!files.length) { UI().toast('لا توجد ملفات Excel في المكتبة بعد.', 'warn'); return; }
      UI().openModal({
        title: 'اختر ملف Excel من المكتبة',
        body: `<div class="picker-list">${files.map((f) => `<button type="button" class="cat-pick-item" data-xl-id="${UI().escapeHtml(f.id)}"><strong>${UI().escapeHtml(f.name)}</strong><span class="badge excel">اختيار</span></button>`).join('')}</div>`,
        onOpen: (m) => m.addEventListener('click', async (ev) => {
          const btn = ev.target.closest('[data-xl-id]');
          if (!btn) return;
          const rec = await window.P0P.DB.getFile(btn.dataset.xlId);
          UI().closeModal();
          if (rec?.buffer) await loadExcelFileForPdf(new File([rec.buffer], rec.name));
        })
      });
    });
    ['psExcelSheet', 'psExcelTitle'].forEach((id) => {
      $(id)?.addEventListener('change', renderExcelToPdfPreview);
      $(id)?.addEventListener('input', renderExcelToPdfPreview);
    });
    $('psRunExcel2Pdf')?.addEventListener('click', () => H().safeRun(runExcelToPdf));
    $('psPrintExcel2Pdf')?.addEventListener('click', () => {
      if (!s.excelSheets.length) { UI().toast('ارفع ملف Excel أولاً.', 'warn'); return; }
      EXP().printView('view-tools', $('psExcelLand').checked);
    });

    // WORD -> PDF
    $('psBtnPickWord')?.addEventListener('click', () => $('psWordInput')?.click());
    $('psWordInput')?.addEventListener('change', async (e) => { await H().safeRun(() => loadWordFileForPdf(e.target.files?.[0])); e.target.value = ''; });
    $('psWordDir')?.addEventListener('change', renderWordPreview);
    $('psRunWord2Pdf')?.addEventListener('click', () => H().safeRun(runWordToPdf));
    $('psPrintWord2Pdf')?.addEventListener('click', () => {
      if (!s.wordHtml) { UI().toast('ارفع ملف Word أولاً.', 'warn'); return; }
      EXP().printView('view-tools', false);
    });

    // COMPARE 2 PDFS
    const pickCmpFile = (slot, file) => {
      if (!file) return;
      file.arrayBuffer().then((buf) => {
        s[slot] = { name: file.name, buffer: buf };
        $(slot === 'cmpA' ? 'psCmpAName' : 'psCmpBName').textContent = file.name;
        UI().toast(`تم تحديد ${slot === 'cmpA' ? 'الملف الأول' : 'الملف الثاني'}`);
      });
    };
    $('psBtnCmpA')?.addEventListener('click', () => $('psCmpAInput')?.click());
    $('psBtnCmpB')?.addEventListener('click', () => $('psCmpBInput')?.click());
    $('psCmpAInput')?.addEventListener('change', (e) => pickCmpFile('cmpA', e.target.files?.[0]));
    $('psCmpBInput')?.addEventListener('change', (e) => pickCmpFile('cmpB', e.target.files?.[0]));
    $('psRunCompare')?.addEventListener('click', () => H().safeRun(runComparePdfs));
    $('psCmpFilterDiff')?.addEventListener('click', () => { s.cmpFilter = 'diff'; renderCompareResult(); });
    $('psCmpFilterAll')?.addEventListener('click', () => { s.cmpFilter = 'all'; renderCompareResult(); });
    $('psCmpExportExcel')?.addEventListener('click', () => {
      if (!s.cmpDiff) return;
      EXP().exportExcelFromTables({
        filename: 'PDF-Compare-Report',
        sheets: [{
          name: 'الفروقات',
          headers: ['الحالة', 'سطر الملف 1', 'سطر الملف 2', 'النص'],
          rows: s.cmpDiff.filter((d) => d.type !== 'same').map((d) => [d.type === 'added' ? 'مضاف' : 'محذوف', d.lineA, d.lineB, d.text])
        }]
      });
      UI().toast('تم تصدير تقرير الفروقات كـ Excel!');
    });
    $('psCmpExportHtml')?.addEventListener('click', () => {
      if (!s.cmpDiff) return;
      const html = $('psCmpResult')?.innerHTML || '';
      EXP().exportStandaloneHTML(`<div class="report-sheet"><h2>تقرير مقارنة ملفين PDF</h2><p>${UI().escapeHtml(s.cmpA?.name)} ⟷ ${UI().escapeHtml(s.cmpB?.name)}</p>${html}</div>`, 'PDF-Compare-Report');
    });

    // SCAN -> PDF
    document.querySelectorAll('[data-scan-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        s.scanMode = b.dataset.scanMode;
        document.querySelectorAll('[data-scan-mode]').forEach((x) => x.classList.toggle('active', x === b));
        $('psScanImgPane')?.classList.toggle('hidden', s.scanMode !== 'image');
        $('psScanTextPane')?.classList.toggle('hidden', s.scanMode !== 'text');
      });
    });
    const addScanFiles = async (fileList) => {
      const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
      for (const f of files) {
        const url = await readFileAsDataUrl(f);
        const img = await loadImageEl(url);
        s.scanItems.push({ id: 'sc_' + Date.now() + Math.random(), name: f.name, img, rotation: 0 });
      }
      renderScanGrid();
      if (files.length) UI().toast(`تمت إضافة ${files.length} صورة للسكان`);
    };
    $('psBtnScanCam')?.addEventListener('click', () => $('psScanCamInput')?.click());
    $('psBtnScanPick')?.addEventListener('click', () => $('psScanFileInput')?.click());
    $('psScanCamInput')?.addEventListener('change', async (e) => { await addScanFiles(e.target.files); e.target.value = ''; });
    $('psScanFileInput')?.addEventListener('change', async (e) => { await addScanFiles(e.target.files); e.target.value = ''; });
    ['psScanFilter', 'psScanContrast', 'psScanBright'].forEach((id) => {
      $(id)?.addEventListener('input', () => {
        if ($('psScanConLbl') && id === 'psScanContrast') $('psScanConLbl').textContent = $(id).value;
        if ($('psScanBriLbl') && id === 'psScanBright') $('psScanBriLbl').textContent = $(id).value;
        renderScanGrid();
      });
      $(id)?.addEventListener('change', renderScanGrid);
    });
    $('psScanGrid')?.addEventListener('click', (e) => {
      const rot = e.target.closest('[data-sc-rot]');
      if (rot) { s.scanItems[Number(rot.dataset.scRot)].rotation += 90; renderScanGrid(); return; }
      const del = e.target.closest('[data-sc-del]');
      if (del) { s.scanItems.splice(Number(del.dataset.scDel), 1); renderScanGrid(); }
    });
    $('psRunScan')?.addEventListener('click', () => H().safeRun(runScanToPdf));

    // Refresh previews when switching into stamp/qr tools
    document.querySelectorAll('[data-pt-tool]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.ptTool === 'stamp') updateStampPreview();
        if (b.dataset.ptTool === 'qr') updateQrPreview();
      });
    });
  }

  function init() {
    if (!$('view-tools')) return;
    bindEvents();
    renderImagesList();
    updateStampPreview();
    updateQrPreview();
  }

  window.P0P.PdfSuite = { init };
})();
