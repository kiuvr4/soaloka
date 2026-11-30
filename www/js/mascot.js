/* soaloka — Sora, maskot Samoyed berkacamata dengan topi toga.
 * sora(mood, {book}) → string SVG. mood: 'calm' | 'happy' | 'think' | 'cheer'
 * Warna diatur dari CSS (--sora-*) supaya ikut tema. */
window.SL = window.SL || {};

SL.sora = (() => {
  // Kepala berbulu: elips dengan tepi bergelombang
  function fluff(cx, cy, rx, ry, n, bulge) {
    const pts = [];
    for (let k = 0; k < n; k++) {
      const t = (Math.PI * 2 * k) / n - Math.PI / 2;
      pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
    }
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let k = 0; k < n; k++) {
      const [x1, y1] = pts[k];
      const [x2, y2] = pts[(k + 1) % n];
      const r = Math.hypot(x2 - x1, y2 - y1) * bulge;
      d += ` A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    return d + 'Z';
  }
  const HEAD = fluff(80, 94, 49, 43, 16, 0.62);
  const CHEEK_L = fluff(58, 112, 14, 11, 7, 0.6);
  const CHEEK_R = fluff(102, 112, 14, 11, 7, 0.6);

  function eyes(mood) {
    if (mood === 'happy' || mood === 'cheer') {
      return `<path d="M59 98 Q64 91.5 69 98 M91 98 Q96 91.5 101 98" class="s-line" stroke-width="3"/>`;
    }
    const dx = mood === 'think' ? 1.6 : 0, dy = mood === 'think' ? -2.2 : 0;
    return `<g class="s-eyes">
      <ellipse cx="${64 + dx}" cy="${96 + dy}" rx="3.6" ry="4.6" class="s-ink"/>
      <ellipse cx="${96 + dx}" cy="${96 + dy}" rx="3.6" ry="4.6" class="s-ink"/>
      <circle cx="${65.3 + dx}" cy="${94.4 + dy}" r="1.2" fill="#fff"/>
      <circle cx="${97.3 + dx}" cy="${94.4 + dy}" r="1.2" fill="#fff"/>
    </g>`;
  }

  function mouth(mood) {
    if (mood === 'happy' || mood === 'cheer') {
      return `<path d="M71.5 117.5 Q80 131 88.5 117.5 Z" class="s-ink"/><path d="M75.5 122.5 Q80 128.5 84.5 122.5 Q80 120.5 75.5 122.5Z" class="s-tongue"/>`;
    }
    if (mood === 'think') return `<path d="M75 120 Q80 122.5 85 119" class="s-line" stroke-width="2.4"/>`;
    return `<path d="M80 113.5 V117 M71.5 117 Q75.8 122.5 80 117 Q84.2 122.5 88.5 117" class="s-line" stroke-width="2.4"/>`;
  }

  function book() {
    return `<g class="s-book">
      <path d="M44 132 Q62 126 80 134 Q98 126 116 132 L116 154 Q98 148 80 156 Q62 148 44 154 Z" class="s-page" stroke-width="2.6"/>
      <path d="M80 134 V156" class="s-line" stroke-width="2.2"/>
      <path d="M52 138 Q63 135 72 139 M52 144 Q63 141 72 145 M88 139 Q97 135 108 138 M88 145 Q97 141 108 144" class="s-line s-thin" stroke-width="1.6"/>
    </g>`;
  }

  function sora(mood = 'calm', { book: withBook = false, label = 'Sora' } = {}) {
    return `<svg class="sora sora-${mood}" viewBox="0 0 160 160" role="img" aria-label="${label}">
      <!-- telinga -->
      <path d="M42 78 Q31 60 28 44 Q27.5 39 32 40.5 Q48 47 63 60 Z" class="s-fur" stroke-width="3"/>
      <path d="M118 78 Q129 60 132 44 Q132.5 39 128 40.5 Q112 47 97 60 Z" class="s-fur" stroke-width="3"/>
      <path d="M43 70 Q37 58 35 48 Q46 53 55 61 Z" class="s-blush"/>
      <path d="M117 70 Q123 58 125 48 Q114 53 105 61 Z" class="s-blush"/>
      <!-- kepala -->
      <path d="${HEAD}" class="s-fur" stroke-width="3"/>
      <path d="${CHEEK_L}" class="s-fur s-soft" stroke-width="0"/>
      <path d="${CHEEK_R}" class="s-fur s-soft" stroke-width="0"/>
      <!-- pipi -->
      <ellipse cx="50" cy="111" rx="6.5" ry="3.6" class="s-blush"/>
      <ellipse cx="110" cy="111" rx="6.5" ry="3.6" class="s-blush"/>
      <!-- kacamata -->
      <g class="s-glasses">
        <circle cx="64" cy="96" r="13" class="s-lens" stroke-width="2.6"/>
        <circle cx="96" cy="96" r="13" class="s-lens" stroke-width="2.6"/>
        <path d="M77 94.5 Q80 91 83 94.5 M51 94 L38 89 M109 94 L122 89" class="s-line" stroke-width="2.6"/>
      </g>
      ${eyes(mood)}
      <!-- hidung & mulut -->
      <path d="M74.5 108.5 Q80 104.5 85.5 108.5 Q83.5 114 80 114 Q76.5 114 74.5 108.5 Z" class="s-ink"/>
      ${mouth(mood)}
      <!-- topi toga -->
      <g class="s-cap">
        <path d="M60 44 L60 56 Q80 63 100 56 L100 44 Z" class="s-capfill"/>
        <path d="M80 19 L121 34 L80 49 L39 34 Z" class="s-capfill s-captop" stroke-width="2.4"/>
        <circle cx="80" cy="34" r="2.6" class="s-gold"/>
        <path d="M80 34 L115 39 L116 58" class="s-goldline" stroke-width="2.2"/>
        <path d="M112.5 57 L119.5 57 L121 68 L111 68 Z" class="s-gold"/>
      </g>
      ${mood === 'cheer' ? '<path d="M18 40 l4 -9 M14 56 l-9 -2 M142 40 l-4 -9 M146 56 l9 -2" class="s-goldline" stroke-width="3"/>' : ''}
      ${withBook ? book() : '<path d="M66 140 L80 146 L66 152 Z M94 140 L80 146 L94 152 Z" class="s-capfill"/><circle cx="80" cy="146" r="3" class="s-capfill"/>'}
    </svg>`;
  }

  const TIPS = [
    'Menguji diri sendiri lewat latihan soal lebih efektif daripada membaca ulang catatan. Namanya <em>retrieval practice</em>.',
    'Kerjakan dulu soal yang kamu yakin, tandai yang ragu, lalu kembali di akhir.',
    'Baca pembahasan walaupun jawabanmu benar. Kadang benarnya karena menebak.',
    'Belajar sedikit tapi sering (berjeda) lebih nempel daripada sistem kebut semalam.',
    'Salah itu bagus! Soal yang salah menunjukkan bagian yang paling perlu kamu pelajari.',
    'Coba jelaskan jawabanmu dengan kata-katamu sendiri. Kalau bisa, berarti kamu paham.',
    'Campur beberapa topik dalam satu sesi latihan supaya otak terbiasa memilih strategi.',
    'Istirahat 5 menit tiap 25–30 menit belajar membantu fokus tetap tajam.'
  ];

  return { sora, TIPS };
})();
