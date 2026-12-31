// Pages of the site. The address after # names the page: #home, #fields, #field-KEY,
// #topic-T123, #paper-W123, #search, #tools, #charts, #week, #start, #saved, #about.
{
const D = window.RADAR, $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const url = s => /^https?:\/\//.test(s) ? esc(s) : "#home";
const keep = {get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} }};
let W, code, rules, num, pct;
const fill = (t, v = {}) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const word = (k, v) => fill(W[k], v);
const count = k => fill(W.papers[rules.select(k)] || W.papers.other, {n: num(k)});
const type = t => W.types[t] || t;
const topicName = t => W.topics[t] || "";
const branchOf = {}, topicOf = {};
D.branches.forEach((b, i) => b.topics.forEach(t => { branchOf[t.id] = b; topicOf[t.id] = t; b.n = (b.n || 0) + t.week; b.total = (b.total || 0) + t.total; b.i = i; }));
const ALL = D.branches.flatMap(b => b.topics.map(t => t.id));
const TINT = ["--c2", "--c1", "--c3", "--c4", "--c1", "--c2", "--c4", "--c3", "--c1"];
const ico = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  optimize: '<path d="M3 20c4 0 5-13 9-13s5 9 9 9"/><circle cx="12" cy="7" r="2"/>', planning: '<path d="M4 6h8M8 12h9M12 18h8M4 3v18"/>',
  supply: '<path d="M2 7h11v9H2zM13 10h4l4 3v3h-8zM6.500 19a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600zM17 19a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600z"/>',
  quality: '<circle cx="10.500" cy="10.500" r="7"/><path d="m16 16 5 5M7.500 10.500l2.200 2.200 4-4.200"/>', digital: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01M2 12v4M22 12v4"/>',
  processes: '<circle cx="12" cy="12" r="3.200"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.800 2.800M16.200 16.200 19 19M19 5l-2.800 2.800M7.800 16.200 5 19"/>',
  people: '<circle cx="12" cy="6" r="3"/><path d="M5 21v-4a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v4"/>', projects: '<path d="M4 4h16v16H4zM8 9h8M8 13h5M8 17h3"/>', green: '<path d="M5 19C4 10 10 4 20 4c0 10-6 16-15 15zM5 19l8-8"/>',
  home: '<path d="m3 11 9-8 9 8M6 9v11h12V9"/>', fields: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>', search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5.500 5.500"/>',
  tools: '<path d="M9 4h6v3H9zM15 5h3v16H6V5h3M9 13l2 2 4-4"/>', charts: '<path d="M4 20V4M4 20h16M8 16v-4M12.500 16V7M17 16v-6"/>'};
const NAV = ["home", "fields", "search", "tools", "charts", "saved", "about"];

// ---- Data files, loaded when a page needs them ----
const script = src => new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"), {src, onload: ok, onerror: no})));
const byId = new Map(), loaded = {};
const unpack = p => {
  p.report = p.report.map(t => {
    const [c, ...v] = t.slice(1).split("~");
    return [GROUP[c], {"+": "ok", "!": "look", "?": "unknown"}[t[0]], c, Object.fromEntries(v.map(x => [x.slice(0, x.indexOf("=")), x.slice(x.indexOf("=") + 1)]))];
  });
  p.name = topicName(p.topic);
  return p;
};
const GROUP = {};
Object.entries({notices: "no_notice retracted hijacked tortured chatbot", references: "none_retracted cites_retracted recent mixed_ages few_references references_unknown",
  openness: "funding no_funding interests no_interests data no_data contributions no_contributions limits no_limits ethics no_ethics no_fulltext ai_use",
  content: "abstract_full abstract_short abstract_none numbers no_numbers method no_method references no_references", venue: D.rules.venue.join(" ")})
  .forEach(([g, list]) => list.split(" ").forEach(c => GROUP[c] = g));
const branch = key => loaded[key] ||= script(`data/${key}.js`).then(() => { const list = window[`BRANCH_${key}`].map(unpack); list.forEach(p => { const {flow, figure} = byId.get(p.id) || {}; byId.set(p.id, Object.assign(p, flow && {flow, figure})); }); return list; });
const everything = async () => (await Promise.all(D.branches.map(b => branch(b.key)))).flat().sort((a, b) => b.score - a.score);
D.picks.forEach(p => byId.set(p.id, p));

// ---- Pieces shared by the pages ----
const MARK = {ok: "✓", look: "!", unknown: "?"}, groups = ["notices", "references", "openness", "content", "venue"];
const ISSUES = "https://github.com/Muat01/paper-radar/issues/new";
const sayOf = p => p.report.some(x => x[2] === "retracted") ? W.checks.retracted : W.verdict[p.verdict];
const reportOf = p => `<div class="rep">${groups.map(g => `<div><h4>${esc(W.groups[g])}</h4>${p.report.filter(x => x[0] === g).map(([, s, c, v]) => `<div class="${s}${g === "notices" || g === "references" ? "" : " minor"}"><b role="img" aria-label="${esc(W.status[s])}" title="${esc(W.status[s])}">${MARK[s]}</b><span>${esc(fill(W.checks[c], v))}</span></div>`).join("")}</div>`).join("")}</div>
  <p class="note"><a href="${ISSUES}?title=${encodeURIComponent("Report error: " + p.title.slice(0, 90))}&amp;body=${encodeURIComponent(`Paper: ${p.link}\nOpenAlex: ${p.id}\n\nWhat is wrong:\n`)}">${esc(W.report_error)}</a></p>`;
