// Three interactive charts drawn as SVG or HTML from the week's papers.
// Every mark is a button: a click, Enter or Space calls `pick`.
const Charts = (() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let tip;
  const bubble = () => tip ||= document.body.appendChild(Object.assign(document.createElement("div"), {id: "tip", role: "status", hidden: true}));
  const wire = (box, on, pick) => {
    const mark = e => e.target.closest("[data-k]");
    const show = (e, m) => {
      const t = bubble(); t.textContent = m.dataset.tip; t.hidden = false;
      const b = m.getBoundingClientRect(), x = e.clientX || b.x + b.width / 2, y = e.clientY || b.y;
      t.style.left = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, x - t.offsetWidth / 2)) + "px";
      t.style.top = Math.max(8, y - t.offsetHeight - 14) + "px";
      on?.(m.dataset.k);
    };
    const hide = () => { bubble().hidden = true; on?.(null); };
    box.onpointermove = e => { const m = mark(e); m ? show(e, m) : hide(); };
    box.onpointerleave = hide;
    box.onfocusin = e => { const m = mark(e); if (m) show(e, m); };
    box.onfocusout = hide;
    box.onclick = e => { const m = mark(e); if (m) { hide(); pick(m.dataset.k); } };
    box.onkeydown = e => { const m = mark(e); if (m && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); hide(); pick(m.dataset.k); } };
  };
  const button = (key, tip) => `data-k="${esc(key)}" data-tip="${esc(tip)}" tabindex="0" role="button" aria-label="${esc(tip)}"`;

  // columns: [[{key, label}]], links: [{from, to, n, kind}]
  const flow = (svg, {columns, links, rtl, num, pick}) => {
    const w = svg.clientWidth, h = svg.clientHeight; if (!w) return;
    const phone = w < 480, bar = 14, gap = phone ? 34 : 26, top = phone ? 22 : 14, sum = (k, side) => links.filter(l => l[side] === k).reduce((a, l) => a + l.n, 0);
    const size = Object.fromEntries(columns.flat().map(c => [c.key, Math.max(sum(c.key, "from"), sum(c.key, "to"))]));
    const cols = columns.map(c => c.filter(x => size[x.key]));
    const scale = Math.min(...cols.map(c => (h - 2 * top - gap * (c.length - 1)) / c.reduce((a, x) => a + size[x.key], 0)));
    const X = i => { const x = i * (w - bar) / (cols.length - 1); return rtl ? w - bar - x : x; };
    const at = {};
    cols.forEach((c, i) => {
      const used = c.reduce((a, x) => a + Math.max(3, size[x.key] * scale), 0) + gap * (c.length - 1);
      let y = (h - used) / 2;
      for (const x of c) { const tall = Math.max(3, size[x.key] * scale); at[x.key] = {...x, i, x: X(i), y, tall, out: y, in: y}; y += tall + gap; }
    });
    const ribbons = links.filter(l => l.n).sort((a, b) => at[a.from].y - at[b.from].y || at[a.to].y - at[b.to].y).map(l => {
      const a = at[l.from], b = at[l.to], t = Math.max(1, l.n * scale), y0 = a.out + t / 2, y1 = b.in + t / 2;
      a.out += t; b.in += t;
      const x0 = rtl ? a.x : a.x + bar, x1 = rtl ? b.x + bar : b.x, m = (x0 + x1) / 2;
      return `<path class="rib k-${l.kind}" ${button(`${l.from}>${l.to}`, `${a.label} ${rtl ? "←" : "→"} ${b.label}: ${num(l.n)}`)} d="M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}" stroke-width="${t}"/>`;
    }).join("");
    const nodes = Object.values(at).map(o => {
      const last = o.i === cols.length - 1, mid = phone && !last && o.i > 0, inner = last ? o.x - 8 : o.x + bar + 8, tx = rtl ? (last ? o.x + bar + 8 : o.x - 8) : inner;
      return `<g ${button(o.key, `${o.label}: ${num(size[o.key])}`)}><rect x="${o.x}" y="${o.y}" width="${bar}" height="${o.tall}" rx="4" class="node${o.kind ? ` k-${o.kind}` : ""}"/>
        <text x="${mid ? o.x + bar / 2 : tx}" y="${mid ? o.y - 7 : o.y + o.tall / 2 + 5}" direction="${rtl ? "rtl" : "ltr"}" text-anchor="${mid ? "middle" : last ? "end" : "start"}">${esc(o.label)}${mid ? "" : ` ${esc(num(size[o.key]))}`}</text></g>`;
    }).join("");
    svg.innerHTML = ribbons + nodes;
    // Keep names apart: a side name that meets a middle one moves down, or up at the bottom edge.
    const names = [...svg.querySelectorAll("text")].map(t => ({t, b: t.getBBox()}));
    const meet = (a, b) => a.x < b.x + b.width + 4 && b.x < a.x + a.width + 4 && a.y < b.y + b.height && b.y < a.y + a.height;
    for (const n of names) if (n.t.getAttribute("text-anchor") !== "middle") for (const o of names) if (o !== n && meet(n.b, o.b)) {
      const down = o.b.y + o.b.height - n.b.y + 1, up = o.b.y - n.b.y - n.b.height - 1, move = n.b.y + down + n.b.height < h && Math.abs(down) <= Math.abs(up) + 8 ? down : up;
      n.t.setAttribute("y", +n.t.getAttribute("y") + move); n.b = n.t.getBBox();
    }
    wire(svg, k => svg.querySelectorAll(".rib").forEach(r => r.classList.toggle("dim", !!k && r.dataset.k !== k && !r.dataset.k.split(">").includes(k))), pick);
  };

  // Words that share papers, placed by a small force simulation with a fixed start.
  const network = (svg, {papers, num, count, pick}) => {
    const w = svg.clientWidth, h = svg.clientHeight; if (!w) return;
    const times = {}; papers.forEach(p => new Set(p.keywords).forEach(k => times[k] = (times[k] || 0) + 1));
    const nodes = Object.keys(times).sort((a, b) => times[b] - times[a] || a.localeCompare(b)).slice(0, Math.max(12, Math.min(32, Math.round(w * h / 10800))))
      .map((k, i) => ({k, n: times[k], r: 7 + 5 * Math.sqrt(times[k]) * (w < 480 ? .62 : 1), x: w / 2 + Math.cos(i * 2.4) * w * .44 * Math.sqrt((i + 1) / 32), y: h / 2 + Math.sin(i * 2.4) * h * .44 * Math.sqrt((i + 1) / 32)}));
    const index = new Map(nodes.map((o, i) => [o.k, i])), pairs = {};
    papers.forEach(p => { const own = [...new Set(p.keywords)].map(k => index.get(k)).filter(i => i !== undefined).sort((a, b) => a - b); own.forEach((a, i) => own.slice(i + 1).forEach(b => pairs[a + "," + b] = (pairs[a + "," + b] || 0) + 1)); });
    const links = Object.entries(pairs).filter(([, n]) => n >= 2).map(([k, n]) => { const [a, b] = k.split(",").map(Number); return {a, b, n}; });
    // Half width and height of circle plus its label below, so that labels stay apart.
    const pen = document.createElement("canvas").getContext("2d"); pen.font = "600 13px sans-serif";
    nodes.forEach(o => { o.w = Math.max(o.r, pen.measureText(o.k).width / 2 + 5); o.t = o.r; o.b = o.r + 20; });
    const stay = o => { o.x = Math.max(o.w + 2, Math.min(w - o.w - 2, o.x)); o.y = Math.max(o.t + 4, Math.min(h - o.b - 2, o.y)); };
    const pairsOf = f => { for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) f(nodes[i], nodes[j]); };
    const part = (a, b) => {               // push two marks apart, sideways where there is room
      const dx = b.x - a.x, dy = (b.y + (b.b - b.t) / 2) - (a.y + (a.b - a.t) / 2);
      const ox = a.w + b.w + 6 - Math.abs(dx), oy = (a.t + a.b + b.t + b.b) / 2 + 4 - Math.abs(dy);
      if (ox <= 0 || oy <= 0) return;
      if (ox * h / w < oy) { const s = (dx < 0 ? -1 : 1) * ox / 2; a.x -= s; b.x += s; } else { const s = (dy < 0 ? -1 : 1) * oy / 2; a.y -= s; b.y += s; }
    };
    const push = w * h / nodes.length * .16;
    for (let step = 0; step < 700; step++) {
      const cool = Math.max(0, 1 - step / 450);
      if (cool) {
        for (const l of links) { const a = nodes[l.a], b = nodes[l.b], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 70) / d * .06 * cool; a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f; }
        pairsOf((a, b) => { const dx = (b.x - a.x) * h / w || .1, dy = b.y - a.y || .1, d2 = Math.max(400, dx * dx + dy * dy), f = push / d2 * .05 * cool; a.x -= dx * f; b.x += dx * f; a.y -= dy * f; b.y += dy * f; });
        for (const o of nodes) { o.x += (w / 2 - o.x) * .003 * cool; o.y += (h / 2 - o.y) * .003 * cool; }
      }
      pairsOf(part); nodes.forEach(stay);
    }
    svg.innerHTML = links.map(l => `<line data-a="${l.a}" data-b="${l.b}" x1="${nodes[l.a].x}" y1="${nodes[l.a].y}" x2="${nodes[l.b].x}" y2="${nodes[l.b].y}" stroke-width="${Math.min(7, l.n)}"/>`).join("")
      + nodes.map((o, i) => `<g data-i="${i}" ${button(o.k, `${o.k}: ${count(o.n)}`)}><circle cx="${o.x}" cy="${o.y}" r="${o.r}"/><circle class="shine" cx="${o.x - o.r * .28}" cy="${o.y - o.r * .32}" r="${o.r * .34}"/><text x="${o.x}" y="${o.y + o.r + 15}" text-anchor="middle" direction="ltr">${esc(o.k)}</text></g>`).join("");
    wire(svg, k => {
      const me = k === null ? -1 : index.get(k), near = new Set([me]);
      links.forEach(l => { if (l.a === me) near.add(l.b); if (l.b === me) near.add(l.a); });
      svg.querySelectorAll("line").forEach(l => { const on = +l.dataset.a === me || +l.dataset.b === me; l.classList.toggle("on", on); l.classList.toggle("dim", me >= 0 && !on); });
      svg.querySelectorAll("g").forEach(g => g.classList.toggle("dim", me >= 0 && !near.has(+g.dataset.i)));
    }, pick);
  };

  const bars = (box, {rows, num, count, pick}) => {
    const most = Math.max(...rows.map(r => r.n), 1);
    box.innerHTML = rows.map(r => `<div class="hbar" ${button(r.key, `${r.label}: ${count(r.n)}`)}><span>${esc(r.label)}</span><i><u style="width:${100 * r.n / most}%"></u></i><b>${esc(num(r.n))}</b></div>`).join("");
    wire(box, null, pick);
  };

  // Score in a ring of five pieces, one per part of the report.
  const ring = (score, parts, label) => {
    const R = 30, turn = 2 * Math.PI, hole = .11, at = a => `${36 + R * Math.sin(a)} ${36 - R * Math.cos(a)}`;
    const arc = (from, to, kind) => `<path class="${kind}" d="M${at(from)}A${R} ${R} 0 ${to - from > Math.PI ? 1 : 0} 1 ${at(to)}"/>`;
    return `<svg class="ring" viewBox="0 0 72 72" role="img" aria-label="${esc(label)}">${parts.map(({share, bad}, i) => {
      const a = (i + hole) * turn / parts.length, b = (i + 1 - hole) * turn / parts.length;
      return arc(a, b, "track") + (bad ? arc(a, b, "bad") : share > 0 ? arc(a, a + (b - a) * share, "fill") : "");
    }).join("")}<text x="36" y="42" text-anchor="middle" direction="ltr">${esc(score)}</text></svg>`;
  };
  return {flow, network, bars, ring};
})();
