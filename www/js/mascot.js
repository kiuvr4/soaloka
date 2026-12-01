/* soaloka — Oka, maskot burung hantu berkacamata & bertopi toga.
 * SL.mascot.svg(mood) → string SVG. mood: hai | mikir | senang | sedih | baca
 * Animasi (kedip, ayun, lambai) diatur di styles.css lewat kelas .oka-* */
window.SL = window.SL || {};

SL.mascot = (() => {
  const C = {
    body: 'var(--oka-body, #7a5236)',
    bodyDark: 'var(--oka-body-dark, #5e3d27)',
    belly: 'var(--oka-belly, #f3e6cc)',
    face: 'var(--oka-face, #fbf3e2)',
    rim: 'var(--oka-rim, #c89b3c)',
    eye: '#1c2333',
    beak: '#e39a3b',
    cap: 'var(--oka-cap, #1f3a5f)',
    capTop: 'var(--oka-cap-top, #2a4a75)',
    tassel: 'var(--oka-rim, #c89b3c)',
    cheek: '#e8a08a'
  };

  function eyes(mood) {
    if (mood === 'senang') {
      return `<path d="M64 108q12-12 24 0M112 108q12-12 24 0" stroke="${C.eye}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
    }
    const off = { mikir: [4, -5], sedih: [0, 4], baca: [0, 6] }[mood] || [0, 0];
    const pupil = (cx) => `<circle cx="${cx + off[0]}" cy="${106 + off[1]}" r="10.5" fill="${C.eye}"/>
      <circle cx="${cx + off[0] + 3.5}" cy="${106 + off[1] - 4}" r="3.6" fill="#fff"/>
      <circle cx="${cx + off[0] - 3}" cy="${106 + off[1] + 4}" r="1.6" fill="#fff" opacity=".8"/>`;
    return `<g class="oka-eyes">${pupil(76)}${pupil(124)}</g>
      <g class="oka-lids" style="transform-box:fill-box;transform-origin:center top;transform:scaleY(0)"><ellipse cx="76" cy="106" rx="19" ry="19" fill="${C.face}"/><ellipse cx="124" cy="106" rx="19" ry="19" fill="${C.face}"/></g>`;
  }

  function brows(mood) {
    if (mood === 'sedih') return `<path d="M60 86l26-8M140 86l-26-8" stroke="${C.bodyDark}" stroke-width="4.5" stroke-linecap="round"/>`;
    if (mood === 'mikir') return `<path d="M60 82q14-8 26-2M114 76q14-6 26 2" stroke="${C.bodyDark}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
    if (mood === 'senang') return `<path d="M60 80q14-9 26-3M114 77q12-6 26 3" stroke="${C.bodyDark}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
    return '';
  }

  function beak(mood) {
    if (mood === 'senang') {
      return `<path d="M90 121h20q-2 15-10 17q-8-2-10-17z" fill="${C.beak}"/><path d="M93 126q7 5 14 0" stroke="#b5672a" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    }
    return `<path d="M100 118l-9 7q5 10 9 12q4-2 9-12z" fill="${C.beak}"/><path d="M91 125q9 4 18 0" stroke="#b5672a" stroke-width="1.6" fill="none"/>`;
  }

  function wings(mood) {
    const left = `<path d="M42 118q-16 22-6 56q10 6 20-4q-4-30 0-48z" fill="${C.bodyDark}"/>`;
    if (mood === 'hai') {
      return `${left}<g class="oka-wave"><path d="M156 116q22-16 30-44q-12-4-20 6q-10 14-18 28z" fill="${C.bodyDark}"/>
        <path d="M170 86l10-6M172 94l11-2" stroke="${C.body}" stroke-width="2.5" stroke-linecap="round"/></g>`;
    }
    if (mood === 'mikir') {
      return `${left}<path d="M156 120q16 10 6 26q-12 10-38 12q-6-6 0-10q18-2 26-10q4-8-2-14z" fill="${C.bodyDark}"/>`;
    }
    if (mood === 'baca') return '';
    return `${left}<path d="M158 118q16 22 6 56q-10 6-20-4q4-30 0-48z" fill="${C.bodyDark}"/>`;
  }

  function extras(mood) {
    if (mood === 'mikir') {
      return `<g class="oka-thought" fill="var(--oka-thought, #c89b3c)">
        <circle cx="166" cy="60" r="4"/><circle cx="176" cy="44" r="5.5"/><circle cx="186" cy="24" r="7.5"/></g>`;
    }
    if (mood === 'senang') {
      const star = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-10l2.6 7.4L10 0l-7.4 2.6L0 10l-2.6-7.4L-10 0l7.4-2.6z"/>`;
      return `<g class="oka-sparkle" fill="var(--oka-rim, #c89b3c)">${star(28, 62, 1)}${star(176, 72, .8)}${star(18, 112, .6)}${star(186, 128, .55)}</g>`;
    }
    if (mood === 'sedih') {
      return `<path class="oka-drop" d="M146 92q5 9 0 13q-5-4 0-13z" fill="#8ec5e8"/>`;
    }
    if (mood === 'baca') {
      return `<g class="oka-book">
        <path d="M100 150q-28-10-58-4v44q30-6 58 4z" fill="var(--oka-cap, #1f3a5f)"/>
        <path d="M100 150q28-10 58-4v44q-30-6-58 4z" fill="var(--oka-cap-top, #2a4a75)"/>
        <path d="M100 154q-24-8-50-4v36q26-4 50 4zM100 154q24-8 50-4v36q-26-4-50 4z" fill="#fbf6ea"/>
        <path d="M58 160q18-2 34 3M58 168q18-2 34 3M58 176q18-2 34 3M108 163q16-5 34-3M108 171q16-5 34-3M108 179q16-5 34-3" stroke="#c9bda4" stroke-width="2" fill="none"/>
        <path d="M100 150v44" stroke="#c89b3c" stroke-width="2.5"/>
        <path d="M40 150q-6 14 4 20M160 150q6 14-4 20" stroke="${C.bodyDark}" stroke-width="12" stroke-linecap="round" fill="none"/></g>`;
    }
    return '';
  }

  function svg(mood = 'hai', { title = 'Oka, maskot soaloka', head = false } = {}) {
    return `<svg class="oka oka-${mood}${head ? ' oka-head' : ''}" viewBox="${head ? '30 24 140 130' : '0 0 200 220'}" role="img" aria-label="${title}">
  <ellipse class="oka-shadow" cx="100" cy="210" rx="50" ry="6" fill="currentColor" opacity=".12"/>
  <g class="oka-bob">
    <path d="M84 196q-6 8-14 6M84 196q-2 9 2 10M84 196q4 8 10 6M116 196q-6 8-10 6M116 196q2 9-2 10M116 196q6 8 14 6" stroke="${C.beak}" stroke-width="5" stroke-linecap="round" fill="none"/>
    ${wings(mood)}
    <path d="M100 52c40 0 64 34 64 76c0 44-26 70-64 70s-64-26-64-70c0-42 24-76 64-76z" fill="${C.body}"/>
    <path d="M52 66l-6-22 22 12zM148 66l6-22-22 12z" fill="${C.body}"/>
    <ellipse cx="100" cy="156" rx="40" ry="38" fill="${C.belly}"/>
    <path d="M78 146q5 5 10 0q5 5 10 0q5 5 10 0q5 5 10 0M84 160q5 5 10 0q5 5 10 0q5 5 10 0M90 174q5 5 10 0q5 5 10 0" stroke="${C.bodyDark}" stroke-width="2" fill="none" opacity=".35" stroke-linecap="round"/>
    <circle cx="76" cy="106" r="26" fill="${C.face}"/>
    <circle cx="124" cy="106" r="26" fill="${C.face}"/>
    <circle cx="56" cy="124" r="6" fill="${C.cheek}" opacity=".55"/>
    <circle cx="144" cy="124" r="6" fill="${C.cheek}" opacity=".55"/>
    ${eyes(mood)}
    <g fill="none" stroke="${C.rim}" stroke-width="4">
      <circle cx="76" cy="106" r="21"/><circle cx="124" cy="106" r="21"/>
      <path d="M97 104q3-4 6 0" stroke-linecap="round"/>
    </g>
    ${brows(mood)}
    ${beak(mood)}
    <g class="oka-cap">
      <path d="M68 58q32-10 64 0v14q-32-8-64 0z" fill="${C.cap}"/>
      <path d="M100 30l62 20-62 20-62-20z" fill="${C.capTop}"/>
      <path d="M100 30l62 20-62 20-62-20z" fill="none" stroke="${C.cap}" stroke-width="2"/>
      <circle cx="100" cy="50" r="4" fill="${C.tassel}"/>
      <g class="oka-tassel">
        <path d="M100 50q30 2 46 8v26" stroke="${C.tassel}" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M141 82h10l2 16h-14z" fill="${C.tassel}"/>
      </g>
    </g>
    ${extras(mood)}
  </g>
</svg>`;
  }

  return { svg };
})();
