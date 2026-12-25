// 生成网站默认的示例 K 线图（SVG，纯本地绘制，无外部依赖）
// 用法：node tools/make-charts.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'assets', 'charts');
mkdirSync(outDir, { recursive: true });

const W = 1200;
const H = 700;
const PAD = { l: 46, r: 158, t: 70, b: 60 };
const plot = { x: PAD.l, y: PAD.t, w: W - PAD.l - PAD.r, h: H - PAD.t - PAD.b };
const SANS = "'Microsoft YaHei','PingFang SC','Noto Sans SC','Helvetica Neue',Arial,sans-serif";

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerpPath(way, t) {
  for (let i = 0; i < way.length - 1; i++) {
    const [t0, v0] = way[i];
    const [t1, v1] = way[i + 1];
    if (t >= t0 && t <= t1) {
      const k = (t - t0) / (t1 - t0 || 1);
      const s = k * k * (3 - 2 * k); // smoothstep
      return v0 + (v1 - v0) * s;
    }
  }
  return way[way.length - 1][1];
}

const SCENARIOS = {
  down: {
    file: 'chart-down.svg',
    label: '日线 · 下降结构示意',
    candles: 46,
    seed: 20261225,
    way: [
      [0, 0.74], [0.16, 0.84], [0.3, 0.66], [0.42, 0.6], [0.52, 0.48],
      [0.6, 0.52], [0.72, 0.34], [0.82, 0.3], [0.9, 0.2], [1, 0.27],
    ],
    resistance: 0.6,
    support: 0.21,
    annotate: '反弹在压力区受阻',
  },
  up: {
    file: 'chart-up.svg',
    label: '日线 · 上升结构示意',
    candles: 46,
    seed: 20261226,
    way: [
      [0, 0.24], [0.12, 0.17], [0.24, 0.3], [0.36, 0.42], [0.46, 0.38],
      [0.6, 0.56], [0.72, 0.62], [0.82, 0.74], [0.92, 0.82], [1, 0.74],
    ],
    resistance: 0.83,
    support: 0.3,
    annotate: '回踩支撑后企稳',
  },
  range: {
    file: 'chart-range.svg',
    label: '日线 · 区间震荡示意',
    candles: 46,
    seed: 20261227,
    way: [
      [0, 0.5], [0.1, 0.64], [0.2, 0.38], [0.3, 0.62], [0.4, 0.36],
      [0.5, 0.6], [0.6, 0.37], [0.7, 0.63], [0.8, 0.39], [0.9, 0.6], [1, 0.5],
    ],
    resistance: 0.72,
    support: 0.31,
    annotate: '区间边界反复拉锯',
  },
  weekly: {
    file: 'chart-weekly.svg',
    label: '周线 · 下降结构示意',
    candles: 28,
    seed: 20261228,
    way: [
      [0, 0.86], [0.2, 0.9], [0.38, 0.74], [0.5, 0.64], [0.64, 0.46],
      [0.8, 0.3], [0.92, 0.24], [1, 0.3],
    ],
    resistance: 0.64,
    support: 0.25,
    annotate: '高点逐级下移',
  },
};