const ringOf = p => Charts.ring(p.score, groups.map(g => {
  const own = p.report.filter(x => x[0] === g), ok = own.filter(x => x[1] === "ok").length;
  return {share: own.length ? ok / own.length : 0, bad: ["notices", "references"].includes(g) && own.some(x => x[1] === "look")};
}), word("score_line", {score: p.score}));
const head = (title, {text = "", crumbs = [], extra = "", kind = ""} = {}) => `<div class="head band"><div class="in">${crumbs.length ? `<div class="crumbs"><a href="#home">${esc(W.nav_home)}</a>${crumbs.map(([t, h]) => `<a href="#${h}">${esc(t)}</a>`).join("")}</div>` : ""}<h1 class="${kind}">${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ""}${extra}</div></div>`;
const band = html => `<section class="band"><div class="in">${html}</div></section>`;
const crumbsOf = t => branchOf[t] ? [[W.nav_fields, "fields"], [W.branches[branchOf[t].key][0], `field-${branchOf[t].key}`], [topicName(t), `topic-${t}`]] : [];
const light = (text, list) => {
  const safe = esc(text);
  if (!list?.length) return safe;
  const stem = list.map(t => esc(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/(?:ing|es|s|e)$/, "") + "\\w*");
  return safe.replace(new RegExp(`(?<![\\w#&])(?:${stem.join("|")})`, "gi"), m => `<mark>${m}</mark>`);
};
const row = (p, {list, snip} = {}) => `<li class="glass"><div>${ringOf(p)}</div><div>
  <a class="ttl" href="#paper-${esc(p.id.split("/").pop())}">${light(p.title, list)}</a>
  <div class="meta"><bdi>${esc(p.venue || W.no_venue)}</bdi> · ${esc(type(p.type))} · <bdi class="day">${esc(p.date)}</bdi>${p.cited === undefined ? "" : ` · ${esc(word("cited", {n: num(p.cited)}))}`}${p.open ? ` · ${esc(W.open_access)}` : ""}</div>
  ${snip ? `<p class="snip">${light(snip, list)}</p>` : ""}
  ${p.verdict === "alert" || p.verdict === "note" ? `<div class="say ${p.verdict}">${esc(sayOf(p))}</div>` : ""}
  ${topicOf[p.topic] ? `<div class="meta"><a href="#topic-${p.topic}">${esc(topicName(p.topic))}</a></div>` : ""}</div></li>`;
