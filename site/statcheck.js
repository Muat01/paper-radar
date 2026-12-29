// Recalculates p values from reported tests, after the idea of statcheck
// (Nuijten et al. 2016). Two-sided tests are assumed, as statcheck does.
const Statcheck = (() => {
  const lnGamma = x => {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, .001208650973866179, -.000005395239384953];
    let y = x, s = 1.000000000190015;
    const t = x + 5.5 - (x + .5) * Math.log(x + 5.5);
    for (const v of c) s += v / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  };
  const betaFraction = (a, b, x) => {
    const tiny = 1e-300, safe = v => Math.abs(v) < tiny ? tiny : v;
    let c = 1, d = 1 / safe(1 - (a + b) * x / (a + 1)), h = d;
    for (let m = 1; m < 1000; m++) {
      let k = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m));
      d = 1 / safe(1 + k * d); c = safe(1 + k / c); h *= d * c;
      k = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1));
      d = 1 / safe(1 + k * d); c = safe(1 + k / c); h *= d * c;
      if (Math.abs(d * c - 1) < 1e-12) break;
    }
    return h;
  };
  const beta = (a, b, x) => {               // regularised incomplete beta
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const f = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? f * betaFraction(a, b, x) / a : 1 - f * betaFraction(b, a, 1 - x) / b;
  };
  const gammaTail = (a, x) => {             // upper regularised incomplete gamma
    if (x <= 0) return 1;
    const f = Math.exp(-x + a * Math.log(x) - lnGamma(a));
    if (x < a + 1) {
      let term = 1 / a, sum = term;
      for (let n = 1; n < 2000 && Math.abs(term) > sum * 1e-14; n++) sum += term *= x / (a + n);
      return 1 - f * sum;
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 2000; i++) {
      const k = -i * (i - a);
      b += 2; d = 1 / (k * d + b); c = b + k / c; h *= d * c;
      if (Math.abs(d * c - 1) < 1e-13) break;
    }
    return f * h;
  };
  const P = {
    t: (x, df) => beta(df / 2, .5, df / (df + x * x)),
    f: (x, a, b) => beta(b / 2, a / 2, b / (b + a * x)),
    chi: (x, df) => gammaTail(df / 2, x / 2),
    z: x => gammaTail(.5, x * x / 2),
    r: (x, df) => Math.abs(x) >= 1 ? 0 : P.t(x * Math.sqrt(df / (1 - x * x)), df)};

  const N = "([-−–]?\\s*\\d*\\.?\\d+)", TAIL = "\\s*[,;]?\\s*p\\s*([<>=])\\s*(\\d?\\.\\d+)";
  const FORMS = [
    ["t", `\\bt\\s*\\(\\s*(\\d+(?:\\.\\d+)?)\\s*\\)\\s*=\\s*${N}`],
    ["f", `\\bF\\s*\\(\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)\\s*\\)\\s*=\\s*${N}`],
    ["r", `\\br\\s*\\(\\s*(\\d+)\\s*\\)\\s*=\\s*${N}`],
    ["chi", `(?:[χΧ]\\s*[²2]|\\bchi-?square[d]?)\\s*\\(\\s*(\\d+)\\s*(?:,\\s*N\\s*=\\s*\\d+\\s*)?\\)\\s*=\\s*${N}`],
    ["z", `\\b[zZ]\\s*=\\s*${N}`]];
  const places = s => (s.split(".")[1] || "").length;

  const check = text => FORMS.flatMap(([kind, form]) => [...text.matchAll(new RegExp(form + TAIL, "g"))].map(m => {
    const [sign, reported] = m.slice(-2), given = m.slice(1, -2), raw = given.pop().replace(/[−–]/, "-").replace(/\s/g, "");
    const x = Math.abs(+raw), half = .5 * 10 ** -places(raw), df = given.map(Number);
    const p = P[kind](x, ...df), high = P[kind](Math.max(0, x - half), ...df), low = P[kind](x + half, ...df);
    const q = +reported, near = .5 * 10 ** -places(reported) + 1e-9;
    // The statistic is rounded, so any p between low and high is possible.
    const ok = sign === "=" ? q + near >= low && q - near <= high : sign === "<" ? low < q : high > q;
    const claimed = sign === "=" ? q <= .05 : sign === "<" ? q <= .05 : null;
    const flips = claimed !== null && !ok && claimed !== (p <= .05);
    return {at: m.index, text: m[0].trim(), p, result: ok ? "ok" : flips ? "gross" : "bad"};
  })).sort((a, b) => a.at - b.at);
  return {check, P};
})();
