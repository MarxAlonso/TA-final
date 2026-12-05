// Gráfico de líneas en vivo (SVG) para la telemetría del gemelo digital.
// Una serie por equipo, color fijo por equipo, leyenda + etiqueta directa al final de cada línea,
// y cruz con tooltip al pasar el dedo / mouse.

export interface LiveSeries {
  id: string;
  label: string;
  color: string;
}

interface Options {
  title: string;
  unit: string;
  series: LiveSeries[];
  /** Cantidad de muestras visibles. */
  capacity?: number;
  /** Rango mínimo del eje Y, para que el ruido no parezca una gran variación. */
  minSpan?: number;
  decimals?: number;
}

const NS = 'http://www.w3.org/2000/svg';
const H = 150;
const M = { top: 10, right: 92, bottom: 20, left: 36 };

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function niceTicks(min: number, max: number, count = 3) {
  const span = max - min || 1;
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return { lo, hi, ticks };
}

export class LiveLineChart {
  private readonly root: HTMLElement;
  private readonly plot: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly opts: Required<Options>;
  private values: number[][] = [];
  private times: number[] = [];
  private hoverIndex: number | null = null;

  constructor(container: HTMLElement, options: Options) {
    this.opts = { capacity: 60, minSpan: 4, decimals: 1, ...options };
    this.root = document.createElement('figure');
    this.root.className = 'live-chart';
    const cap = document.createElement('figcaption');
    const title = document.createElement('strong');
    title.textContent = `${options.title} (${options.unit})`;
    const legend = document.createElement('ul');
    legend.className = 'viz-legend';
    for (const s of options.series) {
      const li = document.createElement('li');
      const sw = document.createElement('i');
      sw.style.background = s.color;
      li.append(sw, document.createTextNode(s.label));
      legend.append(li);
    }
    cap.append(title, legend);
    this.plot = document.createElement('div');
    this.plot.className = 'live-plot';
    this.tip = document.createElement('div');
    this.tip.className = 'viz-tip hidden';
    this.tip.setAttribute('role', 'status');
    this.root.append(cap, this.plot, this.tip);
    container.append(this.root);

    const onMove = (e: PointerEvent) => {
      const svgEl = this.plot.querySelector('svg');
      if (!svgEl || this.times.length < 2) return;
      const r = svgEl.getBoundingClientRect();
      const x = e.clientX - r.left;
      const w = r.width - M.left - M.right;
      const i = Math.round(((x - M.left) / w) * (this.opts.capacity - 1)) - (this.opts.capacity - this.times.length);
      this.hoverIndex = Math.max(0, Math.min(this.times.length - 1, i));
      this.render();
    };
    this.plot.addEventListener('pointermove', onMove);
    this.plot.addEventListener('pointerdown', onMove);
    this.plot.addEventListener('pointerleave', () => {
      this.hoverIndex = null;
      this.render();
    });
    new ResizeObserver(() => this.render()).observe(this.plot);
  }

  clear() {
    this.values = [];
    this.times = [];
    this.hoverIndex = null;
    this.render();
  }

  push(time: number, values: number[]) {
    this.times.push(time);
    this.values.push(values);
    if (this.times.length > this.opts.capacity) {
      this.times.shift();
      this.values.shift();
      if (this.hoverIndex !== null) this.hoverIndex = Math.max(0, this.hoverIndex - 1);
    }
    this.render();
  }

