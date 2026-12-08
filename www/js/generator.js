/* soaloka — mesin pembuat soal
 * Alur: 1 request "rencana" (cakupan topik & indikator; dilewati untuk paket
 * kecil) → batch berisi ≤10 soal yang ditulis paralel → validasi lokal → cek
 * ulang kunci oleh AI (opsional) → isi kekurangan.
 * Kuota gratis Gemini dihitung per request, jadi jumlah request ditekan:
 * 10 soal = 1 tulis (+1 cek), 40 soal = 1 rencana + 4 tulis (+4 cek). */
window.SL = window.SL || {};

SL.generator = (() => {
  const { generateJSON, AIError } = SL.gemini;
  
  const TYPES = {
    pg: 'Pilihan Ganda',
    pg_kompleks: 'PG Kompleks',
    benar_salah: 'Benar / Salah',
    isian: 'Isian Singkat',
    uraian: 'Uraian'
  };
  const TYPE_KEYS = Object.keys(TYPES);
  const OBJECTIVE = ['pg', 'pg_kompleks', 'benar_salah'];

  // ---------- Skema JSON (dipaksa oleh Gemini, jadi bentuk data selalu konsisten) ----------
  const Q_SCHEMA = {
    type: 'OBJECT',
    properties: {
      tipe: { type: 'STRING', enum: TYPE_KEYS },
      topik: { type: 'STRING' },
      tingkat: { type: 'STRING', enum: ['mudah', 'sedang', 'sulit'] },
      stimulus: { type: 'STRING', description: 'Teks bacaan/data/kasus pendukung. Isi "" bila tidak perlu.' },
      pertanyaan: { type: 'STRING' },
      opsi: { type: 'ARRAY', items: { type: 'STRING' }, description: 'pg & pg_kompleks: 4–5 opsi tanpa huruf A/B/C. Tipe lain: [].' },
      pernyataan: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Khusus benar_salah: 3–5 pernyataan. Tipe lain: [].' },
      pembahasan: { type: 'STRING', description: 'Penyelesaian/penjelasan. Ditulis SEBELUM kunci. Jangan menyebut huruf opsi.' },
      kunciOpsi: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'Indeks opsi benar (mulai 0). pg: tepat 1. pg_kompleks: 2 atau lebih. Tipe lain: [].' },
      kunciBS: { type: 'ARRAY', items: { type: 'BOOLEAN' }, description: 'Khusus benar_salah: true/false per pernyataan berurutan. Tipe lain: [].' },
      kunciTeks: { type: 'STRING', description: 'isian: jawaban singkat. uraian: jawaban model + poin penilaian. Tipe lain: "".' },
      alternatif: { type: 'ARRAY', items: { type: 'STRING' }, description: 'isian: variasi penulisan jawaban lain yang juga benar. Tipe lain: [].' }
    },
    required: ['tipe', 'topik', 'tingkat', 'stimulus', 'pertanyaan', 'opsi', 'pernyataan', 'pembahasan', 'kunciOpsi', 'kunciBS', 'kunciTeks', 'alternatif'],
    propertyOrdering: ['tipe', 'topik', 'tingkat', 'stimulus', 'pertanyaan', 'opsi', 'pernyataan', 'pembahasan', 'kunciOpsi', 'kunciBS', 'kunciTeks', 'alternatif']
  };

  const BATCH_SCHEMA = {
    type: 'OBJECT',
    properties: { soal: { type: 'ARRAY', items: Q_SCHEMA } },
    required: ['soal']
  };

  // Dipakai bila tanpa tahap rencana: judul paket ikut ditulis di request yang sama.
  const SINGLE_SCHEMA = {
    type: 'OBJECT',
    properties: { judul: { type: 'STRING' }, soal: { type: 'ARRAY', items: Q_SCHEMA } },
    required: ['judul', 'soal'],
    propertyOrdering: ['judul', 'soal']
  };

  const PLAN_SCHEMA = {
    type: 'OBJECT',
    properties: {
      judul: { type: 'STRING' },
      analisis: { type: 'STRING' },
      butir: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            topik: { type: 'STRING' },
            indikator: { type: 'STRING' },
            tipe: { type: 'STRING', enum: TYPE_KEYS }
          },
          required: ['topik', 'indikator', 'tipe'],
          propertyOrdering: ['topik', 'indikator', 'tipe']
        }
      }
    },
    required: ['judul', 'analisis', 'butir'],
    propertyOrdering: ['judul', 'analisis', 'butir']
  };

  const VERIFY_SCHEMA = {
    type: 'OBJECT',
    properties: {
      jawaban: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            no: { type: 'INTEGER' },
            alasan: { type: 'STRING' },
            kunciOpsi: { type: 'ARRAY', items: { type: 'INTEGER' } },
            kunciBS: { type: 'ARRAY', items: { type: 'BOOLEAN' } }
          },
          required: ['no', 'alasan', 'kunciOpsi', 'kunciBS'],
          propertyOrdering: ['no', 'alasan', 'kunciOpsi', 'kunciBS']
        }
      }
    },
    required: ['jawaban']
  };

  const GRADE_SCHEMA = {
    type: 'OBJECT',
    properties: {
      hasil: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            no: { type: 'INTEGER' },
            umpanBalik: { type: 'STRING' },
            skor: { type: 'INTEGER', description: '0–100' }
          },
          required: ['no', 'umpanBalik', 'skor'],
          propertyOrdering: ['no', 'umpanBalik', 'skor']
        }
      }
    },
    required: ['hasil']
  };

  // ---------- Prompt ----------
  const SYSTEM = `Kamu adalah guru senior dan penyusun soal ujian berpengalaman di Indonesia. Kamu membuat soal latihan berkualitas tinggi dalam Bahasa Indonesia yang baku, jelas, dan tidak ambigu.

ATURAN KUALITAS (wajib dipatuhi):
1. Setiap soal harus benar secara konsep dan fakta. Jika ada materi sumber, fakta dalam soal wajib sesuai materi itu. Jangan mengarang data/fakta yang tidak pasti benar.
2. pg: tepat SATU jawaban benar yang tidak bisa diperdebatkan. Pengecoh masuk akal (dari miskonsepsi umum), sejenis, dan panjangnya mirip kunci. Hindari opsi "semua benar"/"semua salah".
3. pg_kompleks: 4–5 opsi dengan 2 atau lebih jawaban benar. Pertanyaan menyebut bahwa jawaban benar bisa lebih dari satu.
4. benar_salah: 3–5 pernyataan, masing-masing jelas benar atau jelas salah, campuran benar dan salah. "pertanyaan" berisi instruksi singkat.
5. isian: jawabannya pendek dan pasti (angka, istilah, nama). Cantumkan variasi penulisan yang juga benar di "alternatif".
6. uraian: "kunciTeks" berisi jawaban model lengkap dan poin-poin penilaian.
7. Soal hitungan: kerjakan langkah demi langkah di "pembahasan" lebih dulu, baru tentukan kunci yang SAMA dengan hasil perhitungan. Pilih angka yang menghasilkan jawaban rapi.
8. "pembahasan" menjelaskan mengapa jawaban benar (dan mengapa pengecoh salah bila perlu), ringkas tapi tuntas. JANGAN menyebut huruf opsi (A/B/C/D/E) karena urutan opsi akan diacak; sebutkan isi jawabannya.
9. Opsi ditulis tanpa awalan huruf atau nomor.
10. Rumus matematika/fisika/kimia ditulis dengan LaTeX di antara $...$, contoh: $x^2+3x-4=0$, $\\text{H}_2\\text{SO}_4$.
11. Tabel boleh ditulis dalam format Markdown (| a | b |).
12. Setiap soal harus berdiri sendiri. Siswa TIDAK melihat file sumber, jadi jangan menulis "berdasarkan gambar/teks di atas" kecuali teks/data itu kamu tuliskan di "stimulus".
13. Tingkat: mudah = mengingat/memahami; sedang = menerapkan; sulit = menganalisis/mengevaluasi/menalar (HOTS, biasanya memakai stimulus kontekstual).
14. Field yang tidak dipakai tipe soal tersebut diisi [] atau "".`;

  const MODE_GUIDE = {
    contoh: `SUMBER UTAMA: CONTOH SOAL. Pelajari format, gaya bahasa, panjang stimulus, jenis konteks, pola pertanyaan, jumlah opsi, dan tingkat kesulitannya, lalu buat soal BARU yang setipe dan setara. DILARANG menyalin: ganti konteks cerita, nama, angka, dan data — konsep yang diuji boleh sama atau berdekatan. Jika ada materi pendukung, isi soal harus mengacu ke materi tersebut.`,
    kisi: `SUMBER UTAMA: KISI-KISI UJIAN. Setiap soal harus mengukur tepat satu indikator dari kisi-kisi, sesuai level kognitif dan bentuk soal yang tertulis di kisi-kisi (bila ada). Sebarkan soal merata ke semua indikator. Jika ada materi pendukung, isi soal harus mengacu ke materi tersebut.`,
    materi: `SUMBER UTAMA: MATERI PELAJARAN. Buat soal yang menguji pemahaman konsep-konsep penting dari materi, tersebar merata ke seluruh bagian materi (bukan hanya bagian awal). Fakta dalam soal harus sesuai materi.`
  };

  const SRC_LABEL = {
    contoh: 'CONTOH SOAL (acuan gaya & format — jangan disalin)',
    kisi: 'KISI-KISI UJIAN',
    materi: 'MATERI PELAJARAN'
  };

  function sourceParts(sources, kinds) {
    const parts = [];
    kinds.forEach(kind => {
      const src = sources[kind];
      if (!src || (!src.text.trim() && !src.files.length)) return;
      parts.push({ text: `\n===== ${SRC_LABEL[kind]} =====` });
      src.files.forEach(f => {
        if (f.kind === 'text') parts.push({ text: `[Dokumen: ${f.name}]\n${f.text}` });
        else {
          parts.push({ text: `[File: ${f.name}]` });
          parts.push({ inlineData: { mimeType: f.mime, data: f.data } });
        }
      });
      if (src.text.trim()) parts.push({ text: src.text.trim() });
      parts.push({ text: `===== AKHIR ${SRC_LABEL[kind].split(' (')[0]} =====\n` });
    });
    return parts;
  }

  function contextLines(cfg) {
    const lines = [];
    if (cfg.mapel) lines.push(`Mata pelajaran/topik: ${cfg.mapel}`);
    if (cfg.jenjang) lines.push(`Jenjang: ${cfg.jenjang}`);
    if (cfg.tingkat === 'hots') lines.push('Seluruh soal HOTS: gunakan stimulus kontekstual dan penalaran tingkat tinggi.');
    if (cfg.catatan) lines.push(`Catatan dari siswa (ikuti bila tidak bertentangan dengan aturan): ${cfg.catatan}`);
    return lines.join('\n');
  }

  // ---------- Distribusi tipe & tingkat (diatur aplikasi, bukan AI) ----------
  function typeSequence(cfg, n) {
    const types = cfg.tipe.length ? cfg.tipe : ['pg'];
    const base = Math.floor(n / types.length);
    let rem = n % types.length;
    const seq = [];
    types.forEach(t => {
      const c = base + (rem > 0 ? 1 : 0);
      rem--;
      for (let i = 0; i < c; i++) seq.push(t);
    });
    return seq;
  }

  function levelSequence(level, n) {
    if (level === 'hots') return Array(n).fill('sulit');
    if (['mudah', 'sedang', 'sulit'].includes(level)) return Array(n).fill(level);
    const easy = Math.round(n * 0.3), hard = Math.round(n * 0.2);
    const seq = [...Array(easy).fill('mudah'), ...Array(n - easy - hard).fill('sedang'), ...Array(hard).fill('sulit')];
    return seq;
  }

  // ---------- Validasi & normalisasi ----------
  const str = v => (typeof v === 'string' ? v.trim() : '');
  const stripLabel = s => s.replace(/^\s*(?:\(?[A-Ea-e][.)]|[A-Ea-e]\s*[.)-])\s+/, '').trim();
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const LOCKED_ORDER = /semua (jawaban|pilihan|opsi)|semua benar|semua salah|tidak ada (yang|jawaban)|di atas|\b(?:1|2|3|a|b|c) dan (?:2|3|4|b|c|d)\b/i;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function validate(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const q = {
      tipe: TYPE_KEYS.includes(raw.tipe) ? raw.tipe : 'pg',
      topik: str(raw.topik),
      tingkat: ['mudah', 'sedang', 'sulit'].includes(raw.tingkat) ? raw.tingkat : 'sedang',
      stimulus: str(raw.stimulus),
      pertanyaan: str(raw.pertanyaan),
      opsi: Array.isArray(raw.opsi) ? raw.opsi.map(o => stripLabel(str(o))).filter(Boolean) : [],
      pernyataan: Array.isArray(raw.pernyataan) ? raw.pernyataan.map(str).filter(Boolean) : [],
      pembahasan: str(raw.pembahasan),
      kunciOpsi: Array.isArray(raw.kunciOpsi) ? [...new Set(raw.kunciOpsi.map(Number).filter(Number.isInteger))] : [],
      kunciBS: Array.isArray(raw.kunciBS) ? raw.kunciBS.map(Boolean) : [],
      kunciTeks: str(raw.kunciTeks),
      alternatif: Array.isArray(raw.alternatif) ? raw.alternatif.map(str).filter(Boolean) : []
    };
    if (/<script|javascript:/i.test(JSON.stringify(q))) return null;

    if (q.tipe === 'pg' || q.tipe === 'pg_kompleks') {
      if (!q.pertanyaan || q.opsi.length < 3 || q.opsi.length > 6) return null;
      if (new Set(q.opsi.map(norm)).size !== q.opsi.length) return null;
      if (!q.kunciOpsi.length || q.kunciOpsi.some(i => i < 0 || i >= q.opsi.length)) return null;
      if (q.tipe === 'pg_kompleks' && q.kunciOpsi.length === 1) q.tipe = 'pg';
      if (q.tipe === 'pg' && q.kunciOpsi.length !== 1) return null;
      if (q.tipe === 'pg_kompleks' && q.kunciOpsi.length >= q.opsi.length) return null;
      if (!q.opsi.some(o => LOCKED_ORDER.test(o))) {
        const order = shuffle(q.opsi.map((_, i) => i));
        q.opsi = order.map(i => q.opsi[i]);
        q.kunciOpsi = q.kunciOpsi.map(k => order.indexOf(k)).sort((a, b) => a - b);
      }
      q.pernyataan = []; q.kunciBS = []; q.kunciTeks = ''; q.alternatif = [];
    } else if (q.tipe === 'benar_salah') {
      if (!q.pernyataan.length || q.pernyataan.length > 8 || q.kunciBS.length !== q.pernyataan.length) return null;
      if (!q.pertanyaan) q.pertanyaan = 'Tentukan apakah setiap pernyataan berikut benar atau salah.';
      q.opsi = []; q.kunciOpsi = []; q.kunciTeks = ''; q.alternatif = [];
    } else {
      if (!q.pertanyaan || !q.kunciTeks) return null;
      q.opsi = []; q.kunciOpsi = []; q.pernyataan = []; q.kunciBS = [];
      if (q.tipe === 'uraian') q.alternatif = [];
    }
    return q;
  }

  function tokens(q) {
    return new Set(`${q.stimulus} ${q.pertanyaan} ${q.opsi.join(' ')} ${q.pernyataan.join(' ')}`
      .toLowerCase().replace(/[^a-z0-9à-ÿ\s]/g, ' ').split(/\s+/).filter(w => w.length > 2));
  }

  function similar(a, b) {
    const ta = a._tok || (a._tok = tokens(a));
    const tb = b._tok || (b._tok = tokens(b));
    let inter = 0;
    ta.forEach(w => { if (tb.has(w)) inter++; });
    const uni = ta.size + tb.size - inter;
    return uni ? inter / uni : 0;
  }

  // ---------- Format soal untuk prompt ----------
  function questionForPrompt(q, no) {
    let s = `Soal no ${no} (${q.tipe})\n`;
    if (q.stimulus) s += `Stimulus: ${q.stimulus}\n`;
    s += `Pertanyaan: ${q.pertanyaan}\n`;
    if (q.opsi.length) s += q.opsi.map((o, i) => `  [${i}] ${o}`).join('\n') + '\n';
    if (q.pernyataan.length) s += q.pernyataan.map((p, i) => `  Pernyataan ${i + 1}: ${p}`).join('\n') + '\n';
    return s;
  }

  // ---------- Langkah-langkah ----------
  async function plan(ctx, n) {
    const { cfg, primaryParts, signal, onWait } = ctx;
    const typeRule = cfg.ikuti
      ? `Tentukan "tipe" tiap butir mengikuti bentuk soal pada sumber (proporsinya juga). Pilihan: ${TYPE_KEYS.join(', ')}.`
      : `Isi "tipe" dengan "pg" saja (tipe diatur aplikasi).`;
    const prompt = `${MODE_GUIDE[cfg.mode]}
${contextLines(cfg)}

TUGAS: Analisis sumber di atas, lalu susun rencana untuk TEPAT ${n} butir soal.
- "judul": judul singkat paket latihan (maksimal 6 kata, sebut mapel/topiknya).
- "analisis": 2–5 kalimat: mapel & cakupan materi, dan (jika ada contoh soal) ciri format yang harus ditiru: panjang stimulus, pola kalimat pertanyaan, jumlah opsi, gaya konteks.
- "butir": tepat ${n} item. Tiap item: "topik" (sub-bab), "indikator" (kemampuan spesifik yang diuji, satu kalimat), "tipe".
Sebarkan topik merata ke seluruh cakupan sumber. Jangan ada dua butir yang menguji hal yang persis sama.
${typeRule}`;
    const { data } = await generateJSON({ parts: [...primaryParts, { text: prompt }], system: SYSTEM, schema: PLAN_SCHEMA, maxOutputTokens: 16000, signal, onWait, thinking: 'low' });
    return data;
  }

  async function writeBatch(ctx, specs, existing) {
    const { cfg, primaryParts, analysis, signal, onWait } = ctx;
    const list = specs.map((s, i) => `${i + 1}. tipe: ${s.tipe} | tingkat: ${s.tingkat}${s.topik ? ` | topik: ${s.topik}` : ''}${s.indikator ? ` | indikator: ${s.indikator}` : ''}`).join('\n');
    const free = specs.some(s => !s.topik)
      ? '\nButir tanpa topik: pilih sendiri topiknya dari sumber, sebarkan merata ke seluruh cakupan sumber, dan jangan ada dua soal yang menguji hal yang persis sama.'
      : '';
    const withTitle = !ctx.title;
    const avoid = existing.length
      ? `\nSoal yang SUDAH ada (jangan buat yang mirip, cari sudut/konteks lain):\n${existing.slice(-40).map(q => `- ${(q.pertanyaan || '').slice(0, 110)}`).join('\n')}\n`
      : '';
    const prompt = `${MODE_GUIDE[cfg.mode]}
${contextLines(cfg)}
${analysis ? `Analisis sumber: ${analysis}\n` : ''}${avoid}
TUGAS: Buat TEPAT ${specs.length} soal, urut sesuai spesifikasi berikut:
${list}

Ikuti tipe dan tingkat setiap butir.${free}${ctx.cfg.ikuti && free ? ' Bila tipe tertulis "ikuti", tentukan tipe mengikuti bentuk soal pada sumber.' : ''}
Kembalikan dalam field "soal".${withTitle ? ' Isi juga "judul": judul singkat paket latihan (maksimal 6 kata, sebut mapel/topiknya).' : ''}`;
    try {
      const { data, model } = await generateJSON({ parts: [...primaryParts, { text: prompt }], system: SYSTEM, schema: withTitle ? SINGLE_SCHEMA : BATCH_SCHEMA, signal, onWait, thinking: 'low' });
      ctx.model = model;
      if (withTitle && str(data.judul)) ctx.title = str(data.judul);
      return Array.isArray(data.soal) ? data.soal : [];
    } catch (e) {
      // Jawaban terpotong → pecah jadi dua batch lebih kecil
      if (e.kind === 'truncated' && specs.length > 1) {
        const half = Math.ceil(specs.length / 2);
        const a = await writeBatch(ctx, specs.slice(0, half), existing);
        const b = await writeBatch(ctx, specs.slice(half), existing);
        return [...a, ...b];
      }
      throw e;
    }
  }

  async function verify(ctx, qs) {
    const targets = qs.map((q, i) => ({ q, i })).filter(x => OBJECTIVE.includes(x.q.tipe));
    if (!targets.length) return qs.map(() => true);
    const prompt = `Kerjakan soal-soal berikut secara mandiri dan teliti seperti siswa terbaik. Jangan berasumsi soal pasti benar — hitung dan nalar sendiri.
Untuk setiap soal: tulis alasan singkat (untuk hitungan, tulis perhitungannya), lalu jawabannya.
- pg: kunciOpsi = [indeks opsi yang benar]
- pg_kompleks: kunciOpsi = semua indeks opsi yang benar
- benar_salah: kunciBS = true/false untuk tiap pernyataan, berurutan
Field yang tidak dipakai diisi [].

${targets.map((t, k) => questionForPrompt(t.q, k + 1)).join('\n')}`;
    const { data } = await generateJSON({
      parts: [...ctx.materiParts, { text: prompt }], system: 'Kamu adalah guru yang sangat teliti memeriksa kunci jawaban.',
      schema: VERIFY_SCHEMA, signal: ctx.signal, onWait: ctx.onWait
    });
    const answers = new Map((data.jawaban || []).map(a => [Number(a.no), a]));
    const ok = qs.map(() => true);
    targets.forEach((t, k) => {
      const a = answers.get(k + 1);
      if (!a) return; // tidak dijawab → biarkan
      const q = t.q;
      if (q.tipe === 'benar_salah') {
        const got = (a.kunciBS || []).map(Boolean);
        ok[t.i] = got.length === q.kunciBS.length && got.every((v, j) => v === q.kunciBS[j]);
      } else {
        const got = [...new Set((a.kunciOpsi || []).map(Number))].sort((x, y) => x - y);
        ok[t.i] = got.length === q.kunciOpsi.length && got.every((v, j) => v === q.kunciOpsi[j]);
      }
    });
    return ok;
  }

  // Jalankan tugas dengan batas paralel tertentu
  async function pool(tasks, limit, signal) {
    let next = 0, firstErr = null;
    async function worker() {
      while (next < tasks.length && !firstErr) {
        if (signal && signal.aborted) throw new AIError('Dibatalkan.', 'cancel');
        const t = tasks[next++];
        try { await t(); } catch (e) { if (!firstErr) firstErr = e; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    if (firstErr) throw firstErr;
  }

  // Ukuran batch: maksimal 10 soal per request. Batch lebih besar = request
  // lebih sedikit = kuota harian lebih awet; 10 soal masih jauh di bawah batas
  // panjang jawaban model.
  const MAX_BATCH = 10;
  const PLAN_MIN = 11; // paket ≤10 soal tidak perlu tahap rencana terpisah
  function batchSize(n) {
    return Math.ceil(n / Math.ceil(n / MAX_BATCH));
  }

  /** Perkiraan jumlah request ke Gemini untuk satu paket (tanpa pengulangan). */
  function estimateRequests(n, cekUlang) {
    const batches = Math.ceil(Math.max(1, n) / MAX_BATCH);
    return (n >= PLAN_MIN ? 1 : 0) + batches * (cekUlang ? 2 : 1);
  }

  /**
   * Buat paket soal.
   * Batch-batch ditulis BERSAMAAN (paralel), dan tiap batch langsung dicek ulang
   * begitu selesai — tidak menunggu batch lain. 40 soal ≈ 2 gelombang request.
   * cfg: {mode, sources, jumlah, tipe[], ikuti, tingkat, mapel, jenjang, catatan, cekUlang}
   * onProgress({phase, done, total, text})
   */
  async function run(cfg, { signal, onProgress = () => {} } = {}) {
    const n = Math.max(1, Math.min(50, cfg.jumlah | 0));
    const kinds = cfg.mode === 'materi' ? ['materi'] : [cfg.mode, 'materi'];
    const ctx = {
      cfg,
      signal,
      primaryParts: sourceParts(cfg.sources, kinds),
      materiParts: sourceParts(cfg.sources, ['materi']),
      analysis: '',
      title: '',
      model: '',
      onWait: (sec) => onProgress({ phase: 'wait', wait: sec })
    };
    const questions = [];
    const stats = { requested: n, dropped: 0, rejected: 0 };
    const parallel = SL.gemini.getPref() === 'teliti' ? 2 : 3;
    let verifying = 0;

    const report = (text) => onProgress({
      phase: verifying > 0 ? 'verify' : 'write',
      done: Math.min(n, questions.length), total: n,
      text: text || `${questions.length} dari ${n} soal siap`
    });

    async function doBatch(slice) {
      const raw = await writeBatch(ctx, slice, questions);
      const made = [];
      const missing = [];
      slice.forEach((spec, i) => {
        const q = validate(raw[i]);
        if (!q) { stats.rejected++; missing.push(spec); return; }
        if (questions.some(x => similar(x, q) > 0.72) || made.some(x => similar(x.q, q) > 0.72)) { stats.rejected++; missing.push(spec); return; }
        made.push({ q, spec });
      });

      let keep = made.map(() => true);
      if (cfg.cekUlang && made.length) {
        verifying++;
        report(`Mengecek kunci jawaban · ${questions.length} dari ${n} soal siap`);
        try {
          keep = await verify(ctx, made.map(m => m.q));
        } catch (e) {
          if (e.kind === 'cancel' || e.kind === 'key') throw e;
          // gagal cek ulang bukan alasan membuang soal
        } finally {
          verifying--;
        }
      }
      made.forEach((m, i) => {
        if (keep[i]) { m.q.idx = m.spec.idx; questions.push(m.q); }
        else { stats.dropped++; missing.push(m.spec); }
      });
      report();
      return missing;
    }

    try {
      onProgress({ phase: 'plan', done: 0, total: n, text: 'Membaca sumber & menyusun rencana…' });
      let items;
      if (n >= PLAN_MIN) {
        const p = await plan(ctx, n);
        ctx.analysis = str(p.analisis);
        ctx.title = str(p.judul);
        items = Array.isArray(p.butir) ? p.butir.filter(b => b && b.topik) : [];
        if (!items.length) items = [{ topik: cfg.mapel || 'Umum', indikator: 'Konsep utama dari sumber' }];
        while (items.length < n) items.push(items[items.length % Math.max(1, items.length)]);
        items = items.slice(0, n);
      } else {
        // paket kecil: topik dipilih AI langsung saat menulis soal (hemat 1 request)
        items = Array.from({ length: n }, () => ({ topik: '', indikator: '', tipe: cfg.ikuti ? 'ikuti' : '' }));
      }

      const types = cfg.ikuti
        ? items.map(b => (TYPE_KEYS.includes(b.tipe) || b.tipe === 'ikuti' ? b.tipe : 'pg'))
        : typeSequence(cfg, n);
      const levels = shuffle(levelSequence(cfg.tingkat, n));
      let specs = items.map((b, i) => ({ idx: i, topik: str(b.topik), indikator: str(b.indikator), tipe: types[i], tingkat: levels[i] }));
      // urutkan seperti lembar ujian: dikelompokkan per tipe
      specs.sort((a, b) => TYPE_KEYS.indexOf(a.tipe) - TYPE_KEYS.indexOf(b.tipe) || a.idx - b.idx);
      specs.forEach((s, i) => { s.idx = i; });

      report(`Menulis ${n} soal sekaligus…`);
      let pending = specs;
      for (let round = 0; round < 2 && pending.length; round++) {
        if (round) report(`Mengganti ${pending.length} soal yang kurang tepat…`);
        const size = batchSize(pending.length);
        const slices = [];
        for (let b = 0; b < pending.length; b += size) slices.push(pending.slice(b, b + size));
        const missing = [];
        await pool(slices.map(sl => async () => { missing.push(...await doBatch(sl)); }), parallel, signal);
        pending = missing.sort((a, b) => a.idx - b.idx);
      }

      const title = ctx.title || cfg.mapel || 'Latihan Soal';
      // urut seperti lembar ujian: per tipe, lalu sesuai rencana
      questions.sort((a, b) => TYPE_KEYS.indexOf(a.tipe) - TYPE_KEYS.indexOf(b.tipe) || a.idx - b.idx);
      questions.forEach(q => { delete q._tok; delete q.idx; });
      if (!questions.length) throw new AIError('AI belum berhasil membuat soal yang valid. Coba lagi atau perjelas sumbernya.', 'format');
      return { title, questions, stats: { ...stats, made: questions.length, model: ctx.model } };
    } catch (e) {
      if (questions.length && e.kind !== 'cancel') {
        questions.sort((a, b) => a.idx - b.idx);
        questions.forEach(q => { delete q._tok; delete q.idx; });
        e.partial = { title: ctx.title || cfg.mapel || 'Latihan Soal', questions, stats: { ...stats, made: questions.length, model: ctx.model } };
      }
      throw e;
    }
  }

  /** Nilai jawaban uraian/isian dengan AI. items: [{q, answer}] → [{skor, umpanBalik}] */
  async function grade(items, { signal } = {}) {
    const prompt = `Nilai jawaban siswa berikut secara adil seperti guru. Bandingkan dengan kunci/jawaban model. Beri skor 0–100 dan umpan balik singkat (1–3 kalimat, sebut apa yang kurang).

${items.map((it, k) => `Soal no ${k + 1}\n${it.q.stimulus ? `Stimulus: ${it.q.stimulus}\n` : ''}Pertanyaan: ${it.q.pertanyaan}\nKunci/jawaban model: ${it.q.kunciTeks}\nJawaban siswa: ${it.answer || '(kosong)'}\n`).join('\n')}`;
    const { data } = await generateJSON({ parts: [{ text: prompt }], system: 'Kamu adalah guru yang menilai jawaban siswa dengan adil dan membangun.', schema: GRADE_SCHEMA, signal, thinking: 'low' });
    const map = new Map((data.hasil || []).map(h => [Number(h.no), h]));
    return items.map((_, k) => {
      const h = map.get(k + 1);
      return h ? { skor: Math.max(0, Math.min(100, Number(h.skor) || 0)), umpanBalik: str(h.umpanBalik) } : null;
    });
  }

  return { run, grade, estimateRequests, TYPES, TYPE_KEYS, validate, _test: { typeSequence, levelSequence, similar } };
})();
