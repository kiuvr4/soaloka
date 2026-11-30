/* soaloka — membaca file yang diunggah (foto, PDF, DOCX, TXT) */
window.SL = window.SL || {};

SL.files = (() => {
  const MAX_FILE = 15 * 1024 * 1024;
  const MAMMOTH_URL = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
  let uid = 0;

  function dataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error('Gagal membaca file.'));
      r.readAsDataURL(blob);
    });
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Gagal memuat pembaca DOCX. Cek koneksi internet.'));
      document.head.appendChild(s);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gambar tidak bisa dibuka.'));
      img.src = src;
    });
  }

  async function compressImage(file, maxDim = 1600, quality = 0.85) {
    const img = await loadImage(await dataUrl(file));
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const url = canvas.toDataURL('image/jpeg', quality);
    return { mime: 'image/jpeg', data: url.split(',')[1], preview: url };
  }

  async function read(file) {
    if (file.size > MAX_FILE) throw new Error(`${file.name} lebih dari 15 MB.`);
    const name = file.name || 'tempelan.png';
    const ext = (name.split('.').pop() || '').toLowerCase();
    const base = { id: `f${Date.now()}_${uid++}`, name, size: file.size };

    if ((file.type || '').startsWith('image/')) {
      return { ...base, kind: 'image', ...(await compressImage(file)) };
    }
    if (file.type === 'application/pdf' || ext === 'pdf') {
      const url = await dataUrl(file);
      return { ...base, kind: 'pdf', mime: 'application/pdf', data: url.split(',')[1] };
    }
    if (ext === 'docx') {
      await loadScript(MAMMOTH_URL);
      const res = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      const text = (res.value || '').trim();
      if (!text) throw new Error(`${name} tidak berisi teks yang bisa dibaca.`);
      return { ...base, kind: 'text', text };
    }
    if (['txt', 'md', 'csv'].includes(ext) || (file.type || '').startsWith('text/')) {
      return { ...base, kind: 'text', text: (await file.text()).trim() };
    }
    throw new Error(`${name}: format belum didukung. Pakai foto, PDF, DOCX, atau TXT.`);
  }

  /** Ukuran perkiraan (byte) yang akan dikirim ke Gemini */
  function payloadSize(files) {
    return files.reduce((n, f) => n + (f.data ? f.data.length : 0) + (f.text ? f.text.length : 0), 0);
  }

  return { read, payloadSize };
})();