function build(sc) {
  const rnd = mulberry32(sc.seed);
  const N = sc.candles;
  const slot = plot.w / N;
  const bodyW = Math.max(7, slot * 0.56);
  const priceToY = (p) => plot.y + plot.h * (1 - p);

  // 生成 OHLC 数据
  const candles = [];
  let prevClose = lerpPath(sc.way, 0) + (rnd() - 0.5) * 0.03;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const base = lerpPath(sc.way, t);
    const noise = (rnd() - 0.5) * 0.055;
    const open = prevClose;
    let close = base + noise;
    close = Math.max(0.08, Math.min(0.94, close));
    const hi = Math.max(open, close) + rnd() * 0.035 + 0.008;
    const lo = Math.min(open, close) - rnd() * 0.035 - 0.008;
    candles.push({
      i,
      t,
      open,
      close,
      high: Math.min(0.97, hi),
      low: Math.max(0.04, lo),
      up: close >= open,
    });
    prevClose = close;
  }

  // 均线
  const ma = (len) =>
    candles.map((c, i) => {
      if (i < len - 1) return null;
      let sum = 0;
      for (let k = i - len + 1; k <= i; k++) sum += candles[k].close;
      return sum / len;
    });
  const ma5 = ma(5);
  const ma20 = ma(20);

  const pointsOf = (arr) => arr.map((v, i) => (v == null ? null : [plot.x + slot * i + slot / 2, priceToY(v)])).filter(Boolean);
  function smoothLine(pts) {
    if (pts.length < 2) return '';
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i][0] + pts[i + 1][0]) / 2;
      const yc = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${xc.toFixed(1)},${yc.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L${last[0].toFixed(1)},${last[1].toFixed(1)}`;
    return d;
  }

  // 网格
  let grid = '';
  for (let i = 0; i <= 6; i++) {
    const y = plot.y + (plot.h / 6) * i;
    grid += `<line x1="${plot.x}" y1="${y.toFixed(1)}" x2="${plot.x + plot.w}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,.055)" stroke-width="1"/>`;
  }
  for (let i = 0; i <= 8; i++) {
    const x = plot.x + (plot.w / 8) * i;
    grid += `<line x1="${x.toFixed(1)}" y1="${plot.y}" x2="${x.toFixed(1)}" y2="${plot.y + plot.h}" stroke="rgba(255,255,255,.04)" stroke-width="1"/>`;
  }

  // K线
  let bodies = '';
  let wicks = '';
  candles.forEach((c) => {
    const cx = plot.x + slot * c.i + slot / 2;
    const yO = priceToY(c.open);
    const yC = priceToY(c.close);
    const yH = priceToY(c.high);
    const yL = priceToY(c.low);
    const color = c.up ? '#e3625c' : '#2ea287';
    const top = Math.min(yO, yC);
    const h = Math.max(2, Math.abs(yC - yO));
    wicks += `<line x1="${cx.toFixed(1)}" y1="${yH.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yL.toFixed(1)}" stroke="${color}" stroke-width="1.4" stroke-linecap="round" opacity=".9"/>`;
    bodies += `<rect x="${(cx - bodyW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${c.up ? color : '#0f2033'}" stroke="${color}" stroke-width="1.5"/>`;
  });

  // 支撑 / 压力区
  const zone = (p, label, color, align) => {
    const y = priceToY(p);
    const labelW = 92;
    const lx = plot.x + plot.w + 16;
    return (
      `<rect x="${plot.x}" y="${(y - 5).toFixed(1)}" width="${plot.w}" height="10" fill="${color}" opacity=".065"/>` +
      `<line x1="${plot.x}" y1="${y.toFixed(1)}" x2="${plot.x + plot.w}" y2="${y.toFixed(1)}" stroke="${color}" stroke-width="1.2" stroke-dasharray="7 6" opacity=".9"/>` +
      `<rect x="${lx}" y="${(y - 14).toFixed(1)}" width="${labelW}" height="28" rx="6" fill="${color}" fill-opacity=".14" stroke="${color}" stroke-opacity=".45" stroke-width="1"/>` +
      `<text x="${lx + labelW / 2}" y="${(y + 4.5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" fill="${color}" letter-spacing="1">${label}</text>` +
      `<text x="${plot.x + 10}" y="${(y - 9).toFixed(1)}" font-size="10.5" fill="${color}" opacity=".8">${align === 'top' ? '上方压力' : '下方支撑'}</text>`
    );
  };
  const zones =
    zone(sc.resistance, '压力区', '#e58d6d', 'top') + zone(sc.support, '支撑区', '#5cc0a4', 'bottom');

  // 最新价标记
  const last = candles[candles.length - 1];
  const lastY = priceToY(last.close);
  const lastX = plot.x + slot * last.i + slot / 2;
  const marker =
    `<line x1="${plot.x}" y1="${lastY.toFixed(1)}" x2="${plot.x + plot.w}" y2="${lastY.toFixed(1)}" stroke="rgba(236,200,138,.55)" stroke-width="1" stroke-dasharray="2 5"/>` +
    `<circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="4.2" fill="#f1d49b"/>` +
    `<circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="9" fill="none" stroke="#f1d49b" stroke-opacity=".4"/>` +
    `<rect x="${plot.x + 12}" y="${(lastY - 26).toFixed(1)}" width="86" height="22" rx="6" fill="rgba(16,29,44,.86)" stroke="rgba(236,200,138,.35)"/>` +
    `<text x="${plot.x + 55}" y="${(lastY - 11).toFixed(1)}" text-anchor="middle" font-size="11" fill="#f1d49b">最新观察位</text>`;

  // 右侧装饰刻度
  let ticks = '';
  for (let i = 0; i <= 6; i++) {
    const y = plot.y + (plot.h / 6) * i;
    ticks += `<line x1="${plot.x + plot.w}" y1="${y.toFixed(1)}" x2="${plot.x + plot.w + 5}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,.22)"/>`;
  }

  // 标注文字
  const lastX2 = plot.x + slot * (last.i - 5) + slot / 2;
  const lastY2 = priceToY(last.close) + (sc.file === 'chart-up.svg' ? 50 : -48);
  const annotate = `<text x="${Math.min(plot.x + plot.w - 150, Math.max(plot.x + 120, lastX2)).toFixed(1)}" y="${lastY2.toFixed(1)}" text-anchor="middle" font-size="12.5" fill="#c9d4de" opacity=".82">${sc.annotate}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${sc.label} · 示例图形">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0c1725"/>
      <stop offset=".55" stop-color="#101d2c"/>
      <stop offset="1" stop-color="#13253a"/>
    </linearGradient>
    <radialGradient id="glow" cx=".82" cy=".08" r=".75">
      <stop offset="0" stop-color="#d6a45c" stop-opacity=".16"/>
      <stop offset="1" stop-color="#d6a45c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset=".55" stop-color="#0b1621" stop-opacity="0"/>
      <stop offset="1" stop-color="#0b1621" stop-opacity=".55"/>
    </linearGradient>
    <clipPath id="clip"><rect x="${plot.x}" y="${plot.y}" width="${plot.w}" height="${plot.h}" rx="4"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${grid}
  <g clip-path="url(#clip)">
    ${zones}
    ${wicks}
    ${bodies}
    ${ma5.some(Boolean) ? `<path d="${smoothLine(pointsOf(ma5))}" fill="none" stroke="#eab866" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/>` : ''}
    ${ma20.some(Boolean) ? `<path d="${smoothLine(pointsOf(ma20))}" fill="none" stroke="#7ea6d8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>` : ''}
    ${marker}
    ${annotate}
  </g>
  <rect x="${plot.x}" y="${plot.y}" width="${plot.w}" height="${plot.h}" rx="4" fill="none" stroke="rgba(255,255,255,.1)"/>
  <rect x="0" y="${H - 150}" width="${W}" height="150" fill="url(#fade)"/>
  ${ticks}
  <g font-family="${SANS}">
    <rect x="${PAD.l}" y="22" width="76" height="26" rx="13" fill="rgba(214,164,92,.16)" stroke="rgba(214,164,92,.45)"/>
    <text x="${PAD.l + 38}" y="39.5" text-anchor="middle" font-size="12.5" font-weight="700" fill="#ecc88a" letter-spacing="1">示例图形</text>
    <text x="${PAD.l + 92}" y="40" font-size="14" fill="#e7edf2" opacity=".9" letter-spacing="1">${sc.label}</text>
    <text x="${W - PAD.r + 58}" y="39.5" text-anchor="end" font-size="11.5" fill="#8fa0af" letter-spacing=".5">非真实行情 · 仅用于展示研判格式</text>
    <text x="${plot.x + plot.w - 12}" y="${plot.y + 20}" text-anchor="end" font-size="11" fill="#eab866">— MA5</text>
    <text x="${plot.x + plot.w - 66}" y="${plot.y + 20}" text-anchor="end" font-size="11" fill="#7ea6d8">— MA20</text>
    <text x="${PAD.l}" y="${H - 20}" font-size="11" fill="#7f8fa0" letter-spacing=".6">K 线仅作结构示意，不代表任何品种的真实价格与走势 · 大宗商品分析</text>
  </g>
</svg>
`;
  return svg;
}

for (const key of Object.keys(SCENARIOS)) {
  const sc = SCENARIOS[key];
  writeFileSync(join(outDir, sc.file), build(sc), 'utf8');
  console.log('written', 'assets/charts/' + sc.file);
}
