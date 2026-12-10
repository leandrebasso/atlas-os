// Graphiques SVG sans dependance : legers et lisibles sur mobile.

const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function ring(value, { size = 132, stroke = 10, label = '', sub = '' } = {}) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  return `
    <svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(label)} ${Math.round(clamped)}%">
      <defs>
        <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#4d7cff" />
          <stop offset=".55" stop-color="#7c5cff" />
          <stop offset="1" stop-color="#a855f7" />
        </linearGradient>
      </defs>
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="rgba(120,140,255,.14)" stroke-width="${stroke}" />
      <circle class="ring__value" cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="url(#ringGrad)"
        stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${circumference.toFixed(1)}"
        stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})" />
      <text x="50%" y="47%" text-anchor="middle" class="ring__num">${Math.round(clamped)}%</text>
      <text x="50%" y="63%" text-anchor="middle" class="ring__label">${esc(label)}</text>
      ${sub ? `<text x="50%" y="76%" text-anchor="middle" class="ring__sub">${esc(sub)}</text>` : ''}
    </svg>`;
}

export function bars(values, { labels = [], height = 120 } = {}) {
  const max = Math.max(1, ...values);
  const width = 100;
  const gap = values.length > 1 ? 6 / values.length : 0;
  const barWidth = (width - gap * (values.length - 1)) / values.length;
  const rects = values
    .map((value, index) => {
      const barHeight = Math.max(2, (value / max) * (height - 24));
      const x = index * (barWidth + gap);
      const y = height - 18 - barHeight;
      return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" rx="${Math.min(2.2, barWidth / 2).toFixed(2)}" fill="url(#barGrad)" opacity="${value === 0 ? 0.25 : 1}">
        <title>${esc(labels[index] || '')} : ${value}</title>
      </rect>`;
    })
    .join('');
  return `
    <svg class="bars" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Activite des derniers jours">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6d8dff" />
          <stop offset="1" stop-color="#8b5cf6" stop-opacity=".35" />
        </linearGradient>
      </defs>
      ${rects}
    </svg>`;
}

export function sparkline(values) {
  const series = values.length < 2 ? [...values, ...values] : values;
  const max = Math.max(1, ...series);
  const points = series
    .map((value, index) => `${((index / (series.length - 1)) * 100).toFixed(2)},${(30 - (value / max) * 26).toFixed(2)}`)
    .join(' ');
  return `
    <svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="${points}" fill="none" stroke="url(#ringGrad)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" />
    </svg>`;
}
