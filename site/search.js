// Turns what a visitor types into a precise OpenAlex query, and runs it.
// Words in the six site languages are translated with site/concepts.json.
const Search = (() => {
  const WORKS = "https://api.openalex.org/works", TYPES = "article|review|preprint|conference-paper";

  // One spelling for each word: no accents, no Arabic article, one form of alef.
  const tidy = w => w.toLowerCase().normalize("NFKC").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/^(?:وال|بال|لل|ال)(?=[\u0621-\u064A]{3})/, "").replace(/ё/g, "е");
  const words = s => s.split(/[\s,،;؛]+/).map(tidy).filter(Boolean);
  const table = data => data.concepts.flatMap(row => row.flatMap((forms, i) => forms.map(f => ({parts: words(f), english: row[0], foreign: i > 0}))))
    .filter(c => c.foreign).sort((a, b) => b.parts.join("").length - a.parts.join("").length);

  const SMALL = new Set("a an the of for in on to and with by from using في من على عن مع الى إلى باستخدام dan di untuk dengan dalam pada yang der die das und für mit im von zur в и на для с по का की के में और से पर".split(" ").map(tidy));
  const plain = t => /^[\p{Script=Latin}\p{N}+./-]+$/u.test(t);
  const clean = s => s.replace(/[,|:!&?*~\\[\]{}]/g, " ");
  const quote = s => /\s|-/.test(s) ? `"${s}"` : s;

  // Returns {query, unknown}: the query for OpenAlex, and foreign words left out for want of a translation.
  const read = (text, mode, data) => {
    const raw = clean(text.replace(/[“”„«»]/g, '"')).replace(/\s+/g, " ").trim();
    if (!raw) return {query: "", unknown: []};
    if (/\b(AND|OR|NOT)\b|[()"]/.test(raw)) return {query: balance(raw), unknown: []};
    const dictionary = table(data), given = raw.split(" "), keys = given.map(tidy), out = [], unknown = [];
    for (let i = 0; i < keys.length;) {
      const hit = dictionary.find(c => c.parts.every((p, k) => {
        const w = keys[i + k];
        return w && (plain(p) && p.length < 6 ? w === p : w.startsWith(p));
      }));
      const expanded = data.acronyms[given[i].toUpperCase()];
      // Latin letters are English unless a longer foreign term matches: "transport" stays as typed.
      if (hit && !(plain(keys[i]) && hit.english.some(e => tidy(e).split(" ")[0] === keys[i]))) {
        out.push(hit.english); i += hit.parts.length;
      } else if (expanded && given[i].length > 2 - (given[i] === given[i].toUpperCase() ? 1 : 0) && given[i] === given[i].toUpperCase()) { out.push([given[i], expanded]); i++; }
      else {
        if (!SMALL.has(keys[i])) (plain(keys[i]) ? out : unknown).push(given[i]);
        i++;
      }
    }
    // With nothing else to search for, the archive may still hold papers in that language.
    if (!out.length) return {query: given.map(quote).join(mode === "any" ? " OR " : " AND "), unknown: []};
    const same = new Set(), terms = out.filter(t => { const k = String(t); return !same.has(k) && same.add(k); });
    if (mode === "phrase" && terms.every(t => typeof t === "string")) return {query: `"${raw.replace(/"/g, "")}"`, unknown};
    const show = t => typeof t === "string" ? quote(t) : t.length > 1 ? `(${t.map(quote).join(" OR ")})` : quote(t[0]);
    return {query: terms.map(show).join(mode === "any" ? " OR " : " AND "), unknown};
  };
  // Close what the visitor left open, so that the archive does not refuse the query.
  const balance = s => {
    if ((s.match(/"/g) || []).length % 2) s += '"';
    const open = (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length;
    if (open > 0) s += ")".repeat(open); else if (open < 0) s = "(".repeat(-open) + s;
    return s.replace(/^\s*(AND|OR)\b|\b(AND|OR|NOT)\s*$/g, "").trim();
  };

  // o: {query, topics, from, type, free, sort, page}
  const address = (o, key) => {
    const filter = [`type:${o.type || TYPES}`];
    if (o.topics) filter.push(`primary_topic.id:${o.topics.join("|")}`);
    if (o.from) filter.push(`from_publication_date:${o.from}-01-01`);
    if (o.free) filter.push("is_oa:true");
    if (o.query) filter.push(`title_abstract_keywords.search:${o.query}`);
    const sort = {cited: "cited_by_count:desc", newest: "publication_date:desc"}[o.sort] || (o.query ? "relevance_score:desc" : "cited_by_count:desc");
    const p = new URLSearchParams({filter: filter.join(","), sort, per_page: 25, page: o.page || 1});
    if (key) p.set("api_key", key);
    return `${WORKS}?${p}`;
  };

  // Words to mark in a title or abstract.
  const marks = query => [...new Set((query.match(/"[^"]+"|[^\s()"]+/g) || []).filter(t => !/^(AND|OR|NOT)$/.test(t)).map(t => t.replace(/"/g, "").toLowerCase()))].filter(t => t.length > 1);

  // The piece of an abstract around the first word that was searched.
  const snippet = (abstract, list, size = 210) => {
    if (!abstract) return "";
    const low = abstract.toLowerCase(), at = Math.min(...list.map(t => low.indexOf(t)).filter(i => i >= 0), abstract.length);
    let from = at === abstract.length ? 0 : Math.max(0, at - 70);
    if (from) from = abstract.indexOf(" ", from) + 1;
    const piece = abstract.slice(from, from + size).replace(/\s+\S*$/, "");
    return (from ? "… " : "") + piece + (from + size < abstract.length ? " …" : "");
  };

  // The same question asked of this week's papers, for when the archive cannot be reached.
  const local = (papers, query, any) => {
    const groups = query.split(any ? / OR (?![^(]*\))/ : / AND /).map(g => marks(g));
    const text = p => `${p.title} ${p.keywords.join(" ")} ${p.name || ""}`.toLowerCase();
    return papers.filter(p => { const t = text(p); return groups[any ? "some" : "every"](g => g.some(w => t.includes(w.replace(/(ing|s)$/, "")))); });
  };
  return {read, address, marks, snippet, local, tidy};
})();
