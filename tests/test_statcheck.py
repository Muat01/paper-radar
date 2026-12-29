"""The browser's p values against SciPy. Skipped where Node.js or SciPy is missing."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

stats = pytest.importorskip("scipy.stats")
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
SCRIPT = (Path(__file__).parent.parent / "site" / "statcheck.js").read_text(encoding="utf-8")


def run(expression):
    out = subprocess.run(["node", "-e", f"{SCRIPT}\nconsole.log(JSON.stringify({expression}))"],
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def test_p_values_match_scipy():
    cases = [("t", x, df) for x in (0.1, 1, 2.2, 6) for df in (1, 7, 28, 900)]
    cases += [("f", x, a, b) for x in (0.2, 1.1, 4, 30) for a in (1, 2, 9) for b in (3, 57, 800)]
    cases += [("chi", x, df) for x in (0.3, 4, 12, 90) for df in (1, 3, 40)] + [("z", x) for x in (0.2, 1.96, 5)]
    cases += [("r", x, df) for x in (0.05, 0.3, 0.9) for df in (8, 120)]
    truth = {"t": lambda x, d: 2 * stats.t.sf(x, d), "f": stats.f.sf, "chi": stats.chi2.sf,
             "z": lambda x: 2 * stats.norm.sf(x),
             "r": lambda x, d: 2 * stats.t.sf(x * (d / (1 - x * x)) ** 0.5, d)}
    got = run(f"{json.dumps(cases)}.map(([k, ...a]) => Statcheck.P[k](...a))")
    for case, value in zip(cases, got):
        assert value == pytest.approx(float(truth[case[0]](*case[1:])), rel=1e-6, abs=1e-14), case


@pytest.mark.parametrize("text, result", [
    ("t(28) = 2.20, p = .036", "ok"), ("t(28) = -2.20, p < .05", "ok"), ("t(28) = −2.20; p=0.04", "ok"),
    ("t(28) = 2.20, p = .046", "bad"), ("F(2, 57) = 1.10, p = .012", "gross"), ("F(2,57)=1.10, p > .05", "ok"),
    ("χ2(3) = 11.90, p < .01", "ok"), ("χ²(1, N = 90) = 3.84, p = .05", "ok"), ("z = 1.20, p < .01", "gross"),
    ("r(48) = .10, p < .001", "gross"), ("t(28) = 2.2, p = .04", "ok"),
])
def test_consistency(text, result):
    assert [t["result"] for t in run(f"Statcheck.check({json.dumps(text)})")] == [result]


def test_text_without_tests():
    assert run('Statcheck.check("The cost fell by 14%, p = .03.")') == []
