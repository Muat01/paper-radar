// Checks that run in the visitor's browser: one paper by DOI, or a reference list.
// The scoring mirrors paper_radar/score.py; tests/test_tools.py keeps the two equal.
const Tools = (() => {
  const OPENALEX = "https://api.openalex.org/works", CROSSREF = "https://api.crossref.org/works";
  let key = "";                             // a visitor's own free key, if they gave one
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const get = async (url, tries = 4) => {
    for (let i = 0; ; i++) {
      let reply;
      try { reply = await fetch(key && url.startsWith(OPENALEX) && !url.includes("api_key=") ? `${url}&api_key=${encodeURIComponent(key)}` : url); } catch { throw new Error("offline"); }
      if (reply.ok) return reply.json();
      if (reply.status === 404) return null;
      const wait = +reply.headers.get("Retry-After") || 2 ** i;
      if (i + 1 >= tries || wait > 60) throw new Error(reply.status === 429 ? "limit" : "offline");
      await sleep(1000 * wait);
    }
  };
  const works = async (filter, select) => (await get(`${OPENALEX}?per_page=100&filter=${encodeURIComponent(filter)}${select ? `&select=${select}` : ""}`)).results;
  const chunks = (list, n) => Array.from({length: Math.ceil(list.length / n)}, (_, i) => list.slice(i * n, i * n + n));

  // ---- One paper -------------------------------------------------------
  const abstractOf = index => Object.entries(index || {}).flatMap(([w, at]) => at.map(i => [i, w]))
    .sort((a, b) => a[0] - b[0]).map(x => x[1]).join(" ").replace(/\s+/g, " ").trim();
  const toRecord = w => {
    const place = w.primary_location || {}, source = place.source || {}, people = w.authorships || [];
    return {id: w.id, topic: (w.primary_topic?.id || "").split("/").pop(), date: w.publication_date || "", type: w.type || "",
      authors: people.map(p => p.author?.display_name || ""), keywords: (w.keywords || []).slice(0, 8).map(k => k.display_name),
      cited: w.cited_by_count || 0, open: !!w.open_access?.is_oa, title: (w.title || "").replace(/\s+/g, " ").trim(), year: w.publication_year,
      venue: source.display_name || "", venue_type: source.type || "", core: !!source.is_core, doaj: !!source.is_in_doaj,
      lists: (source.listed_in || []).length, hijacked: !!source.is_suspected_hijacked, retracted: !!w.is_retracted,
      has_institution: people.some(p => (p.institutions || []).length), language: w.language || "",
      references: w.referenced_works_count || 0, reference_ids: w.referenced_works || [], cites_retracted: 0, recent_share: null,
      statements: null, funders: (w.funders || []).length > 0, ai_disclosure: !!w.has_ai_disclosure,
      link: w.doi || place.landing_page_url || w.id, abstract: abstractOf(w.abstract_inverted_index)};
  };

  const judge = (p, rules) => {
    const text = `${p.title} ${p.abstract}`.toLowerCase(), alerts = [], points = [], report = [];
    if (p.retracted) alerts.push(["retracted", {}]);
    if (p.hijacked) alerts.push(["hijacked", {}]);
    for (const [phrase, normal] of Object.entries(rules.tortured)) if (text.includes(phrase)) alerts.push(["tortured", {phrase, normal}]);
    for (const phrase of rules.chatbot) if (text.includes(phrase)) alerts.push(["chatbot", {phrase}]);
    const old = p.recent_share, fresh = (old || 0) >= rules.recent;
    if (p.cites_retracted >= 2 || p.cites_retracted && fresh) alerts.push(["references", {}]);

    const give = (earned, possible, code, values = {}) => points.push([earned, possible, code, values]);
    if (["journal", "conference"].includes(p.venue_type)) give(20, 20, "published");
    else give(0, 20, p.venue_type === "repository" ? "repository" : "venue_unknown");
    const known = Math.min(30, 20 * p.core + 10 * p.doaj + 10 * (p.lists >= 3));
    give(known, 30, known >= 20 ? "indexed" : known ? "few_indexes" : "no_index");
    const words = p.abstract ? p.abstract.split(/\s+/).length : 0;
    give(words >= 80 ? 10 : words >= 30 ? 5 : 0, 10, words >= 80 ? "abstract_full" : words >= 30 ? "abstract_short" : "abstract_none");
    const numbers = new RegExp(rules.number, "iu").test(p.abstract);
    give(10 * numbers, 10, numbers ? "numbers" : "no_numbers");
    if (p.language === "en") {
      const method = new RegExp(rules.method, "iu").test(p.abstract);
      give(10 * method, 10, method ? "method" : "no_method");
    }
    if (p.references) give(p.references >= 15 ? 10 : 5, 10, "references", {n: p.references}); else give(0, 10, "no_references");
    give(10 * p.has_institution, 10, p.has_institution ? "institution" : "no_institution");
    const sum = k => points.reduce((a, x) => a + x[k], 0);

    const add = (group, status, code, values = {}) => report.push([group, status, code, values]);
    for (const code of ["retracted", "hijacked"]) if (p[code]) add("notices", "look", code);
    if (!p.retracted && !p.hijacked) add("notices", "ok", "no_notice");
    for (const [code, values] of alerts) if (code === "tortured" || code === "chatbot") add("notices", "look", code, values);
    if (!p.references) add("references", "unknown", "references_unknown");
    else {
      if (p.cites_retracted) add("references", "look", "cites_retracted", {n: p.cites_retracted}); else add("references", "ok", "none_retracted");
      if (old === null) add("references", "unknown", "few_references");
      else if (fresh) add("references", "look", "recent", {n: Math.round(100 * old), year: p.year - 3});
      else add("references", "ok", "mixed_ages");
    }
    const said = p.statements;
    if (p.funders || said?.funding) add("openness", "ok", "funding"); else if (said) add("openness", "look", "no_funding");
    if (said) {
      for (const name of ["interests", "data", "contributions", "limits"]) add("openness", said[name] ? "ok" : "look", said[name] ? name : `no_${name}`);
      if (said.people) add("openness", said.ethics ? "ok" : "look", said.ethics ? "ethics" : "no_ethics");
    } else add("openness", "unknown", "no_fulltext");
    if (p.ai_disclosure) add("openness", "ok", "ai_use");
    const missing = ["venue_unknown", "abstract_none", "no_references", "no_institution"];
    for (const [earned, possible, code, values] of points)
      add(rules.venue.includes(code) ? "venue" : "content", earned === possible ? "ok" : missing.includes(code) ? "unknown" : "look", code, values);

    const verdict = alerts.length ? "alert" : report.some(r => r[1] === "look" && ["notices", "references"].includes(r[0])) ? "note" : said ? "clean" : "limited";
    return {score: Math.round(100 * sum(0) / sum(1)), verdict, report};
  };

  const DOI = /10\.\d{4,9}\/[^\s"<>]+/i;
  const findDoi = text => {
    let doi = (text.match(DOI) || [""])[0].replace(/[.,;:]+$/, "");
    // Drop a closing bracket that was opened before the DOI.
    const many = c => doi.split(c).length;
    for (const [open, close] of ["()", "[]", "{}"])
      while (doi.endsWith(close) && many(close) > many(open)) doi = doi.slice(0, -1).replace(/[.,;:]+$/, "");
    return doi.toLowerCase();
  };

  const inspect = async (work, rules) => {
    const p = toRecord(work), id = work.id.split("/").pop(), refs = [];
    for (const c of chunks(p.reference_ids.map(r => r.split("/").pop()), 100)) refs.push(...await works(`openalex:${c.join("|")}`, "id,is_retracted,publication_year"));
    p.cites_retracted = refs.filter(r => r.is_retracted).length;
    if (refs.length >= rules.min_references && p.year) p.recent_share = refs.filter(r => (r.publication_year || 0) >= p.year - 3).length / refs.length;
    if (work.has_fulltext) {
      p.statements = {};
      for (const [name, phrases] of Object.entries(rules.statements))
        p.statements[name] = (await works(`openalex:${id},fulltext.search.exact:${phrases.map(t => `"${t}"`).join(" OR ")}`, "id")).length > 0;
    }
    return {...p, ...judge(p, rules)};
  };
  const byDoi = async (text, rules) => {
    const doi = findDoi(text), work = doi && (await works(`doi:${doi}`))[0];
    return work ? inspect(work, rules) : null;
  };
  const byId = async (id, rules) => {
    const work = /^W\d+$/.test(id) && (await works(`openalex:${id}`))[0];
    return work ? inspect(work, rules) : null;
  };

  // ---- A reference list ------------------------------------------------
  const split = text => {
    const lines = text.replace(/\r/g, "").split("\n").map(l => l.trim()), mark = /^(?:\[\d+\]|\(\d+\)|\d{1,3}[.)])\s+/;
    let parts;
    if (lines.filter(l => mark.test(l)).length >= 2) {        // [1] ... or 1. ..., possibly wrapped over lines
      parts = [];
      for (const l of lines) if (mark.test(l) || !parts.length) parts.push(l.replace(mark, "")); else parts[parts.length - 1] += " " + l;
    } else if (/\n\s*\n/.test(text.trim())) parts = text.split(/\n\s*\n/).map(x => x.replace(/\s+/g, " "));
    else parts = lines;
    return parts.map(x => x.trim()).filter(x => x.split(/\s+/).length >= 4 || DOI.test(x));
  };
  const plain = s => (s || "").replace(/<[^>]+>/g, "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const bare = title => plain(title).replace(/^(retracted|withdrawn|retracted article|withdrawn article)\s+/, "").replace(/^article\s+/, "");
  // Share of the title's words that appear, in order, in the reference.
  const overlap = (title, reference) => {
    const want = bare(title).split(" "), have = plain(reference).split(" ");
    let at = have.indexOf(want[0]), best = 0;
    for (; at >= 0; at = have.indexOf(want[0], at + 1)) {
      let i = at, hit = 0;
      for (const w of want) { const j = have.indexOf(w, i); if (j >= 0 && j - i <= 3) { hit++; i = j + 1; } }
      best = Math.max(best, hit / want.length);
    }
    return best;
  };
  const NOTICE = /^(retraction|correction|corrigendum|erratum|expression of concern|withdrawal)\b/i;

  const matchTitle = async reference => {
    const found = await get(`${CROSSREF}?rows=3&select=DOI,title,author,issued&query.bibliographic=${encodeURIComponent(reference.slice(0, 500))}`);
    const text = ` ${plain(reference)} `;
    for (const item of found?.message.items || []) {
      const title = (item.title || [])[0] || "", year = item.issued?.["date-parts"]?.[0]?.[0];
      const author = (item.author || []).some(a => a.family && text.includes(` ${plain(a.family)} `));
      if (!NOTICE.test(title) && bare(title).split(" ").length >= 3 && overlap(title, reference) >= .9
        && (author || year && text.includes(` ${year} `))) return item.DOI.toLowerCase();
    }
    return null;
  };

  // Results: retracted, mismatch, missing or found.
  const references = async (text, progress = () => {}, pause = 1050) => {
    const rows = split(text).slice(0, 200).map(reference => ({reference, doi: findDoi(reference), given: true}));
    for (const row of rows) if (!row.doi) row.given = false;
    const known = new Map(), look = async dois => {
      for (const c of chunks([...new Set(dois)].filter(d => !/[|,]/.test(d)), 50))
        for (const w of await works(`doi:${c.join("|")}`, "id,doi,title,is_retracted")) known.set(w.doi.replace("https://doi.org/", "").toLowerCase(), w);
    };
    await look(rows.filter(r => r.given).map(r => r.doi));
    let done = 0;
    progress(0, rows.length);
    for (const row of rows) {
      if (!row.given) { row.doi = await matchTitle(row.reference); await sleep(pause); }
      else if (!known.has(row.doi)) {
        const item = await get(`${CROSSREF}/${encodeURIComponent(row.doi)}`);
        if (item) known.set(row.doi, {title: item.message.title?.[0] || "", doi: `https://doi.org/${row.doi}`, is_retracted: false}); else row.unknownDoi = true;
        await sleep(pause);
      }
      progress(++done, rows.length);
    }
    await look(rows.filter(r => !r.given && r.doi).map(r => r.doi));
    return rows.map(row => {
      const work = known.get(row.doi), link = row.doi ? `https://doi.org/${row.doi}` : "";
      if (!row.doi || row.unknownDoi) return {...row, result: "missing", link: ""};
      const title = work?.title || "", words = plain(row.reference.replace(DOI, "")).split(" ").length;
      if (row.given && title && words >= 6 && overlap(title, row.reference) < .6) return {...row, result: "mismatch", title, link, retracted: !!work.is_retracted};
      return {...row, result: work?.is_retracted ? "retracted" : "found", title, link};
    });
  };
  return {toRecord, judge, byDoi, byId, get, split, findDoi, overlap, references, useKey: k => { key = k || ""; }};
})();
