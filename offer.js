/* p0p — Commercial Offer Builder (Exact 3-Page Electro Cable Egypt Format CR.F-08-02-02) */
(function () {
  window.P0P = window.P0P || {};
  const UI = () => window.P0P.UI;
  const PL = () => window.P0P.PriceList;
  const EXP = () => window.P0P.Exporters;

  const DRAFT_KEY = 'p0p_offer_draft_v1';
  const DRAFT_KEY_GPI = 'p0p_offer_draft_gpi_v1';
  const HISTORY_KEY = 'p0p_offer_history_v1';
  const COMPANY_KEY = 'p0p_offer_company_v1';

  const DEFAULT_COMPANY = {
    name: 'Electro Cable Egypt',
    subtitle: 'Member of Pioneers Holding',
    tagline: '60 Years Of Perfection',
    address: 'Mostorod Industrial Zone 4.6 Km, 6th October Road (Ismailia Canal Road) Qalubia Governorate, EGYPT',
    fax: '(+2) 02 4220 21 03',
    hotline: '16406',
    email: 'ece@ececables.com',
    website: 'www.ececables.com',
    formCode: 'CR.F-08-02-02',
    letter: 'We would like to thank you for your interest in our product range, We have the pleasure to enclose herewith our commercial offer for your pre-mentioned RFQ. If you have any questions or clarifications do not hesitate to contact me straight away.'
  };

  const DEFAULT_TERMS = [
    { label: '1- Delivery Period', value: 'خلال 2-3 شهور من استلام امر التوريد والدفعه المقدمة' },
    { label: '2- Delivery Place', value: 'التسليم مخازننا' },
    { label: '3- Payment', value: '50% دفعه مقدمة & 50% عند الاستلام' },
    { label: '4- Price', value: 'الأسعار غير شامله ضريبه القيمه المضافه' },
    { label: '5- Warranty', value: 'الضمان 12 شهر من الاستلام' },
    { label: '6- Validity', value: '48 ساعة' },
    { label: '7- Lengths', value: 'الاطوال +او - 5%' },
    { label: '8-Min Order Qty.', value: 'اقل كميه للتصنيع 1000 متر' },
    { label: '9- Packing', value: 'التوريد بكر خشب ولفات' }
  ];

  const DEFAULT_HK_PERCENT = 220;
  const HK_PERCENT_VERSION = 2;
  const HK_AVG_PCT_VERSION = 2;

  // قائمة حياة كريمة (من شيت حياة كريمة.xlsx): السعر النهائي = السعر الأساسي × (1 + النسبة ÷ 100)
  const HK_ITEMS = [
    { id: 'hk_1', size: '3X400', description: 'AL/XLPE/STA/PVC', voltage: '18/30', unit: 'MT', basePrice: 730 },
    { id: 'hk_2', size: '3X300', description: 'AL/XLPE/STA/PVC', voltage: '18/30', unit: 'MT', basePrice: 617 },
    { id: 'hk_3', size: '3X240', description: 'AL/XLPE/STA/PVC', voltage: '18/30', unit: 'MT', basePrice: 556 },
    { id: 'hk_4', size: '3X150', description: 'AL/XLPE/STA/PVC', voltage: '18/30', unit: 'MT', basePrice: 445 },
    { id: 'hk_5', size: '3X70', description: 'AL/XLPE/STA/PVC', voltage: '18/30', unit: 'MT', basePrice: 338 },
    { id: 'hk_6', size: '3X400', description: 'AL/XLPE/STA/PVC', voltage: '12/20', unit: 'MT', basePrice: 632 },
    { id: 'hk_7', size: '3X300', description: 'AL/XLPE/STA/PVC', voltage: '12/20', unit: 'MT', basePrice: 550.5 },
    { id: 'hk_8', size: '3X240', description: 'AL/XLPE/STA/PVC', voltage: '12/20', unit: 'MT', basePrice: 461.9 },
    { id: 'hk_9', size: '3X150', description: 'AL/XLPE/STA/PVC', voltage: '12/20', unit: 'MT', basePrice: 374 },
    { id: 'hk_10', size: '3X70', description: 'AL/XLPE/STA/PVC', voltage: '12/20', unit: 'MT', basePrice: 249 }
  ];

  let catalog = [];
  let company = {};
  let offer = null;
  let activeStep = 1;
  let activeListTab = 'regular';
  let mode = 'ece'; // 'ece' = نموذج ECE | 'gpi' = نموذج GPI (Excel بنموذج Price offer GPI)

  function isHkItem(item) {
    return item.hkBasePrice !== null && item.hkBasePrice !== undefined && item.hkBasePrice !== '';
  }

  function hkPercentValue() {
    const pct = Number(offer?.hkPercent);
    return Number.isFinite(pct) ? pct : DEFAULT_HK_PERCENT;
  }

  function hkListPrice(basePrice) {
    return Number(((Number(basePrice) || 0) * (1 + hkPercentValue() / 100)).toFixed(2));
  }

  function upgradeLegacyHkPercent(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (obj.hkPercentVersion !== HK_PERCENT_VERSION) {
      const legacy = Number(obj.hkPercent);
      if (obj.hkPercent !== undefined && Number.isFinite(legacy)) {
        obj.hkPercent = Number((legacy * 100).toFixed(4));
      }
      obj.hkPercentVersion = HK_PERCENT_VERSION;
    }
    return obj;
  }

  // النسبة على متوسط السعر (so): النسبة = (السعر - المتوسط) ÷ المتوسط × 100، والسعر = المتوسط × (1 + النسبة ÷ 100)
  function upgradeLegacyHkPricing(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (obj.hkAvgPctVersion !== HK_AVG_PCT_VERSION) {
      const hp = Number(obj.hkPercent);
      const factor = 1 + (Number.isFinite(hp) ? hp : DEFAULT_HK_PERCENT) / 100;
      const markup = obj.discountMode === 'markup';
      (Array.isArray(obj.items) ? obj.items : []).forEach((it) => {
        if (!it || !isHkItem(it)) return;
        const avg = Number(it.hkBasePrice) || 0;
        if (!(avg > 0)) return;
        let unit;
        const manual = it.manualUnitPrice;
        if (manual !== null && manual !== undefined && manual !== '' && Number.isFinite(Number(manual))) {
          unit = Number(manual);
        } else {
          const d = Number(it.discount) || 0;
          const list = avg * factor;
          unit = markup ? list * (1 + d / 100) : list * (1 - d / 100);
        }
        it.discount = Number((((unit - avg) / avg) * 100).toFixed(6));
        it.listPrice = Number((avg * factor).toFixed(2));
        it.manualUnitPrice = '';
      });
      obj.hkAvgPctVersion = HK_AVG_PCT_VERSION;
    }
    return obj;
  }

  function $(id) { return document.getElementById(id); }

  function formatMoney(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function offerFileBaseName() {
    const custom = String(offer?.fileName || '').trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .replace(/\.(pdf|xlsx?)$/i, '')
      .trim()
      .slice(0, 120);
    if (custom) return custom;
    return UI().sanitizeFilename(`Offer-${offer?.to || 'Client'}-${offer?.ref || offer?.date || ''}`, 'p0p-offer');
  }

  function formatDateDDMMYYYY(iso) {
    if (!iso) return '';
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return iso;
  }

  function loadCompany() {
    try {
      const raw = localStorage.getItem(COMPANY_KEY);
      if (raw) return { ...DEFAULT_COMPANY, ...JSON.parse(raw) };
    } catch {}
    return { ...DEFAULT_COMPANY };
  }

  function saveCompany() {
    localStorage.setItem(COMPANY_KEY, JSON.stringify(company));
  }

  function defaultOffer() {
    return {
      to: '',
      attention: '',
      date: UI().todayISO(),
      subject: '',
      ref: '',
      letter: company.letter || DEFAULT_COMPANY.letter,
      salesName: '',
      salesTitle: 'Account Sales Manager',
      managerName: '',
      managerTitle: 'Private Sales Manager',
      commercialName: '',
      commercialTitle: 'Commercial manager',
      globalDiscount: 0,
      discountMode: 'discount', // 'discount' (%) or 'markup' (+%)
      vatEnabled: true,
      vatRate: 14,
      currency: 'L.E',
      hkPercent: DEFAULT_HK_PERCENT,
      hkPercentVersion: HK_PERCENT_VERSION,
      hkAvgPctVersion: HK_AVG_PCT_VERSION,
      fileName: '',
      items: [],
      terms: DEFAULT_TERMS.map((t) => ({ ...t }))
    };
  }

  function draftKey() {
    return mode === 'gpi' ? DRAFT_KEY_GPI : DRAFT_KEY;
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(draftKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          upgradeLegacyHkPercent(parsed);
          upgradeLegacyHkPricing(parsed);
          return {
            ...defaultOffer(),
            ...parsed,
            items: Array.isArray(parsed.items) ? parsed.items : [],
            terms: Array.isArray(parsed.terms) && parsed.terms.length ? parsed.terms : DEFAULT_TERMS.map((t) => ({ ...t }))
          };
        }
      }
    } catch {}
    return defaultOffer();
  }

  function saveDraft() {
    try { localStorage.setItem(draftKey(), JSON.stringify(offer)); } catch {}
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  }

  function saveOfferToHistory(silent = false) {
    const list = loadHistory();
    const entry = {
      id: 'off_' + Date.now().toString(36),
      savedAt: new Date().toISOString(),
      mode,
      title: `${offer.to || 'عميل'} — ${offer.ref || offer.date}`,
      data: JSON.parse(JSON.stringify(offer))
    };
    list.unshift(entry);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 25)));
    if (!silent) UI().toast('تم حفظ العرض في سجل العروض!');
  }

  function applyPct(base, pct) {
    const p = Number(pct) || 0;
    if (offer.discountMode === 'markup') return Number((base * (1 + p / 100)).toFixed(2));
    return Number((base * (1 - p / 100)).toFixed(2));
  }

  function calcUnitPrice(item) {
    if (item.manualUnitPrice !== null && item.manualUnitPrice !== undefined && item.manualUnitPrice !== '') {
      const mp = Number(item.manualUnitPrice);
      if (Number.isFinite(mp)) return mp;
    }
    if (isHkItem(item)) {
      return Number(((Number(item.hkBasePrice) || 0) * (1 + (Number(item.discount) || 0) / 100)).toFixed(2));
    }
    return applyPct(Number(item.listPrice) || 0, item.discount ?? offer.globalDiscount);
  }

  function calcTotals() {
    const subtotal = offer.items.reduce((sum, it) => {
      const up = calcUnitPrice(it);
      const q = Number(it.qty) || 0;
      return sum + up * q;
    }, 0);
    const vat = offer.vatEnabled ? subtotal * ((Number(offer.vatRate) || 14) / 100) : 0;
    return { subtotal, vat, total: subtotal + vat };
  }

  /* ---------------- Exact Official Uploaded Banner (Same in PDF & Excel) ---------------- */
  function getBannerDataURL() {
    if (company.bannerDataUrl) return company.bannerDataUrl;
    if (window.P0P && window.P0P.OFFER_BANNER) return window.P0P.OFFER_BANNER;
    return renderBannerPNGDataURLFallback();
  }

  function buildHeaderHTML(variant = 'default') {
    const esc = UI().escapeHtml;
    const cls = variant === 'compact' ? 'ece-banner-img-wrap compact' : variant === 'no-bottom' ? 'ece-banner-img-wrap no-bottom' : 'ece-banner-img-wrap';
    const src = getBannerDataURL();
    return `
      <div class="${cls}">
        <img class="ece-banner-img" src="${src}" alt="${esc(company.name || 'Electro Cable Egypt')}">
      </div>
    `;
  }

  function renderBannerPNGDataURLFallback() {
    const W = 1200, H = 200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Flat teal banner (#1a9ba8)
    ctx.fillStyle = '#1a9ba8';
    ctx.fillRect(0, 0, W, H);

    // Circular EEC emblem on left
    const cx = 86, cy = 100;
    ctx.beginPath(); ctx.arc(cx, cy, 68, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; ctx.stroke();

    ctx.beginPath(); ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.fillStyle = '#5b6670'; ctx.fill();

    const drawPod = (x, y, rx, ry, color, letter) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 26px Arial';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(letter, x, y + 1);
      ctx.restore();
    };
    drawPod(cx - 26, cy - 15, 20, 23, '#d92b3a', 'E');
    drawPod(cx + 26, cy - 15, 20, 23, '#0c89c9', 'E');
    drawPod(cx, cy + 23, 21, 23, '#3b424a', 'C');

    // Company name & subtitle
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 31px Arial';
    ctx.fillText(company.name || 'Electro Cable Egypt', 180, 96);
    ctx.font = '18px Arial';
    ctx.fillText(company.subtitle || 'Member of Pioneers Holding', 180, 126);

    // Right white rectangle: 60 Years Of Perfection
    const rx = 830, ry = 22, rw = 335, rh = 48;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.fillStyle = '#1a9ba8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px Arial';
    ctx.fillText(company.tagline || '60 Years Of Perfection', rx + rw / 2, ry + rh / 2 + 1);

    // Address & Contact details below box
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '14px Arial';
    const addr = company.address || '';
    const midIdx = addr.indexOf('(');
    if (midIdx > 0) {
      ctx.fillText(addr.slice(0, midIdx).trim(), rx, 98);
      ctx.fillText(addr.slice(midIdx).trim(), rx, 118);
    } else {
      ctx.fillText(addr.slice(0, 56), rx, 102);
    }
    ctx.font = '14px Arial';
    ctx.fillText('F: ' + (company.fax || ''), rx, 152);
    ctx.font = 'bold 14px Arial';
    ctx.fillText('Hot line: ' + (company.hotline || ''), rx, 173);
    ctx.font = '14px Arial';
    ctx.fillText('E: ' + (company.email || ''), rx + 185, 152);
    ctx.fillText(company.website || '', rx + 185, 173);

    return canvas.toDataURL('image/png');
  }

  /* ---------------- Official 3-Page Offer HTML Preview (Exact PDF Match) ---------------- */
  function buildOfferDocumentHTML() {
    const esc = UI().escapeHtml;
    const { subtotal, total } = calcTotals();
    const cur = esc(offer.currency || 'L.E');
    const dateStr = formatDateDDMMYYYY(offer.date);
    const formCode = esc(company.formCode || 'CR.F-08-02-02');

    const sigs = [];
    if (offer.salesName || offer.salesTitle) {
      sigs.push({ title: offer.salesTitle || 'Account Sales Manager', name: offer.salesName || '' });
    }
    if (offer.managerName && offer.managerName.trim()) {
      sigs.push({ title: offer.managerTitle || 'Private Sales Manager', name: offer.managerName.trim() });
    }
    if (offer.commercialName || offer.commercialTitle) {
      sigs.push({ title: offer.commercialTitle || 'Commercial manager', name: offer.commercialName || '' });
    }

    const arSpace = (v) => {
      const s = esc(v);
      return /[\u0600-\u06FF]/.test(s) ? `<span dir="rtl" class="ar-txt">${s.replace(/ +/g, '&nbsp;&nbsp;')}</span>` : s;
    };

    const page1 = `
      <div class="ece-page">
        ${buildHeaderHTML('default')}
        <div class="ece-cover-title">Commercial Offer</div>
        <table class="ece-meta-table">
          <tbody>
            <tr><td class="ece-lbl">TO:</td><td class="ece-val">${arSpace(offer.to)}</td></tr>
            <tr><td class="ece-lbl">Attention:</td><td class="ece-val">${arSpace(offer.attention)}</td></tr>
            <tr><td class="ece-lbl">Date</td><td class="ece-val">${esc(dateStr)}</td></tr>
            <tr><td class="ece-lbl">Subject</td><td class="ece-val">${arSpace(offer.subject)}</td></tr>
            <tr><td class="ece-lbl">Ref:</td><td class="ece-val">${esc(offer.ref)}</td></tr>
          </tbody>
        </table>
        <div class="ece-letter">
          <div class="ece-salutation">Dear Sir,</div>
          <p>${esc(offer.letter || DEFAULT_COMPANY.letter)}</p>
        </div>
        <div class="ece-sigs" style="grid-template-columns:repeat(${Math.max(1, sigs.length)},1fr);">
          ${sigs.map((s) => `
            <div class="ece-sig">
              <div class="ece-sig-title">${esc(s.title)}</div>
              <div class="ece-sig-name">${arSpace(s.name)}</div>
            </div>
          `).join('')}
        </div>
        <div class="ece-page1-bottom">
          <div class="ece-p1-num">Page 1 of 3</div>
          <div><span class="ece-code-box">${formCode}</span></div>
        </div>
      </div>
    `;

    // Render exactly the items added — no padding/empty rows
    let priceRowsHtml = '';
    offer.items.forEach((it, i) => {
      const up = calcUnitPrice(it);
      const qty = Number(it.qty) || 0;
      const lineTotal = up * qty;
      priceRowsHtml += `
          <tr>
            <td>${i + 1}</td>
            <td class="ece-size-cell">${esc(it.size)}</td>
            <td>${esc(it.description)}</td>
            <td>${esc(it.voltage)}</td>
            <td>${esc(it.unit || 'Mt')}</td>
            <td>${qty.toLocaleString('en-US')}</td>
            <td>${formatMoney(up)}</td>
            <td>${formatMoney(lineTotal)}</td>
          </tr>
        `;
    });

    const page2 = `
      <div class="ece-page ece-page-2">
        ${buildHeaderHTML('compact')}
        <div class="ece-table-wrap">
          <table class="ece-price-table">
            <thead>
              <tr>
                <th style="width:5%;">No.</th>
                <th style="width:12%;">Size</th>
                <th style="width:24%;">DESCRIPTION</th>
                <th style="width:12%;">VOLTAGE</th>
                <th style="width:7%;">Unit</th>
                <th style="width:11%;">Qty</th>
                <th style="width:13%;">Unit Price / ${cur}</th>
                <th style="width:16%;">Total / ${cur}</th>
              </tr>
            </thead>
            <tbody>
              ${priceRowsHtml}
              <tr class="ece-total-row">
                <td></td>
                <td colspan="6" class="ece-total-lbl">Total excluding VAT</td>
                <td class="ece-total-val">${subtotal > 0 ? formatMoney(subtotal) : '-'}</td>
              </tr>
              ${offer.vatEnabled ? `
                <tr class="ece-total-row">
                  <td></td>
                  <td colspan="6" class="ece-total-lbl">TOTAL including vat</td>
                  <td class="ece-total-val">${total > 0 ? formatMoney(total) : '-'}</td>
                </tr>
              ` : ''}
              <tr class="ece-p2-code-row">
                <td></td>
                <td>${formCode}</td>
                <td></td><td></td><td></td><td></td><td></td>
                <td style="font-size:8.5pt;font-weight:400;">Page 2 of 3</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    const page3 = `
      <div class="ece-page ece-page-3">
        ${buildHeaderHTML('no-bottom')}
        <div class="ece-terms-title">Terms &amp; Conditions</div>
        <table class="ece-terms-table">
          <tbody>
            ${offer.terms.map((t) => {
              const isPay = /payment/i.test(t.label || '');
              return `
                <tr class="${isPay ? 'ece-t-tall' : ''}">
                  <td class="ece-t-lbl">${esc(t.label)}</td>
                  <td class="ece-t-val">${esc(t.value).replace(/ +/g, '&nbsp;&nbsp;')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <div class="ece-page3-bottom">
          <div class="ece-p3-num">Page 3 of 3</div>
          <div><span class="ece-p3-code-box">${formCode}</span></div>
        </div>
      </div>
    `;

    return `<div class="ece-doc">${page1}${page2}${page3}</div>`;
  }

  /* ---------------- GPI 3-Page Offer HTML Preview (matches "Price offer GPI.xlsx") ---------------- */
  function buildGpiDocumentHTML() {
    const esc = UI().escapeHtml;
    const logoUrl = (window.P0P && window.P0P.GPI_LOGO_DATAURL) || '';
    const logo = (cls) => (logoUrl ? `<img class="gpi-logo ${cls}" src="${logoUrl}" alt="GPI">` : '');
    const { subtotal, total } = calcTotals();
    const money = (v) => {
      const num = Number(v) || 0;
      return Math.abs(num) < 0.005 ? '-' : formatMoney(num);
    };
    const qtyFmt = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const footer = (center, right) => `
      <div class="gpi-footer">
        <span class="gpi-f-l">SAF-08-02-02</span>
        <span class="gpi-f-c">${esc(center)}</span>
        <span class="gpi-f-r">${esc(right)}</span>
      </div>
    `;
    const txtOr = (v, d) => String(v ?? '').trim() || d;

    const arSpace = (v) => {
      const s = esc(v);
      return /[\u0600-\u06FF]/.test(s) ? `<span dir="rtl" class="ar-txt">${s.replace(/ +/g, '&nbsp;&nbsp;')}</span>` : s;
    };

    /* Page 1 — Information */
    const infoRow = (label, val) => `
            <tr><td class="gpi-i-lbl">${esc(label)}</td><td class="gpi-i-val" colspan="8">${arSpace(val || '')}</td></tr>`;
    const gpiCols = `
            <colgroup>
              <col style="width:11.96%"><col style="width:21.2%"><col style="width:8.32%"><col style="width:8.32%"><col style="width:8.32%"><col style="width:9.23%"><col style="width:9.23%"><col style="width:15.09%"><col style="width:8.33%">
            </colgroup>`;
    const page1 = `
      <div class="ece-page gpi-page gpi-page-1">
        <div class="gpi-head gpi-head-1">${logo('gpi-logo-1')}</div>
        <div class="gpi-p1-gap"></div>
        <table class="gpi-info-table">${gpiCols}
          <tbody>
            ${infoRow('TO:', offer.to)}
            ${infoRow('Attention:', offer.attention)}
            ${infoRow('Date:', formatDateDDMMYYYY(offer.date))}
            ${infoRow('Subject:', offer.subject)}
            ${infoRow('Ref:', offer.ref)}
          </tbody>
        </table>
        <div class="gpi-box">
          <div class="gpi-box-gap-1"></div>
          <div class="gpi-greet">Dear Sir,</div>
          <div class="gpi-box-gap-2"></div>
          <div class="gpi-letter">${esc(offer.letter || company.letter || DEFAULT_COMPANY.letter)}</div>
          <div class="gpi-box-fill"></div>
          <table class="gpi-sig-table">
            <colgroup>
              <col style="width:36%"><col style="width:34%"><col style="width:30%">
            </colgroup>
            <tbody>
              <tr>
                <td class="gpi-sig-t">${esc(txtOr(offer.salesTitle, 'Account Sales Manager'))}</td>
                <td class="gpi-sig-t">${esc(txtOr(offer.managerTitle, 'Private Sales Manager'))}</td>
                <td class="gpi-sig-t">${esc(txtOr(offer.commercialTitle, 'Commercial manager'))}</td>
              </tr>
              <tr>
                <td class="gpi-sig-n">${arSpace(String(offer.salesName || '').trim())}</td>
                <td class="gpi-sig-n">${arSpace(txtOr(offer.managerName, 'Mostafa Al anany'))}</td>
                <td class="gpi-sig-n">${arSpace(txtOr(offer.commercialName, 'Haitham Aly'))}</td>
              </tr>
            </tbody>
          </table>
          <div class="gpi-box-gap-3"></div>
        </div>
        ${footer('Rev.2', 'Issue Date:01/08/2024')}
      </div>
    `;

    /* Page 2 — Price */
    const items = Array.isArray(offer.items) ? offer.items : [];
    const rowCount = items.length;
    let priceRows = '';
    for (let i = 0; i < rowCount; i++) {
      const it = items[i];
      if (it) {
        const up = Number(calcUnitPrice(it)) || 0;
        const q = Number(it.qty) || 0;
        priceRows += `
            <tr>
              <td class="gpi-pc">${i + 1}</td>
              <td class="gpi-pc">${esc(it.size || '')}</td>
              <td class="gpi-pc">${esc(it.description || '')}</td>
              <td class="gpi-pc">${esc(it.voltage || '')}</td>
              <td class="gpi-pc">${esc(it.unit || 'Mt')}</td>
              <td class="gpi-pc">${qtyFmt(q)}</td>
              <td class="gpi-pc">${formatMoney(up)}</td>
              <td class="gpi-pc gpi-pc-total">${formatMoney(up * q)}</td>
            </tr>`;
      } else {
        priceRows += `
            <tr>
              <td class="gpi-pc"></td>
              <td class="gpi-pc"></td>
              <td class="gpi-pc"></td>
              <td class="gpi-pc"></td>
              <td class="gpi-pc"></td>
              <td class="gpi-pc"></td>
              <td class="gpi-pc"></td>
              <td class="gpi-pc gpi-pc-total">0</td>
            </tr>`;
      }
    }
    const vatEnabled = offer.vatEnabled !== false;
    const vatRate = Number.isFinite(Number(offer.vatRate)) ? Number(offer.vatRate) : 14;
    const vatLabel = !vatEnabled
      ? 'TOTAL'
      : (Math.abs(vatRate - 14) < 1e-9 ? 'TOTAL INCLUDING VAT 14%' : `TOTAL INCLUDING VAT ${Number(vatRate.toFixed(2))}%`);
    const page2 = `
      <div class="ece-page gpi-page gpi-page-2">
        <div class="gpi-head gpi-head-2">${logo('gpi-logo-2')}</div>
        <div class="gpi-p2-gap"></div>
        <table class="gpi-price-table">
          <colgroup>
            <col style="width:6.12%"><col style="width:14.13%"><col style="width:17.16%"><col style="width:12.62%"><col style="width:9.04%"><col style="width:9.04%"><col style="width:16.18%"><col style="width:15.71%">
          </colgroup>
          <thead>
            <tr class="gpi-price-head">
              <th>No.</th><th>Size</th><th>DESCRIPTION</th><th>VOLTAGE</th><th>Unite</th><th>Qty</th><th>Unit Price / L.E</th><th>Total / L.E</th>
            </tr>
          </thead>
          <tbody>
            ${priceRows}
            <tr class="gpi-total-row">
              <td colspan="7" class="gpi-total-lbl">Total excluding VAT</td>
              <td class="gpi-total-val">${money(subtotal)}</td>
            </tr>
            <tr class="gpi-total-row">
              <td colspan="7" class="gpi-total-lbl">${esc(vatLabel)}</td>
              <td class="gpi-total-val">${money(vatEnabled ? total : subtotal)}</td>
            </tr>
          </tbody>
        </table>
        <div class="gpi-p2-bottom"><span class="gpi-page-num">Page 2 of 3</span></div>
        <div class="gpi-bottom-rule"></div>
        ${footer('Issue Date:01/08/2024', 'Rev no. 2')}
      </div>
    `;

    /* Page 3 — Terms & Conditions */
    const slots = resolveGpiTermSlots();
    const termRows = slots.map((s) => `
            <tr>
              <td class="gpi-term-lbl">${esc(s.labelOverride || s.label)}</td>
              <td class="gpi-term-val" colspan="7">${esc(s.value === null ? s.defaultValue : s.value).replace(/ +/g, '&nbsp;&nbsp;')}</td>
            </tr>`).join('');
    const page3 = `
      <div class="ece-page gpi-page gpi-page-3">
        <div class="gpi-head gpi-head-3">${logo('gpi-logo-3')}</div>
        <div class="gpi-p3-gap"></div>
        <table class="gpi-terms-table">
          <colgroup>
            <col style="width:23.34%"><col style="width:17.08%"><col style="width:8.34%"><col style="width:8.34%"><col style="width:8.34%"><col style="width:8.86%"><col style="width:9.26%"><col style="width:16.44%">
          </colgroup>
          <tbody>
            <tr><td class="gpi-terms-title" colspan="8">Terms &amp; Conditions</td></tr>
            <tr class="gpi-terms-spacer"><td colspan="8"></td></tr>
            ${termRows}
            <tr>
              <td class="gpi-tl gpi-tl-l"></td>
              <td class="gpi-tl" colspan="6"></td>
              <td class="gpi-tl gpi-tl-r">Page 3 of 3</td>
            </tr>
          </tbody>
        </table>
        ${footer('Issue Date:01/08/2024', 'Rev no. 2')}
      </div>
    `;

    return `<div class="ece-doc gpi-doc">${page1}${page2}${page3}</div>`;
  }

  /* ---------------- UI Sync & Rendering ---------------- */
  function setStep(step) {
    activeStep = step;
    document.querySelectorAll('[data-offer-step]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.offerStep) === step);
    });
    for (let i = 1; i <= 4; i++) {
      $(`offerStepPane${i}`)?.classList.toggle('hidden', i !== step);
    }
  }

  function syncFormInputs() {
    const map = {
      offTo: 'to', offAttention: 'attention', offDate: 'date', offSubject: 'subject', offRef: 'ref',
      offLetter: 'letter', offSalesName: 'salesName', offSalesTitle: 'salesTitle',
      offManagerName: 'managerName', offManagerTitle: 'managerTitle',
      offCommercialName: 'commercialName', offCommercialTitle: 'commercialTitle',
      offGlobalDiscount: 'globalDiscount', offDiscountMode: 'discountMode',
      offVatRate: 'vatRate', offCurrency: 'currency', offHkPercent: 'hkPercent', offFileName: 'fileName'
    };
    Object.entries(map).forEach(([id, key]) => {
      const el = $(id);
      if (!el) return;
      el.value = key === 'date' ? UI().isoToDMY(offer[key] || UI().todayISO()) : (offer[key] ?? '');
    });
    if ($('offDate')) UI().bindDateControl('offDate');
    if ($('offVatEnabled')) $('offVatEnabled').checked = Boolean(offer.vatEnabled);
  }

  function updateHkPercentHint() {
    const hint = $('offHkPercentHint');
    if (!hint) return;
    const pct = hkPercentValue();
    const factor = 1 + pct / 100;
    hint.textContent = `السعر النهائي = الأساسي × (1 + ${Number(pct.toFixed(4))}%) = ×${Number(factor.toFixed(4))}`;
  }

  function renderHkPicker() {
    updateHkPercentHint();
    const listEl = $('offHkPick');
    if (!listEl) return;
    const q = ($('offHkSearch')?.value || '').trim().toLowerCase().replace(/\s+/g, '');
    const matches = HK_ITEMS.filter((m) => {
      if (!q) return true;
      return [m.size, m.voltage, m.description].some((v) => String(v).toLowerCase().includes(q));
    });
    if (!matches.length) {
      listEl.innerHTML = `<div style="padding:10px;text-align:center;font-size:0.82rem;color:var(--text-soft);">لا توجد مقاسات مطابقة في قائمة حياة كريمة.</div>`;
      return;
    }
    listEl.innerHTML = matches.map((m) => `
      <button type="button" class="cat-pick-item" data-pick-hk="${UI().escapeHtml(m.id)}">
        <div style="text-align:right;">
          <strong>${UI().escapeHtml(m.size)}</strong>
          <span class="cat-pick-desc">${UI().escapeHtml(m.description)} • ${UI().escapeHtml(m.voltage)} • أساسي ${formatMoney(m.basePrice)}</span>
        </div>
        <span class="cat-pick-price">${formatMoney(hkListPrice(m.basePrice))} ${UI().escapeHtml(m.unit)}</span>
      </button>
    `).join('');
  }

  function renderCatalogDropdown() {
    const catSel = $('offCatSelect');
    if (catSel && !catSel.options.length) {
      catSel.innerHTML = PL().CATEGORIES.map((c) => `<option value="${c.id}">${UI().escapeHtml(c.label)}</option>`).join('');
    }
    const cat = catSel?.value || 'all';
    const q = $('offSizeSearch')?.value || '';
    const matches = PL().searchCatalog(catalog, q, cat).slice(0, 80);
    const listEl = $('offCatalogPick');
    if (!listEl) return;
    if (!matches.length) {
      listEl.innerHTML = `<div style="padding:10px;text-align:center;font-size:0.82rem;color:var(--text-soft);">لا توجد مقاسات مطابقة — يمكنك الإضافة يدوياً بالزر أدناه.</div>`;
      return;
    }
    listEl.innerHTML = matches.map((m) => `
      <button type="button" class="cat-pick-item" data-pick-id="${UI().escapeHtml(m.id)}">
        <div style="text-align:right;">
          <strong>${UI().escapeHtml(m.size)}</strong>
          <span class="cat-pick-desc">${UI().escapeHtml(m.description)} • ${UI().escapeHtml(m.voltage)}${m.notes ? ` • ${UI().escapeHtml(m.notes)}` : ''}</span>
        </div>
        <span class="cat-pick-price">${m.price !== null ? formatMoney(m.price) + ' ' + UI().escapeHtml(m.unit) : 'سعر يدوي'}</span>
      </button>
    `).join('');
  }

  function renderItemsTable() {
    const tbody = $('offItemsBody');
    if (!tbody) return;
    if (!offer.items.length) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:18px;color:var(--text-soft);">لم تُضف أي بنود بعد. اختر من لستة الأسعار أو استخدم الإدخال السريع أو "+ بند يدوي".</td></tr>`;
    } else {
      tbody.innerHTML = offer.items.map((it, idx) => {
        const up = calcUnitPrice(it);
        const total = up * (Number(it.qty) || 0);
        const hk = isHkItem(it);
        const discVal = it.discount ?? (hk ? hkPercentValue() : offer.globalDiscount) ?? 0;
        const discDisplay = discVal !== '' && discVal !== null && Number.isFinite(Number(discVal)) ? Number(Number(discVal).toFixed(4)) : discVal;
        const listVal = hk ? (Number(it.hkBasePrice) || 0) : (it.listPrice ?? '');
        const listInputStyle = hk
          ? 'min-width:84px;direction:ltr;text-align:center;background:var(--surface-2);color:var(--text-muted);cursor:not-allowed;'
          : 'min-width:84px;direction:ltr;text-align:center;';
        return `
          <tr data-item-idx="${idx}"${hk ? ' class="hk-item-row" title="حياة كريمة — النسبة محسوبة على المتوسط (so): السعر = المتوسط × (1 + النسبة ÷ 100)"' : ''}>
            <td class="row-idx">${idx + 1}</td>
            <td><input type="text" data-k="size" value="${UI().escapeHtml(it.size)}" style="min-width:84px;direction:ltr;text-align:center;font-weight:700;"></td>
            <td><input type="text" data-k="description" value="${UI().escapeHtml(it.description)}" style="min-width:130px;direction:ltr;text-align:center;"></td>
            <td><input type="text" data-k="voltage" value="${UI().escapeHtml(it.voltage)}" style="min-width:74px;direction:ltr;text-align:center;"></td>
            <td><input type="text" data-k="unit" value="${UI().escapeHtml(it.unit || 'Mt')}" style="min-width:64px;direction:ltr;text-align:center;"></td>
            <td><input type="number" step="any" data-k="qty" value="${UI().escapeHtml(it.qty)}" style="min-width:82px;direction:ltr;text-align:center;font-weight:700;"></td>
            <td><input type="number" step="any" data-k="listPrice" value="${UI().escapeHtml(listVal)}" placeholder="0" style="${listInputStyle}"${hk ? ' readonly tabindex="-1" title="متوسط سعر حياة كريمة (so) — مرجع حساب النسبة"' : ''}></td>
            <td><input type="number" step="any" data-k="discount" value="${UI().escapeHtml(discDisplay)}" style="min-width:62px;direction:ltr;text-align:center;"${hk ? ' title="لحياة كريمة: النسبة على المتوسط — بالموجب زيادة وبالسالب خصم"' : ''}></td>
            <td><input type="number" step="any" data-k="manualUnitPrice" value="${UI().escapeHtml(it.manualUnitPrice !== null && it.manualUnitPrice !== undefined && it.manualUnitPrice !== '' ? it.manualUnitPrice : up)}" style="min-width:92px;direction:ltr;text-align:center;font-weight:800;color:var(--primary-text);"${hk ? ' title="اكتب السعر المطلوب وهتتحسب نسبته على المتوسط فورًا"' : ''}></td>
            <td style="text-align:center;font-weight:800;white-space:nowrap;padding:0 8px;direction:ltr;">${formatMoney(total)}</td>
            <td style="text-align:center;">
              <button type="button" class="btn btn-ghost btn-icon-sm" data-del-item="${idx}" style="color:var(--danger);width:28px;height:28px;min-height:28px;" title="حذف">${UI().icons.trash}</button>
            </td>
          </tr>
        `;
      }).join('');
    }
    const { subtotal, vat, total } = calcTotals();
    if ($('offSubTotal')) $('offSubTotal').textContent = formatMoney(subtotal) + ' ' + (offer.currency || 'L.E');
    if ($('offVatTotal')) $('offVatTotal').textContent = formatMoney(vat) + ' ' + (offer.currency || 'L.E');
    if ($('offGrandTotal')) $('offGrandTotal').textContent = formatMoney(total) + ' ' + (offer.currency || 'L.E');
    renderPricePct();
  }

  /* ---------------- Price percentage calculator (increase / discount) ---------------- */
  function itemListPrice(it) {
    return isHkItem(it) ? hkListPrice(it.hkBasePrice) : (Number(it.listPrice) || 0);
  }

  function itemPctRefPrice(it) {
    return isHkItem(it) ? (Number(it.hkBasePrice) || 0) : (Number(it.listPrice) || 0);
  }

  function calcPctFromPrice(listPrice, targetPrice) {
    if (listPrice === '' || listPrice === null || listPrice === undefined) return null;
    if (targetPrice === '' || targetPrice === null || targetPrice === undefined) return null;
    const base = Number(listPrice);
    const target = Number(targetPrice);
    if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(target) || target < 0) return null;
    const diff = Number((target - base).toFixed(2));
    const pct = Number(((diff / base) * 100).toFixed(6));
    return { diff, pct, type: diff > 0 ? 'increase' : diff < 0 ? 'discount' : 'same' };
  }

  function formatPctResult(res) {
    if (!res) return { diff: '—', pct: '—', color: 'var(--text-soft)' };
    if (res.type === 'increase') return { diff: `+${formatMoney(res.diff)}`, pct: `زيادة ${Math.abs(res.pct).toFixed(2)}%`, color: 'var(--excel)' };
    if (res.type === 'discount') return { diff: formatMoney(res.diff), pct: `خصم ${Math.abs(res.pct).toFixed(2)}%`, color: 'var(--danger)' };
    return { diff: formatMoney(0), pct: 'مطابق لسعر اللستة', color: 'var(--text-muted)' };
  }

  let pctQuickPickId = '';

  function quickPickBasePrice() {
    const val = $('offPctQuickSize')?.value || '';
    if (!val) return null;
    if (val.startsWith('hk:')) {
      const item = HK_ITEMS.find((x) => 'hk:' + x.id === val);
      return item ? Number(item.basePrice) : null;
    }
    const item = catalog.find((x) => x.id === val);
    if (!item || item.price === null || item.price === undefined) return null;
    return Number(item.price);
  }

  function buildPctQuickSizeOptions() {
    const sel = $('offPctQuickSize');
    if (!sel) return;
    const current = pctQuickPickId || sel.value || '';
    const used = new Set();
    const groups = [];
    const knownCats = new Set();
    PL().CATEGORIES.filter((c) => c.id !== 'all').forEach((c) => {
      knownCats.add(c.id);
      const items = catalog.filter((it) => it.cat === c.id && it.price !== null && it.price !== undefined);
      if (!items.length) return;
      items.forEach((it) => used.add(it.id));
      groups.push(`<optgroup label="${UI().escapeHtml(c.label)}">${items.map((it) => `<option value="${UI().escapeHtml(it.id)}">${UI().escapeHtml(it.size)} — ${UI().escapeHtml(it.description)} — ${UI().escapeHtml(it.voltage)} — ${formatMoney(it.price)}</option>`).join('')}</optgroup>`);
    });
    const others = catalog.filter((it) => !knownCats.has(it.cat) && !used.has(it.id) && it.price !== null && it.price !== undefined);
    if (others.length) {
      groups.push(`<optgroup label="مقاسات أخرى">${others.map((it) => `<option value="${UI().escapeHtml(it.id)}">${UI().escapeHtml(it.size)} — ${UI().escapeHtml(it.description)} — ${UI().escapeHtml(it.voltage)} — ${formatMoney(it.price)}</option>`).join('')}</optgroup>`);
    }
    if (HK_ITEMS.length) {
      groups.push(`<optgroup label="حياة كريمة">${HK_ITEMS.map((it) => `<option value="hk:${UI().escapeHtml(it.id)}">${UI().escapeHtml(it.size)} — ${UI().escapeHtml(it.voltage)} — ${formatMoney(it.basePrice)}</option>`).join('')}</optgroup>`);
    }
    sel.innerHTML = `<option value="">— اختر المقاس —</option>${groups.join('')}`;
    const hasCurrent = current && [...sel.options].some((o) => o.value === current);
    sel.value = hasCurrent ? current : '';
    pctQuickPickId = sel.value;
  }

  function updatePctQuickCalc() {
    const base = quickPickBasePrice();
    const target = $('offPctTargetPrice')?.value;
    const baseHint = $('offPctQuickBase');
    const pickVal = $('offPctQuickSize')?.value || '';
    if (baseHint) {
      if (base !== null) {
        baseHint.textContent = pickVal.startsWith('hk:')
          ? `متوسط السعر (so) للمقاس المختار: ${formatMoney(base)} ${offer?.currency || 'L.E'}`
          : `سعر اللستة للمقاس المختار: ${formatMoney(base)} ${offer?.currency || 'L.E'}`;
      } else {
        baseHint.textContent = 'كل مقاسات لستة الأسعار الرسمية وحياة كريمة';
      }
    }
    const res = calcPctFromPrice(base === null ? '' : base, target);
    const out = formatPctResult(res);
    const diffEl = $('offPctQuickDiff');
    const pctEl = $('offPctQuickPct');
    if (diffEl) { diffEl.textContent = out.diff; diffEl.style.color = out.color; }
    if (pctEl) { pctEl.textContent = out.pct; pctEl.style.color = out.color; }
  }

  function renderPricePct() {
    buildPctQuickSizeOptions();
    updatePctQuickCalc();
    const tbody = $('offPctBody');
    if (!tbody) return;
    if (!offer.items.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:18px;color:var(--text-soft);">أضف بنوداً للعرض أولاً من تبويب «المقاسات والكميات والخصم» ثم ارجع هنا لتحديد نسبة الزيادة أو الخصم لكل بند.</td></tr>`;
      return;
    }
    tbody.innerHTML = offer.items.map((it, idx) => {
      const list = itemPctRefPrice(it);
      const target = it.targetPrice !== undefined && it.targetPrice !== null ? it.targetPrice : '';
      const res = calcPctFromPrice(list, target);
      const out = formatPctResult(res);
      return `
        <tr data-pct-idx="${idx}">
          <td class="row-idx">${idx + 1}</td>
          <td style="direction:ltr;font-weight:700;text-align:center;">${UI().escapeHtml(it.size)}</td>
          <td style="direction:ltr;text-align:center;">${UI().escapeHtml(it.voltage)}</td>
          <td data-pct-list="${idx}" style="direction:ltr;text-align:center;font-weight:700;">${list > 0 ? formatMoney(list) : '—'}</td>
          <td><input type="number" step="any" data-pct-target="${idx}" value="${UI().escapeHtml(target)}" placeholder="${list > 0 ? list : '0'}" style="min-width:105px;direction:ltr;text-align:center;font-weight:700;"></td>
          <td data-pct-diff="${idx}" style="direction:ltr;text-align:center;font-weight:700;color:${out.color};">${out.diff}</td>
          <td data-pct-pct="${idx}" style="text-align:center;font-weight:800;white-space:nowrap;color:${out.color};">${out.pct}</td>
          <td style="text-align:center;"><button type="button" class="btn btn-sm btn-primary" data-pct-apply="${idx}" ${list > 0 && res ? '' : 'disabled'} title="تطبيق السعر والنسبة على البند">تطبيق</button></td>
        </tr>
      `;
    }).join('');
  }

  function applyDerivedPercentToItem(idx) {
    const it = offer.items[idx];
    if (!it) return null;
    const res = calcPctFromPrice(itemPctRefPrice(it), it.targetPrice);
    if (!res) return null;
    if (isHkItem(it)) {
      it.discount = Number(res.pct.toFixed(6));
    } else {
      const eff = itemListPrice(it);
      if (!(eff > 0)) return null;
      const internal = Number((((Number(it.targetPrice) - eff) / eff) * 100).toFixed(6));
      const pct = offer.discountMode === 'markup' ? internal : -internal;
      it.discount = Number(pct.toFixed(6));
    }
    it.manualUnitPrice = '';
    return res;
  }

  function renderTermsEditor() {
    const wrap = $('offTermsList');
    if (!wrap) return;
    wrap.innerHTML = offer.terms.map((t, idx) => `
      <div class="term-edit-row" data-term-idx="${idx}">
        <input type="text" class="input" data-tk="label" value="${UI().escapeHtml(t.label)}" style="width:180px;direction:ltr;text-align:left;font-weight:700;">
        <input type="text" class="input" data-tk="value" value="${UI().escapeHtml(t.value)}" style="flex:1;min-width:200px;">
        <button type="button" class="btn btn-ghost btn-icon-sm" data-del-term="${idx}" style="color:var(--danger);" title="حذف">${UI().icons.trash}</button>
      </div>
    `).join('');
  }

  function renderPreview() {
    const el = $('offerPreview');
    if (el) el.innerHTML = mode === 'gpi' ? buildGpiDocumentHTML() : buildOfferDocumentHTML();
  }

  function renderAll() {
    syncFormInputs();
    renderCatalogDropdown();
    renderHkPicker();
    renderItemsTable();
    renderTermsEditor();
    renderPreview();
  }

  /* ---------------- ECE / GPI mode switch ---------------- */
  function updateModeUI() {
    const isGpi = mode === 'gpi';
    const title = $('offerViewTitle');
    if (title) title.textContent = `إنشاء عرض سعر ${isGpi ? 'GPI' : 'ECE'} (Commercial Offer)`;
    const desc = $('offerViewDesc');
    if (desc) {
      desc.textContent = isGpi
        ? 'نفس خطوات وأدوات عرض سعر ECE (الطباعة / لستة الأسعار / حياة كريمة / الخصم والضريبة) — مع تصدير Excel وتحميل PDF (3 صفحات) بنموذج GPI الرسمي (Price offer GPI).'
        : 'عرض سعر احترافي من 3 صفحات مطابق لنموذج Electro Cable Egypt مع لستة الأسعار الرسمية وقائمة حياة كريمة ونسبة الخصم والضريبة.';
    }
    const excelBtn = $('btnOffExportExcel');
    if (excelBtn) excelBtn.textContent = isGpi ? 'تصدير Excel (نموذج GPI)' : 'تصدير Excel (3 أوراق)';
  }

  function syncModeNav() {
    const navKey = mode === 'gpi' ? 'offer-gpi' : 'offer';
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === navKey);
    });
  }

  function setMode(nextMode, opts = {}) {
    const m = nextMode === 'gpi' ? 'gpi' : 'ece';
    if (m === mode) {
      updateModeUI();
      renderAll();
      return;
    }
    if (!opts.skipSave) saveDraft();
    mode = m;
    offer = loadDraft();
    updateModeUI();
    syncModeNav();
    renderAll();
    setStep(1);
  }

  /* ---------------- Actions ---------------- */
  function addCatalogItemToOffer(item, qty = null) {
    const q = qty !== null ? qty : (Number($('offQuickQty')?.value) || 1000);
    const hasPrice = item.price !== null && item.price !== undefined;
    offer.items.push({
      size: item.size,
      description: item.description,
      voltage: item.voltage,
      unit: item.unit || 'Mt',
      qty: q,
      listPrice: hasPrice ? Number(item.price) : 0,
      discount: Number(offer.globalDiscount) || 0,
      manualUnitPrice: ''
    });
    saveDraft();
    renderItemsTable();
    renderPreview();
    UI().toast(`تمت إضافة ${item.size} (${item.description})${hasPrice ? '' : ' — أدخل سعر الوحدة يدوياً'}`);
  }

  function addHkItemToOffer(item, qty = null) {
    const q = qty !== null ? qty : (Number($('offHkQty')?.value) || Number($('offQuickQty')?.value) || 1000);
    offer.items.push({
      hkBasePrice: Number(item.basePrice),
      size: item.size,
      description: item.description,
      voltage: item.voltage,
      unit: item.unit || 'MT',
      qty: q,
      listPrice: hkListPrice(item.basePrice),
      discount: hkPercentValue(),
      manualUnitPrice: ''
    });
    saveDraft();
    renderItemsTable();
    renderPreview();
    UI().toast(`تمت إضافة ${item.size} (فولت ${item.voltage}) من حياة كريمة بسعر ${formatMoney(hkListPrice(item.basePrice))}`);
  }

  function setListTab(tab) {
    activeListTab = tab === 'hk' ? 'hk' : 'regular';
    document.querySelectorAll('[data-offer-list]').forEach((b) => {
      b.classList.toggle('active', b.dataset.offerList === activeListTab);
    });
    $('offRegularPicker')?.classList.toggle('hidden', activeListTab !== 'regular');
    $('offHkPicker')?.classList.toggle('hidden', activeListTab !== 'hk');
    $('offHkPercentWrap')?.classList.toggle('hidden', activeListTab !== 'hk');
    if (activeListTab === 'hk') renderHkPicker();
    else renderCatalogDropdown();
  }

  function applyBulkPaste() {
    const raw = $('offBulkPaste')?.value || '';
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) { UI().toast('اكتب مقاساً واحداً على الأقل.', 'warn'); return; }
    let added = 0;
    let manual = 0;
    lines.forEach((line) => {
      const m = PL().matchLineToCatalog(catalog, line);
      if (!m) return;
      if (m.item) {
        const hasP = m.item.price !== null && m.item.price !== undefined;
        offer.items.push({
          size: m.item.size,
          description: m.item.description,
          voltage: m.item.voltage,
          unit: m.item.unit || 'Mt',
          qty: m.qty,
          listPrice: hasP ? Number(m.item.price) : 0,
          discount: Number(offer.globalDiscount) || 0,
          manualUnitPrice: ''
        });
        if (!hasP) manual++;
      } else {
        offer.items.push({
          size: m.size,
          description: 'AL/XLPE/STA/PVC',
          voltage: '0.6/1 K.V',
          unit: 'Mt',
          qty: m.qty,
          listPrice: 0,
          discount: 0,
          manualUnitPrice: ''
        });
        manual++;
      }
      added++;
    });
    saveDraft();
    renderItemsTable();
    renderPreview();
    if ($('offBulkPaste')) $('offBulkPaste').value = '';
    UI().toast(`تمت إضافة ${added} بند${manual ? ` (${manual} يحتاج تحديد السعر يدوياً)` : ''}`);
  }

  function openPriceListManager() {
    let filterCat = 'all';
    let filterQ = '';

    const buildRows = () => {
      const rows = PL().searchCatalog(catalog, filterQ, filterCat).slice(0, 120);
      return rows.map((it) => `
        <tr data-pl-id="${UI().escapeHtml(it.id)}">
          <td style="direction:ltr;font-weight:700;">${UI().escapeHtml(it.size)}</td>
          <td style="direction:ltr;font-size:0.78rem;">${UI().escapeHtml(it.description)}</td>
          <td style="direction:ltr;font-size:0.76rem;">${UI().escapeHtml(it.voltage)}</td>
          <td style="direction:ltr;font-size:0.76rem;">${UI().escapeHtml(it.unit)}</td>
          <td><input type="number" step="any" class="input" style="padding:5px 7px;min-width:95px;direction:ltr;text-align:center;background:var(--surface);color:var(--text);" value="${it.price !== null ? it.price : ''}" data-pl-price="${UI().escapeHtml(it.id)}" placeholder="يدوي"></td>
        </tr>
      `).join('') || '<tr><td colspan="5" style="text-align:center;padding:12px;">لا توجد نتائج</td></tr>';
    };

    UI().openModal({
      title: 'إدارة وتعديل لستة الأسعار الرسمية',
      wide: true,
      body: `
        <div class="toolbar" style="margin-bottom:10px;">
          <input type="search" class="input" id="plMgrSearch" placeholder="ابحث بالمقاس أو النوع..." style="flex:1;">
          <select class="select" id="plMgrCat" style="width:auto;min-width:155px;">
            ${PL().CATEGORIES.map((c) => `<option value="${c.id}">${UI().escapeHtml(c.label)}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;padding:10px;background:var(--surface-2);border:1px solid var(--border);border-radius:10px;">
          <input type="text" class="input" id="plNewSize" placeholder="المقاس (مثال: 3X400)" style="width:120px;direction:ltr;">
          <input type="text" class="input" id="plNewDesc" placeholder="الوصف (مثال: AL/XLPE/STA/PVC)" style="flex:1;min-width:150px;direction:ltr;">
          <input type="text" class="input" id="plNewVolt" placeholder="الجهد (18/30)" style="width:95px;direction:ltr;">
          <input type="text" class="input" id="plNewUnit" value="MT" style="width:72px;direction:ltr;">
          <input type="number" step="any" class="input" id="plNewPrice" placeholder="السعر" style="width:95px;direction:ltr;">
          <button type="button" class="btn btn-sm btn-primary" id="plAddNewBtn">+ إضافة</button>
        </div>
        <div class="table-scroll" style="max-height:360px;">
          <table class="rpt-table" style="font-size:0.8rem;">
            <thead><tr><th>Size</th><th>Description</th><th>Voltage</th><th>Unit</th><th>سعر اللستة (L.E)</th></tr></thead>
            <tbody id="plMgrBody">${buildRows()}</tbody>
          </table>
        </div>
      `,
      footer: `
        <button type="button" class="btn btn-danger btn-sm" id="plResetBtn">استعادة اللستة الأصلية</button>
        <button type="button" class="btn btn-primary" id="plSaveCloseBtn">${UI().icons.save} حفظ وإغلاق</button>
      `,
      onOpen: (m) => {
        const refresh = () => { m.querySelector('#plMgrBody').innerHTML = buildRows(); };
        m.querySelector('#plMgrSearch').oninput = (e) => { filterQ = e.target.value; refresh(); };
        m.querySelector('#plMgrCat').onchange = (e) => { filterCat = e.target.value; refresh(); };
        m.querySelector('#plMgrBody').addEventListener('input', (e) => {
          const inp = e.target.closest('[data-pl-price]');
          if (!inp) return;
          const item = catalog.find((x) => x.id === inp.dataset.plPrice);
          if (item) item.price = inp.value === '' ? null : Number(inp.value);
        });
        m.querySelector('#plAddNewBtn').onclick = () => {
          const size = m.querySelector('#plNewSize').value.trim();
          const description = m.querySelector('#plNewDesc').value.trim() || 'AL/XLPE/STA/PVC';
          const voltage = m.querySelector('#plNewVolt').value.trim() || '0.6/1 K.V';
          const unit = m.querySelector('#plNewUnit').value.trim() || 'Mt';
          const pRaw = m.querySelector('#plNewPrice').value;
          if (!size) { UI().toast('أدخل المقاس أولاً.', 'warn'); return; }
          catalog.unshift({
            id: 'custom_' + Date.now().toString(36),
            cat: voltage.includes('18/30') || voltage.includes('12/20') ? 'mv' : 'lv_cu_thermo',
            size, description, voltage, unit,
            price: pRaw === '' ? null : Number(pRaw),
            notes: 'مضاف يدوياً'
          });
          PL().saveCatalog(catalog);
          m.querySelector('#plNewSize').value = '';
          m.querySelector('#plNewPrice').value = '';
          refresh();
          renderCatalogDropdown();
          UI().toast('تمت إضافة المقاس إلى اللستة!');
        };
        m.querySelector('#plResetBtn').onclick = async () => {
          const ok = await UI().confirmDialog('استعادة قائمة أسعار الكابلات الأصلية؟', 'استعادة', true);
          if (!ok) return;
          catalog = PL().resetCatalog();
          refresh();
          renderCatalogDropdown();
          renderPricePct();
          UI().toast('تمت استعادة اللستة الأصلية');
        };
        m.querySelector('#plSaveCloseBtn').onclick = () => {
          PL().saveCatalog(catalog);
          renderCatalogDropdown();
          renderPricePct();
          UI().closeModal();
          UI().toast('تم حفظ تحديثات لستة الأسعار!');
        };
      }
    });
  }

  function openCompanySettingsModal() {
    UI().openModal({
      title: 'بيانات الشركة وترويسة عرض السعر',
      body: `
        <div class="form-grid">
          <div class="field"><label>اسم الشركة</label><input class="input" id="cmpName" value="${UI().escapeHtml(company.name)}" style="direction:ltr;"></div>
          <div class="field"><label>الوصف الفرعي</label><input class="input" id="cmpSub" value="${UI().escapeHtml(company.subtitle)}" style="direction:ltr;"></div>
          <div class="field"><label>الشعار الجانبي</label><input class="input" id="cmpTag" value="${UI().escapeHtml(company.tagline)}" style="direction:ltr;"></div>
          <div class="field"><label>كود النموذج</label><input class="input" id="cmpCode" value="${UI().escapeHtml(company.formCode)}" style="direction:ltr;"></div>
          <div class="field full"><label>العنوان</label><input class="input" id="cmpAddr" value="${UI().escapeHtml(company.address)}" style="direction:ltr;"></div>
          <div class="field"><label>الفاكس</label><input class="input" id="cmpFax" value="${UI().escapeHtml(company.fax)}" style="direction:ltr;"></div>
          <div class="field"><label>الخط الساخن</label><input class="input" id="cmpHot" value="${UI().escapeHtml(company.hotline)}" style="direction:ltr;"></div>
          <div class="field"><label>البريد الإلكتروني</label><input class="input" id="cmpEmail" value="${UI().escapeHtml(company.email)}" style="direction:ltr;"></div>
          <div class="field"><label>الموقع الإلكتروني</label><input class="input" id="cmpWeb" value="${UI().escapeHtml(company.website)}" style="direction:ltr;"></div>
        </div>
      `,
      footer: `
        <button type="button" class="btn" data-modal-close>إلغاء</button>
        <button type="button" class="btn btn-primary" id="cmpSaveBtn">${UI().icons.save} حفظ البيانات</button>
      `,
      onOpen: (m) => {
        m.querySelector('#cmpSaveBtn').onclick = () => {
          company.name = m.querySelector('#cmpName').value.trim() || DEFAULT_COMPANY.name;
          company.subtitle = m.querySelector('#cmpSub').value.trim();
          company.tagline = m.querySelector('#cmpTag').value.trim();
          company.formCode = m.querySelector('#cmpCode').value.trim() || 'CR.F-08-02-02';
          company.address = m.querySelector('#cmpAddr').value.trim();
          company.fax = m.querySelector('#cmpFax').value.trim();
          company.hotline = m.querySelector('#cmpHot').value.trim();
          company.email = m.querySelector('#cmpEmail').value.trim();
          company.website = m.querySelector('#cmpWeb').value.trim();
          saveCompany();
          renderPreview();
          UI().closeModal();
          UI().toast('تم تحديث بيانات الشركة في عرض السعر!');
        };
      }
    });
  }

  function openOfferHistoryModal() {
    const hist = loadHistory();
    if (!hist.length) { UI().toast('لا توجد عروض محفوظة في السجل بعد.', 'warn'); return; }
    UI().openModal({
      title: 'سجل عروض الأسعار المحفوظة',
      body: `
        <div class="picker-list">
          ${hist.map((h) => `
            <div class="picker-item" style="justify-content:space-between;">
              <div>
                <div class="picker-item-title">${UI().escapeHtml(h.title)} <span class="badge tag" style="margin-inline-start:6px;">${h.mode === 'gpi' ? 'GPI' : 'ECE'}</span></div>
                <div class="picker-item-sub">${UI().formatDateAr(h.savedAt.slice(0, 10))} • ${(h.data?.items || []).length} صنف</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-sm btn-primary" data-load-hist="${h.id}">فتح</button>
                <button type="button" class="btn btn-sm btn-ghost" data-del-hist="${h.id}" style="color:var(--danger);">${UI().icons.trash}</button>
              </div>
            </div>
          `).join('')}
        </div>
      `,
      onOpen: (m) => {
        m.addEventListener('click', (e) => {
          const loadBtn = e.target.closest('[data-load-hist]');
          if (loadBtn) {
            const found = hist.find((x) => x.id === loadBtn.dataset.loadHist);
            if (found) {
              const data = upgradeLegacyHkPricing(upgradeLegacyHkPercent(JSON.parse(JSON.stringify(found.data))));
              const targetMode = found.mode === 'gpi' ? 'gpi' : 'ece';
              if (targetMode !== mode) {
                saveDraft();
                mode = targetMode;
                updateModeUI();
                syncModeNav();
              }
              offer = { ...defaultOffer(), ...data };
              saveDraft();
              renderAll();
              setStep(1);
              UI().closeModal();
              UI().toast(`تم فتح عرض السعر (${targetMode === 'gpi' ? 'GPI' : 'ECE'})`);
            }
          }
          const delBtn = e.target.closest('[data-del-hist]');
          if (delBtn) {
            const next = loadHistory().filter((x) => x.id !== delBtn.dataset.delHist);
            localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
            UI().closeModal();
            if (next.length) openOfferHistoryModal();
          }
        });
      }
    });
  }

  /* ---------------- Styled 3-Sheet Excel Export via ExcelJS (EXACT PDF Match) ---------------- */
  async function buildStyledOfferWorkbook() {
    const ExcelJS = window.ExcelJS;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'p0p';
    wb.created = new Date();

    const bannerDataUrl = getBannerDataURL();
    const bannerId = wb.addImage({ base64: bannerDataUrl, extension: 'png' });

    const thin = { style: 'thin', color: { argb: 'FF000000' } };
    const med = { style: 'medium', color: { argb: 'FF000000' } };
    const allThin = { top: thin, left: thin, bottom: thin, right: thin };
    const fontTNR = (size, bold = false, color = 'FF000000', underline = false) => ({
      name: 'Times New Roman', size: 12, bold: true, color: { argb: color }, underline
    });
    const tealFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4BACC6' } };
    const whiteFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
    const formCode = company.formCode || 'CR.F-08-02-02';

    // === SHEET 1: InFormation (Font: Times New Roman, size starts at 11) ===
    const ws1 = wb.addWorksheet('InFormation', {
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    ws1.views = [{ showGridLines: false }];
    ws1.columns = [
      { width: 10 }, { width: 14 }, { width: 12 }, { width: 12 },
      { width: 12 }, { width: 12 }, { width: 12 }, { width: 14 }, { width: 12 }
    ];
    for (let r = 1; r <= 7; r++) ws1.getRow(r).height = 13;
    ws1.addImage(bannerId, { tl: { col: 0, row: 0 }, br: { col: 9, row: 7 } });

    ws1.mergeCells('A8:I10');
    const cTitle = ws1.getCell('A8');
    cTitle.value = 'Commercial Offer';
    cTitle.font = { ...fontTNR(12, true, 'FF16365C'), size: 36 };
    cTitle.alignment = { horizontal: 'center', vertical: 'middle' };
    ws1.getRow(8).height = 20; ws1.getRow(9).height = 20; ws1.getRow(10).height = 20;
    for (let c = 1; c <= 9; c++) ws1.getCell(10, c).border = { bottom: thin };

    const metaRows = [
      ['TO:', offer.to || ''],
      ['Attention:', offer.attention || ''],
      ['Date', formatDateDDMMYYYY(offer.date)],
      ['Subject', offer.subject || ''],
      ['Ref:', offer.ref || '']
    ];
    metaRows.forEach(([lbl, val], idx) => {
      const r = 11 + idx;
      ws1.getRow(r).height = 21;
      ws1.mergeCells(`B${r}:I${r}`);
      const cl = ws1.getCell(`A${r}`);
      cl.value = lbl;
      cl.font = fontTNR(11, false, 'FF16365C');
      cl.alignment = { horizontal: 'left', vertical: 'middle' };
      cl.border = { top: thin, bottom: thin, left: med, right: thin };

      const cv = ws1.getCell(`B${r}`);
      cv.value = val;
      cv.font = fontTNR(11, false, 'FF16365C');
      cv.alignment = { horizontal: 'left', vertical: 'middle' };
      for (let c = 2; c <= 9; c++) {
        ws1.getCell(r, c).border = { top: thin, bottom: thin, right: c === 9 ? med : undefined };
      }
    });

    ws1.getRow(16).height = 20;
    ws1.getCell('A16').value = 'Dear Sir,';
    ws1.getCell('A16').font = fontTNR(11, false, 'FF16365C');

    ws1.mergeCells('A17:I20');
    const cMsg = ws1.getCell('A17');
    cMsg.value = offer.letter || DEFAULT_COMPANY.letter;
    cMsg.font = fontTNR(11, false, 'FF16365C');
    cMsg.alignment = { horizontal: 'center', vertical: 'top', wrapText: true };
    for (let r = 17; r <= 20; r++) ws1.getRow(r).height = 19;

    // Signatures at bottom (Times New Roman 11)
    ws1.mergeCells('A32:C32'); ws1.mergeCells('A33:C33');
    ws1.mergeCells('D32:F32'); ws1.mergeCells('D33:F33');
    ws1.mergeCells('G32:I32'); ws1.mergeCells('G33:I33');
    ws1.getCell('A32').value = offer.salesTitle || 'Account Sales Manager';
    ws1.getCell('A33').value = offer.salesName || '';
    if (offer.managerName && offer.managerName.trim()) {
      ws1.getCell('D32').value = offer.managerTitle || 'Private Sales Manager';
      ws1.getCell('D33').value = offer.managerName.trim();
    }
    ws1.getCell('G32').value = offer.commercialTitle || 'Commercial manager';
    ws1.getCell('G33').value = offer.commercialName || '';
    ['A32', 'A33', 'D32', 'D33', 'G32', 'G33'].forEach((addr) => {
      const cell = ws1.getCell(addr);
      cell.font = fontTNR(11, false, 'FF16365C');
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    ws1.getCell('I37').value = 'Page 1 of 3';
    ws1.getCell('I37').font = fontTNR(11, false, 'FF000000');
    ws1.getCell('I37').alignment = { horizontal: 'right', vertical: 'middle' };

    ws1.mergeCells('A39:B39');
    ws1.getCell('A39').value = formCode;
    ws1.getCell('A39').font = fontTNR(11, false, 'FF000000');
    ws1.getCell('A39').alignment = { horizontal: 'left', vertical: 'middle' };
    ws1.getCell('A39').border = { top: med, bottom: med, left: med, right: med };
    ws1.getCell('B39').border = { top: med, bottom: med, right: med };

    // Outer thick frame around Sheet 1 (rows 8..40, cols 1..9)
    for (let r = 8; r <= 40; r++) {
      ws1.getCell(r, 1).border = { ...(ws1.getCell(r, 1).border || {}), left: med };
      ws1.getCell(r, 9).border = { ...(ws1.getCell(r, 9).border || {}), right: med };
    }
    for (let c = 1; c <= 9; c++) {
      ws1.getCell(40, c).border = { ...(ws1.getCell(40, c).border || {}), bottom: med };
    }

    // === SHEET 2: Price (Font: Times New Roman, SIZE 30 as requested!) ===
    const ws2 = wb.addWorksheet('Price', {
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    ws2.views = [{ showGridLines: false }];
    ws2.columns = [
      { width: 5 },    // No.
      { width: 13 },   // Size
      { width: 26 },   // DESCRIPTION
      { width: 12 },   // VOLTAGE
      { width: 7 },    // Unit
      { width: 10 },   // Qty
      { width: 14 },   // Unit Price / L.E
      { width: 16 }    // Total / L.E
    ];
    for (let r = 1; r <= 5; r++) ws2.getRow(r).height = 18;
    ws2.addImage(bannerId, { tl: { col: 0, row: 0 }, br: { col: 8, row: 5 } });

    const cur = offer.currency || 'L.E';
    const hdr2 = ['No.', 'Size', 'DESCRIPTION', 'VOLTAGE', 'Unit', 'Qty', `Unit Price / ${cur}`, `Total / ${cur}`];
    ws2.getRow(6).height = 32;
    hdr2.forEach((h, i) => {
      const c = ws2.getCell(6, i + 1);
      c.value = h;
      c.fill = tealFill;
      c.font = fontTNR(30, true, 'FFFFFFFF');
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      c.border = allThin;
    });

    // Render exactly the items added — no padding/empty rows
    offer.items.forEach((it, i) => {
      const r = 7 + i;
      ws2.getRow(r).height = 22;
      const up = calcUnitPrice(it);
      const qty = Number(it.qty) || 0;
      const vals = [i + 1, it.size, it.description, it.voltage, it.unit || 'Mt', qty, up, { formula: `F${r}*G${r}`, result: up * qty }];
      vals.forEach((v, ci) => {
        const cell = ws2.getCell(r, ci + 1);
        cell.value = v;
        cell.font = fontTNR(12, true, 'FF000000');
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.fill = whiteFill;
        cell.border = allThin;
        if (ci === 5) cell.numFmt = '#,##0';
        if (ci === 6) cell.numFmt = '#,##0.00';
        if (ci === 7) cell.numFmt = '#,##0.00';
      });
    });

    const lastDataRow = 6 + offer.items.length;
    const { subtotal, total } = calcTotals();
    const subRow = lastDataRow + 1;
    ws2.getRow(subRow).height = 24;
    ws2.mergeCells(`B${subRow}:G${subRow}`);
    ws2.getCell(`B${subRow}`).value = 'Total excluding VAT';
    ws2.getCell(`B${subRow}`).font = fontTNR(30, true, 'FF000000');
    ws2.getCell(`B${subRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
    ws2.getCell(`H${subRow}`).value = offer.items.length
      ? { formula: `SUM(H7:H${lastDataRow})`, result: Number(subtotal.toFixed(2)) }
      : 0;
    ws2.getCell(`H${subRow}`).font = fontTNR(30, true, 'FF000000');
    ws2.getCell(`H${subRow}`).numFmt = '#,##0.00;(#,##0.00);"-"';
    ws2.getCell(`H${subRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
    for (let c = 1; c <= 8; c++) ws2.getCell(subRow, c).border = allThin;

    let codeRow = subRow + 1;
    if (offer.vatEnabled) {
      const vatRow = subRow + 1;
      const vr = (Number(offer.vatRate) || 14) / 100;
      ws2.getRow(vatRow).height = 24;
      ws2.mergeCells(`B${vatRow}:G${vatRow}`);
      ws2.getCell(`B${vatRow}`).value = 'TOTAL including vat';
      ws2.getCell(`B${vatRow}`).font = fontTNR(30, true, 'FF000000');
      ws2.getCell(`B${vatRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
      ws2.getCell(`H${vatRow}`).value = { formula: `H${subRow}*(1+${vr})`, result: Number(total.toFixed(2)) };
      ws2.getCell(`H${vatRow}`).font = fontTNR(30, true, 'FF000000');
      ws2.getCell(`H${vatRow}`).numFmt = '#,##0.00;(#,##0.00);"-"';
      ws2.getCell(`H${vatRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      for (let c = 1; c <= 8; c++) ws2.getCell(vatRow, c).border = allThin;
      codeRow = vatRow + 1;
    }

    ws2.getRow(codeRow).height = 22;
    ws2.getCell(`B${codeRow}`).value = formCode;
    ws2.getCell(`B${codeRow}`).font = fontTNR(24, true, 'FF000000');
    ws2.getCell(`B${codeRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
    ws2.getCell(`H${codeRow}`).value = 'Page 2 of 3';
    ws2.getCell(`H${codeRow}`).font = fontTNR(22, false, 'FF000000');
    ws2.getCell(`H${codeRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
    for (let c = 1; c <= 8; c++) ws2.getCell(codeRow, c).border = allThin;

    // === SHEET 3: Terms & Conditions ===
    const ws3 = wb.addWorksheet('Terms & Conditions', {
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 }
    });
    ws3.views = [{ showGridLines: false }];
    ws3.columns = [{ width: 26 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }];
    for (let r = 1; r <= 5; r++) ws3.getRow(r).height = 18;
    ws3.addImage(bannerId, { tl: { col: 0, row: 0 }, br: { col: 8, row: 5 } });

    ws3.mergeCells('A6:H6');
    ws3.getRow(6).height = 30;
    ws3.getCell('A6').value = 'Terms & Conditions';
    ws3.getCell('A6').font = { ...fontTNR(12, true, 'FF16365C'), size: 20 };
    ws3.getCell('A6').alignment = { horizontal: 'center', vertical: 'middle' };

    let curR = 8;
    offer.terms.forEach((t) => {
      const isPay = /payment/i.test(t.label || '');
      ws3.getRow(curR).height = isPay ? 34 : 22;
      ws3.mergeCells(`B${curR}:H${curR}`);
      const cl = ws3.getCell(`A${curR}`);
      cl.value = t.label;
      cl.fill = tealFill;
      cl.font = fontTNR(20, true, 'FFFFFFFF');
      cl.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      cl.border = { top: thin, bottom: thin, left: med, right: thin };

      const cv = ws3.getCell(`B${curR}`);
      cv.value = t.value;
      cv.font = fontTNR(20, true, 'FF000000', true);
      cv.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
      for (let c = 2; c <= 8; c++) {
        ws3.getCell(curR, c).border = { top: thin, bottom: thin, right: c === 8 ? med : undefined };
      }
      curR++;
    });

    const p3NumRow = curR + 1;
    ws3.getCell(`H${p3NumRow}`).value = 'Page 3 of 3';
    ws3.getCell(`H${p3NumRow}`).font = fontTNR(10, false, 'FF000000');
    ws3.getCell(`H${p3NumRow}`).alignment = { horizontal: 'right', vertical: 'middle' };

    const p3CodeRow = p3NumRow + 2;
    ws3.mergeCells(`A${p3CodeRow}:B${p3CodeRow}`);
    ws3.getCell(`A${p3CodeRow}`).value = formCode;
    ws3.getCell(`A${p3CodeRow}`).font = fontTNR(13, true, 'FF000000');
    ws3.getCell(`A${p3CodeRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
    ws3.getCell(`A${p3CodeRow}`).border = { top: med, bottom: med, left: med, right: med };
    ws3.getCell(`B${p3CodeRow}`).border = { top: med, bottom: med, right: med };

    for (let r = 8; r <= p3CodeRow + 1; r++) {
      ws3.getCell(r, 1).border = { ...(ws3.getCell(r, 1).border || {}), left: med };
      ws3.getCell(r, 8).border = { ...(ws3.getCell(r, 8).border || {}), right: med };
    }
    for (let c = 1; c <= 8; c++) {
      ws3.getCell(p3CodeRow + 1, c).border = { ...(ws3.getCell(p3CodeRow + 1, c).border || {}), bottom: med };
    }

    const buf = await wb.xlsx.writeBuffer();
    return buf;
  }

  /* ---------------- GPI Excel Export (Official "Price offer GPI.xlsx" Template) ---------------- */
  const GPI_ITEM_FIRST_ROW = 7;
  const GPI_ITEM_TEMPLATE_ROWS = 19; // template item rows 7..25
  const GPI_TERM_SLOTS = [
    { row: 8, label: '1- Delivery Period', defaultValue: 'خلال 2-3 شهور من استلام امر التوريد والدفعة المقدمة' },
    { row: 10, label: '2- Delivery Place', defaultValue: 'التسليم مخازننا' },
    { row: 12, label: '3- Payment', defaultValue: '50% دفعه مقدمة & 50% عند الاستلام' },
    { row: 14, label: '4-Price', defaultValue: 'الاسعار غير شامله ضريبه القيمه المضافه' },
    { row: 30, label: '5- Warranty', defaultValue: 'الضمان 12 شهر من الاستلام' },
    { row: 33, label: '6- Validity', defaultValue: '48 ساعة' },
    { row: 36, label: '8- Lengths', defaultValue: 'الاطوال +او - 5%' },
    { row: 38, label: '9-Min Order Qty.', defaultValue: 'اقل كميه للتصنيع 1000 متر' },
    { row: 40, label: '10- Packing', defaultValue: 'التوريد بكر خشب ولفات' }
  ];

  function resolveGpiTermSlots() {
    const slots = GPI_TERM_SLOTS.map((s) => ({ ...s, value: null, labelOverride: '' }));
    const unmatched = [];
    (Array.isArray(offer.terms) ? offer.terms : []).forEach((t) => {
      const key = normTermKey(t.label);
      const slot = slots.find((s) => s.value === null && normTermKey(s.label) === key);
      if (slot) slot.value = String(t.value ?? '');
      else unmatched.push(t);
    });
    unmatched.forEach((t) => {
      const slot = slots.find((s) => s.value === null);
      if (!slot) return;
      slot.value = String(t.value ?? '');
      slot.labelOverride = String(t.label ?? '');
    });
    return slots;
  }

  function base64ToBytes(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function xmlEscText(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colNum(col) {
    let n = 0;
    for (let i = 0; i < col.length; i++) n = n * 26 + (col.charCodeAt(i) - 64);
    return n;
  }

  function parseCellAddr(addr) {
    const m = /^([A-Z]+)(\d+)$/.exec(addr);
    return { col: m[1], row: Number(m[2]) };
  }

  function buildGpiCellXml(addr, style, spec) {
    const s = style !== null && style !== undefined && style !== '' ? ` s="${style}"` : '';
    if (!spec || spec.type === 'empty') return `<c r="${addr}"${s}/>`;
    if (spec.type === 's') {
      const txt = spec.value === null || spec.value === undefined ? '' : String(spec.value);
      if (txt === '') return `<c r="${addr}"${s}/>`;
      return `<c r="${addr}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEscText(txt)}</t></is></c>`;
    }
    if (spec.type === 'n') {
      const num = Number(spec.value);
      if (!Number.isFinite(num)) return `<c r="${addr}"${s}/>`;
      return `<c r="${addr}"${s}><v>${num}</v></c>`;
    }
    if (spec.type === 'f') {
      const cached = Number(spec.value);
      return `<c r="${addr}"${s}><f>${xmlEscText(spec.formula)}</f><v>${Number.isFinite(cached) ? cached : 0}</v></c>`;
    }
    return `<c r="${addr}"${s}/>`;
  }

  function setGpiCell(xml, addr, spec) {
    const cellRe = new RegExp(`<c r="${addr}"(?:\\s[^>]*?)?(?:\\/>|>[\\s\\S]*?<\\/c>)`);
    const m = cellRe.exec(xml);
    if (m) {
      const tag = m[0];
      const openTag = tag.slice(0, tag.indexOf('>') + 1);
      const sm = /\ss="(\d+)"/.exec(openTag);
      return xml.slice(0, m.index) + buildGpiCellXml(addr, sm ? sm[1] : null, spec) + xml.slice(m.index + tag.length);
    }
    const { col, row } = parseCellAddr(addr);
    const rowRe = new RegExp(`<row r="${row}"(?:\\s[^>]*?)?(?:\\/>|>([\\s\\S]*?)<\\/row>)`);
    const rm = rowRe.exec(xml);
    if (!rm) return xml;
    const selfClose = /\/>$/.test(rm[0]);
    let openTag, inner;
    if (selfClose) {
      openTag = rm[0].slice(0, -2) + '>';
      inner = '';
    } else {
      openTag = rm[0].slice(0, rm[0].indexOf('>') + 1);
      inner = rm[1] || '';
    }
    const cellXml = buildGpiCellXml(addr, spec.style ?? null, spec);
    const targetCol = colNum(col);
    let insertAt = inner.length;
    const re = /<c r="([A-Z]+)\d+"/g;
    let cm;
    while ((cm = re.exec(inner))) {
      if (colNum(cm[1]) > targetCol) { insertAt = cm.index; break; }
    }
    const newRow = openTag + inner.slice(0, insertAt) + cellXml + inner.slice(insertAt) + '</row>';
    return xml.slice(0, rm.index) + newRow + xml.slice(rm.index + rm[0].length);
  }

  function applyGpiCellUpdates(xml, updates) {
    let out = xml;
    Object.entries(updates).forEach(([addr, spec]) => { out = setGpiCell(out, addr, spec); });
    return out;
  }

  function gpiShiftRowXml(rowXml, delta) {
    let out = rowXml.replace(/^<row r="(\d+)"/, (m, r) => `<row r="${Number(r) + delta}"`);
    out = out.replace(/<c r="([A-Z]+)(\d+)"/g, (m, col, r) => `<c r="${col}${Number(r) + delta}"`);
    return out;
  }

  function gpiCloneEmptyRowXml(rowXml, toRow) {
    let out = rowXml.replace(/^<row r="\d+"/, `<row r="${toRow}"`);
    out = out.replace(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (m, col, attrs) => {
      const sm = /\ss="(\d+)"/.exec(attrs);
      return `<c r="${col}${toRow}"${sm ? ` s="${sm[1]}"` : ''}/>`;
    });
    return out;
  }

  function normTermKey(s) {
    return String(s ?? '')
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/^[\s\d]+[-.)–—:]*\s*/, '')
      .replace(/[\s\-_.:]+/g, ' ')
      .trim()
      .toLowerCase();
  }

  async function buildGpiOfferWorkbook() {
    const JSZip = window.JSZip;
    const zip = await JSZip.loadAsync(base64ToBytes(window.P0P.GPI_TEMPLATE_B64));

    /* ---- Sheet 1: Information ---- */
    let s1 = await zip.file('xl/worksheets/sheet1.xml').async('string');
    const sig = {
      salesTitle: String(offer.salesTitle || '').trim(),
      salesName: String(offer.salesName || '').trim(),
      managerTitle: String(offer.managerTitle || '').trim(),
      managerName: String(offer.managerName || '').trim(),
      commercialTitle: String(offer.commercialTitle || '').trim(),
      commercialName: String(offer.commercialName || '').trim()
    };
    const u1 = {
      B11: { type: 's', value: offer.to || '' },
      B12: { type: 's', value: offer.attention || '' },
      B13: { type: 's', value: formatDateDDMMYYYY(offer.date) },
      B14: { type: 's', value: offer.subject || '' },
      B15: { type: 's', value: offer.ref || '' },
      A20: { type: 's', value: offer.letter || company.letter || DEFAULT_COMPANY.letter }
    };
    // Keep the template's printed manager names/titles when the offer field is left empty
    if (sig.salesTitle) u1.A36 = { type: 's', value: sig.salesTitle };
    if (sig.salesName) u1.A37 = { type: 's', value: sig.salesName };
    if (sig.managerTitle) u1.E36 = { type: 's', value: sig.managerTitle };
    if (sig.managerName) u1.E37 = { type: 's', value: sig.managerName };
    if (sig.commercialTitle) u1.H36 = { type: 's', value: sig.commercialTitle };
    if (sig.commercialName) u1.H37 = { type: 's', value: sig.commercialName };
    s1 = applyGpiCellUpdates(s1, u1);
    zip.file('xl/worksheets/sheet1.xml', s1);

    /* ---- Sheet 2: Price ---- */
    let s2 = await zip.file('xl/worksheets/sheet2.xml').async('string');
    const items = Array.isArray(offer.items) ? offer.items : [];
    const effectiveCount = Math.max(1, items.length);
    const extra = effectiveCount - GPI_ITEM_TEMPLATE_ROWS;
    if (extra > 0) {
      const row24 = /<row r="24"[\s\S]*?<\/row>/.exec(s2);
      if (!row24) throw new Error('GPI template row 24 not found');
      let clones = '';
      for (let k = 0; k < extra; k++) clones += gpiCloneEmptyRowXml(row24[0], 25 + k);
      let inserted = false;
      s2 = s2.replace(/<row r="(\d+)"[^>]*(?:\/>|>[\s\S]*?<\/row>)/g, (m) => {
        const r = Number(/^<row r="(\d+)"/.exec(m)[1]);
        if (r < 25) return m;
        const shifted = gpiShiftRowXml(m, extra);
        if (!inserted) { inserted = true; return clones + shifted; }
        return shifted;
      });
      s2 = s2.replace(/<mergeCell ref="A(\d+):G(\d+)"\/>/g, (m, a, b) => {
        const n1 = Number(a), n2 = Number(b);
        if (n1 < 26) return m;
        return `<mergeCell ref="A${n1 + extra}:G${n2 + extra}"/>`;
      });
      s2 = s2.replace(/<dimension ref="A1:Z(\d+)"\/>/, (m, r) => `<dimension ref="A1:Z${Number(r) + extra}"/>`);
    } else if (extra < 0) {
      const keepEnd = GPI_ITEM_FIRST_ROW + effectiveCount - 1;
      s2 = s2.replace(/<row r="(\d+)"[^>]*(?:\/>|>[\s\S]*?<\/row>)/g, (m) => {
        const r = Number(/^<row r="(\d+)"/.exec(m)[1]);
        if (r <= keepEnd) return m;
        if (r <= 25) return '';
        return gpiShiftRowXml(m, extra);
      });
      s2 = s2.replace(/<mergeCell ref="A(\d+):G(\d+)"\/>/g, (m, a, b) => {
        const n1 = Number(a), n2 = Number(b);
        if (n1 < 26) return m;
        return `<mergeCell ref="A${n1 + extra}:G${n2 + extra}"/>`;
      });
      s2 = s2.replace(/<dimension ref="A1:Z(\d+)"\/>/, (m, r) => `<dimension ref="A1:Z${Number(r) + extra}"/>`);
    }
    const lastItemRow = 25 + extra;
    const totalRow = 26 + extra;
    const vatRow = 27 + extra;
    const u2 = {};
    for (let r = GPI_ITEM_FIRST_ROW; r <= lastItemRow; r++) {
      const it = items[r - GPI_ITEM_FIRST_ROW];
      if (it) {
        const up = Number(calcUnitPrice(it)) || 0;
        const qty = Number(it.qty) || 0;
        const refPrice = Number(itemPctRefPrice(it)) || 0;
        const targetRaw = it.targetPrice;
        const hasTarget = targetRaw !== undefined && targetRaw !== null && targetRaw !== '' && Number.isFinite(Number(targetRaw));
        const discRaw = it.discount !== undefined && it.discount !== null && it.discount !== '' ? Number(it.discount) : (isHkItem(it) ? 0 : Number(offer.globalDiscount) || 0);
        u2[`A${r}`] = { type: 'n', value: r - 6 };
        u2[`B${r}`] = { type: 's', value: it.size || '' };
        u2[`C${r}`] = { type: 's', value: it.description || '' };
        u2[`D${r}`] = { type: 's', value: it.voltage || '' };
        u2[`E${r}`] = { type: 's', value: it.unit || 'Mt' };
        u2[`F${r}`] = { type: 'n', value: qty };
        u2[`G${r}`] = { type: 'n', value: up };
        u2[`H${r}`] = { type: 'f', formula: `G${r}*F${r}`, value: Number((up * qty).toFixed(2)) };
        u2[`I${r}`] = refPrice > 0 ? { type: 'n', value: refPrice, style: '169' } : { type: 'empty', style: '169' };
        u2[`J${r}`] = { type: 'n', value: up, style: '169' };
        u2[`K${r}`] = hasTarget ? { type: 'n', value: Number(targetRaw), style: '169' } : { type: 'empty', style: '169' };
        u2[`L${r}`] = Number.isFinite(discRaw) ? { type: 'n', value: Number(discRaw.toFixed(4)), style: '170' } : { type: 'empty', style: '170' };
      } else {
        u2[`A${r}`] = { type: 'empty' };
        u2[`B${r}`] = { type: 'empty' };
        u2[`C${r}`] = { type: 'empty' };
        u2[`D${r}`] = { type: 'empty' };
        u2[`E${r}`] = { type: 'empty' };
        u2[`F${r}`] = { type: 'empty' };
        u2[`G${r}`] = { type: 'empty' };
        u2[`H${r}`] = { type: 'f', formula: `G${r}*F${r}`, value: 0 };
        u2[`I${r}`] = { type: 'empty', style: '169' };
        u2[`J${r}`] = { type: 'empty', style: '169' };
        u2[`K${r}`] = { type: 'empty', style: '169' };
        u2[`L${r}`] = { type: 'empty', style: '170' };
      }
    }
    // Remove stale helper formulas in row 7 (cols V/W/Y/Z) that would only show #DIV/0!
    ['V7', 'W7', 'Y7', 'Z7'].forEach((a) => { u2[a] = { type: 'empty' }; });

    const { subtotal, total } = calcTotals();
    const vatEnabled = offer.vatEnabled !== false;
    const vatRate = Number.isFinite(Number(offer.vatRate)) ? Number(offer.vatRate) : 14;
    const vatFactor = Number((1 + (vatEnabled ? vatRate : 0) / 100).toFixed(6));
    if (!(vatEnabled && Math.abs(vatRate - 14) < 1e-9)) {
      u2[`A${vatRow}`] = { type: 's', value: vatEnabled ? `TOTAL  INCLUDING VAT ${Number(vatRate.toFixed(2))}%` : 'TOTAL' };
    }
    u2[`H${totalRow}`] = { type: 'f', formula: `SUM(H7:H${lastItemRow})`, value: Number(subtotal.toFixed(2)) };
    u2[`H${vatRow}`] = {
      type: 'f',
      formula: vatEnabled ? `H${totalRow}*${vatFactor}` : `H${totalRow}`,
      value: Number((vatEnabled ? total : subtotal).toFixed(2))
    };
    u2[`I${vatRow}`] = {
      type: 'f',
      formula: vatEnabled ? `I${totalRow}*${vatFactor}` : `I${totalRow}`,
      value: 0
    };
    s2 = applyGpiCellUpdates(s2, u2);
    zip.file('xl/worksheets/sheet2.xml', s2);

    /* ---- Sheet 3: Terms & Conditions ---- */
    let s3 = await zip.file('xl/worksheets/sheet3.xml').async('string');
    const slots = resolveGpiTermSlots();
    const u3 = {};
    slots.forEach((slot) => {
      if (slot.value === null) return;
      u3[`B${slot.row}`] = { type: 's', value: slot.value };
      if (slot.labelOverride) u3[`A${slot.row}`] = { type: 's', value: slot.labelOverride };
      if (slot.row === 12) u3.B13 = { type: 's', value: slot.value };
    });
    s3 = applyGpiCellUpdates(s3, u3);
    zip.file('xl/worksheets/sheet3.xml', s3);

    /* ---- Workbook: open on Information, recalc formulas, drop stale calcChain ---- */
    let wbXml = await zip.file('xl/workbook.xml').async('string');
    wbXml = wbXml.replace(/(<workbookView\b[^>]*?)\sactiveTab="\d+"/, '$1 activeTab="0"');
    if (extra > 0) {
      wbXml = wbXml.replace(
        /(<definedName name="_xlnm\.Print_Area" localSheetId="1">)Price!\$A\$1:\$H\$\d+(<\/definedName>)/,
        (m, open, close) => `${open}Price!$A$1:$H$${40 + extra}${close}`
      );
    }
    wbXml = wbXml.replace(/<calcPr\b([^>]*?)\/>/, (m, attrs) => `<calcPr${/\bfullCalcOnLoad=/.test(attrs) ? attrs : attrs + ' fullCalcOnLoad="1"'}/>`);
    zip.file('xl/workbook.xml', wbXml);

    if (zip.file('xl/calcChain.xml')) zip.remove('xl/calcChain.xml');
    const relsFile = zip.file('xl/_rels/workbook.xml.rels');
    if (relsFile) {
      let rels = await relsFile.async('string');
      rels = rels.replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/g, '');
      zip.file('xl/_rels/workbook.xml.rels', rels);
    }
    const ctFile = zip.file('[Content_Types].xml');
    if (ctFile) {
      let ct = await ctFile.async('string');
      ct = ct.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, '');
      zip.file('[Content_Types].xml', ct);
    }

    return await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  async function exportOfferGpiExcel(filename) {
    if (!window.JSZip) {
      UI().toast('جاري تحميل مكتبة JSZip الخاصة بنموذج GPI...');
      try { if (window.P0P.Parsers?.reloadMissingLibs) await window.P0P.Parsers.reloadMissingLibs(); } catch {}
    }
    if (!window.JSZip) {
      UI().toast('تعذّر تحميل مكتبة JSZip — اتصل بالإنترنت مرة واحدة ثم أعد المحاولة.', 'error', 5000);
      return null;
    }
    if (!window.P0P.GPI_TEMPLATE_B64) {
      UI().toast('قالب Excel الخاص بنموذج GPI غير متوفر.', 'error', 5000);
      return null;
    }
    try {
      UI().toast('جاري تجهيز ملف Excel بنموذج GPI...');
      const buf = await buildGpiOfferWorkbook();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      EXP().downloadBlob(blob, `${filename}.xlsx`);
      UI().toast(`تم تحميل ${filename}.xlsx بنموذج GPI!`);
      return { blob, buffer: buf, ext: 'xlsx', filename: `${filename}.xlsx`, mime: blob.type };
    } catch (err) {
      UI().toast('تعذّر تجهيز ملف GPI: ' + (err && err.message ? err.message : err), 'error', 5000);
      return null;
    }
  }

  async function exportOfferExcel() {
    const filename = offerFileBaseName();
    if (mode === 'gpi') return exportOfferGpiExcel(filename);
    if (window.ExcelJS) {
      try {
        UI().toast('جاري تجهيز ملف Excel بنفس تصميم الـ PDF...');
        const buf = await buildStyledOfferWorkbook();
        const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        EXP().downloadBlob(blob, `${filename}.xlsx`);
        UI().toast(`تم تحميل ${filename}.xlsx بنفس تصميم الـ PDF والخطوط!`);
        return { blob, buffer: buf, ext: 'xlsx', filename: `${filename}.xlsx`, mime: blob.type };
      } catch (err) {
        UI().toast('تعذّر التصدير المنسّق، جاري التصدير العادي: ' + err.message, 'warn');
      }
    }
    // Fallback to SheetJS if ExcelJS isn't loaded yet
    const { subtotal, vat, total } = calcTotals();
    const sheets = [
      {
        name: 'InFormation',
        title: `${company.name} — Commercial Offer`,
        headers: ['Field', 'Value'],
        rows: [
          ['TO:', offer.to],
          ['Attention:', offer.attention],
          ['Date', formatDateDDMMYYYY(offer.date)],
          ['Subject', offer.subject],
          ['Ref:', offer.ref],
          ['Message', offer.letter],
          [offer.salesTitle || 'Account Sales Manager', offer.salesName],
          [offer.managerTitle || 'Private Sales Manager', offer.managerName],
          [offer.commercialTitle || 'Commercial manager', offer.commercialName],
          ['Form Code', company.formCode]
        ]
      },
      {
        name: 'Price',
        title: `Price Offer — ${offer.to || ''} (${offer.ref || ''})`,
        headers: ['No.', 'Size', 'DESCRIPTION', 'VOLTAGE', 'Unit', 'Qty', `Unit Price / ${offer.currency}`, `Total / ${offer.currency}`],
        rows: [
          ...offer.items.map((it, i) => {
            const up = calcUnitPrice(it);
            const qty = Number(it.qty) || 0;
            return [i + 1, it.size, it.description, it.voltage, it.unit || 'Mt', qty, up, Number((up * qty).toFixed(2))];
          }),
          ['', '', '', '', '', '', 'Total excluding VAT', Number(subtotal.toFixed(2))],
          ...(offer.vatEnabled ? [
            ['', '', '', '', '', '', `VAT (${offer.vatRate}%)`, Number(vat.toFixed(2))],
            ['', '', '', '', '', '', 'TOTAL including vat', Number(total.toFixed(2))]
          ] : [])
        ]
      },
      {
        name: 'Terms & Conditions',
        title: 'Terms & Conditions',
        headers: ['Term', 'Details'],
        rows: offer.terms.map((t) => [t.label, t.value])
      }
    ];
    const res = EXP().exportExcelFromTables({ filename, sheets, rawFilename: true });
    UI().toast(res.fallback ? 'تم التصدير كملف CSV متوافق مع Excel!' : `تم تحميل ${res.filename} (اتصل بالإنترنت مرة لتحميل ExcelJS وتفعيل التصميم والألوان داخل الإكسيل!)`);
    return res;
  }

  async function downloadOfferPDF() {
    const docEl = $('offerPreview')?.querySelector('.ece-doc');
    if (!docEl) return;
    const fname = offerFileBaseName() + '.pdf';
    if (!window.html2pdf) {
      UI().toast('تم فتح الطباعة / الحفظ كـ PDF بجودة فائقة (3 صفحات)!', 'warn', 4000);
      EXP().printView('view-offer', false);
      return;
    }
    try {
      UI().toast('جاري تجهيز عرض السعر (3 صفحات PDF)...');
      const opt = {
        margin: [8, 8, 8, 8],
        filename: fname,
        image: { type: 'jpeg', quality: 0.97 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      };
      const pdfBlob = await window.html2pdf().set(opt).from(docEl).outputPdf('blob');
      EXP().downloadBlob(pdfBlob, fname);
      UI().toast('تم تحميل ملف PDF (3 صفحات) بنجاح!');
    } catch (err) {
      UI().toast('تعذّر التصدير المباشر: ' + err.message, 'error');
    }
  }

  function printOfferPDF() {
    renderPreview();
    const prevTitle = document.title;
    document.title = offerFileBaseName();
    const restore = () => { document.title = prevTitle; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    setTimeout(restore, 30000);
    EXP().printView('view-offer', false);
  }

  function bindOfferEvents() {
    // Step tabs
    document.querySelectorAll('[data-offer-step]').forEach((b) => {
      b.addEventListener('click', () => setStep(Number(b.dataset.offerStep)));
    });

    // Cover & global inputs
    const fieldMap = {
      offTo: 'to', offAttention: 'attention', offDate: 'date', offSubject: 'subject', offRef: 'ref',
      offLetter: 'letter', offSalesName: 'salesName', offSalesTitle: 'salesTitle',
      offManagerName: 'managerName', offManagerTitle: 'managerTitle',
      offCommercialName: 'commercialName', offCommercialTitle: 'commercialTitle',
      offGlobalDiscount: 'globalDiscount', offDiscountMode: 'discountMode',
      offVatRate: 'vatRate', offCurrency: 'currency'
    };
    Object.entries(fieldMap).forEach(([id, key]) => {
      const applyVal = (rawVal) => {
        if (key === 'date') {
          const iso = UI().dmyToISO(rawVal);
          offer.date = iso || rawVal;
        } else {
          offer[key] = rawVal;
        }
        saveDraft();
        renderItemsTable();
        renderPreview();
      };
      $(id)?.addEventListener('input', (e) => applyVal(e.target.value));
      $(id)?.addEventListener('change', (e) => applyVal(e.target.value));
    });

    $('offVatEnabled')?.addEventListener('change', (e) => {
      offer.vatEnabled = e.target.checked;
      saveDraft();
      renderItemsTable();
      renderPreview();
    });

    $('offFileName')?.addEventListener('input', (e) => {
      offer.fileName = e.target.value;
      saveDraft();
    });

    // Apply global discount to all items
    $('btnOffApplyDiscount')?.addEventListener('click', () => {
      const pct = Number($('offGlobalDiscount').value) || 0;
      offer.globalDiscount = pct;
      offer.items.forEach((it) => {
        it.discount = isHkItem(it) ? (offer.discountMode === 'markup' ? pct : -pct) : pct;
        it.manualUnitPrice = '';
      });
      saveDraft();
      renderItemsTable();
      renderPreview();
      UI().toast(`تم تطبيق ${offer.discountMode === 'markup' ? 'نسبة الزيادة' : 'الخصم'} (${pct}%) على جميع البنود`);
    });

    // Catalog search & pick
    $('offCatSelect')?.addEventListener('change', renderCatalogDropdown);
    $('offSizeSearch')?.addEventListener('input', renderCatalogDropdown);
    $('offCatalogPick')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-id]');
      if (!btn) return;
      const item = catalog.find((x) => x.id === btn.dataset.pickId);
      if (item) addCatalogItemToOffer(item);
    });

    // Switch between regular price list and Hayah Karima list
    document.querySelectorAll('[data-offer-list]').forEach((b) => {
      b.addEventListener('click', () => setListTab(b.dataset.offerList));
    });
    $('offHkSearch')?.addEventListener('input', renderHkPicker);
    $('offHkPick')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-hk]');
      if (!btn) return;
      const item = HK_ITEMS.find((x) => x.id === btn.dataset.pickHk);
      if (item) addHkItemToOffer(item);
    });
    $('offHkPercent')?.addEventListener('input', (e) => {
      const raw = e.target.value;
      const pct = raw === '' ? 0 : Number(raw);
      offer.hkPercent = Number.isFinite(pct) ? pct : DEFAULT_HK_PERCENT;
      offer.items.forEach((it) => {
        if (!isHkItem(it)) return;
        it.discount = Number(offer.hkPercent) || 0;
        it.listPrice = hkListPrice(it.hkBasePrice);
        it.manualUnitPrice = '';
      });
      saveDraft();
      renderHkPicker();
      renderItemsTable();
      renderPreview();
    });

    // Step 4: price percentage calculator (increase / discount from list price)
    $('offPctQuickSize')?.addEventListener('change', (e) => {
      pctQuickPickId = e.target.value;
      updatePctQuickCalc();
    });
    $('offPctTargetPrice')?.addEventListener('input', updatePctQuickCalc);
    $('offPctBody')?.addEventListener('input', (e) => {
      const inp = e.target.closest('[data-pct-target]');
      if (!inp) return;
      const idx = Number(inp.dataset.pctTarget);
      const it = offer.items[idx];
      if (!it) return;
      it.targetPrice = inp.value === '' ? '' : Number(inp.value);
      saveDraft();
      const res = calcPctFromPrice(itemPctRefPrice(it), it.targetPrice);
      const out = formatPctResult(res);
      const tr = inp.closest('tr');
      const diffTd = tr?.querySelector('[data-pct-diff]');
      const pctTd = tr?.querySelector('[data-pct-pct]');
      const applyBtn = tr?.querySelector('[data-pct-apply]');
      if (diffTd) { diffTd.textContent = out.diff; diffTd.style.color = out.color; }
      if (pctTd) { pctTd.textContent = out.pct; pctTd.style.color = out.color; }
      if (applyBtn) applyBtn.disabled = !res;
    });
    $('offPctBody')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pct-apply]');
      if (!btn) return;
      const idx = Number(btn.dataset.pctApply);
      const it = offer.items[idx];
      if (!it) return;
      const res = applyDerivedPercentToItem(idx);
      if (!res) { UI().toast('اكتب السعر المطلوب أولاً.', 'warn'); return; }
      saveDraft();
      renderItemsTable();
      renderPreview();
      UI().toast(`تم تطبيق السعر على ${it.size} (${formatPctResult(res).pct})`);
    });
    $('btnOffPctApplyAll')?.addEventListener('click', () => {
      let count = 0;
      offer.items.forEach((it, idx) => { if (applyDerivedPercentToItem(idx)) count++; });
      if (!count) { UI().toast('اكتب السعر المطلوب لبند واحد على الأقل أولاً.', 'warn'); return; }
      saveDraft();
      renderItemsTable();
      renderPreview();
      UI().toast(`تم تطبيق الأسعار والنسب على ${count} بند`);
    });

    // Bulk paste
    $('btnOffBulkAdd')?.addEventListener('click', applyBulkPaste);

    // Add manual empty row
    $('btnOffAddManual')?.addEventListener('click', () => {
      offer.items.push({
        size: '',
        description: 'AL/XLPE/STA/PVC',
        voltage: '0.6/1 K.V',
        unit: 'Mt',
        qty: 1000,
        listPrice: 0,
        discount: Number(offer.globalDiscount) || 0,
        manualUnitPrice: ''
      });
      saveDraft();
      renderItemsTable();
      renderPreview();
    });

    // Clear items
    $('btnOffClearItems')?.addEventListener('click', async () => {
      if (!offer.items.length) return;
      const ok = await UI().confirmDialog('حذف جميع بنود جدول الأسعار الحالي؟', 'مسح', true);
      if (!ok) return;
      offer.items = [];
      saveDraft();
      renderItemsTable();
      renderPreview();
    });

    // Editable items table
    $('offItemsBody')?.addEventListener('input', (e) => {
      const tr = e.target.closest('tr[data-item-idx]');
      if (!tr) return;
      const idx = Number(tr.dataset.itemIdx);
      const k = e.target.dataset.k;
      const it = offer.items[idx];
      if (!it || !k) return;
      if (k === 'listPrice' && isHkItem(it)) return;
      if (k === 'manualUnitPrice' && isHkItem(it)) {
        // حياة كريمة: كتابة السعر المطلوب تحسب النسبة على المتوسط فورًا: (السعر - المتوسط) ÷ المتوسط × 100
        const raw = e.target.value;
        if (raw === '' || !Number.isFinite(Number(raw))) return;
        const avg = Number(it.hkBasePrice) || 0;
        if (!(avg > 0)) return;
        const pct = Number((((Number(raw) - avg) / avg) * 100).toFixed(6));
        it.discount = pct;
        it.manualUnitPrice = '';
        const discInp = tr.querySelector('[data-k="discount"]');
        if (discInp) discInp.value = pct;
      } else if (k === 'listPrice' || k === 'discount') {
        it[k] = e.target.value;
        it.manualUnitPrice = '';
      } else {
        it[k] = e.target.value;
      }
      saveDraft();
      // Update only total cell & preview without losing focus
      const up = calcUnitPrice(it);
      const tot = up * (Number(it.qty) || 0);
      if (k !== 'manualUnitPrice') {
        const upInp = tr.querySelector('[data-k="manualUnitPrice"]');
        if (upInp) upInp.value = up;
      }
      const tdTot = tr.children[9];
      if (tdTot) tdTot.textContent = formatMoney(tot);
      const totals = calcTotals();
      if ($('offSubTotal')) $('offSubTotal').textContent = formatMoney(totals.subtotal) + ' ' + (offer.currency || 'L.E');
      if ($('offVatTotal')) $('offVatTotal').textContent = formatMoney(totals.vat) + ' ' + (offer.currency || 'L.E');
      if ($('offGrandTotal')) $('offGrandTotal').textContent = formatMoney(totals.total) + ' ' + (offer.currency || 'L.E');
      renderPricePct();
      renderPreview();
    });
    $('offItemsBody')?.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-item]');
      if (!del) return;
      offer.items.splice(Number(del.dataset.delItem), 1);
      saveDraft();
      renderItemsTable();
      renderPreview();
    });

    // Terms editor
    $('offTermsList')?.addEventListener('input', (e) => {
      const row = e.target.closest('[data-term-idx]');
      if (!row) return;
      const idx = Number(row.dataset.termIdx);
      const k = e.target.dataset.tk;
      if (offer.terms[idx] && k) {
        offer.terms[idx][k] = e.target.value;
        saveDraft();
        renderPreview();
      }
    });
    $('offTermsList')?.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del-term]');
      if (!del) return;
      offer.terms.splice(Number(del.dataset.delTerm), 1);
      saveDraft();
      renderTermsEditor();
      renderPreview();
    });
    $('btnOffAddTerm')?.addEventListener('click', () => {
      offer.terms.push({ label: `${offer.terms.length + 1}- Term`, value: '' });
      saveDraft();
      renderTermsEditor();
      renderPreview();
    });
    $('btnOffResetTerms')?.addEventListener('click', () => {
      offer.terms = DEFAULT_TERMS.map((t) => ({ ...t }));
      saveDraft();
      renderTermsEditor();
      renderPreview();
      UI().toast('تمت استعادة الشروط الافتراضية');
    });

    // Top toolbar buttons
    $('btnOffManagePrices')?.addEventListener('click', openPriceListManager);
    $('btnOffCompanyCfg')?.addEventListener('click', openCompanySettingsModal);
    $('btnOffSaveHistory')?.addEventListener('click', saveOfferToHistory);
    $('btnOffOpenHistory')?.addEventListener('click', openOfferHistoryModal);
    $('btnOffNew')?.addEventListener('click', async () => {
      const ok = await UI().confirmDialog('بدء عرض سعر جديد؟ (يمكنك حفظ العرض الحالي في السجل أولاً)', 'عرض جديد', false);
      if (!ok) return;
      offer = defaultOffer();
      saveDraft();
      renderAll();
      setStep(1);
    });

    // Export buttons
    $('btnOffPrintPdf')?.addEventListener('click', printOfferPDF);
    $('btnOffDownloadPdf')?.addEventListener('click', downloadOfferPDF);
    $('btnOffExportExcel')?.addEventListener('click', exportOfferExcel);
    $('btnOffEditExcel')?.addEventListener('click', openImportOfferModal);
    $('btnOffSaveLib')?.addEventListener('click', async () => {
      saveOfferToHistory(true);
      const res = await exportOfferExcel();
      if (!res || !res.buffer) {
        UI().toast('تم حفظ العرض في السجل (تعذّر حفظ ملف Excel في المكتبة حالياً).', 'warn');
        return;
      }
      const analysis = await window.P0P.Parsers.analyzeFile({ kind: 'excel', ext: res.ext, name: res.filename }, res.buffer);
      await window.P0P.DB.saveFile({
        name: res.filename, ext: res.ext, kind: 'excel', mime: res.mime, size: res.blob.size,
        tag: 'عروض أسعار', note: `عرض سعر: ${offer.to || ''} — ${offer.ref || ''}`,
        reportDate: offer.date || UI().todayISO(), source: 'generated', buffer: res.buffer, analysis
      });
      if (window.P0P.refreshLibrary) await window.P0P.refreshLibrary();
      UI().toast('تم حفظ عرض السعر في مكتبة p0p وفي السجل بنجاح!');
    });
  }

  function parseImportedDateToISO(val) {
    if (val === null || val === undefined || val === '') return UI().todayISO();
    const s = String(val).trim();
    const iso = UI().dmyToISO ? UI().dmyToISO(s) : '';
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (m) {
      const y = m[3].length === 2 ? '20' + m[3] : m[3];
      return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return UI().todayISO();
  }

  function parseOfferFromWorkbook(wb, filename) {
    const XLSX = window.XLSX;
    const names = wb.SheetNames || [];
    const findSheet = (re, fallbackIdx) => {
      const found = names.find((n) => re.test(n));
      return found ? wb.Sheets[found] : (names[fallbackIdx] ? wb.Sheets[names[fallbackIdx]] : null);
    };
    const toRows = (ws) => ws ? XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) : [];

    const wsInfo = findSheet(/info|information/i, 0);
    const wsPrice = findSheet(/price/i, 1);
    const wsTerms = findSheet(/term/i, 2);

    const rowsInfo = toRows(wsInfo);
    const rowsPrice = toRows(wsPrice);
    const rowsTerms = toRows(wsTerms);

    const imported = defaultOffer();
    imported.fileName = String(filename || '').replace(/\.(xlsx?|xlsm|csv)$/i, '').trim();

    let detectedMode = mode;
    const allInfoText = rowsInfo.flat().map((v) => String(v || '')).join(' ');
    if (/SAF-08-02-02|GPI/i.test(allInfoText) || /GPI/i.test(filename || '')) {
      detectedMode = 'gpi';
    } else if (/CR\.F-08-02-02|Electro Cable/i.test(allInfoText)) {
      detectedMode = 'ece';
    }

    // Parse Sheet 1: Information
    for (let r = 0; r < rowsInfo.length; r++) {
      const row = rowsInfo[r] || [];
      const firstCell = String(row[0] ?? '').trim();
      const firstNorm = firstCell.toLowerCase().replace(/[:\s]+/g, '');
      const val = row.slice(1).map((v) => String(v ?? '').trim()).find((v) => v !== '') || '';
      if (firstNorm === 'to') imported.to = val;
      else if (firstNorm === 'attention') imported.attention = val;
      else if (firstNorm === 'date') imported.date = parseImportedDateToISO(val);
      else if (firstNorm === 'subject') imported.subject = val;
      else if (firstNorm === 'ref') imported.ref = val;
      else if (/dear\s*sir/i.test(firstCell)) {
        for (let k = r + 1; k < Math.min(r + 6, rowsInfo.length); k++) {
          const ltr = String((rowsInfo[k] || []).find((v) => String(v || '').trim().length > 20) || '').trim();
          if (ltr) { imported.letter = ltr; break; }
        }
      }
      // Signatures row
      const rowJoined = row.map((v) => String(v || '')).join(' ');
      if (/account\s*sales|private\s*sales|commercial\s*manager/i.test(rowJoined)) {
        const nextRow = rowsInfo[r + 1] || [];
        row.forEach((cellVal, cIdx) => {
          const lbl = String(cellVal || '').trim();
          const name = String(nextRow[cIdx] || '').trim();
          if (/account\s*sales/i.test(lbl)) { imported.salesTitle = lbl; if (name) imported.salesName = name; }
          else if (/private\s*sales/i.test(lbl)) { imported.managerTitle = lbl; if (name) imported.managerName = name; }
          else if (/commercial\s*manager/i.test(lbl)) { imported.commercialTitle = lbl; if (name) imported.commercialName = name; }
        });
      }
    }

    // Parse Sheet 2: Price items
    let headerIdx = -1;
    for (let r = 0; r < rowsPrice.length; r++) {
      const rowText = (rowsPrice[r] || []).map((v) => String(v || '').toLowerCase()).join('|');
      if (rowText.includes('size') && (rowText.includes('qty') || rowText.includes('description'))) {
        headerIdx = r;
        break;
      }
    }
    const items = [];
    let foundVatRow = false;
    let parsedVatRate = imported.vatRate;
    if (headerIdx >= 0) {
      for (let r = headerIdx + 1; r < rowsPrice.length; r++) {
        const row = rowsPrice[r] || [];
        const joined = row.map((v) => String(v || '').trim()).join(' ');
        if (!joined) continue;
        if (/total\s+excluding\s+vat/i.test(joined)) continue;
        if (/total\s+including\s+vat/i.test(joined)) {
          foundVatRow = true;
          const m = joined.match(/(\d+(?:\.\d+)?)\s*%/);
          if (m) parsedVatRate = Number(m[1]);
          continue;
        }
        if (/(CR\.F-|SAF-|issue\s*date|rev\s*no\.?|rev\.\s*\d|page\s+\d+\s+of\s+\d+)/i.test(joined)) break;
        const size = String(row[1] ?? '').trim();
        const desc = String(row[2] ?? '').trim();
        if (!size && !desc) continue;
        if (/(CR\.F-|SAF-)/i.test(size)) continue;
        const voltage = String(row[3] ?? '').trim();
        const unit = String(row[4] ?? '').trim() || 'Mt';
        const qty = Number(String(row[5] ?? '0').replace(/,/g, '')) || 0;
        const unitPrice = Number(String(row[6] ?? '0').replace(/,/g, ''));
        const listPriceRaw = row[8];
        const targetRaw = row[10];
        const discRaw = row[11];
        const hasList = listPriceRaw !== '' && listPriceRaw !== null && listPriceRaw !== undefined && Number.isFinite(Number(listPriceRaw)) && Number(listPriceRaw) > 0;
        const hasDisc = discRaw !== '' && discRaw !== null && discRaw !== undefined && Number.isFinite(Number(discRaw));
        const hasTarget = targetRaw !== '' && targetRaw !== null && targetRaw !== undefined && Number.isFinite(Number(targetRaw));
        const upVal = Number.isFinite(unitPrice) ? unitPrice : 0;
        if (!desc && qty === 0 && upVal === 0 && !/\d+\s*[xX×]\s*\d+/.test(size)) continue;

        const normKey = (v) => String(v || '').toLowerCase().replace(/[\s\-_/]+/g, '').trim();
        const nSize = normKey(size);
        const nDesc = normKey(desc);
        const nVolt = normKey(voltage);

        let resolvedListPrice = hasList ? Number(listPriceRaw) : upVal;
        let resolvedDiscount = hasDisc ? Number(discRaw) : 0;
        let resolvedHkBasePrice = '';

        // Match against Haya Karima list first, then main price catalog to recover original percentage
        const hkMatch =
          HK_ITEMS.find((m) => normKey(m.size) === nSize && normKey(m.voltage) === nVolt && normKey(m.description) === nDesc) ||
          (nVolt ? HK_ITEMS.find((m) => normKey(m.size) === nSize && normKey(m.voltage) === nVolt) : null);

        if (hkMatch && (!hasList || !hasDisc)) {
          resolvedHkBasePrice = hkMatch.basePrice;
          if (!hasList) resolvedListPrice = hkListPrice(hkMatch.basePrice);
          if (!hasDisc && hkMatch.basePrice > 0 && upVal > 0) {
            resolvedDiscount = Number((((upVal / hkMatch.basePrice) - 1) * 100).toFixed(2));
          }
        } else if (!hasList || !hasDisc) {
          const validCat = catalog.filter((m) => m && m.price !== null && m.price !== undefined && Number(m.price) > 0);
          const catMatch =
            validCat.find((m) => normKey(m.size) === nSize && normKey(m.voltage) === nVolt && normKey(m.description) === nDesc) ||
            validCat.find((m) => normKey(m.size) === nSize && normKey(m.description) === nDesc) ||
            (nVolt ? validCat.find((m) => normKey(m.size) === nSize && normKey(m.voltage) === nVolt) : null);

          if (catMatch) {
            const catPrice = Number(catMatch.price);
            if (!hasList) resolvedListPrice = catPrice;
            if (!hasDisc && resolvedListPrice > 0 && upVal > 0) {
              resolvedDiscount = imported.discountMode === 'markup'
                ? Number((((upVal / resolvedListPrice) - 1) * 100).toFixed(2))
                : Number(((1 - (upVal / resolvedListPrice)) * 100).toFixed(2));
            }
          } else if (hasList && !hasDisc && resolvedListPrice > 0 && upVal > 0) {
            resolvedDiscount = imported.discountMode === 'markup'
              ? Number((((upVal / resolvedListPrice) - 1) * 100).toFixed(2))
              : Number(((1 - (upVal / resolvedListPrice)) * 100).toFixed(2));
          }
        }

        const newItem = {
          size,
          description: desc,
          voltage,
          unit,
          qty,
          listPrice: resolvedListPrice,
          discount: resolvedDiscount,
          targetPrice: hasTarget ? Number(targetRaw) : '',
          manualUnitPrice: upVal
        };
        if (resolvedHkBasePrice !== '') newItem.hkBasePrice = resolvedHkBasePrice;
        items.push(newItem);
      }
      imported.vatEnabled = foundVatRow;
      imported.vatRate = parsedVatRate;
    }
    imported.items = items;

    // Parse Sheet 3: Terms & Conditions
    const terms = [];
    for (let r = 0; r < rowsTerms.length; r++) {
      const row = rowsTerms[r] || [];
      const lbl = String(row[0] ?? '').trim();
      if (!lbl) continue;
      if (/terms\s*&\s*conditions/i.test(lbl)) continue;
      if (/page\s+\d+\s+of\s+\d+/i.test(lbl)) continue;
      if (/^(CR\.F-|SAF-)/i.test(lbl)) continue;
      const val = row.slice(1).map((v) => String(v ?? '').trim()).find((v) => v !== '') || '';
      terms.push({ label: lbl, value: val });
    }
    if (terms.length) imported.terms = terms;

    return { imported, detectedMode };
  }

  function openImportOfferModal() {
    UI().openModal({
      title: 'تعديل عرض سعر من ملف Excel',
      body: `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <p style="margin:0;font-size:0.9rem;color:var(--text-muted);line-height:1.6;">
            اختر شيت الإكسيل الخاص بعرض السعر (ECE أو GPI) ليتم استيراد <strong>العرض بالكامل</strong> داخل التطبيق (بيانات العميل، التوقيعات، جدول المقاسات والكميات والأسعار، الضريبة، والشروط والأحكام) وكأنك تنشئه من جديد، مع إمكانية التعديل عليه بالكامل.
          </p>
          <input type="file" id="offImportExcelInput" accept=".xlsx,.xls,.xlsm,.csv" class="input" style="padding:12px;cursor:pointer;">
          <div id="offImportExcelStatus" style="font-size:0.84rem;color:var(--text-soft);"></div>
        </div>
      `,
      footer: `
        <button type="button" class="btn" data-modal-close>إلغاء</button>
        <button type="button" class="btn btn-primary" id="btnOffImportExcelDo">استيراد العرض للتعديل</button>
      `,
      onOpen: (m) => {
        const input = m.querySelector('#offImportExcelInput');
        const status = m.querySelector('#offImportExcelStatus');
        const btn = m.querySelector('#btnOffImportExcelDo');
        btn.onclick = async () => {
          const file = input?.files?.[0];
          if (!file) {
            UI().toast('اختر ملف Excel أولاً.', 'warn');
            return;
          }
          if (!window.XLSX) {
            status.textContent = 'جاري تحميل مكتبة قراءة Excel...';
            try { if (window.P0P.Parsers?.reloadMissingLibs) await window.P0P.Parsers.reloadMissingLibs(); } catch {}
          }
          if (!window.XLSX) {
            UI().toast('تعذّر تحميل مكتبة قراءة Excel — اتصل بالإنترنت وأعد المحاولة.', 'error');
            return;
          }
          try {
            status.textContent = 'جاري قراءة واستيراد بيانات العرض...';
            const buf = await file.arrayBuffer();
            const wb = window.XLSX.read(buf, { type: 'array' });
            const { imported, detectedMode } = parseOfferFromWorkbook(wb, file.name);
            if (detectedMode !== mode) {
              saveDraft();
              mode = detectedMode;
              updateModeUI();
              syncModeNav();
            }
            offer = imported;
            saveDraft();
            renderAll();
            setStep(1);
            UI().closeModal();
            UI().toast(`تم استيراد العرض (${imported.items.length} بند) — يمكنك الآن التعديل عليه بالكامل!`);
          } catch (err) {
            status.textContent = '';
            UI().toast('تعذّر قراءة ملف Excel: ' + (err && err.message ? err.message : err), 'error', 5000);
          }
        };
      }
    });
  }

  function init() {
    if (!$('view-offer')) return;
    catalog = PL().loadCatalog();
    company = loadCompany();
    offer = loadDraft();
    updateModeUI();
    bindOfferEvents();
    renderAll();
  }

  window.P0P.Offer = { init, render: renderAll, setStep, setMode };
})();
