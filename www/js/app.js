/* soaloka — antarmuka aplikasi */
(() => {
  'use strict';

  const G = SL.gemini;
  const GEN = SL.generator;
  const $ = (id) => document.getElementById(id);

  // =====================================================================
  // Ikon (garis tipis, gaya Lucide)
  // =====================================================================
  const ICONS = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    list: '<path d="m3 7 2 2 4-4M3 17l2 2 4-4M13 6h8M13 12h8M13 18h8"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    sparkle: '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/><path d="M19 17v4M17 19h4"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    refresh: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    play: '<path d="m7 4 13 8-13 8z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };
  const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  function hydrateIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach(el => {
      if (el.dataset.iconDone) return;
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
      el.dataset.iconDone = '1';
    });
  }

  // =====================================================================
  // Utilitas
  // =====================================================================
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LETTERS = 'ABCDEFGH';

  /** Teks AI → HTML aman (escape, tabel Markdown, tebal, baris baru). Rumus dirender KaTeX setelahnya. */
  function rich(s) {
    if (!s) return '';
    const lines = esc(s).split(/\r?\n/);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*\|.*\|\s*$/.test(lines[i])) {
        const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
        i--;
        const cells = rows.filter(r => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r))
          .map(r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
        const hasHead = rows.length > 1 && /^\s*\|?[\s:|-]+\|?\s*$/.test(rows[1]);
        let t = '<table>';
        cells.forEach((r, ri) => {
          const tag = hasHead && ri === 0 ? 'th' : 'td';
          t += '<tr>' + r.map(c => `<${tag}>${c}</${tag}>`).join('') + '</tr>';
        });
        out.push(t + '</table>');
      } else out.push(lines[i] + '\n');
    }
    return out.join('').replace(/\n+$/, '').replace(/\n/g, '<br>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  function typeset(el) {
    if (!window.renderMathInElement) return;
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false
      });
    } catch { /* biarkan teks mentah */ }
  }

  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  function confirmBox(text, okLabel = 'Ya') {
    return new Promise(resolve => {
      const d = $('dlgConfirm');
      $('confirmText').textContent = text;
      $('confirmOk').textContent = okLabel;
      d.returnValue = '';
      d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true });
      d.showModal();
    });
  }

  const fmtTime = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  };
  const fmtDate = (ts) => new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
    },
    del(k) { try { localStorage.removeItem(k); } catch { /* abaikan */ } }
  };
  const K = { sets: 'soaloka.sets', session: 'soaloka.session', draft: 'soaloka.draft' };

  // =====================================================================
  // State
  // =====================================================================
  const S = {
    mode: 'contoh',
    sources: { contoh: { text: '', files: [] }, kisi: { text: '', files: [] }, materi: { text: '', files: [] } },
    opts: { mapel: '', jenjang: 'SMA/SMK', jumlah: 10, tipe: ['pg'], ikuti: true, tingkat: 'campur', latihan: 'latihan', cekUlang: true, catatan: '' },
    session: null,
    gen: null // pembuatan soal yang sedang berjalan: {running, setId, total, first, abort}
  };

  function loadDraft() {
    const d = ls.get(K.draft, null);
    if (!d) return;
    if (['contoh', 'kisi', 'materi'].includes(d.mode)) S.mode = d.mode;
    Object.assign(S.opts, d.opts || {});
    ['contoh', 'kisi', 'materi'].forEach(k => { S.sources[k].text = (d.texts && d.texts[k]) || ''; });
  }
  let draftTimer;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => ls.set(K.draft, {
      mode: S.mode, opts: S.opts,
      texts: { contoh: S.sources.contoh.text, kisi: S.sources.kisi.text, materi: S.sources.materi.text }
    }), 300);
  }

  // =====================================================================
  // Navigasi antar layar
  // =====================================================================
  let currentView = 'create';
  function show(view) {
    document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== `view-${view}`; });
    currentView = view;
    window.scrollTo({ top: 0 });
    if (view === 'create') renderResume();
    if (view === 'history') renderHistory();
  }

  // =====================================================================
  // Layar BUAT SOAL
  // =====================================================================
  const SRC_COPY = {
    contoh: {
      title: 'Contoh soal',
      desc: 'Foto atau tempel beberapa contoh soal. AI akan meniru gaya, format, dan tingkat kesulitannya, tapi isinya baru, bukan salinan.',
      placeholder: 'Atau tempel teks contoh soal di sini…'
    },
    kisi: {
      title: 'Kisi-kisi',
      desc: 'Unggah atau tempel kisi-kisi ujian. Tiap soal akan mengukur satu indikator.',
      placeholder: 'Atau tempel kisi-kisi di sini (indikator, level kognitif, bentuk soal)…'
    },
    materi: {
      title: 'Materi',
      desc: 'Unggah catatan, rangkuman, foto buku, atau PDF materi. Soal hanya diambil dari isi materi ini.',
      placeholder: 'Atau tempel materi di sini…'
    }
  };

  const editors = {};
  function buildEditor(kind) {
    const wrap = document.createElement('div');
    wrap.className = 'src';
    wrap.innerHTML = `
      <div class="src-head">
        <h2>${SRC_COPY[kind].title}</h2>
        <p>${SRC_COPY[kind].desc}</p>
      </div>
      <button type="button" class="drop">
        ${icon('upload')}
        <span><strong>Unggah foto / PDF / DOCX</strong><small>Ketuk untuk memilih · bisa juga seret atau tempel gambar</small></span>
      </button>
      <input type="file" multiple accept="image/*,.pdf,.docx,.txt,.md" hidden />
      <div class="files"></div>
      <div class="or">atau</div>
      <textarea rows="4" placeholder="${SRC_COPY[kind].placeholder}"></textarea>`;
    const drop = wrap.querySelector('.drop');
    const input = wrap.querySelector('input[type=file]');
    const ta = wrap.querySelector('textarea');
    ta.value = S.sources[kind].text;
    drop.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { addFiles(kind, input.files); input.value = ''; });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles(kind, e.dataTransfer.files); });
    ta.addEventListener('input', () => { S.sources[kind].text = ta.value; saveDraft(); updateSupportSummary(); updateHint(); });
    editors[kind] = { el: wrap, files: wrap.querySelector('.files') };
    return wrap;
  }

  async function addFiles(kind, fileList) {
    const list = Array.from(fileList || []);
    if (!list.length) return;
    const holder = editors[kind].files;
    for (const file of list) {
      const ph = document.createElement('div');
      ph.className = 'file loading';
      ph.textContent = 'Memproses…';
      holder.appendChild(ph);
      try {
        const f = await SL.files.read(file);
        S.sources[kind].files.push(f);
      } catch (e) {
        toast(e.message, 4000);
      }
      ph.remove();
      renderFiles(kind);
    }
    const total = SL.files.payloadSize([...S.sources.contoh.files, ...S.sources.kisi.files, ...S.sources.materi.files]);
    if (total > 14 * 1024 * 1024) toast('Total file cukup besar. Kalau gagal, kurangi jumlah file atau halaman PDF.', 5000);
    updateSupportSummary();
    updateHint();
  }

  function renderFiles(kind) {
    const holder = editors[kind].files;
    holder.innerHTML = S.sources[kind].files.map(f => `
      <div class="file" title="${esc(f.name)}">
        ${f.kind === 'image' ? `<img src="${f.preview}" alt="">` : `${icon('file')}<span>${esc(f.name)}</span>`}
        <button type="button" class="x" data-id="${f.id}" aria-label="Hapus ${esc(f.name)}">${icon('x')}</button>
      </div>`).join('');
    holder.querySelectorAll('.x').forEach(b => b.addEventListener('click', () => {
      S.sources[kind].files = S.sources[kind].files.filter(f => f.id !== b.dataset.id);
      renderFiles(kind);
      updateSupportSummary();
      updateHint();
    }));
  }

  function hasContent(kind) {
    const s = S.sources[kind];
    return Boolean(s.text.trim() || s.files.length);
  }

  function updateSupportSummary() {
    const m = S.sources.materi;
    const parts = [];
    if (m.files.length) parts.push(`${m.files.length} file`);
    if (m.text.trim()) parts.push('teks');
    $('supportSummary').textContent = parts.length ? `Terisi: ${parts.join(' + ')}` : 'Opsional, supaya isi soal sesuai materimu';
  }

  function setMode(mode) {
    S.mode = mode;
    document.querySelectorAll('.mode').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
    const primary = $('primaryHost');
    primary.innerHTML = '';
    primary.appendChild(editors[mode].el);
    const support = $('supportCard');
    if (mode === 'materi') support.hidden = true;
    else {
      support.hidden = false;
      $('supportHost').appendChild(editors.materi.el);
      editors.materi.el.querySelector('.src-head').hidden = true;
    }
    if (mode === 'materi') editors.materi.el.querySelector('.src-head').hidden = false;
    renderTipeChips();
    updateHint();
    saveDraft();
  }

  function renderTipeChips() {
    const allowIkuti = S.mode !== 'materi';
    const ikuti = allowIkuti && S.opts.ikuti;
    const wrap = $('optTipe');
    let html = allowIkuti ? `<button type="button" class="chip special ${ikuti ? 'on' : ''}" data-t="ikuti">Ikuti ${S.mode === 'contoh' ? 'contoh' : 'kisi-kisi'}</button>` : '';
    html += GEN.TYPE_KEYS.map(t => `<button type="button" class="chip ${!ikuti && S.opts.tipe.includes(t) ? 'on' : ''}" data-t="${t}">${GEN.TYPES[t]}</button>`).join('');
    wrap.innerHTML = html;
  }

  function bindOptions() {
    const o = S.opts;
    $('optMapel').value = o.mapel;
    $('optJenjang').value = o.jenjang;
    $('optJumlah').value = o.jumlah;
    $('optCek').checked = o.cekUlang;
    $('optCatatan').value = o.catatan;

    $('optMapel').addEventListener('input', e => { o.mapel = e.target.value; saveDraft(); });
    $('optJenjang').addEventListener('change', e => { o.jenjang = e.target.value; saveDraft(); });
    $('optCatatan').addEventListener('input', e => { o.catatan = e.target.value; saveDraft(); });
    $('optCek').addEventListener('change', e => { o.cekUlang = e.target.checked; saveDraft(); updateHint(); });

    const setJumlah = (v) => {
      o.jumlah = Math.max(1, Math.min(50, Math.round(Number(v) || 10)));
      $('optJumlah').value = o.jumlah;
      $('quickCounts').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.n) === o.jumlah));
      saveDraft();
      updateHint();
    };
    $('quickCounts').innerHTML = [10, 20, 40].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('');
    $('quickCounts').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJumlah(b.dataset.n); });
    document.querySelectorAll('.step').forEach(b => b.addEventListener('click', () => {
      const step = Number(b.dataset.step);
      const cur = o.jumlah;
      setJumlah(step > 0 ? (cur < 5 ? 5 : cur + 5) : Math.max(1, cur - 5));
    }));
    $('optJumlah').addEventListener('change', e => setJumlah(e.target.value));
    setJumlah(o.jumlah);

    $('optTipe').addEventListener('click', e => {
      const b = e.target.closest('.chip');
      if (!b) return;
      const t = b.dataset.t;
      if (t === 'ikuti') o.ikuti = !o.ikuti;
      else {
        if (o.ikuti && S.mode !== 'materi') { o.ikuti = false; o.tipe = [t]; }
        else if (o.tipe.includes(t)) { if (o.tipe.length > 1) o.tipe = o.tipe.filter(x => x !== t); }
        else o.tipe = GEN.TYPE_KEYS.filter(x => x === t || o.tipe.includes(x));
      }
      renderTipeChips();
      saveDraft();
    });

    bindSeg($('optTingkat'), () => o.tingkat, v => { o.tingkat = v; saveDraft(); });
    bindSeg($('optLatihan'), () => o.latihan, v => { o.latihan = v; saveDraft(); });
  }

  function bindSeg(el, get, set) {
    const paint = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === get()));
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      set(b.dataset.v);
      paint();
    });
    paint();
  }

  function updateHint() {
    const n = S.opts.jumlah;
    const batches = Math.ceil(n / 10);
    const est = Math.round((batches * (S.opts.cekUlang ? 50 : 30) + 15) / 10) * 10;
    let txt = `Perkiraan ±${est < 60 ? `${est} detik` : `${Math.round(est / 60)} menit`}`;
    if (!G.getKey()) txt = 'Atur API key Gemini dulu di Pengaturan (ikon kanan atas).';
    else if (!hasContent(S.mode)) txt = `Isi ${SRC_COPY[S.mode].title.toLowerCase()} dulu ya.`;
    $('generateHint').textContent = txt;
    $('keyDot').hidden = Boolean(G.getKey());
  }

  function bindPaste() {
    document.addEventListener('paste', e => {
      if (currentView !== 'create') return;
      const items = Array.from((e.clipboardData && e.clipboardData.items) || []).filter(i => i.type.startsWith('image/'));
      if (!items.length) return;
      e.preventDefault();
      const files = items.map(i => i.getAsFile()).filter(Boolean);
      addFiles(S.mode, files);
      toast('Gambar ditempel');
    });
  }

  // =====================================================================
  // PROSES MEMBUAT SOAL
  // =====================================================================
  const greeting = () => {
    const h = new Date().getHours();
    return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';
  };

  async function startGenerate() {
    if (S.gen && S.gen.running) {
      toast('Sora masih menyiapkan paket sebelumnya');
      if (S.session && S.session.setId === S.gen.setId) openQuiz();
      return;
    }
    if (!G.getKey()) { openSettings(); toast('Masukkan API key Gemini dulu'); return; }
    if (!hasContent(S.mode)) { toast(`Isi ${SRC_COPY[S.mode].title.toLowerCase()} dulu ya`); return; }

    const cfg = {
      mode: S.mode,
      sources: S.sources,
      jumlah: S.opts.jumlah,
      tipe: S.opts.tipe,
      ikuti: S.mode !== 'materi' && S.opts.ikuti,
      tingkat: S.opts.tingkat,
      mapel: S.opts.mapel.trim(),
      jenjang: S.opts.jenjang,
      catatan: S.opts.catatan.trim(),
      cekUlang: S.opts.cekUlang
    };
    const first = Math.min(cfg.jumlah, 5);
    const gen = S.gen = { running: true, setId: null, total: cfg.jumlah, first, abort: new AbortController() };

    // ---- layar progres ----
    show('progress');
    $('progSora').innerHTML = SL.sora.sora('think', { book: true });
    $('progTitle').textContent = 'Sora sedang menyusun soalmu';
    $('progText').textContent = 'Membaca sumbermu dulu…';
    $('progError').hidden = true;
    $('progMeta').textContent = '';
    const dots = $('progDots');
    dots.hidden = false;
    dots.innerHTML = '<i></i>'.repeat(first);
    const paintDots = (writing, ready) => dots.querySelectorAll('i').forEach((d, k) => {
      d.className = k < ready ? 'ready' : k < writing ? 'writing' : '';
    });
    const steps = $('progSteps');
    steps.hidden = false;
    steps.querySelector('[data-step=write]').textContent = cfg.jumlah > first ? `Menulis ${first} soal pertama` : `Menulis ${first} soal`;
    steps.querySelector('[data-step=ready]').textContent = cfg.jumlah > first ? `Langsung dikerjakan, ${cfg.jumlah - first} soal lainnya menyusul` : 'Siap dikerjakan';
    steps.querySelectorAll('li').forEach(li => { li.className = ''; });
    steps.querySelector('[data-step=verify]').classList.toggle('skip', !cfg.cekUlang);
    const markStep = (step) => {
      const order = ['write', 'verify', 'ready'];
      steps.querySelectorAll('li').forEach(li => {
        if (li.classList.contains('skip')) return;
        const i = order.indexOf(li.dataset.step), p = order.indexOf(step);
        li.className = i < p ? 'done' : i === p ? 'active' : '';
      });
    };
    markStep('write');
    $('progActions').innerHTML = '<button class="btn ghost" id="btnCancel" type="button">Batalkan</button>';
    $('btnCancel').addEventListener('click', () => gen.abort.abort());

    let tipIdx = Math.floor(Math.random() * SL.sora.TIPS.length);
    const showTip = () => { $('progTip').innerHTML = `<strong>Tips:</strong> ${SL.sora.TIPS[tipIdx++ % SL.sora.TIPS.length]}`; };
    showTip();
    const tipTimer = setInterval(() => { if (!gen.setId) showTip(); }, 8000);

    const t0 = Date.now();
    const clock = setInterval(() => {
      if (gen.setId) return;
      if (!$('progMeta').dataset.wait) $('progMeta').textContent = `${fmtTime((Date.now() - t0) / 1000)}`;
    }, 1000);

    const onProgress = (p) => {
      if (gen.setId) { if (currentView === 'quiz') refreshQuizChrome(); return; } // sudah mengerjakan → cukup perbarui header
      if (p.phase === 'wait') {
        const meta = $('progMeta');
        if (p.wait > 0) { meta.dataset.wait = '1'; meta.textContent = `Gemini minta jeda sebentar. Lanjut otomatis dalam ${p.wait} detik…`; }
        else delete meta.dataset.wait;
        return;
      }
      if (p.phase === 'write') {
        markStep('write');
        if (p.writing > 0) $('progText').textContent = `Menulis soal ke-${Math.min(p.writing, first)} dari ${first}…`;
        paintDots(p.writing, 0);
      } else if (p.phase === 'verify') {
        markStep('verify');
        paintDots(first, 0);
        $('progText').textContent = 'Mengecek ulang kunci jawabannya, biar nggak ada yang keliru…';
      }
    };

    const onBatch = (fresh, info) => {
      if (!gen.setId) {
        paintDots(first, first);
        markStep('ready');
        const set = { id: `s${Date.now()}`, title: info.title, createdAt: Date.now(), mode: cfg.mode, mapel: cfg.mapel, questions: fresh, attempts: [] };
        saveSet(set);
        gen.setId = set.id;
        startSession(set, null, S.opts.latihan);
        if (info.total > info.ready) toast(`Yuk mulai! ${info.total - info.ready} soal lainnya menyusul sambil kamu mengerjakan`, 4200);
        return;
      }
      const set = findSet(gen.setId);
      if (!set) return;
      set.questions.push(...fresh);
      saveSet(set);
      const ss = S.session;
      if (ss && ss.setId === set.id && !ss.isRetry && !ss.finished) {
        fresh.forEach(q => {
          ss.questions.push(q); ss.answers.push(null); ss.checked.push(false);
          ss.self.push(null); ss.ai.push(null); ss.flagged.push(false);
        });
        persistSession();
      }
      if (currentView === 'quiz') refreshQuizChrome();
      if (currentView === 'create') renderResume();
    };

    try {
      const res = await GEN.run(cfg, { signal: gen.abort.signal, onProgress, onBatch });
      gen.running = false;
      const st = res.stats || {};
      if (st.made < st.requested) toast(`${st.made} dari ${st.requested} soal lolos pengecekan`, 4000);
      else toast(`Semua ${st.made} soal sudah siap`);
    } catch (e) {
      gen.running = false;
      if (!gen.setId) {
        if (e.kind === 'cancel') { show('create'); toast('Dibatalkan'); }
        else showGenerateError(e);
      } else if (e.kind !== 'cancel') {
        toast(`Sebagian soal gagal dibuat: ${e.message}`, 5000);
      }
    } finally {
      clearInterval(clock);
      clearInterval(tipTimer);
      delete $('progMeta').dataset.wait;
      if (currentView === 'quiz') refreshQuizChrome();
      if (currentView === 'create') renderResume();
    }
  }

  function showGenerateError(e) {
    $('progSora').innerHTML = SL.sora.sora('calm');
    $('progTitle').textContent = 'Belum berhasil';
    $('progSteps').hidden = true;
    $('progDots').hidden = true;
    $('progText').textContent = 'Maaf, ada kendala waktu membuat soal. Coba lagi ya.';
    $('progMeta').textContent = '';
    const box = $('progError');
    box.hidden = false;
    box.innerHTML = `<strong>Terjadi kendala</strong>${esc(e.message)}`;
    const acts = [];
    if (e.kind === 'key') acts.push('<button class="btn primary" id="btnFixKey" type="button">Atur API key</button>');
    else acts.push('<button class="btn primary" id="btnRetry" type="button">Coba lagi</button>');
    acts.push('<button class="btn ghost" id="btnBack" type="button">Kembali</button>');
    $('progActions').innerHTML = acts.join('');
    $('btnFixKey') && $('btnFixKey').addEventListener('click', () => { show('create'); openSettings(); });
    $('btnRetry') && $('btnRetry').addEventListener('click', startGenerate);
    $('btnBack').addEventListener('click', () => show('create'));
  }

  // =====================================================================
  // Penyimpanan paket soal
  // =====================================================================
  const getSets = () => ls.get(K.sets, []);
  function saveSet(set) {
    let sets = getSets().filter(x => x.id !== set.id);
    sets.unshift(set);
    sets = sets.slice(0, 60);
    while (!ls.set(K.sets, sets) && sets.length > 1) sets.pop(); // penyimpanan penuh → buang yang terlama
  }
  const findSet = (id) => getSets().find(x => x.id === id);

  // =====================================================================
  // MENGERJAKAN SOAL
  // =====================================================================
  function startSession(set, subset, mode) {
    const idxs = subset || set.questions.map((_, i) => i);
    S.session = {
      setId: set.id,
      title: set.title,
      questions: idxs.map(i => set.questions[i]),
      mode: mode || 'latihan',
      idx: 0,
      answers: idxs.map(() => null),
      checked: idxs.map(() => false),
      self: idxs.map(() => null),
      ai: idxs.map(() => null),
      flagged: idxs.map(() => false),
      elapsed: 0,
      finished: false,
      isRetry: Boolean(subset)
    };
    persistSession();
    openQuiz();
  }

  const persistSession = () => { if (S.session) ls.set(K.session, S.session); };

  let tick;
  function openQuiz() {
    show('quiz');
    $('navGrid').hidden = true;
    $('quizTitle').textContent = S.session.title;
    renderQuestion();
    clearInterval(tick);
    let last = Date.now();
    tick = setInterval(() => {
      if (currentView !== 'quiz' || document.hidden || !S.session) { last = Date.now(); return; }
      const now = Date.now();
      S.session.elapsed += (now - last) / 1000;
      last = now;
      $('quizTimer').textContent = fmtTime(S.session.elapsed);
      if (Math.floor(S.session.elapsed) % 10 === 0) persistSession();
    }, 1000);
  }

  const isAnswered = (q, a) => {
    if (a == null) return false;
    if (q.tipe === 'pg') return Number.isInteger(a);
    if (q.tipe === 'pg_kompleks') return Array.isArray(a) && a.length > 0;
    if (q.tipe === 'benar_salah') return Array.isArray(a) && a.some(v => v !== null && v !== undefined);
    return String(a).trim().length > 0;
  };

  const normAns = (s) => String(s || '').toLowerCase()
    .replace(/\$|\\text\{([^}]*)\}/g, '$1').replace(/[\s.,;:'"`()[\]{}]/g, '');
  const numVal = (s) => {
    const m = String(s || '').replace(/\s/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.').match(/^-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  };

  /** Skor 0..1, atau null untuk uraian yang belum dinilai */
  function scoreOf(q, a, self, ai) {
    switch (q.tipe) {
      case 'pg': return a === q.kunciOpsi[0] ? 1 : 0;
      case 'pg_kompleks': {
        const picked = Array.isArray(a) ? a : [];
        const hit = picked.filter(x => q.kunciOpsi.includes(x)).length;
        const wrong = picked.length - hit;
        return Math.max(0, (hit - wrong) / q.kunciOpsi.length);
      }
      case 'benar_salah': {
        const arr = Array.isArray(a) ? a : [];
        return q.kunciBS.filter((v, i) => arr[i] === v).length / q.kunciBS.length;
      }
      case 'isian': {
        if (self != null) return self;
        const keys = [q.kunciTeks, ...(q.alternatif || [])];
        const an = normAns(a);
        if (!an) return 0;
        if (keys.some(k => normAns(k) === an)) return 1;
        const av = numVal(a);
        if (av !== null && keys.some(k => { const kv = numVal(k); return kv !== null && Math.abs(kv - av) <= Math.abs(kv) * 1e-3 + 1e-9; })) return 1;
        return ai != null ? ai.skor / 100 : 0;
      }
      case 'uraian':
        if (self != null) return self;
        if (ai != null) return ai.skor / 100;
        return isAnswered(q, a) ? null : 0;
    }
    return 0;
  }

  const sessionScore = (ss, i) => scoreOf(ss.questions[i], ss.answers[i], ss.self[i], ss.ai[i]);

  function renderQuestion() {
    const ss = S.session;
    const i = ss.idx;
    const q = ss.questions[i];
    const a = ss.answers[i];
    const locked = ss.finished || ss.checked[i];
    const total = ss.questions.length + pendingCount(ss);

    let body = `<div class="qmeta">
      <span class="tag num">${i + 1}/${total}</span>
      <span class="tag">${GEN.TYPES[q.tipe]}</span>
      ${q.topik ? `<span class="tag">${esc(q.topik)}</span>` : ''}
      <span class="tag">${esc(q.tingkat)}</span>
    </div>`;
    if (q.stimulus) body += `<div class="stimulus rich">${rich(q.stimulus)}</div>`;
    body += `<div class="qtext rich">${rich(q.pertanyaan)}</div>`;
    body += answerUI(q, a, locked);

    if (!locked && ss.mode === 'latihan' && q.tipe !== 'pg') {
      const label = q.tipe === 'uraian' ? 'Lihat kunci' : 'Cek jawaban';
      body += `<div class="check-row"><button type="button" class="btn ghost" id="btnCheck" ${isAnswered(q, a) ? '' : 'disabled'}>${label}</button></div>`;
    }
    if (locked && (ss.mode === 'latihan' || ss.finished)) body += feedbackUI(q, i);

    const card = $('qCard');
    card.innerHTML = body;
    typeset(card);
    bindAnswerUI(q, i);
    refreshQuizChrome();
  }

  const genFor = (ss) => (S.gen && S.gen.running && ss && S.gen.setId === ss.setId && !ss.isRetry && !ss.finished ? S.gen : null);
  const pendingCount = (ss) => { const g = genFor(ss); return g ? Math.max(0, g.total - ss.questions.length) : 0; };

  /** Header, progres, dan tombol navigasi; aman dipanggil kapan saja tanpa mengganggu jawaban yang sedang diketik. */
  function refreshQuizChrome() {
    const ss = S.session;
    if (!ss) return;
    const i = ss.idx, n = ss.questions.length, pend = pendingCount(ss), total = n + pend;
    const answeredCount = ss.questions.filter((qq, k) => isAnswered(qq, ss.answers[k])).length;
    $('quizTitle').textContent = ss.title;
    $('quizMeta').textContent = `${answeredCount}/${total} dijawab · ${ss.mode === 'latihan' ? 'Mode latihan' : 'Mode ujian'}`;
    $('quizBar').style.width = `${((i + 1) / total) * 100}%`;
    $('quizTimer').textContent = fmtTime(ss.elapsed);
    const pill = $('quizGen');
    pill.hidden = !pend;
    pill.textContent = pend ? `Sora masih menyiapkan ${pend} soal lagi` : '';
    const tagNum = $('qCard').querySelector('.tag.num');
    if (tagNum) tagNum.textContent = `${i + 1}/${total}`;
    $('btnFlag').classList.toggle('on', ss.flagged[i]);
    $('btnPrev').disabled = i === 0;
    const nextBtn = $('btnNext');
    nextBtn.disabled = false;
    if (i < n - 1) nextBtn.innerHTML = `Berikutnya ${icon('chevron-right')}`;
    else if (pend) { nextBtn.innerHTML = 'Menunggu soal berikutnya…'; nextBtn.disabled = true; }
    else nextBtn.innerHTML = `${ss.finished ? 'Lihat hasil' : 'Selesai'} ${icon('check')}`;
    if (!$('navGrid').hidden) renderNavGrid();
  }

  function answerUI(q, a, locked) {
    const showKey = locked && (S.session.mode === 'latihan' || S.session.finished);
    if (q.tipe === 'pg' || q.tipe === 'pg_kompleks') {
      const multi = q.tipe === 'pg_kompleks';
      const sel = multi ? (a || []) : (a == null ? [] : [a]);
      const note = multi ? '<p class="hint" style="margin:-8px 0 10px">Jawaban benar bisa lebih dari satu.</p>' : '';
      return note + '<div class="opts">' + q.opsi.map((o, k) => {
        let cls = 'opt' + (multi ? ' multi' : '');
        const isSel = sel.includes(k), isKey = q.kunciOpsi.includes(k);
        if (showKey) { if (isKey) cls += ' right'; else if (isSel) cls += ' wrong'; }
        else if (isSel) cls += ' sel';
        return `<button type="button" class="${cls}" data-k="${k}" ${locked ? 'disabled' : ''}>
          <span class="key">${LETTERS[k]}</span><span class="txt rich">${rich(o)}</span></button>`;
      }).join('') + '</div>';
    }
    if (q.tipe === 'benar_salah') {
      const arr = a || [];
      return '<div class="bs">' + q.pernyataan.map((p, k) => {
        const v = arr[k];
        let cls = 'bs-row';
        if (showKey && v !== undefined && v !== null) cls += v === q.kunciBS[k] ? ' right' : ' wrong';
        return `<div class="${cls}">
          <span class="txt rich">${rich(p)}${showKey ? `<br><span class="bs-key">Kunci: ${q.kunciBS[k] ? 'Benar' : 'Salah'}</span>` : ''}</span>
          <span class="bs-btns">
            <button type="button" data-k="${k}" data-v="1" class="${v === true ? 'sel' : ''}" ${locked ? 'disabled' : ''}>Benar</button>
            <button type="button" data-k="${k}" data-v="0" class="${v === false ? 'sel' : ''}" ${locked ? 'disabled' : ''}>Salah</button>
          </span></div>`;
      }).join('') + '</div>';
    }
    if (q.tipe === 'isian') {
      return `<input type="text" class="answer-input" id="ansText" placeholder="Tulis jawabanmu…" value="${esc(a || '')}" ${locked ? 'disabled' : ''} autocomplete="off" />`;
    }
    return `<textarea class="answer-input" id="ansText" rows="6" placeholder="Tulis jawabanmu…" ${locked ? 'disabled' : ''}>${esc(a || '')}</textarea>`;
  }

  function verdictOf(score) {
    if (score === null) return { cls: '', label: 'Nilai sendiri jawabanmu', icon: '' };
    if (score >= 0.999) return { cls: 'ok', label: 'Benar', icon: icon('check') };
    if (score > 0) return { cls: 'mid', label: `Sebagian benar (${Math.round(score * 100)}%)`, icon: '' };
    return { cls: 'bad', label: 'Belum tepat', icon: icon('x') };
  }

  function keyText(q) {
    if (q.tipe === 'pg' || q.tipe === 'pg_kompleks') return q.kunciOpsi.map(k => `${LETTERS[k]}. ${q.opsi[k]}`).join('<br>');
    if (q.tipe === 'benar_salah') return '';
    return rich(q.kunciTeks) + (q.alternatif && q.alternatif.length ? `<br><small class="hint">Juga diterima: ${q.alternatif.map(esc).join(', ')}</small>` : '');
  }

  function feedbackUI(q, i) {
    const ss = S.session;
    const score = sessionScore(ss, i);
    const v = verdictOf(score);
    let html = `<div class="feedback ${v.cls}"><div class="verdict">${v.icon}${v.label}</div>`;
    const kt = keyText(q);
    if (kt && !(q.tipe === 'pg' && score === 1)) html += `<div class="label">${q.tipe === 'uraian' ? 'Jawaban model' : 'Kunci'}</div><div class="rich">${kt}</div>`;
    if (ss.ai[i] && ss.ai[i].umpanBalik) html += `<div class="label">Penilaian AI · ${ss.ai[i].skor}</div><div>${esc(ss.ai[i].umpanBalik)}</div>`;
    if (q.pembahasan) html += `<div class="label">Pembahasan</div><div class="rich">${rich(q.pembahasan)}</div>`;
    if (q.tipe === 'uraian' || (q.tipe === 'isian' && score !== 1)) {
      const cur = ss.self[i];
      html += `<div class="label">${q.tipe === 'uraian' ? 'Menurutmu jawabanmu…' : 'Ternyata jawabanmu juga benar?'}</div><div class="self" data-i="${i}">
        ${q.tipe === 'uraian'
          ? `<button type="button" data-v="1" class="${cur === 1 ? 'on' : ''}">Sudah benar</button>
             <button type="button" data-v="0.5" class="${cur === 0.5 ? 'on' : ''}">Sebagian</button>
             <button type="button" data-v="0" class="${cur === 0 ? 'on' : ''}">Belum</button>`
          : `<button type="button" data-v="1" class="${cur === 1 ? 'on' : ''}">Hitung benar</button>`}
      </div>`;
    }
    return html + '</div>';
  }

  function bindSelfButtons(root, after) {
    root.querySelectorAll('.self').forEach(box => box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const i = Number(box.dataset.i);
      const v = Number(b.dataset.v);
      S.session.self[i] = S.session.self[i] === v ? null : v;
      persistSession();
      after();
    }));
  }

  function bindAnswerUI(q, i) {
    const ss = S.session;
    const card = $('qCard');
    const locked = ss.finished || ss.checked[i];
    bindSelfButtons(card, renderQuestion);
    if (locked) return;

    const commit = (val, rerender = true) => {
      ss.answers[i] = val;
      persistSession();
      if (rerender) renderQuestion();
    };

    if (q.tipe === 'pg') {
      card.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
        if (ss.mode === 'latihan') ss.checked[i] = true;
        commit(Number(b.dataset.k));
      }));
    } else if (q.tipe === 'pg_kompleks') {
      card.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
        const k = Number(b.dataset.k);
        const cur = new Set(ss.answers[i] || []);
        cur.has(k) ? cur.delete(k) : cur.add(k);
        commit([...cur].sort((x, y) => x - y));
      }));
    } else if (q.tipe === 'benar_salah') {
      card.querySelectorAll('.bs-btns button').forEach(b => b.addEventListener('click', () => {
        const arr = (ss.answers[i] || q.pernyataan.map(() => null)).slice();
        const k = Number(b.dataset.k), v = b.dataset.v === '1';
        arr[k] = arr[k] === v ? null : v;
        commit(arr);
      }));
    } else {
      const inp = $('ansText');
      inp.addEventListener('input', () => {
        commit(inp.value, false);
        const btn = $('btnCheck');
        if (btn) btn.disabled = !inp.value.trim();
      });
      if (q.tipe === 'isian') inp.addEventListener('keydown', e => { if (e.key === 'Enter' && $('btnCheck') && inp.value.trim()) $('btnCheck').click(); });
    }
    const chk = $('btnCheck');
    if (chk) chk.addEventListener('click', () => { ss.checked[i] = true; persistSession(); renderQuestion(); });
  }

  function renderNavGrid() {
    const ss = S.session;
    const g = $('navGrid');
    g.innerHTML = ss.questions.map((q, k) => {
      let cls = '';
      if ((ss.mode === 'latihan' && ss.checked[k]) || ss.finished) {
        const sc = sessionScore(ss, k);
        cls = sc === null ? 'answered' : sc >= 0.999 ? 'right' : 'wrong';
      } else if (isAnswered(q, ss.answers[k])) cls = 'answered';
      if (k === ss.idx) cls += ' current';
      if (ss.flagged[k]) cls += ' flagged';
      return `<button type="button" class="${cls}" data-k="${k}">${k + 1}</button>`;
    }).join('') + Array.from({ length: pendingCount(ss) }, (_, j) => `<button type="button" class="pending" disabled>${ss.questions.length + j + 1}</button>`).join('');
  }

  function goTo(k) {
    const ss = S.session;
    ss.idx = Math.max(0, Math.min(ss.questions.length - 1, k));
    persistSession();
    renderQuestion();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function finishQuiz() {
    const ss = S.session;
    if (!ss.finished) {
      const unanswered = ss.questions.filter((q, k) => !isAnswered(q, ss.answers[k])).length;
      const pend = pendingCount(ss);
      const msg = pend
        ? `Sora masih menyiapkan ${pend} soal lagi. Selesai sekarang dengan ${ss.questions.length} soal? Soal sisanya tidak jadi dibuat.`
        : unanswered ? `Masih ada ${unanswered} soal yang belum dijawab. Selesaikan sekarang?` : 'Selesai dan lihat hasil?';
      if (!(await confirmBox(msg, 'Selesai'))) return;
      if (pend && S.gen) S.gen.abort.abort();
      ss.finished = true;
      recordAttempt();
    }
    persistSession();
    showResult();
  }

  function computeTotals(ss) {
    let sum = 0, graded = 0, right = 0, pending = 0;
    ss.questions.forEach((q, k) => {
      const sc = sessionScore(ss, k);
      if (sc === null) { pending++; return; }
      sum += sc; graded++;
      if (sc >= 0.999) right++;
    });
    return { pct: graded ? Math.round((sum / graded) * 100) : 0, right, graded, pending, total: ss.questions.length };
  }

  function recordAttempt() {
    const ss = S.session;
    const set = findSet(ss.setId);
    if (!set) return;
    const t = computeTotals(ss);
    set.attempts = [...(set.attempts || []), { at: Date.now(), pct: t.pct, right: t.right, total: t.total, sec: Math.round(ss.elapsed), partial: ss.isRetry }].slice(-20);
    saveSet(set);
  }

  function updateLastAttempt() {
    const ss = S.session;
    const set = findSet(ss.setId);
    if (!set || !set.attempts || !set.attempts.length) return;
    const t = computeTotals(ss);
    Object.assign(set.attempts[set.attempts.length - 1], { pct: t.pct, right: t.right });
    saveSet(set);
  }

  // =====================================================================
  // HASIL
  // =====================================================================
  let reviewFilter = 'all';
  function showResult() {
    show('result');
    renderResult();
  }

  function renderResult() {
    const ss = S.session;
    const t = computeTotals(ss);
    const ring = $('scoreRing');
    ring.style.setProperty('--p', t.pct);
    ring.style.setProperty('--c', t.pct >= 75 ? 'var(--ok)' : t.pct >= 50 ? 'var(--warn)' : 'var(--bad)');
    $('scoreValue').textContent = t.pct;
    $('scoreTitle').textContent = t.pct >= 85 ? 'Luar biasa!' : t.pct >= 70 ? 'Bagus sekali' : t.pct >= 50 ? 'Sudah lumayan' : 'Ayo coba lagi';
    $('scoreText').textContent = `${t.right} dari ${t.total} benar · ${fmtTime(ss.elapsed)}${t.pending ? ` · ${t.pending} uraian belum dinilai` : ''}`;

    const wrongIdx = ss.questions.map((_, k) => k).filter(k => { const s = sessionScore(ss, k); return s !== null && s < 0.999; });
    const acts = [`<button class="btn primary" id="btnRedo" type="button">${icon('refresh')} Ulangi</button>`];
    if (wrongIdx.length) acts.push(`<button class="btn ghost" id="btnRedoWrong" type="button">Latih ${wrongIdx.length} yang salah</button>`);
    acts.push(`<button class="btn ghost" id="btnNewSet" type="button">${icon('plus')} Paket baru</button>`);
    $('resultActions').innerHTML = acts.join('');
    $('btnRedo').addEventListener('click', () => { const set = findSet(ss.setId); set ? startSession(set, null, ss.mode) : toast('Paket tidak ditemukan'); });
    $('btnRedoWrong') && $('btnRedoWrong').addEventListener('click', () => {
      const set = findSet(ss.setId);
      if (!set) return toast('Paket tidak ditemukan');
      const ids = wrongIdx.map(k => set.questions.indexOf(set.questions.find(q => q.pertanyaan === ss.questions[k].pertanyaan && q.stimulus === ss.questions[k].stimulus))).filter(x => x >= 0);
      startSession(set, ids, 'latihan');
    });
    $('btnNewSet').addEventListener('click', () => { S.session = null; ls.del(K.session); show('create'); });

    // per topik
    const topics = {};
    ss.questions.forEach((q, k) => {
      const sc = sessionScore(ss, k);
      if (sc === null) return;
      const key = q.topik || 'Lainnya';
      topics[key] = topics[key] || { sum: 0, n: 0 };
      topics[key].sum += sc; topics[key].n++;
    });
    const tlist = Object.entries(topics).map(([name, v]) => ({ name, pct: Math.round(v.sum / v.n * 100), n: v.n })).sort((a, b) => a.pct - b.pct);
    const tc = $('topicCard');
    if (tlist.length > 1) {
      tc.hidden = false;
      tc.innerHTML = '<h2 class="card-title">Per topik</h2>' + tlist.slice(0, 8).map(x => `
        <div class="topic"><div class="topic-row"><span>${esc(x.name)}</span><span>${x.pct}% · ${x.n} soal</span></div>
        <div class="bar"><div class="bar-fill" style="width:${x.pct}%;background:${x.pct >= 75 ? 'var(--ok)' : x.pct >= 50 ? 'var(--warn)' : 'var(--bad)'}"></div></div></div>`).join('');
    } else tc.hidden = true;

    const weak = tlist.length > 1 && tlist[0].pct < 75 ? tlist[0].name : '';
    $('resultSora').innerHTML = SL.sora.sora(t.pct >= 85 ? 'cheer' : t.pct >= 60 ? 'happy' : 'calm');
    $('resultBubble').innerHTML = t.pct >= 85
      ? 'Keren! Kamu sudah menguasai materi ini. Coba naikkan kesulitannya ke <strong>HOTS</strong>.'
      : t.pct >= 70
        ? `Bagus! ${weak ? `Sedikit lagi di <strong>${esc(weak)}</strong>. ` : ''}Baca pembahasan soal yang salah supaya makin mantap.`
        : t.pct >= 50
          ? `Lumayan! ${weak ? `Fokus dulu ke <strong>${esc(weak)}</strong>, ` : 'Fokus ke soal yang salah, '}lalu ulangi latihannya.`
          : 'Nggak apa-apa, justru dari sini belajarnya dimulai. Baca pembahasannya pelan-pelan, lalu coba lagi.';

    // tombol nilai uraian dengan AI
    const essayIdx = ss.questions.map((q, k) => k).filter(k => {
      const q = ss.questions[k];
      return (q.tipe === 'uraian' || (q.tipe === 'isian' && sessionScore(ss, k) === 0)) && isAnswered(q, ss.answers[k]) && ss.self[k] == null && !ss.ai[k];
    });
    $('gradeBox').innerHTML = essayIdx.length && G.getKey()
      ? `<div class="card row wrap" style="justify-content:space-between"><span>${essayIdx.length} jawaban isian/uraian bisa dinilai AI.</span><button class="btn ghost" id="btnGrade" type="button">${icon('sparkle')} Nilai dengan AI</button></div>`
      : '';
    $('btnGrade') && $('btnGrade').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menilai…';
      try {
        const res = await GEN.grade(essayIdx.map(k => ({ q: ss.questions[k], answer: ss.answers[k] })));
        res.forEach((r, j) => { if (r) ss.ai[essayIdx[j]] = r; });
        persistSession();
        updateLastAttempt();
        renderResult();
        toast('Penilaian AI selesai');
      } catch (e) {
        toast(e.message, 4500);
        btn.disabled = false;
        btn.innerHTML = `${icon('sparkle')} Nilai dengan AI`;
      }
    });

    renderReview();
  }

  function renderReview() {
    const ss = S.session;
    const items = ss.questions.map((q, k) => k).filter(k => {
      if (reviewFilter === 'flag') return ss.flagged[k];
      if (reviewFilter === 'wrong') { const s = sessionScore(ss, k); return s === null || s < 0.999; }
      return true;
    });
    const list = $('reviewList');
    if (!items.length) { list.innerHTML = `<p class="empty">${reviewFilter === 'wrong' ? 'Tidak ada yang salah. Keren!' : 'Tidak ada soal yang ditandai.'}</p>`; return; }
    list.innerHTML = items.map(k => {
      const q = ss.questions[k];
      const a = ss.answers[k];
      const sc = sessionScore(ss, k);
      const badge = sc === null ? 'none' : sc >= 0.999 ? 'right' : sc > 0 ? 'mid' : 'wrong';
      let yours = '';
      if (q.tipe === 'pg') yours = a == null ? '—' : `${LETTERS[a]}. ${rich(q.opsi[a])}`;
      else if (q.tipe === 'pg_kompleks') yours = (a && a.length) ? a.map(x => `${LETTERS[x]}. ${rich(q.opsi[x])}`).join('<br>') : '—';
      else if (q.tipe === 'benar_salah') yours = q.pernyataan.map((p, j) => {
        const v = (a || [])[j];
        const ok = v === q.kunciBS[j];
        return `${ok ? '✓' : '✗'} ${rich(p)} <span class="hint">(kamu: ${v === true ? 'Benar' : v === false ? 'Salah' : '—'} · kunci: ${q.kunciBS[j] ? 'Benar' : 'Salah'})</span>`;
      }).join('<br>');
      else yours = a ? rich(a) : '—';

      const fb = feedbackUI(q, k);

      return `<details class="card review-item" data-k="${k}">
        <summary><span class="badge ${badge}">${k + 1}</span><span class="sum rich">${q.stimulus ? `<span class="hint">${rich(q.stimulus.slice(0, 140))}${q.stimulus.length > 140 ? '…' : ''}</span><br>` : ''}${rich(q.pertanyaan)}</span></summary>
        ${q.stimulus && q.stimulus.length > 140 ? `<div class="stimulus rich">${rich(q.stimulus)}</div>` : ''}
        ${q.opsi.length ? `<div class="rich" style="margin-bottom:10px">${q.opsi.map((o, j) => `<div>${LETTERS[j]}. ${rich(o)}</div>`).join('')}</div>` : ''}
        <div class="feedback"><div class="label" style="margin-top:0">Jawabanmu</div><div class="rich">${yours}</div></div>
        ${fb}
      </details>`;
    }).join('');
    list.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { if (d.open && !d.dataset.ts) { typeset(d); d.dataset.ts = '1'; } }, { once: false }));
    bindSelfButtons(list, () => { updateLastAttempt(); const open = [...list.querySelectorAll('details[open]')].map(d => d.dataset.k); renderResult(); open.forEach(k => { const d = list.querySelector(`details[data-k="${k}"]`); if (d) d.open = true; }); });
    // ringkasan pertanyaan juga bisa berisi rumus
    list.querySelectorAll('summary').forEach(typeset);
  }

  // =====================================================================
  // RIWAYAT
  // =====================================================================
  function renderResume() {
    const ss = S.session || ls.get(K.session, null);
    const el = $('resumeBanner');
    if (!ss || ss.finished || !ss.questions || !ss.questions.length) { el.hidden = true; return; }
    S.session = ss;
    const done = ss.questions.filter((q, k) => isAnswered(q, ss.answers[k])).length;
    el.hidden = false;
    const pend = pendingCount(ss);
    el.innerHTML = `<div><strong>${esc(ss.title)}</strong><small>${done}/${ss.questions.length + pend} dijawab · ${fmtTime(ss.elapsed)}${pend ? ` · ${pend} soal sedang dibuat` : ''}</small></div>
      <button class="btn primary" type="button" id="btnResume">${icon('play')} Lanjutkan</button>`;
    $('btnResume').addEventListener('click', openQuiz);
  }

  function renderHistory() {
    const sets = getSets();
    const list = $('historyList');
    if (!sets.length) { list.innerHTML = `<div class="empty"><div class="badge-sora">${SL.sora.sora('calm')}</div>Belum ada paket soal.<br>Buat yang pertama dari halaman depan.</div>`; return; }
    list.innerHTML = sets.map(s => {
      const full = (s.attempts || []).filter(a => !a.partial);
      const last = full[full.length - 1];
      const best = full.length ? Math.max(...full.map(a => a.pct)) : null;
      const modeName = { contoh: 'Dari contoh', kisi: 'Dari kisi-kisi', materi: 'Dari materi' }[s.mode] || '';
      return `<div class="card hist" data-id="${s.id}">
        <div class="hist-main">
          <strong>${esc(s.title)}</strong>
          <small>${s.questions.length} soal · ${modeName} · ${fmtDate(s.createdAt)}${full.length ? ` · ${full.length}× dikerjakan${best !== null ? `, terbaik ${best}` : ''}` : ''}</small>
        </div>
        ${last ? `<span class="hist-score" style="color:${last.pct >= 75 ? 'var(--ok)' : last.pct >= 50 ? 'var(--warn)' : 'var(--bad)'}">${last.pct}</span>` : ''}
        <button class="icon-btn" type="button" data-act="play" aria-label="Kerjakan">${icon('play')}</button>
        <button class="icon-btn" type="button" data-act="del" aria-label="Hapus">${icon('trash')}</button>
      </div>`;
    }).join('');
    list.querySelectorAll('.hist').forEach(row => row.addEventListener('click', async e => {
      const b = e.target.closest('button');
      const set = findSet(row.dataset.id);
      if (!set) return;
      if (b && b.dataset.act === 'del') {
        if (await confirmBox(`Hapus "${set.title}"?`, 'Hapus')) {
          ls.set(K.sets, getSets().filter(x => x.id !== set.id));
          const cur = ls.get(K.session, null);
          if (cur && cur.setId === set.id) { ls.del(K.session); S.session = null; }
          renderHistory();
        }
        return;
      }
      const cur = S.session;
      if (cur && !cur.finished && cur.setId !== set.id && cur.answers.some(x => x != null)) {
        if (!(await confirmBox(`Kamu masih mengerjakan "${cur.title}". Tinggalkan dan mulai paket ini?`, 'Mulai'))) return;
      }
      if (cur && !cur.finished && cur.setId === set.id) return openQuiz();
      startSession(set, null, S.opts.latihan);
    }));
  }

  // =====================================================================
  // PENGATURAN
  // =====================================================================
  let prefDraft = 'cepat';
  function openSettings() {
    $('setKey').value = G.getKey();
    $('setKey').type = 'password';
    $('testResult').textContent = '';
    prefDraft = G.getPref();
    $('setPref').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === prefDraft));
    $('dlgSettings').showModal();
  }

  function bindSettings() {
    $('setPref').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      prefDraft = b.dataset.v;
      $('setPref').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    });
    $('btnShowKey').addEventListener('click', () => { const k = $('setKey'); k.type = k.type === 'password' ? 'text' : 'password'; });
    $('btnTestKey').addEventListener('click', async () => {
      const out = $('testResult');
      const key = $('setKey').value.trim();
      if (!key) { out.textContent = 'Isi API key dulu.'; return; }
      G.setKey(key);
      G.setPref(prefDraft);
      out.textContent = 'Menguji…';
      try {
        const model = await G.testConnection();
        out.textContent = `✓ Terhubung (${model})`;
        out.style.color = 'var(--ok)';
      } catch (e) {
        out.textContent = e.message;
        out.style.color = 'var(--bad)';
      }
      updateHint();
    });
    $('btnSaveSettings').addEventListener('click', () => {
      G.setKey($('setKey').value.trim());
      G.setPref(prefDraft);
      updateHint();
      toast('Pengaturan disimpan');
    });
    $('btnClearData').addEventListener('click', async () => {
      if (!(await confirmBox('Hapus semua riwayat paket soal? Tindakan ini tidak bisa dibatalkan.', 'Hapus semua'))) return;
      ls.del(K.sets); ls.del(K.session); S.session = null;
      $('dlgSettings').close();
      show('create');
      toast('Riwayat dihapus');
    });
  }

  // =====================================================================
  // Mulai
  // =====================================================================
  function initHero() {
    $('greeting').textContent = greeting();
    const box = $('heroSora');
    box.innerHTML = SL.sora.sora('calm');
    let k = Math.floor(Math.random() * SL.sora.TIPS.length);
    const tip = () => {
      box.innerHTML = SL.sora.sora('happy');
      $('heroBubble').innerHTML = SL.sora.TIPS[k++ % SL.sora.TIPS.length];
      clearTimeout(box._t);
      box._t = setTimeout(() => { box.innerHTML = SL.sora.sora('calm'); }, 1600);
    };
    box.addEventListener('click', tip);
    box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tip(); } });
  }

  function init() {
    loadDraft();
    initHero();
    hydrateIcons();
    ['contoh', 'kisi', 'materi'].forEach(buildEditor);
    bindOptions();
    bindSettings();
    bindPaste();
    updateSupportSummary();
    setMode(S.mode);

    document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    $('btnGenerate').addEventListener('click', startGenerate);
    $('btnSettings').addEventListener('click', openSettings);
    $('btnHistory').addEventListener('click', () => { if (currentView !== 'progress') show('history'); });
    $('btnHistoryBack').addEventListener('click', () => show('create'));
    $('btnHome').addEventListener('click', () => { if (currentView !== 'progress') show('create'); });

    $('btnPrev').addEventListener('click', () => goTo(S.session.idx - 1));
    $('btnNext').addEventListener('click', () => {
      const ss = S.session;
      if (ss.idx === ss.questions.length - 1) finishQuiz();
      else goTo(ss.idx + 1);
    });
    $('btnFlag').addEventListener('click', () => {
      const ss = S.session;
      ss.flagged[ss.idx] = !ss.flagged[ss.idx];
      persistSession();
      $('btnFlag').classList.toggle('on', ss.flagged[ss.idx]);
      if (!$('navGrid').hidden) renderNavGrid();
    });
    $('btnGrid').addEventListener('click', () => {
      const g = $('navGrid');
      g.hidden = !g.hidden;
      if (!g.hidden) renderNavGrid();
    });
    $('navGrid').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) goTo(Number(b.dataset.k));
    });
    $('btnQuizExit').addEventListener('click', () => {
      persistSession();
      if (S.session && S.session.finished) showResult();
      else { show('create'); toast('Progres tersimpan'); }
    });
    bindSeg($('reviewFilter'), () => reviewFilter, v => { reviewFilter = v; renderReview(); });

    document.addEventListener('keydown', e => {
      if (currentView !== 'quiz' || /input|textarea/i.test(document.activeElement.tagName)) return;
      if (e.key === 'ArrowRight') $('btnNext').click();
      if (e.key === 'ArrowLeft' && !$('btnPrev').disabled) $('btnPrev').click();
      const q = S.session && S.session.questions[S.session.idx];
      if (q && q.tipe === 'pg') {
        const k = 'abcdefgh'.indexOf(e.key.toLowerCase());
        const btn = k >= 0 && $('qCard').querySelector(`.opt[data-k="${k}"]:not(:disabled)`);
        if (btn) btn.click();
      }
    });
    window.addEventListener('pagehide', persistSession);
    document.addEventListener('visibilitychange', () => { if (document.hidden) persistSession(); });

    S.session = ls.get(K.session, null);
    show('create');
    // KaTeX dimuat async; render ulang bila sudah siap saat soal sedang tampil
    window.addEventListener('load', () => { if (currentView === 'quiz') renderQuestion(); });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
