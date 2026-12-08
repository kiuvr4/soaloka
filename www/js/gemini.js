/* soaloka — klien Gemini API
 * Tugasnya: memilih model yang tersedia, mengirim request, dan menangani error
 * (kuota, server sibuk, model hilang, timeout) supaya pemanggil cukup menerima
 * data JSON yang sudah rapi atau satu error yang jelas. */
window.SL = window.SL || {};

SL.gemini = (() => {
  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const KEYS_STORE = 'soaloka.apiKeys';
  const OLD_KEY_STORE = 'soaloka.apiKey';
  const PREF_STORE = 'soaloka.modelPref';
  const MODEL_CACHE = 'soaloka.models.v3';
  const CACHE_TTL = 12 * 60 * 60 * 1000;
  const FALLBACK_MODELS = ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash', 'gemma-3-27b-it'];
  const TIMEOUT_MS = 180000;

  class AIError extends Error {
    constructor(message, kind, extra = {}) {
      super(message);
      this.kind = kind;
      Object.assign(this, extra);
    }
  }

  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
    set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* abaikan */ } }
  };

  // ---------- Kuota: reset tiap tengah malam waktu Pasifik (± 14.00–15.00 WIB) ----------
  function nextResetAt(now = Date.now()) {
    try {
      const f = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Los_Angeles', hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'
      });
      const p = Object.fromEntries(f.formatToParts(new Date(now)).map(x => [x.type, Number(x.value)]));
      const ptAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
      const offset = ptAsUtc - Math.floor(now / 1000) * 1000;
      return Date.UTC(p.year, p.month - 1, p.day + 1) - offset;
    } catch {
      return now + 24 * 60 * 60 * 1000;
    }
  }
  const quotaDay = (now = Date.now()) => String(nextResetAt(now));

  // ---------- Kumpulan API key ----------
  // Tiap key menyimpan statusnya sendiri: tidak valid, kuota harian habis per
  // model, jeda rate-limit, dan jumlah request hari ini. Saat satu key habis,
  // permintaan otomatis pindah ke key berikutnya.
  function loadKeys() {
    let list = [];
    try { list = JSON.parse(store.get(KEYS_STORE) || '[]'); } catch { list = []; }
    if (!Array.isArray(list)) list = [];
    const old = store.get(OLD_KEY_STORE).trim();
    if (old && !list.some(k => k.key === old)) {
      list.unshift({ key: old });
      store.set(OLD_KEY_STORE, '');
      saveKeys(list);
    }
    const day = quotaDay();
    return list.filter(k => k && typeof k.key === 'string' && k.key.trim()).map(k => {
      const sameDay = k.day === day;
      return {
        key: k.key.trim(),
        invalid: k.invalid || '',
        day,
        used: sameDay ? (k.used | 0) : 0,
        exhausted: sameDay && k.exhausted && typeof k.exhausted === 'object' ? k.exhausted : {},
        coolUntil: Number(k.coolUntil) || 0
      };
    });
  }
  function saveKeys(list) { store.set(KEYS_STORE, JSON.stringify(list)); }
  function updateKey(key, fn) {
    const list = loadKeys();
    const k = list.find(x => x.key === key);
    if (!k) return;
    fn(k);
    saveKeys(list);
  }

  const markInvalid = (key, why) => updateKey(key, k => { k.invalid = why || 'tidak valid'; });
  const markExhausted = (key, model) => updateKey(key, k => { k.exhausted[model] = true; });
  const markCool = (key, sec) => updateKey(key, k => { k.coolUntil = Date.now() + sec * 1000; });
  const countUse = (key) => updateKey(key, k => { k.used++; k.invalid = ''; });

  const getKeys = () => loadKeys();
  /** Simpan daftar key baru (urutan dipertahankan, status key lama tetap). */
  function setKeys(keys) {
    const old = new Map(loadKeys().map(k => [k.key, k]));
    const seen = new Set();
    const list = [];
    keys.map(k => String(k || '').trim()).filter(Boolean).forEach(key => {
      if (seen.has(key)) return;
      seen.add(key);
      list.push(old.get(key) || { key, day: quotaDay(), used: 0, exhausted: {}, coolUntil: 0, invalid: '' });
    });
    saveKeys(list);
    if (!list.length) store.set(MODEL_CACHE, '');
  }
  const hasKey = () => loadKeys().some(k => !k.invalid);
  /** Kompatibilitas: key pertama yang masih bisa dipakai. */
  const getKey = () => { const k = loadKeys().find(x => !x.invalid); return k ? k.key : ''; };
  const getPref = () => store.get(PREF_STORE) || 'cepat';
  const setPref = (p) => { if (p !== getPref()) store.set(MODEL_CACHE, ''); store.set(PREF_STORE, p); };

  // Bagi beban: tiap permintaan mulai dari key yang berbeda (round-robin).
  let rr = 0;
  function keyOrder(model) {
    const list = loadKeys().filter(k => !k.invalid && !k.exhausted[model]);
    if (!list.length) return [];
    const start = rr++ % list.length;
    const rot = [...list.slice(start), ...list.slice(0, start)];
    const now = Date.now();
    // key yang sedang kena jeda rate-limit ditaruh paling belakang
    return [...rot.filter(k => k.coolUntil <= now), ...rot.filter(k => k.coolUntil > now)].map(k => k.key);
  }

  // ---------- Pemilihan model ----------
  // Kuota gratis dihitung TERPISAH untuk tiap model. Flash kuotanya kecil
  // (puluhan request/hari), Flash-Lite jauh lebih besar (ratusan), dan Gemma
  // paling longgar (ribuan). Dengan memakai semuanya sebagai cadangan
  // berurutan, satu key bisa dipakai jauh lebih lama.
  const EXCLUDE = /image|tts|audio|live|embed|robotics|computer|nano|aqa|learnlm|vision|native|exp-|-exp|thinking|deep-research|customtools/i;

  function scoreModel(name) {
    const m = name.match(/^gemini-(\d+(?:\.\d+)?)-/);
    let v = m ? parseFloat(m[1]) : 0;
    if (/-latest$/.test(name)) v = 2.9; // alias ke versi stabil terbaru
    if (/preview/.test(name)) v -= 0.05;
    if (/\d{2}-\d{4}$|-\d{3}$/.test(name)) v -= 0.01; // versi bertanggal
    return v;
  }
  function scoreGemma(name) {
    const v = parseFloat((name.match(/^gemma-(\d+(?:\.\d+)?)/) || [])[1]) || 0;
    const size = parseFloat((name.match(/-(\d+)b-/) || [])[1]) || 0;
    return v * 1000 + size;
  }
  const isGemma = (m) => /^gemma-/.test(m);

  function rankModels(names, pref) {
    const usable = names.filter(n => /^gemini-/.test(n) && /flash|pro/.test(n) && !EXCLUDE.test(n));
    const byScore = (a, b) => scoreModel(b) - scoreModel(a);
    const lite = usable.filter(n => /flash-lite/.test(n)).sort(byScore);
    const flash = usable.filter(n => /flash/.test(n) && !/lite/.test(n)).sort(byScore);
    const pro = usable.filter(n => /pro/.test(n)).sort(byScore);
    // Gemma: hanya varian instruksi (-it) yang cukup besar untuk menyusun soal
    const gemma = names.filter(n => isGemma(n) && /-it$/.test(n) && !/-e\d+b-|-1b-|-2b-|-4b-|embed/.test(n))
      .sort((a, b) => scoreGemma(b) - scoreGemma(a));
    const ordered = pref === 'teliti'
      ? [...pro.slice(0, 1), ...flash.slice(0, 2), ...lite.slice(0, 2), ...gemma.slice(0, 2)]
      : [...lite.slice(0, 2), ...flash.slice(0, 2), ...gemma.slice(0, 2)];
    return ordered.length ? [...new Set(ordered)] : FALLBACK_MODELS;
  }

  async function listModels(key, signal) {
    const res = await fetch(`${BASE}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key }, signal });
    if (!res.ok) {
      const body = await res.text();
      if (res.status === 400 || res.status === 401 || res.status === 403) throw keyError(body);
      throw new AIError('Gagal mengambil daftar model.', 'server');
    }
    const data = await res.json();
    return (data.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace(/^models\//, ''));
  }

  async function getModelChain({ refresh = false, signal } = {}) {
    const pref = getPref();
    if (!refresh) {
      try {
        const c = JSON.parse(store.get(MODEL_CACHE) || 'null');
        if (c && c.pref === pref && Date.now() - c.at < CACHE_TTL && c.chain.length) return c.chain;
      } catch { /* cache rusak */ }
    }
    // Daftar model tidak memakai kuota generate, jadi aman dicoba ke tiap key.
    for (const k of loadKeys().filter(x => !x.invalid)) {
      try {
        const chain = rankModels(await listModels(k.key, signal), pref);
        store.set(MODEL_CACHE, JSON.stringify({ pref, at: Date.now(), chain }));
        return chain;
      } catch (e) {
        if (e.kind === 'cancel' || (signal && signal.aborted)) throw new AIError('Dibatalkan.', 'cancel');
        if (e.kind === 'key') { markInvalid(k.key, e.message); continue; }
        if (e.kind === 'blocked') throw e;
        break; // offline sesaat: pakai daftar cadangan tanpa disimpan
      }
    }
    return FALLBACK_MODELS;
  }

  function promoteModel(model) {
    try {
      const c = JSON.parse(store.get(MODEL_CACHE) || 'null');
      if (!c) return;
      c.chain = [model, ...c.chain.filter(m => m !== model)];
      store.set(MODEL_CACHE, JSON.stringify(c));
    } catch { /* abaikan */ }
  }

  function dropModel(model) {
    try {
      const c = JSON.parse(store.get(MODEL_CACHE) || 'null');
      if (!c) return;
      c.chain = c.chain.filter(m => m !== model);
      store.set(MODEL_CACHE, JSON.stringify(c));
    } catch { /* abaikan */ }
  }

  // ---------- Helper error ----------
  function parseErr(body) {
    try { return JSON.parse(body).error || {}; } catch { return { message: body || '' }; }
  }

  function keyError(body) {
    const e = parseErr(body);
    const msg = (e.message || '').toLowerCase();
    if (msg.includes('location')) return new AIError('Gemini API belum tersedia di lokasimu saat ini.', 'blocked');
    if (msg.includes('expired')) return new AIError('API key sudah kedaluwarsa.', 'key');
    if (msg.includes('leaked')) return new AIError('API key diblokir Google karena dianggap bocor. Buat key baru.', 'key');
    if (msg.includes('suspended') || msg.includes('consumer')) return new AIError('API key/project ini dinonaktifkan Google.', 'key');
    return new AIError('API key tidak valid atau tidak punya akses. Cek lagi di Pengaturan.', 'key');
  }

  function retryDelaySec(errObj) {
    const info = (errObj.details || []).find(d => String(d['@type'] || '').endsWith('RetryInfo'));
    const s = info && parseFloat(String(info.retryDelay || '').replace('s', ''));
    return Number.isFinite(s) ? Math.ceil(s) : null;
  }

  function isDailyQuota(errObj) {
    const txt = JSON.stringify(errObj).toLowerCase();
    return txt.includes('perday') || txt.includes('per day') || txt.includes('daily');
  }

  function sleep(ms, signal, onTick) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) return reject(new AIError('Dibatalkan.', 'cancel'));
      const end = Date.now() + ms;
      const onAbort = () => { clearInterval(iv); reject(new AIError('Dibatalkan.', 'cancel')); };
      const iv = setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        onTick && onTick(left);
        if (left <= 0) { clearInterval(iv); signal && signal.removeEventListener('abort', onAbort); resolve(); }
      }, 250);
      signal && signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function post(model, key, body, signal) {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, TIMEOUT_MS);
    const onAbort = () => ctrl.abort();
    signal && signal.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await fetch(`${BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      const text = await res.text();
      return { status: res.status, ok: res.ok, text };
    } catch (e) {
      if (signal && signal.aborted) throw new AIError('Dibatalkan.', 'cancel');
      if (timedOut) return { status: 0, timeout: true };
      return { status: 0, network: true };
    } finally {
      clearTimeout(timer);
      signal && signal.removeEventListener('abort', onAbort);
    }
  }

  function parseJSON(text) {
    let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try { return JSON.parse(t); } catch { /* coba potong */ }
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a !== -1 && b > a) {
      try { return JSON.parse(t.slice(a, b + 1)); } catch { /* gagal */ }
    }
    return null;
  }

  /**
   * Kirim satu permintaan JSON ke Gemini.
   * @returns {Promise<{data:any, model:string}>}
   */
  // Tingkat "berpikir" model. Berpikir panjang = jawaban jauh lebih lambat, jadi
  // untuk menulis soal cukup "low"; mode Teliti dibiarkan berpikir bebas.
  function thinkingConfig(model, level) {
    if (!level || level === 'auto' || isGemma(model)) return null;
    if (/^gemini-3/.test(model)) return { thinkingLevel: level === 'high' ? 'high' : 'low' };
    // gemini-2.5 & alias -latest memakai thinkingBudget (bila ditolak, otomatis dilepas)
    if (level === 'high') return { thinkingBudget: -1 };
    return { thinkingBudget: /pro/.test(model) ? 512 : 384 };
  }

  const fmtReset = () => new Date(nextResetAt()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  async function generateJSON({ parts, system, schema, maxOutputTokens = 32000, signal, onWait, thinking }) {
    if (!loadKeys().length) throw new AIError('Masukkan Gemini API key dulu di Pengaturan.', 'key');
    if (!hasKey()) throw new AIError('Semua API key yang tersimpan tidak valid. Periksa lagi di Pengaturan.', 'key');

    const chain = await getModelChain({ signal });
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens }
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    if (getPref() === 'teliti' && thinking !== 'high') thinking = 'auto';

    // Gemma tidak mendukung mode JSON, instruksi sistem, maupun PDF; jadi
    // skemanya ditulis di prompt dan jawabannya diurai sendiri.
    const hasPdf = parts.some(p => p.inlineData && /pdf/.test(p.inlineData.mimeType || ''));
    const gemmaBody = {
      contents: [{
        role: 'user',
        parts: [
          ...(system ? [{ text: system }] : []),
          ...parts,
          { text: `\nBALAS HANYA DENGAN SATU OBJEK JSON yang valid (tanpa teks lain, tanpa \`\`\`), mengikuti skema berikut. Semua field wajib diisi.\n${JSON.stringify(schema)}` }
        ]
      }],
      generationConfig: { maxOutputTokens: Math.min(maxOutputTokens, 8192), temperature: 0.7 }
    };

    let lastErr = null;      // error "biasa" (server/format/model)
    let quotaHit = false;    // ada key yang kuota hariannya habis
    let keyErr = null;       // ada key yang ditolak
    let gemmaSkipped = false; // cadangan Gemma dilewati karena ada PDF

    for (const model of chain) {
      if (isGemma(model) && hasPdf) { gemmaSkipped = true; continue; }
      let think = thinkingConfig(model, thinking);
      let modelDone = false;  // masalahnya di model, bukan di key → lanjut ke model berikutnya
      const keys = keyOrder(model);
      if (!keys.length && loadKeys().some(k => !k.invalid && k.exhausted[model])) quotaHit = true;

      for (let ki = 0; ki < keys.length && !modelDone; ki++) {
        const key = keys[ki];
        let attempt = 0;
        let formatRetry = false;

        while (attempt < 4) {
          attempt++;
          if (signal && signal.aborted) throw new AIError('Dibatalkan.', 'cancel');

          // key ini masih dalam jeda rate-limit: tunggu dulu (kalau tidak terlalu lama)
          const cool = (loadKeys().find(k => k.key === key) || {}).coolUntil || 0;
          if (cool > Date.now()) {
            const wait = Math.ceil((cool - Date.now()) / 1000);
            if (wait > 70) break;
            await sleep(wait * 1000 + 300, signal, s => onWait && onWait(s, model));
            onWait && onWait(0, model);
          }

          const req = isGemma(model) ? gemmaBody
            : think ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: think } } : body;
          const r = await post(model, key, req, signal);

          if (r.ok) {
            countUse(key);
            const json = parseJSON(r.text) || {};
            const cand = (json.candidates || [])[0];
            if (!cand) {
              const reason = json.promptFeedback && json.promptFeedback.blockReason;
              throw new AIError(`Permintaan ditolak filter keamanan Gemini${reason ? ` (${reason})` : ''}. Coba ubah materinya.`, 'blocked');
            }
            const out = ((cand.content && cand.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
            if (cand.finishReason === 'MAX_TOKENS') throw new AIError('Jawaban AI terpotong.', 'truncated');
            const data = parseJSON(out);
            if (data) return { data, model }; // urutan model tetap: besok kembali ke model terbaik
            if (!formatRetry && cand.finishReason !== 'SAFETY') { formatRetry = true; continue; }
            lastErr = cand.finishReason === 'SAFETY'
              ? new AIError('Jawaban ditahan filter keamanan Gemini.', 'blocked')
              : new AIError('Format jawaban AI tidak terbaca.', 'format');
            modelDone = true;
            break;
          }

          if (r.timeout) {
            lastErr = new AIError('Gemini terlalu lama merespons (timeout).', 'timeout');
            if (attempt < 2) continue;
            modelDone = true;
            break;
          }
          if (r.network) {
            const err = new AIError('Koneksi internet terputus. Cek koneksimu lalu coba lagi.', 'network');
            if (typeof navigator !== 'undefined' && navigator.onLine === false) throw err;
            if (attempt < 3) { await sleep(2000 * attempt, signal); continue; }
            throw err;
          }

          const err = parseErr(r.text);
          const msg = String(err.message || '');
          const low = msg.toLowerCase();

          if (r.status === 400) {
            if (think && low.includes('thinking')) { think = null; attempt--; continue; } // model tak mendukung pengaturan ini
            if (low.includes('location')) throw keyError(r.text);
            if (low.includes('api key') || low.includes('api_key')) {
              keyErr = keyError(r.text); markInvalid(key, keyErr.message); break; // coba key berikutnya
            }
            if (low.includes('payload size') || low.includes('too large') || low.includes('exceeds the maximum')) {
              throw new AIError('File yang diunggah terlalu besar. Kurangi jumlah atau ukuran file.', 'too-large');
            }
            if (low.includes('not found') || low.includes('not supported') || low.includes('is not available')) {
              dropModel(model); lastErr = new AIError(msg, 'model'); modelDone = true; break;
            }
            lastErr = new AIError(`Gemini menolak permintaan: ${msg.slice(0, 160)}`, 'server');
            modelDone = true;
            break;
          }
          if (r.status === 401) { keyErr = keyError(r.text); markInvalid(key, keyErr.message); break; }
          if (r.status === 403) {
            // 403 bisa berarti key bermasalah, atau sekadar model ini tidak boleh dipakai key ini.
            if (/api key|api_key|leaked|expired|suspended|consumer|has not been used|disabled/.test(low)) {
              keyErr = keyError(r.text); markInvalid(key, keyErr.message); break;
            }
            lastErr = new AIError('Model ini tidak bisa dipakai dengan key-mu.', 'model');
            break; // coba key lain untuk model ini
          }
          if (r.status === 404) { dropModel(model); lastErr = new AIError('Model tidak tersedia.', 'model'); modelDone = true; break; }
          if (r.status === 429) {
            if (isDailyQuota(err)) {
              // kuota harian key ini untuk model ini habis → pindah key, lalu model lain
              quotaHit = true;
              markExhausted(key, model);
              break;
            }
            const wait = retryDelaySec(err) ?? 15 * attempt;
            markCool(key, wait);
            lastErr = new AIError('Gemini sedang membatasi permintaan (rate limit). Tunggu sebentar lalu coba lagi.', 'quota');
            if (ki < keys.length - 1) break; // masih ada key lain → langsung pakai itu
            if (wait <= 70 && attempt < 4) continue; // tunggu jeda lalu ulangi (ditangani di awal loop)
            break;
          }
          if (r.status >= 500) {
            lastErr = new AIError('Server Gemini sedang sibuk. Coba lagi sebentar lagi.', 'server');
            if (attempt < 3) { await sleep(3000 * attempt, signal); continue; }
            modelDone = true;
            break;
          }
          lastErr = new AIError(`Error ${r.status}: ${msg.slice(0, 160)}`, 'server');
          modelDone = true;
          break;
        }
      }
    }

    if (!hasKey()) throw keyErr || new AIError('Semua API key yang tersimpan tidak valid. Periksa lagi di Pengaturan.', 'key');
    if (quotaHit && !(lastErr && ['blocked', 'format', 'timeout'].includes(lastErr.kind))) {
      const n = loadKeys().filter(k => !k.invalid).length;
      if (gemmaSkipped) {
        throw new AIError(
          `Kuota harian model Gemini sudah habis, dan model cadangan (Gemma) tidak bisa membaca PDF. ` +
          `Ubah PDF jadi foto/screenshot atau tempel teksnya, tambahkan API key dari project lain, atau tunggu kuota pulih sekitar pukul ${fmtReset()}.`, 'quota', { daily: true });
      }
      throw new AIError(
        `Kuota gratis harian ${n > 1 ? `semua (${n}) API key` : 'API key-mu'} sudah habis. Kuota pulih sekitar pukul ${fmtReset()}. ` +
        'Supaya bisa lanjut sekarang, tambahkan API key dari project Google lain di Pengaturan.', 'quota', { daily: true });
    }
    throw lastErr || keyErr || new AIError('Gagal terhubung ke Gemini.', 'server');
  }

  /**
   * Cek satu key TANPA memakai kuota generate (hanya mengambil daftar model).
   * @returns {Promise<number>} jumlah model yang bisa dipakai
   */
  async function testKey(key) {
    key = String(key || '').trim();
    if (!key) throw new AIError('API key masih kosong.', 'key');
    try {
      const names = await listModels(key);
      updateKey(key, k => { k.invalid = ''; });
      return names.length;
    } catch (e) {
      if (e.kind === 'key') markInvalid(key, e.message);
      if (e instanceof AIError) throw e;
      throw new AIError('Tidak bisa terhubung. Cek koneksi internet.', 'network');
    }
  }

  /** Ringkasan status tiap key untuk ditampilkan di Pengaturan. */
  function keyStatus() {
    const now = Date.now();
    const chain = (() => { try { return (JSON.parse(store.get(MODEL_CACHE) || 'null') || {}).chain || FALLBACK_MODELS; } catch { return FALLBACK_MODELS; } })();
    return loadKeys().map(k => {
      const ex = chain.filter(m => k.exhausted[m]).length;
      let state = 'ok', text = k.used ? `${k.used} request hari ini` : 'Siap dipakai';
      if (k.invalid) { state = 'bad'; text = k.invalid; }
      else if (ex && ex >= chain.length) { state = 'empty'; text = `Kuota hari ini habis · pulih ± ${fmtReset()}`; }
      else if (ex) { state = 'warn'; text = `Sebagian model habis kuota · ${k.used} request hari ini`; }
      else if (k.coolUntil > now) { state = 'warn'; text = 'Jeda sebentar (rate limit)'; }
      return { key: k.key, masked: `${k.key.slice(0, 6)}…${k.key.slice(-4)}`, state, text, used: k.used };
    });
  }

  return { AIError, getKey, hasKey, getKeys, setKeys, keyStatus, testKey, getPref, setPref, generateJSON, rankModels, sleep, nextResetAt };
})();
