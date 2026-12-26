/* p0p — Optional Gemini AI Executive Summary Generator */
(function () {
  window.P0P = window.P0P || {};

  async function summarizeWithGemini({ apiKey, model = 'gemini-2.5-flash', title, period, files, customInstructions = '' }) {
    const key = String(apiKey || '').trim();
    if (!key) {
      throw new Error('من فضلك أدخل مفتاح Gemini API أولاً من الإعدادات، أو استخدم التجميع الذكي أوفلاين.');
    }
    if (!files || !files.length) {
      throw new Error('لا توجد ملفات محددة للتحليل.');
    }

    const MAX_TOTAL_CHARS = 28000;
    const perFileBudget = Math.max(1200, Math.floor(MAX_TOTAL_CHARS / files.length));

    const payloadParts = files.map((f, idx) => {
      const a = f.analysis || {};
      const lines = [
        `### ملف ${idx + 1}: ${f.name}`,
        `- النوع: ${f.kind === 'pdf' ? 'PDF' : 'Excel/جدول'} | التصنيف: ${f.tag || 'عام'} | التاريخ: ${f.reportDate || '—'}`
      ];
      if (f.note) lines.push(`- ملاحظة المستخدم: ${f.note}`);
      if (f.kind === 'pdf') {
        lines.push(`- عدد الصفحات: ${a.pageCount || '—'} | الكلمات: ${a.wordCount || 0}`);
        if (a.numbers && a.numbers.length) lines.push(`- أرقام بارزة: ${a.numbers.slice(0, 12).join(' | ')}`);
        const text = (a.text || a.summary || '').slice(0, perFileBudget);
        if (text) lines.push(`- المحتوى المستخرج:\n${text}`);
        else lines.push('- (لم يتم استخراج نص — قد يكون الملف مصوّراً/ممسوحاً ضوئياً)');
      } else {
        lines.push(`- عدد الأوراق: ${(a.sheetNames || []).length} | إجمالي الصفوف: ${a.rowCount || 0}`);
        if (Array.isArray(a.sheets)) {
          a.sheets.slice(0, 4).forEach((s) => {
            lines.push(`- ورقة "${s.name}" (${s.rowCount} صف × ${s.colCount} عمود) | الأعمدة: ${(s.headers || []).join(', ')}`);
            if (Array.isArray(s.stats) && s.stats.length) {
              const statLine = s.stats.slice(0, 8).map((st) => `${st.col}: مجموع=${st.sum}, متوسط=${st.avg}, أعلى=${st.max}, أقل=${st.min}`).join(' | ');
              lines.push(`  إحصائيات: ${statLine}`);
            }
            if (Array.isArray(s.previewRows) && s.previewRows.length) {
              const sample = s.previewRows.slice(0, 8).map((r) => r.join(' | ')).join('\n  ');
              lines.push(`  عينة صفوف:\n  ${sample}`);
            }
          });
        }
      }
      return lines.join('\n');
    });

    const prompt = [
      'أنت محلل تقارير محترف تكتب باللغة العربية الفصحى الواضحة والسلسة.',
      `المطلوب: إعداد تقرير تنفيذي متكامل ومختصر ومنظّم بعنوان "${title || 'التقرير الشامل'}"${period ? ` عن الفترة (${period})` : ''} استناداً إلى الملفات التالية فقط (لا تختلق أرقاماً غير موجودة في البيانات).`,
      customInstructions ? `تعليمات إضافية من المستخدم: ${customInstructions}` : '',
      'نظّم ردك في الأقسام التالية بعناوين واضحة ونقاط مركزة:',
      '1. الملخص التنفيذي',
      '2. أبرز الأرقام والمؤشرات',
      '3. مقارنة وملاحظات رئيسية بين الملفات',
      '4. المخاطر أو النقاط التي تحتاج متابعة',
      '5. توصيات عملية واضحة',
      '',
      '--- بيانات الملفات ---',
      payloadParts.join('\n\n')
    ].filter(Boolean).join('\n');

    const safeModel = encodeURIComponent(model || 'gemini-2.5-flash');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(key)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 2048
          }
        })
      });
      clearTimeout(timer);

      if (!res.ok) {
        let errDetail = '';
        try {
          const j = await res.json();
          errDetail = j?.error?.message || '';
        } catch {}
        if (res.status === 400 || res.status === 403) {
          throw new Error('مفتاح Gemini API غير صالح أو غير مفعّل لهذا النموذج. تأكد من المفتاح في الإعدادات. ' + (errDetail ? `(${errDetail})` : ''));
        }
        if (res.status === 429) {
          throw new Error('تم تجاوز حد الاستخدام المؤقت لمفتاح Gemini. حاول بعد قليل.');
        }
        throw new Error(`فشل الاتصال بـ Gemini (${res.status}). ${errDetail}`);
      }

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n').trim();
      if (!text) throw new Error('لم يُرجع الذكاء الاصطناعي نصاً. جرّب مرة أخرى.');
      return text;
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        throw new Error('انتهت مهلة الاتصال بالذكاء الاصطناعي. تحقق من الإنترنت وحاول مجدداً.');
      }
      if (err.message && /Failed to fetch|NetworkError/i.test(err.message)) {
        throw new Error('لا يوجد اتصال بالإنترنت حالياً. تم الاحتفاظ بالتجميع الذكي الأوفلاين.');
      }
      throw err;
    }
  }

  window.P0P.AI = { summarizeWithGemini };
})();