  private render() {
    const W = this.plot.clientWidth;
    if (!W) return;
    const { capacity, series, decimals, unit } = this.opts;
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img' });
    root.setAttribute('aria-label', `${this.opts.title}, últimos ${capacity * 2} segundos`);

    const n = this.times.length;
    if (!n) {
      const t = svg('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'viz-empty' });
      t.textContent = 'Esperando datos del gemelo digital…';
      root.append(t);
      this.plot.replaceChildren(root);
      this.tip.classList.add('hidden');
      return;
    }

    const flat = this.values.flat().filter(Number.isFinite);
    let min = Math.min(...flat);
    let max = Math.max(...flat);
    if (max - min < this.opts.minSpan) {
      const mid = (max + min) / 2;
      min = mid - this.opts.minSpan / 2;
      max = mid + this.opts.minSpan / 2;
    }
    const { lo, hi, ticks } = niceTicks(min, max);
    const pw = W - M.left - M.right;
    const ph = H - M.top - M.bottom;
    const offset = capacity - n; // las muestras entran por la derecha
    const xOf = (i: number) => M.left + ((i + offset) / (capacity - 1)) * pw;
    const yOf = (v: number) => M.top + ph - ((v - lo) / (hi - lo || 1)) * ph;

    // Grilla y eje Y (recesivos)
    for (const t of ticks) {
      const y = yOf(t);
      root.append(svg('line', { x1: M.left, x2: M.left + pw, y1: y, y2: y, class: 'viz-grid' }));
      const lab = svg('text', { x: M.left - 6, y: y + 3.5, 'text-anchor': 'end', class: 'viz-axis' });
      lab.textContent = String(+t.toFixed(1));
      root.append(lab);
    }
    const left = svg('text', { x: M.left, y: H - 4, class: 'viz-axis' });
    left.textContent = `hace ${capacity * 2 / 60} min`;
    const right = svg('text', { x: M.left + pw, y: H - 4, 'text-anchor': 'end', class: 'viz-axis' });
    right.textContent = 'ahora';
    root.append(left, right);

    // Líneas
    series.forEach((s, si) => {
      const d = this.values
        .map((row, i) => (Number.isFinite(row[si]) ? `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(row[si]).toFixed(1)}` : ''))
        .join('');
      root.append(svg('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    });

    // Etiquetas directas al final (separadas si chocan)
    const last = this.values[n - 1];
    const labels = series
      .map((s, si) => ({ s, v: last[si], y: yOf(last[si]) }))
      .filter((l) => Number.isFinite(l.v))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) {
      if (labels[i].y - labels[i - 1].y < 13) labels[i].y = labels[i - 1].y + 13;
    }
    for (const l of labels) {
      const x = xOf(n - 1);
      root.append(svg('circle', { cx: x, cy: yOf(l.v), r: 4, fill: l.s.color, class: 'viz-dot' }));
      const t = svg('text', { x: x + 9, y: l.y + 4, class: 'viz-label' });
      t.textContent = `${l.v.toFixed(decimals)} ${unit}`;
      root.append(t);
    }

    // Cruz + tooltip
    if (this.hoverIndex !== null && this.hoverIndex < n) {
      const i = this.hoverIndex;
      const x = xOf(i);
      root.append(svg('line', { x1: x, x2: x, y1: M.top, y2: M.top + ph, class: 'viz-cross' }));
      series.forEach((s, si) => {
        const v = this.values[i][si];
        if (Number.isFinite(v)) root.append(svg('circle', { cx: x, cy: yOf(v), r: 4, fill: s.color, class: 'viz-dot' }));
      });
      const ago = Math.round((this.times[n - 1] - this.times[i]) / 1000);
      this.tip.replaceChildren(
        Object.assign(document.createElement('strong'), { textContent: ago ? `hace ${ago} s` : 'ahora' }),
        ...series.map((s, si) => {
          const row = document.createElement('span');
          const sw = document.createElement('i');
          sw.style.background = s.color;
          row.append(sw, document.createTextNode(`${s.label}: ${this.values[i][si].toFixed(decimals)} ${unit}`));
          return row;
        }),
      );
      this.tip.classList.remove('hidden');
      const tipW = this.tip.offsetWidth;
      this.tip.style.left = `${Math.min(Math.max(0, x - tipW / 2), W - tipW)}px`;
    } else {
      this.tip.classList.add('hidden');
    }

    this.plot.replaceChildren(root);
  }
}
