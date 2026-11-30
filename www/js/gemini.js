/* soaloka — klien Gemini API
 * Tugasnya: memilih model yang tersedia, mengirim request, dan menangani error
 * (kuota, server sibuk, model hilang, timeout) supaya pemanggil cukup menerima
 * data JSON yang sudah rapi atau satu error yang jelas. */
window.SL = window.SL || {};

SL.gemini = (() => {
  const BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const KEY_STORE = 'soaloka.apiKey';
  const PREF_STORE = 'soaloka.modelPref';
  const MODEL_CACHE = 'soaloka.models.v2';
  const CACHE_TTL = 12 * 60 * 60 * 1000;
  const FALLBACK_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-2.5-pro'];
  const FIRST_BYTE_MS = 120000; // batas menunggu respons pertama
  const IDLE_MS = 60000;        // batas diam saat streaming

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

  const getKey = () => store.get(KEY_STORE).trim();
  const setKey = (k) => { store.set(KEY_STORE, (k || '').trim()); store.set(MODEL_CACHE, ''); };
  const getPref = () => store.get(PREF_STORE) || 'cepat';
  const setPref = (p) => { store.set(PREF_STORE, p); store.set(MODEL_CACHE, ''); };

  // ---------- Pemilihan model ----------
  const EXCLUDE = /lite|image|tts|audio|live|embed|robotics|computer|nano|aqa|learnlm|gemma|vision|native|exp-|-exp|thinking|deep-research/i;

  function scoreModel(name) {
    const m = name.match(/^gemini-(\d+(?:\.\d+)?)-/);
    let v = m ? parseFloat(m[1]) : 0;
    if (/-latest$/.test(name)) v = 2.9; // alias ke versi stabil terbaru
    if (/preview/.test(name)) v -= 0.05;
    if (/\d{2}-\d{4}$|-\d{3}$/.test(name)) v -= 0.01; // versi bertanggal
    return v;
  }

  function rankModels(names, pref) {
    const usable = names.filter(n => /^gemini-/.test(n) && /flash|pro/.test(n) && !EXCLUDE.test(n));
    const byScore = (a, b) => scoreModel(b) - scoreModel(a);
    const flash = usable.filter(n => /flash/.test(n)).sort(byScore);
    const pro = usable.filter(n => /pro/.test(n)).sort(byScore);
    const ordered = pref === 'teliti' ? [...pro.slice(0, 2), ...flash.slice(0, 2)] : [...flash.slice(0, 3), ...pro.slice(0, 1)];
    return ordered.length ? ordered : FALLBACK_MODELS;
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

  async function getModelChain(key, { refresh = false, signal } = {}) {
    const pref = getPref();
    if (!refresh) {
      try {
        const c = JSON.parse(store.get(MODEL_CACHE) || 'null');
        if (c && c.pref === pref && Date.now() - c.at < CACHE_TTL && c.chain.length) return c.chain;
      } catch { /* cache rusak */ }
    }
    let chain;
    try {
      chain = rankModels(await listModels(key, signal), pref);
    } catch (e) {
      if (e.kind === 'key') throw e;
      return FALLBACK_MODELS; // offline sesaat: pakai daftar cadangan tanpa disimpan
    }
    store.set(MODEL_CACHE, JSON.stringify({ pref, at: Date.now(), chain }));
    return chain;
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
      const iv = setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        onTick && onTick(left);
        if (left <= 0) { clearInterval(iv); resolve(); }
      }, 250);
      signal && signal.addEventListener('abort', () => { clearInterval(iv); reject(new AIError('Dibatalkan.', 'cancel')); }, { once: true });
    });
  }

  /** Batas "mikir" per keluarga model: cukup untuk teliti, tidak sampai bermenit-menit. */
  const noThinkCfg = new Set();
  function thinkingFor(model, level) {
    if (noThinkCfg.has(model) || !level) return null;
    if (/^gemini-3/.test(model)) return { thinkingLevel: level === 'high' ? 'high' : 'low' };
    if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: level === 'high' ? 8192 : 1024 };
    if (/^gemini-2\.5-pro/.test(model)) return { thinkingBudget: level === 'high' ? 8192 : 1024 };
    return null; // alias "-latest": biarkan default
  }

  /**
   * Kirim request. Dengan onDelta, pakai streaming (SSE) supaya teks masuk sedikit demi sedikit
   * dan batas waktu dihitung dari "diam terlalu lama", bukan total durasi.
   * Hasil streaming dirakit ulang jadi bentuk respons biasa.
   */
  async function post(model, key, body, signal, onDelta) {
    const ctrl = new AbortController();
    let timedOut = false;
    let timer;
    const arm = (ms) => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms); };
    arm(FIRST_BYTE_MS);
    const onAbort = () => ctrl.abort();
    signal && signal.addEventListener('abort', onAbort, { once: true });
    const stream = Boolean(onDelta);
    try {
      const res = await fetch(`${BASE}/models/${model}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      if (!stream || !res.ok || !res.body || !res.body.getReader) {
        const text = await res.text();
        if (!stream || !res.ok) return { status: res.status, ok: res.ok, text };
        return { status: res.status, ok: true, text: JSON.stringify(mergeSSE(text, onDelta)) };
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      const acc = { text: '', finishReason: '', blockReason: '' };
      for (;;) {
        arm(IDLE_MS);
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line.startsWith('data:')) absorb(acc, line.slice(5), onDelta);
        }
      }
      if (buf.trim().startsWith('data:')) absorb(acc, buf.trim().slice(5), onDelta);
      return { status: 200, ok: true, text: JSON.stringify(toResponse(acc)) };
    } catch (e) {
      if (signal && signal.aborted) throw new AIError('Dibatalkan.', 'cancel');
      if (timedOut) return { status: 0, timeout: true };
      return { status: 0, network: true };
    } finally {
      clearTimeout(timer);
      signal && signal.removeEventListener('abort', onAbort);
    }
  }

  function absorb(acc, raw, onDelta) {
    let chunk;
    try { chunk = JSON.parse(raw); } catch { return; }
    const c = (chunk.candidates || [])[0];
    if (chunk.promptFeedback && chunk.promptFeedback.blockReason) acc.blockReason = chunk.promptFeedback.blockReason;
    if (!c) return;
    const add = ((c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
    if (add) { acc.text += add; onDelta && onDelta(acc.text); }
    if (c.finishReason) acc.finishReason = c.finishReason;
  }

  function mergeSSE(text, onDelta) {
    const acc = { text: '', finishReason: '', blockReason: '' };
    text.split('\n').forEach(l => { l = l.trim(); if (l.startsWith('data:')) absorb(acc, l.slice(5), onDelta); });
    return toResponse(acc);
  }

  function toResponse(acc) {
    if (!acc.text && acc.blockReason) return { promptFeedback: { blockReason: acc.blockReason } };
    return { candidates: [{ content: { parts: [{ text: acc.text }] }, finishReason: acc.finishReason || 'STOP' }] };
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
  async function generateJSON({ parts, system, schema, maxOutputTokens = 32000, signal, onWait, onDelta, thinking = 'low' }) {
    const key = getKey();
    if (!key) throw new AIError('Masukkan Gemini API key dulu di Pengaturan.', 'key');

    const chain = await getModelChain(key, { signal });
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens }
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };

    let lastErr = new AIError('Gagal terhubung ke Gemini.', 'server');

    for (const model of chain) {
      let attempt = 0;
      let formatRetry = false;
      while (attempt < 4) {
        attempt++;
        if (signal && signal.aborted) throw new AIError('Dibatalkan.', 'cancel');
        const tc = thinkingFor(model, thinking);
        if (tc) body.generationConfig.thinkingConfig = tc; else delete body.generationConfig.thinkingConfig;
        const r = await post(model, key, body, signal, onDelta);

        if (r.ok) {
          const json = parseJSON(r.text) || {};
          const cand = (json.candidates || [])[0];
          if (!cand) {
            const reason = json.promptFeedback && json.promptFeedback.blockReason;
            throw new AIError(`Permintaan ditolak filter keamanan Gemini${reason ? ` (${reason})` : ''}. Coba ubah materinya.`, 'blocked');
          }
          const out = ((cand.content && cand.content.parts) || []).filter(p => !p.thought).map(p => p.text || '').join('');
          if (cand.finishReason === 'MAX_TOKENS') throw new AIError('Jawaban AI terpotong.', 'truncated');
          const data = parseJSON(out);
          if (data) { promoteModel(model); return { data, model }; }
          if (!formatRetry && cand.finishReason !== 'SAFETY') { formatRetry = true; continue; }
          lastErr = cand.finishReason === 'SAFETY'
            ? new AIError('Jawaban ditahan filter keamanan Gemini.', 'blocked')
            : new AIError('Format jawaban AI tidak terbaca.', 'format');
          break; // coba model berikutnya
        }

        if (r.timeout) {
          lastErr = new AIError('Gemini terlalu lama merespons (timeout).', 'timeout');
          if (attempt < 2) continue;
          break;
        }
        if (r.network) {
          lastErr = new AIError('Koneksi internet terputus. Cek koneksimu lalu coba lagi.', 'network');
          if (typeof navigator !== 'undefined' && navigator.onLine === false) throw lastErr;
          if (attempt < 3) { await sleep(2000 * attempt, signal); continue; }
          throw lastErr;
        }

        const err = parseErr(r.text);
        const msg = String(err.message || '');
        const low = msg.toLowerCase();

        if (r.status === 400) {
          if (low.includes('api key') || low.includes('api_key')) throw keyError(r.text);
          if (tc && low.includes('thinking')) { noThinkCfg.add(model); attempt--; continue; }
          if (low.includes('location')) throw keyError(r.text);
          if (low.includes('payload size') || low.includes('too large') || low.includes('exceeds the maximum')) {
            throw new AIError('File yang diunggah terlalu besar. Kurangi jumlah atau ukuran file.', 'too-large');
          }
          if (low.includes('not found') || low.includes('not supported') || low.includes('is not available')) {
            dropModel(model); lastErr = new AIError(msg, 'model'); break;
          }
          lastErr = new AIError(`Gemini menolak permintaan: ${msg.slice(0, 160)}`, 'server');
          break;
        }
        if (r.status === 401 || r.status === 403) throw keyError(r.text);
        if (r.status === 404) { dropModel(model); lastErr = new AIError('Model tidak tersedia.', 'model'); break; }
        if (r.status === 429) {
          const daily = isDailyQuota(err);
          lastErr = new AIError(daily
            ? 'Kuota gratis harian Gemini sudah habis. Coba lagi besok, atau pakai API key lain.'
            : 'Gemini sedang membatasi permintaan (rate limit). Tunggu sebentar lalu coba lagi.', 'quota');
          if (daily) break; // model lain mungkin masih ada kuota
          const wait = retryDelaySec(err) ?? 15 * attempt;
          if (wait <= 70 && attempt < 4) {
            await sleep(wait * 1000 + 500, signal, s => onWait && onWait(s, model));
            onWait && onWait(0, model);
            continue;
          }
          break;
        }
        if (r.status >= 500) {
          lastErr = new AIError('Server Gemini sedang sibuk. Coba lagi sebentar lagi.', 'server');
          if (attempt < 3) { await sleep(3000 * attempt, signal); continue; }
          break;
        }
        lastErr = new AIError(`Error ${r.status}: ${msg.slice(0, 160)}`, 'server');
        break;
      }
    }
    throw lastErr;
  }

  async function testConnection() {
    const key = getKey();
    if (!key) throw new AIError('API key masih kosong.', 'key');
    await getModelChain(key, { refresh: true });
    const { model } = await generateJSON({
      parts: [{ text: 'Balas dengan {"ok": true}.' }],
      schema: { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] },
      maxOutputTokens: 8000
    });
    return model;
  }

  return { AIError, getKey, setKey, getPref, setPref, generateJSON, testConnection, rankModels, sleep };
})();