const FLOW = ['<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.400 2.300c-.7.3-.9.8-.9 1.700M12 17h.01"/>', '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.500 15h9"/>', I.charts, '<path d="M12 4 2.800 20h18.400zM12 10v4.500M12 17.300h.01"/>'];
const flowOf = p => {
  const steps = p.flow?.[code] || p.flow?.en, names = [W.flow_problem, W.flow_method, W.flow_result, W.flow_note];
  return steps ? `<div class="flow">${steps.map((t, i) => `<div style="--k:var(--c${[4, 2, 1, 3][i]})"><b><svg viewBox="0 0 24 24" aria-hidden="true">${FLOW[i]}</svg>${esc(names[i])}</b>${i === 2 && p.figure ? `<em>${esc(p.figure)}</em>` : ""}${esc(t)}</div>`).join("")}</div>` : wordsOf(p);
};
const wordsOf = p => p.keywords?.length ? `<div class="words">${p.keywords.map(k => `<button type="button" data-find="${esc(k)}">${esc(k)}</button>`).join("")}</div>` : "";
const picksOf = list => `<ol class="picks">${list.map(p => `<li class="glass"><small>${esc(topicName(p.topic))} · ${esc(type(p.type))}</small><a class="src" href="#paper-${p.id}">${esc(p.title)}</a>${flowOf(p)}</li>`).join("")}</ol>`;
const fieldCard = b => `<li><a class="card glass" href="#field-${b.key}" style="--k:var(${TINT[b.i]})">${ico(I[b.key])}<h3>${esc(W.branches[b.key][0])}</h3><p>${esc(W.branches[b.key][1])}</p><small>${esc(word("week_n", {n: num(b.n)}))} · ${esc(word("total_n", {n: num(b.total)}))}</small></a></li>`;
const spark = v => { const top = Math.max(...v, 1); return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline vector-effect="non-scaling-stroke" points="${v.map((n, i) => `${(100 * i / (v.length - 1)).toFixed(1)},${(38 - 35 * n / top).toFixed(1)}`).join(" ")}"/></svg>`; };
const topicCard = t => `<li><a class="card glass" href="#topic-${t.id}"><h3>${esc(topicName(t.id))}</h3>${spark(t.years)}<small>${esc(word("week_n", {n: num(t.week)}))} · ${esc(word("total_n", {n: num(t.total)}))}</small></a></li>`;
const yearsOf = v => { const top = Math.max(...v, 1); return `<div class="years" role="img" aria-label="${esc(v.map((n, i) => `${D.years[0] + i}: ${n}`).join(", "))}">${v.map((n, i) => `<div><b>${esc(num(n))}</b><i style="height:${(74 * n / top).toFixed(1)}%"></i><span>${D.years[0] + i}</span></div>`).join("")}</div>`; };

// A list of this week's papers with its own filters. `box` is the element that holds it.
let only = null;                                     // set by a click in a chart: {test, name}
const weekList = (box, papers, {topics = []} = {}) => {
  let shown = 20;
  const option = t => `<option value="${t.id}">${esc(topicName(t.id))} (${num(t.week)})</option>`;
  const choices = topics.length ? topics.filter(t => t.week).map(option).join("") : D.branches.map(b => `<optgroup label="${esc(W.branches[b.key][0])}">${b.topics.filter(t => t.week).map(option).join("")}</optgroup>`).join("");
  box.innerHTML = `<div class="tools">
    ${topics.length === 1 ? "" : `<label>${esc(W.topic)}<select data-f="topic"><option value="">${esc(W.all_topics)}</option>${choices}</select></label>`}
    <label>${esc(W.level)}<select data-f="level">${["any", "high", "medium", "low", "warned"].map(v => `<option value="${v === "any" ? "" : v}">${esc(W["level_" + v])}</option>`).join("")}</select></label>
    <label>${esc(W.sort)}<select data-f="sort"><option value="score">${esc(W.sort_score)}</option><option value="date">${esc(W.sort_date)}</option></select></label></div>
    <button type="button" class="line" data-f="chip" style="margin-bottom:12px"></button><p class="many" aria-live="polite"></p><p class="note" style="margin:4px 0 14px">${esc(W.ring_note)}</p><ol class="list"></ol><button type="button" data-f="more">${esc(W.more)}</button>`;
  const f = k => box.querySelector(`[data-f=${k}]`);
  const show = () => {
    const t = f("topic")?.value, l = f("level").value;
    const hits = papers.filter(p => (!only || topics.length || only.test(p)) && (!t || p.topic === t) && (!l || (l === "warned" ? ["alert", "note"].includes(p.verdict) : p.level === l)));
    if (f("sort").value === "date") hits.sort((a, b) => b.date.localeCompare(a.date) || b.score - a.score);
    f("chip").hidden = !only || !!topics.length;
    if (only) f("chip").textContent = `${word("filtered", {x: "\u2068" + only.name() + "\u2069"})} ✕ ${W.clear}`;
    box.querySelector(".many").textContent = hits.length ? count(hits.length) : W.none;
    box.querySelector(".list").innerHTML = hits.slice(0, shown).map(p => row(p)).join("");
    f("more").hidden = hits.length <= shown;
  };
  box.onchange = () => { shown = 20; show(); };
  f("more").onclick = () => { shown += 20; show(); };
  f("chip").onclick = () => { only = null; show(); };
  show();
};

// ---- Radar ----
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const COLOUR = {alert: "#ff7a5c", high: "#ffd166", medium: "#ffffff9e", low: "#ffffff66"}, RANK = {low: 0, medium: 1, high: 2, alert: 3};
const days = [...new Set(D.dots.map(d => d[3]))].sort(), sorted = [...D.dots].sort((a, b) => RANK[a[4]] - RANK[b[4]]);
const radar = box => {
  const canvas = box.querySelector("canvas"), pen = canvas.getContext("2d"), n = D.branches.length, step = 2 * Math.PI / n;
  let spots = [], frame = 0;
  const draw = (until = Infinity) => {
    const w = box.clientWidth, h = box.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w) return;
    const phone = w < 430, R = phone ? Math.min(w / 2 - 6, h / 2 - 22) : Math.min(w / 2 - 70, h / 2 - 30), cx = w / 2, cy = h / 2;
    canvas.width = w * dpr; canvas.height = h * dpr; pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    const lens = pen.createRadialGradient(cx - R * .3, cy - R * .45, 0, cx, cy, R * 1.2);
    lens.addColorStop(0, "#ffffff4d"); lens.addColorStop(.5, "#ffffff17"); lens.addColorStop(1, "#ffffff2e");
    [1, .75, .5, .25].forEach((k, i) => { pen.beginPath(); pen.arc(cx, cy, R * k, 0, 7); if (!i) { pen.fillStyle = lens; pen.fill(); } pen.strokeStyle = i ? "#ffffff40" : "#ffffffb0"; pen.stroke(); });
    pen.strokeStyle = "#ffffff38";
    for (let i = 0; i < n; i++) { const a = i * step - Math.PI / 2; pen.beginPath(); pen.moveTo(cx, cy); pen.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a)); pen.stroke(); }
    spots = [];
    const size = phone ? 1.7 : 2.3;
    for (const [id, i, score, date, level] of sorted) {
      const q = hash(id), born = days.indexOf(date) * 900 + q % 700;
      if (born > until) continue;
      const a = (i + .06 + .88 * (q % 997) / 997) * step - Math.PI / 2, r = R * Math.min(.98, Math.max(.04, 1 - score / 106 + ((q >> 10) % 100 - 50) / 700));
      const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a), pop = until === Infinity ? 0 : Math.max(0, 1 - (until - born) / 400) * 5;
      pen.beginPath(); pen.arc(x, y, size + pop + (level === "alert" ? 2 : level === "high" ? .5 : 0), 0, 7); pen.fillStyle = COLOUR[level]; pen.fill();
      if (level === "alert") { pen.strokeStyle = "#fff"; pen.lineWidth = 2; pen.stroke(); pen.lineWidth = 1; }
      spots.push([x, y, id]);
    }
    const sweep = box.querySelector(".sweep"); Object.assign(sweep.style, {left: cx - R + "px", top: cy - R + "px", width: 2 * R + "px", height: 2 * R + "px"});
    box.querySelectorAll("a").forEach((el, i) => {
      const a = (i + .5) * step - Math.PI / 2, c = Math.cos(a), out = phone ? (Math.abs(c) > .5 ? R - el.offsetWidth / 2 + 4 : R + 8) : R + 14 + Math.abs(c) * el.offsetWidth / 2;
      const x = Math.max(el.offsetWidth / 2, Math.min(w - el.offsetWidth / 2, cx + out * c));
      el.style.left = x + "px"; el.style.top = Math.max(12, Math.min(h - 12, cy + (phone && Math.abs(c) > .5 ? R : out) * Math.sin(a))) + "px";
    });
  };
  canvas.onclick = e => {
    const b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const near = spots.reduce((m, s) => { const k = Math.hypot(s[0] - x, s[1] - y); return k < m[0] ? [k, s[2]] : m; }, [22]);
    if (near[1]) go("paper-" + near[1]);
  };
  const play = say => {
    cancelAnimationFrame(frame);
    if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
    let from = 0;
    const tick = t => {
      if (!box.isConnected) return;
      from ||= t; const now = t - from, day = Math.min(days.length - 1, Math.floor(now / 900));
      if (now > days.length * 900 + 1100) { draw(); say(null); return; }
      draw(now); say(days[day], D.dots.filter(d => d[3] <= days[day]).length); frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  const size = new ResizeObserver(() => { cancelAnimationFrame(frame); draw(); }); size.observe(box);
  return {play};
};

// ---- Search ----
let free = 0;
const cache = new Map(), asked = {text: "", mode: "all", where: "nine", from: "", type: "", free: false, sort: "best"};
const EXAMPLES = {ar: ["جدولة الورش", "الصيانة التنبؤية", "سلاسل الإمداد المستدامة", "التوأم الرقمي"], id: ["penjadwalan produksi", "pemeliharaan prediktif", "rantai pasok", "cetak 3D"], de: ["vorausschauende Wartung", "Lieferkette", "digitaler Zwilling", "3D-Druck"], ru: ["предиктивное обслуживание", "цепи поставок", "цифровой двойник", "3D-печать"], hi: ["आपूर्ति शृंखला", "डिजिटल ट्विन", "गुणवत्ता नियंत्रण", "शेड्यूलिंग"], en: ["job shop scheduling", "predictive maintenance", "vehicle routing", "digital twin"]};
const pills = () => `<div class="try"><span>${esc(W.try)}</span>${EXAMPLES[code].map(t => `<button type="button" class="pill" data-find="${esc(t)}">${esc(t)}</button>`).join("")}</div>`;
const scope = where => where === "nine" ? ALL : where === "all" ? null : topicOf[where] ? [where] : D.branches.find(b => b.key === where).topics.map(t => t.id);
const archive = async o => {
  const at = Search.address(o);
  if (!cache.has(at)) {
    // OpenAlex allows one question a second when it covers more than ten topics.
    if (o.topics?.length > 10) { const wait = free - Date.now(); free = Math.max(free, Date.now()) + 1100; if (wait > 0) await new Promise(r => setTimeout(r, wait)); }
    cache.set(at, await Tools.get(at));
  }
  const {meta, results} = cache.get(at);
  return {total: meta.count, papers: results.map(w => { const p = Tools.toRecord(w); return {...p, ...Tools.judge(p, D.rules)}; })};
};
const find = text => { asked.text = text; asked.sort = "best"; if (location.hash === "#search") show(); else go("search"); };
// Runs a query into `box`; used by the search page and by topic pages.
let turn = 0;
const results = async (box, o, {say = "", any = false} = {}) => {
  const mine = ++turn, list = Search.marks(o.query || "");
  box.innerHTML = `<p class="wait">${esc(W.loading)}</p>`;
  let page = 1, got = 0;
  const lines = found => found.map(p => row(p, {list, snip: o.query ? Search.snippet(p.abstract, list) : ""})).join("");
  try {
    const first = await archive({...o, page});
    if (mine !== turn) return;
    got = first.papers.length;
    box.innerHTML = `<p class="many" aria-live="polite">${esc(word("results", {n: num(first.total)}))}</p>${say}${first.total ? `<ol class="list">${lines(first.papers)}</ol><button type="button">${esc(W.more)}</button>` : `<p>${esc(W.no_results)}</p>`}`;
    const more = box.querySelector(".list + button");
    if (!more) return;
    more.hidden = got >= first.total;
    more.onclick = async () => {
      more.disabled = true;
      try { const next = await archive({...o, page: ++page}); got += next.papers.length; box.querySelector(".list").insertAdjacentHTML("beforeend", lines(next.papers)); more.hidden = got >= Math.min(first.total, 10000); }
      catch (e) { page--; more.insertAdjacentHTML("beforebegin", `<p class="say2">${esc(W[problem(e)])}</p>`); }
      more.disabled = false;
    };
  } catch (e) {
    if (mine !== turn) return;
    const week = (await everything()).filter(p => !o.topics || o.topics.includes(p.topic));
    const hits = o.query ? Search.local(week, o.query, any) : week;
    if (mine !== turn) return;
    if (problem(e) === "limit") document.querySelector(".keybox details")?.setAttribute("open", "");
    box.innerHTML = `<p class="say2" style="margin:0 0 10px">${esc(problem(e) === "limit" ? W.limit + " " + W.fallback : W.fallback)}</p><p class="many">${esc(word("results", {n: num(hits.length)}))}</p>${say}<ol class="list">${hits.slice(0, 50).map(p => row(p, {list})).join("")}</ol>`;
  }
};
const problem = e => ["limit", "offline"].includes(e.message) ? e.message : "offline";
const years = () => Array.from({length: 27}, (_, i) => +D.end.slice(0, 4) - i);

// ---- Pages ----
const PAGES = {
  home: () => {
    const total = D.branches.reduce((a, b) => a + b.total, 0);
    $("view").innerHTML = `<div class="hero band"><div class="in"><div><h1>${esc(W.hero_h)}</h1><p>${esc(W.hero_p)}</p>
      <form class="ask" role="search"><input type="search" name="q" aria-label="${esc(W.nav_search)}" placeholder="${esc(W.search_big_ph)}" autocomplete="off"><button>${esc(W.go)}</button></form>${pills()}
      <div class="facts3"><span><b>${esc(num(total))}</b>${esc(W.stat_total)}</span><span><b>${esc(num(ALL.length))}</b>${esc(W.stat_topics)}</span><span><b>${esc(num(D.dots.length))}</b>${esc(W.stat_week)}</span></div></div>
      <div><div class="radar"><canvas aria-hidden="true"></canvas><div class="sweep"></div>${D.branches.map(b => `<a href="#field-${b.key}">${esc(W.branches[b.key][2])}</a>`).join("")}</div>
      <div class="under"><span id="hit" aria-live="polite">${esc(W.radar_hint)}</span><button type="button" class="line" id="replay">${esc(W.replay)}</button></div>
      <div class="key"><span><i style="background:var(--yellow)"></i>${esc(W.key_high)}</span><span><i style="background:#fff9"></i>${esc(W.key_rest)}</span><span><i style="background:#ff7a5c;border:2px solid #fff"></i>${esc(W.key_alert)}</span></div></div></div></div>
      ${band(`<div class="title"><h2>${esc(W.fields_h)}</h2><a href="#fields">${esc(W.see_all)}</a></div><ul class="cards">${D.branches.map(fieldCard).join("")}</ul>`)}
      ${band(`<div class="title"><h2>${esc(W.start_h)}</h2><a href="#start">${esc(W.see_all)}</a></div>${picksOf(D.picks.slice(0, 2))}`)}
      ${band(`<div class="title"><h2>${esc(W.check_h)}</h2><a href="#tools">${esc(W.nav_tools)}</a></div><ul class="cards">${[["refs", "refs_in"], ["doi", "doi_in"], ["text", "tool_p"]].map(([k, t], i) => `<li><a class="card glass" href="#tools" data-tab="${k}" style="--k:var(--c${i + 1})">${ico(I.tools)}<h3>${esc(W["tab_" + k])}</h3><p>${esc(W[t].match(/^.*?[.।](?=\s|$)/)?.[0] || W[t])}</p></a></li>`).join("")}</ul>`)}`;
    const r = radar(document.querySelector(".radar"));
    $("replay").onclick = () => r.play((day, k) => { if ($("hit")) $("hit").textContent = day ? `${day} · ${count(k)}` : W.radar_hint; });
  },
  fields: () => { $("view").innerHTML = head(W.fields_h, {text: word("fields_p", {n: num(ALL.length)}), crumbs: [[W.nav_fields, "fields"]]}) + band(`<ul class="cards">${D.branches.map(fieldCard).join("")}</ul>`); return W.fields_h; },
  field: async key => {
    const b = D.branches.find(x => x.key === key); if (!b) return PAGES.lost();
    const [name, text] = W.branches[key], own = D.picks.filter(p => branchOf[p.topic] === b);
    $("view").innerHTML = head(name, {text, crumbs: [[W.nav_fields, "fields"], [name, `field-${key}`]], extra: `<div class="facts3"><span><b>${esc(num(b.total))}</b>${esc(W.stat_total)}</span><span><b>${esc(num(b.n))}</b>${esc(W.stat_week)}</span></div>`})
      + band(`<div class="title"><h2>${esc(W.topics_h)}</h2></div><ul class="cards">${[...b.topics].sort((x, y) => y.total - x.total).map(topicCard).join("")}</ul>`)
      + (own.length ? band(`<div class="title"><h2>${esc(W.start_h)}</h2></div>${picksOf(own)}`) : "")
      + band(`<div class="title"><h2>${esc(W.week_h)}</h2></div><div id="week"><p class="wait">${esc(W.loading)}</p></div>`);
    const list = await branch(key); if (here() === `field-${key}`) weekList($("week"), list, {topics: b.topics});
    return name;
  },
  topic: async id => {
    const t = topicOf[id]; if (!t) return PAGES.lost();
    $("view").innerHTML = head(topicName(id), {crumbs: crumbsOf(id), extra: `<div class="facts3"><span><b>${esc(num(t.total))}</b>${esc(W.stat_total)}</span><span><b>${esc(num(t.week))}</b>${esc(W.stat_week)}</span></div>
      <form class="ask" role="search" data-topic="${id}"><input type="search" name="q" aria-label="${esc(W.search_in_topic)}" placeholder="${esc(W.search_in_topic)}" autocomplete="off"><button>${esc(W.go)}</button></form>`})
      + band(`<div class="panel glass"><h2>${esc(W.trend_h)}</h2>${yearsOf(t.years)}</div>`)
      + band(`<div class="tabs" id="kinds">${[["week", W.week_h], ["cited", W.most_cited], ["newest", W.newest]].map(([k, n], i) => `<button type="button" data-kind="${k}" aria-pressed="${!i}">${esc(n)}</button>`).join("")}</div><div id="week"><p class="wait">${esc(W.loading)}</p></div>`);
    const list = (await branch(branchOf[id].key)).filter(p => p.topic === id);
    if (here() !== `topic-${id}`) return;
    const open = k => {
      document.querySelectorAll("#kinds button").forEach(b => b.setAttribute("aria-pressed", b.dataset.kind === k));
      $("week").onchange = null;
      if (k === "week") { turn++; weekList($("week"), list, {topics: [t]}); } else results($("week"), {topics: [id], sort: k});
    };
    $("kinds").onclick = e => { const k = e.target.dataset.kind; if (k) open(k); };
    open(t.week ? "week" : "cited");
    return topicName(id);
  },
  week: async () => {
    $("view").innerHTML = head(W.all_h, {crumbs: [[W.all_h, "week"]]}) + band(`<div id="week"><p class="wait">${esc(W.loading)}</p></div>`);
    const list = await everything(); if (here() === "week") weekList($("week"), list);
    return W.all_h;
  },
  start: () => { $("view").innerHTML = head(W.start_h, {text: W.start_p, crumbs: [[W.start_h, "start"]]}) + band(picksOf(D.picks)); return W.start_h; },
  search: () => {
    const opt = (v, t, now) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(t)}</option>`;
    $("view").innerHTML = head(W.search_h, {text: W.search_note}) + band(`<form class="find glass" role="search" id="find">
      <div class="line1"><input type="search" name="q" aria-label="${esc(W.nav_search)}" placeholder="${esc(W.search_big_ph)}" value="${esc(asked.text)}" autocomplete="off"><button>${esc(W.go)}</button></div>
      <div class="tools"><label>${esc(W.mode_l)}<select name="mode">${["all", "phrase", "any"].map(m => opt(m, W["mode_" + m], asked.mode)).join("")}</select></label>
      <label>${esc(W.where_l)}<select name="where">${opt("nine", W.where_fields, asked.where)}${opt("all", W.where_all, asked.where)}${D.branches.map(b => `<optgroup label="${esc(W.branches[b.key][0])}">${opt(b.key, W.branches[b.key][0], asked.where)}${b.topics.map(t => opt(t.id, "— " + topicName(t.id), asked.where)).join("")}</optgroup>`).join("")}</select></label>
      <label>${esc(W.year_l)}<select name="from">${opt("", W.year_any, asked.from)}${years().map(y => opt(String(y), String(y), asked.from)).join("")}</select></label>
      <label>${esc(W.type_l)}<select name="type">${opt("", W.any, asked.type)}${Object.entries(W.types).map(([k, t]) => opt(k, t, asked.type)).join("")}</select></label>
      <label>${esc(W.sort)}<select name="sort">${opt("best", W.relevance, asked.sort)}${opt("cited", W.most_cited, asked.sort)}${opt("newest", W.newest, asked.sort)}</select></label></div>
      <label class="tick"><input type="checkbox" name="free"${asked.free ? " checked" : ""}>${esc(W.open_only)}</label></form>
      <div id="hits" class="page"></div>
      <div class="keybox glass"><details><summary>${esc(W.key_h)}</summary><p>${fill(esc(W.key_p), {link: '<a href="https://openalex.org/settings/api">openalex.org</a>'})}</p><div class="line1"><input id="mykey" type="password" autocomplete="off" aria-label="${esc(W.key_l)}" placeholder="${esc(W.key_l)}"><button type="button" id="savekey">${esc(W.key_save)}</button></div><p class="note" id="keysay">${esc(keep.get("radar-key") ? W.key_saved : "")}</p></details></div>`);
    const form = $("find"), run = () => {
      const d = new FormData(form); Object.assign(asked, {text: d.get("q").trim(), mode: d.get("mode"), where: d.get("where"), from: d.get("from"), type: d.get("type"), sort: d.get("sort"), free: !!d.get("free")});
      if (!asked.text) { turn++; $("hits").innerHTML = `<p class="soft">${esc(W.search_first)}</p>${pills()}`; return; }
      const {query, unknown} = Search.read(asked.text, asked.mode, CONCEPTS);
      if (!query) { turn++; $("hits").innerHTML = `<p>${esc(W.no_results)}</p>`; return; }
      const say = `<p class="asked">${fill(esc(W.asked), {x: `<code>${esc(query)}</code>`})}${unknown.length ? `<br>${esc(word("not_translated", {x: unknown.join(W.dir === "rtl" ? "، " : ", ")}))}` : ""}</p>`;
      results($("hits"), {query, topics: scope(asked.where), from: asked.from, type: asked.type, free: asked.free, sort: asked.sort}, {say, any: asked.mode === "any"});
    };
    form.onsubmit = e => { e.preventDefault(); run(); };
    form.onchange = e => { if (e.target.name !== "q" && form.q.value.trim()) run(); };
    $("savekey").onclick = () => { const k = $("mykey").value.trim(); keep.set("radar-key", k); Tools.useKey(k); $("mykey").value = ""; $("keysay").textContent = k ? W.key_saved : ""; if (k && asked.text) run(); };
    run();
    return W.nav_search;
  },
  paper: async id => {
    let p = byId.get(id);
    if (!p || !p.report?.[0]?.length) p = null;
    const draw = q => {
      const kept = saved().some(s => s.id === id), t = q.topic, authors = `${q.authors.slice(0, 8).join(", ")}${q.more_authors || q.authors.length > 8 ? " " + word("others", {n: q.more_authors || q.authors.length - 8}) : ""}`;
      $("view").innerHTML = head(q.title, {kind: "paper", crumbs: crumbsOf(t), extra: `<p><bdi>${esc(authors)}</bdi></p><p><bdi>${esc(q.venue || W.no_venue)}</bdi> · ${esc(type(q.type))} · <bdi class="day">${esc(q.date)}</bdi>${q.cited === undefined ? "" : ` · ${esc(word("cited", {n: num(q.cited)}))}`}</p>`})
        + (q.flow ? band(`<div class="panel glass">${flowOf(q)}</div>`) : "")
        + band(`<div class="two"><div class="side glass">${ringOf(q)}<div class="say ${q.verdict}">${esc(sayOf(q))}</div><a class="btn" href="${url(q.link)}">${esc(W.paper_open)}</a>
          <button type="button" class="line" id="save" aria-pressed="${kept}">${esc(kept ? W.unsave : W.save)}</button><button type="button" class="line" id="cite">${esc(W.cite)}</button><button type="button" class="line" id="bib">${esc(W.bib)}</button></div>
          <div class="glass"><h2 style="margin-bottom:14px">${esc(W.report)}</h2>${reportOf(q)}<p class="note">${esc(W.ring_note)}</p></div></div>`)
        + (q.keywords?.length && q.flow ? band(wordsOf(q)) : q.keywords?.length ? band(wordsOf(q)) : "") + `<div id="near"></div>`;
      $("save").onclick = () => { const on = !saved().some(s => s.id === id); toggle(q, id, on); $("save").setAttribute("aria-pressed", on); $("save").textContent = on ? W.unsave : W.save; };
      $("cite").onclick = e => copy(e.currentTarget, apa(q)); $("bib").onclick = e => copy(e.currentTarget, bibtex(q, id));
    };
    if (p) draw(p); else {
      $("view").innerHTML = head(W.nav_search) + band(`<p class="wait">${esc(W.loading)}</p>`);
      const dot = D.dots.find(d => d[0] === id);
      try { if (dot) { await branch(D.branches[dot[1]].key); p = byId.get(id); } else p = await Tools.byId(id, D.rules); }
      catch (e) { if (here() === `paper-${id}`) $("view").innerHTML = head(W.nav_search) + band(`<p>${esc(W[problem(e)])}</p>`); return; }
      if (here() !== `paper-${id}`) return;
      if (!p) return PAGES.lost();
      draw(p);
    }
    if (branchOf[p.topic]) {
      const mine = new Set(p.keywords), list = (await branch(branchOf[p.topic].key)).filter(x => x.id !== id)
        .map(x => [x, x.keywords.filter(k => mine.has(k)).length * 3 + (x.topic === p.topic)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || b[0].score - a[0].score).slice(0, 4);
      if (here() === `paper-${id}` && $("near") && list.length) $("near").innerHTML = band(`<div class="title"><h2>${esc(W.similar)}</h2></div><ol class="list">${list.map(x => row(x[0])).join("")}</ol>`);
    }
    return p.title;
  },
  saved: () => {
    const list = saved();
    $("view").innerHTML = head(W.saved_h, {text: W.saved_p}) + band(list.length ? `<p style="margin-bottom:16px"><button type="button" id="allbib">${esc(W.saved_bib)}</button></p><ol class="list">${list.map(p => `<li class="glass" style="grid-template-columns:minmax(0,1fr)"><div><a class="ttl" href="#paper-${esc(p.id)}">${esc(p.title)}</a><div class="meta"><bdi>${esc(p.authors.join(", "))}</bdi></div><div class="meta"><bdi>${esc(p.venue || W.no_venue)}</bdi> · <bdi class="day">${esc(p.date)}</bdi></div></div></li>`).join("")}</ol>` : `<p>${esc(W.saved_none)}</p>`);
    if (list.length) $("allbib").onclick = e => copy(e.currentTarget, list.map(p => bibtex(p, p.id)).join("\n\n"));
    return W.saved_h;
  },
  about: () => {
    const V = D.validation, s = V?.score_vs_retraction, h = V?.reference_warning.held_out;
    const more = [["INSPECT-SR", "https://pmc.ncbi.nlm.nih.gov/articles/PMC12424918.3"], ["COPE", "https://publicationethics.org/node/39471"], ["Problematic Paper Screener", "https://www.irit.fr/~Guillaume.Cabanac/problematic-paper-screener"], ["statcheck", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5101263"]];
    const bars = h ? [[W.bar_retracted, h.retracted.warning_percent, "r"], [W.bar_ordinary, h.ordinary.warning_percent, ""]] : [];
    $("view").innerHTML = head(W.truth_h, {text: W.truth_p}) + band(`<div class="truth glass"><div class="pair" style="margin-top:0"><div><h3>${esc(W.blind_h)}</h3><p>${s ? esc(word("blind_p", {a: num(s.retracted), b: num(s.same_journals.ordinary), c: num(s.mean_score_retracted), d: num(s.same_journals.mean_score)})) : ""}</p><div class="note">${esc(W.blind_note)}</div>
      <h3 style="margin-top:30px">${esc(W.cannot_h)}</h3><p>${esc(W.cannot_p)}</p></div><div><h3>${esc(W.refs_h)}</h3><p>${esc(W.refs_p)}</p>${bars.map(([t, v, k]) => `<div class="bars ${k}">${esc(t)}<div><i style="width:${70 * v / bars[0][1]}%"></i><b>${esc(pct(v))}</b></div></div>`).join("")}<div class="note">${esc(W.refs_note)}</div></div></div>
      <p class="wide">${fill(esc(W.basis), {links: more.map(([t, u]) => `<a href="${u}"><bdi>${t}</bdi></a>`).join(W.dir === "rtl" ? "، " : ", ")})}</p></div>`);
    return W.nav_about;
  },
  lost: () => { $("view").innerHTML = head(W.missing_page) + band(`<a class="btn" href="#home">${esc(W.nav_home)}</a>`); return W.missing_page; },
  tools: () => W.nav_tools,
  charts: async () => {
    const list = await everything();
    if (here() !== "charts") return;
    $("charts-wait").hidden = true; $("charts-body").hidden = false; drawCharts(list);
    return W.nav_charts;
  },
};

// ---- Saved papers and citations ----
const saved = () => { try { const v = JSON.parse(keep.get("radar-saved") || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const toggle = (p, id, on) => { const rest = saved().filter(s => s.id !== id); if (on) rest.unshift({id, title: p.title, authors: p.authors.slice(0, 20), more_authors: p.more_authors, venue: p.venue, date: p.date, link: p.link, type: p.type}); keep.set("radar-saved", JSON.stringify(rest)); };
const apa = p => { const a = p.authors, names = p.more_authors || a.length > 7 ? `${a.slice(0, 4).join(", ")}, et al.` : a.length > 1 ? `${a.slice(0, -1).join(", ")}, & ${a[a.length - 1]}` : a[0] || ""; return `${names}${names.endsWith(".") ? "" : "."} (${p.date.slice(0, 4)}). ${p.title}. ${p.venue ? p.venue + ". " : ""}${p.link}`; };
const bibtex = (p, id) => { const safe = s => String(s).replace(/([&%$#_{}])/g, "\\$1"); const key = `${(p.authors[0] || "paper").split(" ").pop().normalize("NFKD").replace(/[^A-Za-z]/g, "") || "paper"}${p.date.slice(0, 4)}${id}`;
  return `@${p.type === "conference-paper" ? "inproceedings" : p.type === "preprint" ? "misc" : "article"}{${key},\n  title = {${safe(p.title)}},\n  author = {${safe(p.authors.join(" and "))}${p.more_authors ? " and others" : ""}},\n  ${p.type === "conference-paper" ? "booktitle" : p.type === "preprint" ? "howpublished" : "journal"} = {${safe(p.venue)}},\n  year = {${p.date.slice(0, 4)}},\n  ${/doi\.org\//.test(p.link) ? `doi = {${p.link.split("doi.org/")[1]}}` : `url = {${p.link}}`}\n}`; };
const copy = async (b, text) => { const was = b.textContent; try { await navigator.clipboard.writeText(text); b.textContent = W.copied; } catch { b.insertAdjacentHTML("afterend", `<textarea readonly rows="4" style="width:100%;direction:ltr;padding:10px">${esc(text)}</textarea>`); } setTimeout(() => { if (b.isConnected) b.textContent = was; }, 1600); };

// ---- Charts page ----
const placeOf = p => { const has = c => p.report.some(r => r[2] === c); return has("repository") ? "repository" : has("venue_unknown") ? "unclear" : has("indexed") ? "known" : "little"; };
const pickOnly = (test, name) => { only = {test, name}; go("week"); };
const landName = c => { try { return new Intl.DisplayNames([code], {type: "region"}).of(c); } catch { return c; } };
let drawn = "";
const drawCharts = (papers, again) => {
  const w = $("flow").clientWidth, mark = code + w;
  if (!w || mark === drawn && !again) return;
  drawn = mark;
  const steps = p => [`t:${p.type}`, `v:${placeOf(p)}`, `l:${p.score >= 75 ? "high" : p.score >= 50 ? "medium" : "low"}`];
  const name = k => k[0] === "t" ? type(k.slice(2)) : k[0] === "v" ? W.places[k.slice(2)] : W.levels[k.slice(2)];
  const node = k => ({key: k, label: name(k), kind: k[0] === "v" ? k.slice(2) : ""}), tally = {};
  papers.forEach(p => { const [t, v, l] = steps(p); for (const k of [`${t}>${v}`, `${v}>${l}`]) tally[k] = (tally[k] || 0) + 1; });
  const links = Object.entries(tally).map(([k, n]) => { const [from, to] = k.split(">"); return {from, to, n, kind: (from[0] === "v" ? from : to).slice(2)}; });
  Charts.flow($("flow"), {columns: [["t:article", "t:preprint", "t:conference-paper", "t:review"], ["v:known", "v:little", "v:repository", "v:unclear"], ["l:high", "l:medium", "l:low"]].map(c => c.map(node)), links, rtl: W.dir === "rtl", num,
    pick: k => pickOnly(p => k.split(">").every(x => steps(p).includes(x)), () => k.split(">").map(name).join(" + "))});
  $("flow-table").innerHTML = links.sort((a, b) => b.n - a.n).map(l => `<tr><td>${esc(name(l.from))}</td><td>${esc(name(l.to))}</td><td>${esc(num(l.n))}</td></tr>`).join("");
  $("flow-say").textContent = word("sankey_p", {a: num(papers.filter(p => ["repository", "unclear"].includes(placeOf(p))).length), b: num(papers.length)});
  Charts.network($("net"), {papers, num, count, pick: k => pickOnly(p => p.keywords.includes(k), () => k)});
  const lands = {}; papers.forEach(p => p.countries.forEach(c => lands[c] = (lands[c] || 0) + 1));
  Charts.bars($("lands"), {rows: Object.entries(lands).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([c, n]) => ({key: c, label: landName(c), n})), num, count, pick: c => pickOnly(p => p.countries.includes(c), () => landName(c))});
  $("country-say").textContent = word("country_p", {n: num(papers.filter(p => !p.countries.length).length)});
};
const seeCharts = new ResizeObserver(() => { if (here() === "charts" && !$("charts-body").hidden) everything().then(list => drawCharts(list)); }); seeCharts.observe($("charts-body"));

// ---- Check page ----
const tabs = ["refs", "doi", "text"];
const openTab = k => tabs.forEach(t => { $("t-" + t).setAttribute("aria-selected", t === k); $("t-" + t).tabIndex = t === k ? 0 : -1; $("p-" + t).hidden = t !== k; });
tabs.forEach((k, i) => {
  $("t-" + k).addEventListener("click", () => openTab(k));
  $("t-" + k).addEventListener("keydown", e => { const move = {ArrowRight: W.dir === "rtl" ? -1 : 1, ArrowLeft: W.dir === "rtl" ? 1 : -1}[e.key]; if (move) { const next = tabs[(i + move + 3) % 3]; openTab(next); $("t-" + next).focus(); } });
});
openTab("refs");
document.querySelectorAll(".eg").forEach(e => { const box = $(e.dataset.for), sample = box.value; box.addEventListener("input", () => e.hidden = box.value !== sample); });
const inspectText = () => {
  const text = $("text").value, low = text.toLowerCase().replace(/\s+/g, " ");
  const phrases = [...Object.entries(D.rules.tortured).filter(([k]) => low.includes(k)).map(([phrase, normal]) => [phrase, fill(W.checks.tortured, {phrase, normal})]), ...D.rules.chatbot.filter(k => low.includes(k)).map(phrase => [phrase, fill(W.checks.chatbot, {phrase})])];
  const show = p => p < .001 ? "p < .001" : "p = " + p.toFixed(3).replace(/^0/, ""), tests = Statcheck.check(text);
  const line = (c, words, kind) => `<li>${c ? `<code>${esc(c)}</code>` : ""}<span class="${kind}">${esc(words)}</span></li>`;
  $("found").innerHTML = (tests.length ? tests.map(t => line(t.text, word("tool_" + t.result, {p: "\u2066" + show(t.p) + "\u2069"}), t.result)).join("") : line("", W.tool_none, "")) + (phrases.length ? phrases.map(([k, t]) => line(k, t, "bad")).join("") : line("", W.tool_clean, "")) + (tests.some(t => t.result !== "ok") ? line("", W.tool_note, "") : "");
};
$("run").addEventListener("click", inspectText);
// The last result is kept so that a language change can redraw it.
let refRows = null, paper = null, refSay = null, doiSay = null;
const ORDER = ["retracted", "mismatch", "missing", "found"];
const showRefs = () => {
  $("refs-say").textContent = refSay ? word(...refSay) : "";
  $("refs-out").innerHTML = (refRows || []).map((r, i) => [r, i]).sort((a, b) => ORDER.indexOf(a[0].result) - ORDER.indexOf(b[0].result) || a[1] - b[1])
    .map(([r]) => `<li class="${r.result}"><strong>${esc(word("ref_" + r.result, {title: "\u2068" + r.title + "\u2069"}))}</strong>${r.retracted ? `<strong>${esc(W.ref_retracted)}</strong>` : ""}<span class="ref">${esc(r.reference)}</span>${r.link ? `<a class="ref" href="${url(r.link)}">${esc(r.link)}</a>` : ""}</li>`).join("");
};
const showPaper = () => {
  $("doi-say").textContent = doiSay ? word(doiSay) : "";
  $("paper").innerHTML = paper ? `<h3><a href="${url(paper.link)}">${esc(paper.title)}</a></h3><div class="meta"><bdi>${esc(paper.venue || W.no_venue)}</bdi> · <bdi>${esc(paper.year)}</bdi> · ${esc(word("score_line", {score: paper.score}))}</div><div class="say ${paper.verdict}">${esc(sayOf(paper))}</div>${reportOf(paper)}` : "";
};
$("run-refs").addEventListener("click", async () => {
  const button = $("run-refs"); button.disabled = true; refRows = null; refSay = ["busy"]; showRefs();
  try {
    refRows = await Tools.references($("refs").value, (n, m) => { refSay = ["progress", {n: num(n), m: num(m)}]; $("refs-say").textContent = word(...refSay); });
    const c = k => refRows.filter(r => r.result === k).length;
    refSay = ["ref_summary", {a: num(refRows.filter(r => r.result === "retracted" || r.retracted).length), b: num(c("mismatch") + c("missing")), c: num(c("found"))}];
  } catch (e) { refSay = [problem(e)]; }
  button.disabled = false; showRefs();
});
const runDoi = async () => {
  const button = $("run-doi"); if (button.disabled) return;
  button.disabled = true; paper = null; doiSay = "busy"; showPaper();
  try { paper = await Tools.byDoi($("doi").value, D.rules); doiSay = paper ? null : "doi_none"; } catch (e) { doiSay = problem(e); }
  button.disabled = false; showPaper();
};
$("run-doi").addEventListener("click", runDoi);
$("doi").addEventListener("keydown", e => { if (e.key === "Enter") runDoi(); });

// ---- Moving between pages ----
const here = () => location.hash.slice(1) || "home";
const places = new Map();                            // how far down each page was, for the Back button
let last = null, back = false, forward = false;   // forward: this page was opened by a click
const go = at => { forward = true; location.hash = at; };
const show = async () => {
  const at = here(), [name, ...rest] = at.split("-"), id = rest.join("-"), page = Object.hasOwn(PAGES, name) ? name : "lost";
  if (page !== "search" && page !== "topic") turn++;
  $("view").hidden = page === "tools" || page === "charts"; $("tools-view").hidden = page !== "tools"; $("charts-view").hidden = page !== "charts";
  const parent = {field: "fields", topic: "fields", paper: "", week: "charts", start: "home"}[page] ?? page;
  document.querySelectorAll("#nav a, #dock a").forEach(a => a.hash === "#" + parent ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (last !== at) { scrollTo(0, 0); if (last !== null && !back) (page === "tools" ? $("tools-view") : page === "charts" ? $("charts-view") : $("view")).focus({preventScroll: true}); }
  const same = last === at; last = at;
  const title = await PAGES[page](id);
  if (here() !== at) return;
  document.title = page === "home" || !title ? W.title : `${title} · ${W.title}`;
  if (back && !same) scrollTo(0, places.get(at) || 0);
  back = false;
};
addEventListener("scroll", () => { if (last === here()) places.set(last, scrollY); }, {passive: true});
addEventListener("popstate", () => { back = !forward; forward = false; });
addEventListener("hashchange", show);
document.addEventListener("click", e => {
  const f = e.target.closest("[data-find]"), t = e.target.closest("[data-tab]"), a = e.target.closest("a[href^='#']");
  if (a && a.hash !== location.hash) forward = true;
  if (f) { asked.where = "nine"; find(f.dataset.find); }
  if (t) openTab(t.dataset.tab);
});
document.addEventListener("submit", e => {
  const form = e.target.closest(".ask"); if (!form) return;
  e.preventDefault(); const text = form.q.value.trim(); if (!text) return form.q.focus();
  asked.where = form.dataset.topic || "nine"; find(text);
});

// ---- Language ----
const codes = Object.keys(D.languages);
const setLanguage = async c => {
  if (!window["LANG_" + c]) await script(`data/lang-${c}.js`);
  code = c; W = window["LANG_" + c];
  const root = document.documentElement, tag = c + "-u-nu-latn";
  root.lang = c; root.dir = W.dir; rules = new Intl.PluralRules(c);
  num = x => new Intl.NumberFormat(tag).format(x); pct = x => new Intl.NumberFormat(tag, {style: "percent", maximumFractionDigits: 1}).format(x / 100);
  document.querySelectorAll("[data-w]").forEach(e => e.textContent = W[e.dataset.w]);
  const link = (k, i) => `<a href="#${k}">${i ? ico(I[k]) : ""}${esc(W["nav_" + k])}</a>`;
  $("nav").innerHTML = NAV.map(k => link(k)).join(""); $("foot").innerHTML = [...NAV.map(k => link(k)), `<a href="#week">${esc(W.all_h)}</a>`, `<a href="#start">${esc(W.start_h)}</a>`].join(""); $("dock").innerHTML = NAV.slice(0, 5).map(k => link(k, true)).join("");
  byId.forEach(p => { p.name = topicName(p.topic); });
  $("range").innerHTML = fill(esc(W.range), {start: `<bdi>${esc(D.start)}</bdi>`, end: `<bdi>${esc(D.end)}</bdi>`});
  $("source").innerHTML = fill(esc(W.source), {link: '<a href="https://openalex.org">OpenAlex</a>'});
  $("lang").value = c; showRefs(); showPaper(); inspectText();
  await show();
};
$("lang").innerHTML = codes.map(c => `<option value="${c}">${esc(D.languages[c])}</option>`).join("");
$("lang").addEventListener("change", e => { keep.set("radar-language", e.target.value); setLanguage(e.target.value); });
D.picks.forEach(p => { W = {topics: {}}; unpack(p); });
Tools.useKey(keep.get("radar-key"));
let first = keep.get("radar-language");
if (!codes.includes(first)) first = (navigator.languages || []).map(l => l.toLowerCase().split("-")[0]).find(c => codes.includes(c));
setLanguage(first || "en");
}
