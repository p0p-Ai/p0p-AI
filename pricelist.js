/* p0p — Official Cable Price List Catalog (Transcribed from قائمة أسعار الكابلات.pdf) */
(function () {
  window.P0P = window.P0P || {};

  const STORAGE_KEY = 'p0p_pricelist_v1';

  const CATEGORIES = [
    { id: 'all', label: 'كل الفئات' },
    { id: 'lv_cu_thermo', label: 'نحاس ترمو (LV)' },
    { id: 'lv_cu_arm', label: 'نحاس مسلح (LV)' },
    { id: 'lv_al_thermo', label: 'ألومنيوم ترمو (LV)' },
    { id: 'lv_al_arm', label: 'ألومنيوم مسلح (LV)' },
    { id: 'cu_stranded', label: 'نحاس مجدول مصمت' },
    { id: 'cu_flex_cable', label: 'نحاس شعر (كابل)' },
    { id: 'wire_cu', label: 'أسلاك نحاس (لفة)' },
    { id: 'wire_al', label: 'أسلاك ألومنيوم' },
    { id: 'wire_flex', label: 'أسلاك شعر (لفة)' },
    { id: 'control', label: 'كنترول شعر' },
    { id: 'fire', label: 'إنذار حريق' },
    { id: 'tel', label: 'تليفون ترمو 0.6' },
    { id: 'mv', label: 'ضغط متوسط (MV)' }
  ];

  // Build clean default catalog matching the PDF price list exactly
  function buildDefaultCatalog() {
    const items = [];
    const add = (cat, size, description, voltage, unit, price, notes = '') => {
      items.push({
        id: `${cat}_${size}_${description}`.replace(/[^a-zA-Z0-9+_.-]/g, '_'),
        cat,
        size,
        description,
        voltage,
        unit,
        price: price === null || price === undefined ? null : Number(price),
        notes
      });
    };

    // 1. Low Voltage Power Cables (0.6/1 K.V, Mt)
    const lv = [
      ['4X4', 172, 203, null, null],
      ['4X6', 249, 283, null, null],
      ['4X10', 383, 420, null, null],
      ['4X16', 593, 638, 160, 199],
      ['4X25', 939, 966, 229, 274],
      ['4X35', 1292, 1320, 284, 341],
      ['3X35+16', 1292, 1320, 284, 341],
      ['3X50+25', 1529, 1561, 332, 382],
      ['3X70+35', 2221, 2262, 451, 525],
      ['3X95+50', 3057, 3116, 584, 685],
      ['3X120+70', 3918, 3977, 654, 767],
      ['3X150+70', 4677, 4748, 783, 917],
      ['3X185+95', 5946, 6031, 979, 1122],
      ['3X240+120', 7740, 7830, 1233, 1410],
      ['3X300+150', 9685, 9780, 1529, 1713]
    ];
    lv.forEach(([s, ct, ca, at, aa]) => {
      if (ct !== null) add('lv_cu_thermo', s, 'CU/XLPE/PVC', '0.6/1 K.V', 'Mt', ct);
      if (ca !== null) add('lv_cu_arm', s, 'CU/XLPE/STA/PVC', '0.6/1 K.V', 'Mt', ca);
      if (at !== null) add('lv_al_thermo', s, 'AL/XLPE/PVC', '0.6/1 K.V', 'Mt', at);
      if (aa !== null) add('lv_al_arm', s, 'AL/XLPE/STA/PVC', '0.6/1 K.V', 'Mt', aa);
    });

    // 2. Stranded & Flexible Copper Multi-core Cables (0.6/1 K.V, Mt)
    const multi = [
      ['2X1', 30, 32], ['3X1', 41, 42], ['4X1', null, 55],
      ['2X1.5', 44, 45], ['3X1.5', 59, 61], ['4X1.5', 74, 78],
      ['2X2', 54, 58], ['3X2', null, 81], ['4X2', 95, 101],
      ['2X2.5', 64, 69], ['3X2.5', 87, 96], ['4X2.5', 111, 122],
      ['2X3', 75, 79], ['3X3', 103, 111], ['4X3', 132, 144],
      ['2X4', null, 106], ['3X4', 132, 144], ['4X4', 172, 190],
      ['2X6', 138, 148], ['3X6', 193, 210], ['4X6', 249, 275],
      ['2X10', 205, 241], ['3X10', 291, 344], ['4X10', 383, 447],
      ['2X16', 313, 345], ['3X16', 454, 527], ['4X16', 593, 688],
      ['4X25', 939, 1111], ['4X35', 1292, 1550]
    ];
    multi.forEach(([s, str, flx]) => {
      if (str !== null) add('cu_stranded', s, 'CU/XLPE/PVC', '0.6/1 K.V', 'Mt', str);
      if (flx !== null) add('cu_flex_cable', s, 'CU/XLPE/PVC (FLEX)', '0.6/1 K.V', 'Mt', flx);
    });

    // 3. Single Core Copper Wires (450/750 V)
    const wireCuRoll = [
      ['1X1', 932], ['1X1.5', 1352], ['1X2', 1798], ['1X2.5', 2190],
      ['1X3', 2619], ['1X4', 3402], ['1X6', 5122], ['1X10', 8415], ['1X16', 13469]
    ];
    wireCuRoll.forEach(([s, p]) => add('wire_cu', s, 'CU/PVC', '450/750 V', 'Roll 100m', p, 'لفة 100 متر'));

    const wireCuMt = [
      ['1X25', 228.88], ['1X35', 316.16], ['1X50', 431.25], ['1X70', 616.81],
      ['1X95', 854.10], ['1X120', 1076.51], ['1X150', 1335.77], ['1X185', 1667.46],
      ['1X240', 2171.77], ['1X300', 2723.28], ['1X400', 3517.24], ['1X500', 4563.37], ['1X630', 5828.67]
    ];
    wireCuMt.forEach(([s, p]) => add('wire_cu', s, 'CU/PVC', '450/750 V', 'Mt', p));

    // 4. Single Core Aluminum Wires (450/750 V, Mt)
    const wireAl = [
      ['1X16', 32], ['1X25', 47], ['1X35', 61], ['1X50', 84],
      ['1X70', 112], ['1X95', 150], ['1X120', 168], ['1X150', 208],
      ['1X185', 259], ['1X240', 331], ['1X300', 414], ['1X400', 523]
    ];
    wireAl.forEach(([s, p]) => add('wire_al', s, 'AL/PVC', '450/750 V', 'Mt', p));

    // 5. Flexible Single Core Wires (450/750 V, Roll 100m)
    const wireFlex = [
      ['1X1', 1061], ['1X1.5', 1507], ['1X2', 1972], ['1X2.5', 2466],
      ['1X3', 3893], ['1X4', 3811], ['1X6', 5633], ['1X10', 9971],
      ['1X16', 15705], ['1X25', 26638], ['1X35', 37435], ['1X50', 52888],
      ['1X70', 74288], ['1X95', 97112], ['1X120', 124073], ['1X150', 157306]
    ];
    wireFlex.forEach(([s, p]) => add('wire_flex', s, 'CU/PVC (FLEX)', '450/750 V', 'Roll 100m', p, 'لفة 100 متر'));

    // 6. Control Flexible Copper Cables (Mt)
    const control = [
      ['5X1', 76.38], ['7X1', 99.18], ['12X1', 166.44],
      ['5X1.5', 109.44], ['7X1.5', 144.78], ['12X1.5', 242.82]
    ];
    control.forEach(([s, p]) => add('control', s, 'CONTROL CU/PVC (FLEX)', '300/500 V', 'Mt', p));

    // 7. Fire Alarm Cables (Mt)
    const fire = [
      ['2X1', 39.90, 49.02],
      ['2X1.5', 55.86, 66.12],
      ['2X2', 71.82, 80.94],
      ['2X2.5', 85.50, 94.62]
    ];
    fire.forEach(([s, un, sh]) => {
      add('fire', s, 'FIRE ALARM (UNSHIELDED)', '300/500 V', 'Mt', un, 'بدون شيلد');
      add('fire', s, 'FIRE ALARM (SHIELDED)', '300/500 V', 'Mt', sh, 'شيلد');
    });

    // 8. Telephone Thermo Cables 0.6mm (Mt)
    const tel = [
      ['3X0.6', 26.58], ['4X0.6', 39.15], ['5X0.6', 42.38], ['10X0.6', 88.54],
      ['15X0.6', 137.62], ['20X0.6', 173.17], ['25X0.6', 213.21], ['30X0.6', 252.69],
      ['40X0.6', 336.42], ['50X0.6', 427.31], ['60X0.6', null], ['100X0.6', 829.09],
      ['150X0.6', 1246.98], ['200X0.6', 1628.65], ['250X0.6', 1901.89]
    ];
    tel.forEach(([s, p]) => add('tel', s, 'TELEPHONE CU/PE/PVC', '0.6 mm', 'Mt', p));

    // 9. Medium Voltage Cables (prices entered manually or updated in Price List Manager)
    const mvSizes = ['3X50', '3X70', '3X95', '3X120', '3X150', '3X185', '3X240', '3X300', '3X400'];
    mvSizes.forEach((s) => {
      add('mv', s, 'AL/XLPE/STA/PVC', '12/20', 'MT', null, 'أدخل السعر يدوياً أو من مدير اللستة');
      add('mv', s, 'AL/XLPE/STA/PVC', '18/30', 'MT', null, 'أدخل السعر يدوياً أو من مدير اللستة');
      add('mv', s, 'CU/XLPE/STA/PVC', '12/20', 'MT', null, 'أدخل السعر يدوياً أو من مدير اللستة');
      add('mv', s, 'CU/XLPE/STA/PVC', '18/30', 'MT', null, 'أدخل السعر يدوياً أو من مدير اللستة');
    });

    return items;
  }

  function loadCatalog() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {}
    return buildDefaultCatalog();
  }

  function saveCatalog(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    return items;
  }

  function resetCatalog() {
    localStorage.removeItem(STORAGE_KEY);
    return buildDefaultCatalog();
  }

  function normalizeSizeKey(s) {
    return String(s || '')
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[×*✕]/g, 'X')
      .replace(/\s+/g, '')
      .toUpperCase();
  }

  function searchCatalog(items, query = '', cat = 'all') {
    const q = normalizeSizeKey(query);
    const qText = String(query || '').trim().toLowerCase();
    return items.filter((it) => {
      if (cat && cat !== 'all' && it.cat !== cat) return false;
      if (!qText) return true;
      const sKey = normalizeSizeKey(it.size);
      const hay = `${it.size} ${it.description} ${it.voltage} ${it.notes || ''}`.toLowerCase();
      return sKey.includes(q) || hay.includes(qText);
    });
  }

  /** Try to match a free-text line (e.g. "3x240+120 AL/XLPE/STA/PVC 18/30 15200") to a catalog item */
  function matchLineToCatalog(items, line) {
    const norm = String(line || '')
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[×*✕]/g, 'X')
      .trim();
    if (!norm) return null;

    // Extract size pattern like 3X240+120, 4X25, 2X1.5, 1X16
    const sizeMatch = norm.match(/\b(\d+\s*[Xx]\s*\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)?)\b/);
    const qtyCandidates = norm.replace(sizeMatch ? sizeMatch[0] : '', ' ')
      .replace(/0\.6\/1|12\/20|18\/30|450\/750|300\/500/g, ' ')
      .match(/\d+(?:[.,]\d+)?/g);
    const qty = qtyCandidates ? Number(qtyCandidates[qtyCandidates.length - 1].replace(/,/g, '')) : 1000;

    if (!sizeMatch) return { size: norm.slice(0, 24), qty: Number.isFinite(qty) && qty > 0 ? qty : 1000, item: null };
    const sizeKey = normalizeSizeKey(sizeMatch[1]);
    const upper = norm.toUpperCase();

    const candidates = items.filter((it) => normalizeSizeKey(it.size) === sizeKey);
    if (!candidates.length) {
      return { size: sizeKey, qty: Number.isFinite(qty) && qty > 0 ? qty : 1000, item: null };
    }

    // Score candidates by description / voltage / Arabic hints
    let best = candidates[0];
    let bestScore = -1;
    for (const c of candidates) {
      let sc = c.price !== null ? 2 : 0;
      const descU = c.description.toUpperCase();
      if (upper.includes(descU)) sc += 10;
      if (upper.includes(c.voltage.toUpperCase())) sc += 8;
      if ((upper.includes('AL') || /الوم|ألوم|ألمن/.test(norm)) && descU.startsWith('AL')) sc += 6;
      if ((upper.includes('CU') || /نحاس/.test(norm)) && descU.startsWith('CU')) sc += 6;
      if ((upper.includes('STA') || /مسلح/.test(norm)) && descU.includes('STA')) sc += 5;
      if ((/ترمو/.test(norm) || (upper.includes('XLPE/PVC') && !upper.includes('STA'))) && !descU.includes('STA') && descU.includes('XLPE/PVC')) sc += 4;
      if ((upper.includes('FLEX') || /شعر/.test(norm)) && descU.includes('FLEX')) sc += 5;
      if ((upper.includes('SHIELD') || /شيلد/.test(norm)) && descU.includes('SHIELDED')) sc += 5;
      if ((upper.includes('UNSHIELD') || /بدون/.test(norm)) && descU.includes('UNSHIELDED')) sc += 5;
      if (upper.includes('18/30') && c.voltage.includes('18/30')) sc += 9;
      if (upper.includes('12/20') && c.voltage.includes('12/20')) sc += 9;
      if (sc > bestScore) { bestScore = sc; best = c; }
    }

    return { size: best.size, qty: Number.isFinite(qty) && qty > 0 ? qty : 1000, item: best };
  }

  window.P0P.PriceList = {
    CATEGORIES,
    buildDefaultCatalog,
    loadCatalog,
    saveCatalog,
    resetCatalog,
    normalizeSizeKey,
    searchCatalog,
    matchLineToCatalog
  };
})();
