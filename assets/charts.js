/* Small, dependency-free SVG charts for the Market page.
   columnChart: one series of vertical bars over days (or bins), with hover tooltips.
   barList:     a ranked horizontal bar list built in HTML. */

const Charts = (() => {
  let uid = 0;

  /** Smallest "round" maximum whose four gridline steps are round numbers too. */
  function niceMax(v) {
    if (v <= 0) return 4;
    const raw = v / 4;
    const p = 10 ** Math.floor(Math.log10(raw));
    for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10]) {
      const step = m * p;
      if (step * 4 >= v && Number.isInteger(step)) return Math.max(4, step * 4);
    }
    return 40 * p;
  }

  /** Rounded top corners, square base anchored on the baseline. */
  function barPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    const b = y + h;
    return `M${x},${b}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${b}Z`;
  }

  /**
   * data: [{label, value, tip, noData}]  (value may be null when noData)
   * opts: {color, height, format(v), axisFormat(v), max}
   */
  function columnChart(el, data, opts = {}) {
    const id = ++uid;
    const color = opts.color || "var(--bar)";
    const height = opts.height || 220;
    const format = opts.format || ((v) => JW.fmt(v));
    const axisFormat = opts.axisFormat || format;
    el.classList.add("chart");
    const tip = document.createElement("div");
    tip.className = "tooltip";
    tip.hidden = true;

    function draw() {
      const width = Math.max(260, el.clientWidth || 600);
      const m = { t: 10, r: 6, b: 26, l: 40 };
      const iw = width - m.l - m.r;
      const ih = height - m.t - m.b;
      const max = opts.max ?? niceMax(Math.max(0, ...data.map((d) => d.value || 0)));
      const y = (v) => m.t + ih - (v / max) * ih;
      const band = iw / data.length;
      const bw = Math.max(2, Math.min(28, band - 2, band * 0.72));
      const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(iw / 52))));

      let g = "";
      for (let i = 0; i <= 4; i++) {
        const v = (max / 4) * i;
        const yy = y(v);
        g += `<line x1="${m.l}" x2="${width - m.r}" y1="${yy}" y2="${yy}"/>`;
        g += `<text x="${m.l - 6}" y="${yy + 3.5}" text-anchor="end">${JW.esc(axisFormat(v))}</text>`;
      }

      let bars = "", labels = "";
      data.forEach((d, i) => {
        const cx = m.l + band * i + band / 2;
        const x = cx - bw / 2;
        if (d.noData) {
          bars += `<rect class="hit" data-i="${i}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}"/>`;
          bars += `<rect class="mark nodata" x="${x}" y="${m.t + ih * 0.55}" width="${bw}" height="${ih * 0.45}" fill="url(#hatch${id})"/>`;
        } else {
          const h = Math.max(0, (m.t + ih) - y(d.value || 0));
          bars += `<rect class="hit" data-i="${i}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}"/>`;
          if (h > 0) bars += `<path class="mark" d="${barPath(x, m.t + ih - h, bw, h, 4)}" style="fill:${color}"/>`;
        }
        if (i % every === 0) labels += `<text x="${cx}" y="${height - 8}" text-anchor="middle">${JW.esc(d.label)}</text>`;
      });

      el.innerHTML = `<svg viewBox="0 0 ${width} ${height}" height="${height}" role="img" aria-label="${JW.esc(opts.ariaLabel || "")}">
        <defs><pattern id="hatch${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2" height="5" style="fill:var(--hatch)"/></pattern></defs>
        <g class="grid">${g}</g>
        <line class="baseline" x1="${m.l}" x2="${width - m.r}" y1="${m.t + ih}" y2="${m.t + ih}"/>
        <g>${bars}</g><g>${labels}</g></svg>`;
      el.appendChild(tip);

      el.querySelectorAll(".hit").forEach((hit) => {
        const i = +hit.dataset.i;
        const d = data[i];
        hit.addEventListener("mouseenter", () => {
          const mark = hit.nextElementSibling;
          if (mark && mark.classList.contains("mark")) mark.classList.add("is-hot");
          tip.innerHTML = d.tip || `<b>${JW.esc(d.label)}</b><br>${d.noData ? "No run recorded" : JW.esc(format(d.value))}`;
          const svg = el.querySelector("svg");
          const scale = svg.getBoundingClientRect().width / width;
          const top = d.noData ? m.t + ih * 0.55 : y(d.value || 0);
          tip.style.left = `${(m.l + band * i + band / 2) * scale}px`;
          tip.style.top = `${top * scale}px`;
          tip.hidden = false;
        });
        hit.addEventListener("mouseleave", () => {
          el.querySelectorAll(".is-hot").forEach((n) => n.classList.remove("is-hot"));
          tip.hidden = true;
        });
      });
    }

    draw();
    let last = el.clientWidth;
    new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - last) > 4) { last = el.clientWidth; draw(); }
    }).observe(el);
  }

  /** items: [{label, value, title, highlight}] already sorted. */
  function barList(el, items, opts = {}) {
    const max = Math.max(1, ...items.map((d) => d.value));
    const format = opts.format || ((v) => JW.fmt(v));
    el.innerHTML = `<ul class="hbars">${items.map((d) => `
      <li class="${d.highlight ? "mine" : ""}" title="${JW.esc(d.title || `${d.label}: ${format(d.value)}`)}">
        <span class="label">${JW.esc(d.label)}</span>
        <span class="track"><span class="fill" style="display:block;width:${(d.value / max) * 100}%;background:${opts.color || "var(--bar)"}"></span></span>
        <span class="val">${JW.esc(format(d.value))}</span></li>`).join("")}</ul>`;
  }

  return { columnChart, barList };
})();
