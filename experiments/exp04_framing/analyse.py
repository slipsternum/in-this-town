"""Measure the variants against the stored run (A) and write results/summary.json.

Usage (repo root): uv run python experiments/exp04_framing/analyse.py
"""

import json
import re
from math import comb
from pathlib import Path

import numpy as np

EXP = Path(__file__).resolve().parent
OUT = EXP / "results"
BASE = Path("/tmp/claude-1001/s/370315834618/scratchpad/pickle_base.json")
VARIANTS = ["A", "A2", "B", "C", "D"]
STANCES = ("support", "neutral", "oppose")
REAL = {"support": 59, "neutral": 24, "oppose": 18}
PARTICLES = re.compile(r"\b(lah|leh|lor|meh|sia|hor|liao|shiok|alamak|aiyo|aiyah|wah|walao|sian|can la|la)\b|\b\w+ ah\b|\bah\b", re.I)
N_BOOT = 2000


def load():
    base = json.loads(BASE.read_text())
    res = {r["id"]: r for r in base["residents"]}
    ids = [r["id"] for r in base["residents"]]
    data = {"A": {i: res[i] for i in ids if res[i]["status"] == "done"}}
    for v in VARIANTS[1:]:
        rows = json.loads((OUT / f"reactions_{v}.json").read_text())["results"]
        data[v] = {r["id"]: r for r in rows if "error" not in r}
    return ids, res, data


def ci(hits: np.ndarray, rng) -> tuple[float, float]:
    if len(hits) == 0:
        return (0.0, 0.0)
    idx = rng.integers(0, len(hits), (N_BOOT, len(hits)))
    lo, hi = np.percentile(hits[idx].mean(axis=1), [2.5, 97.5])
    return float(lo), float(hi)


def shares(stances: list[str], rng) -> dict:
    out = {"n": len(stances)}
    for s in STANCES:
        h = np.array([x == s for x in stances], dtype=float)
        lo, hi = ci(h, rng)
        out[s] = {"share": float(h.mean()) if len(h) else 0.0, "lo": lo, "hi": hi, "count": int(h.sum())}
    return out


def mcnemar(a: list[bool], b: list[bool]) -> dict:
    """Exact two-sided McNemar on paired booleans: b01 = false in a and true in b, b10 the reverse."""
    b01 = sum((not x) and y for x, y in zip(a, b))
    b10 = sum(x and (not y) for x, y in zip(a, b))
    n = b01 + b10
    if n == 0:
        return {"to_true": b01, "to_false": b10, "p": 1.0}
    k = min(b01, b10)
    p = min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2**n)
    return {"to_true": b01, "to_false": b10, "p": p}


def tv(dist: dict, ref: dict) -> float:
    tot = sum(ref.values())
    return 0.5 * sum(abs(dist[s] - ref[s] / tot) for s in STANCES)


def main() -> None:
    ids, res, data = load()
    stakes = {i: res[i]["stakes"] for i in ids}
    groups = {
        "all": lambda i: True,
        "any_stake": lambda i: any(stakes[i].values()),
        "lives_beside_court": lambda i: stakes[i]["lives_beside_court"],
        "plays_pickleball": lambda i: stakes[i]["plays_pickleball"],
    }
    rng = np.random.default_rng(7)
    summary: dict = {"groups": {g: sum(f(i) for i in ids) for g, f in groups.items()}, "variants": {}}
    for v in VARIANTS:
        d = data[v]
        entry: dict = {"n": len(d), "failed": len(ids) - len(d)}
        for g, f in groups.items():
            entry[g] = shares([d[i]["stance"] for i in ids if i in d and f(i)], rng)
        entry["confusion"] = float(np.mean([bool(d[i]["confused_by"]) for i in d]))
        entry["singlish_rate"] = float(np.mean([bool(PARTICLES.search(d[i]["reaction"])) for i in d]))
        entry["mean_reaction_chars"] = float(np.mean([len(d[i]["reaction"]) for i in d]))
        holders = entry["any_stake"]
        entry["tv_stakeholders_vs_real"] = tv({s: holders[s]["share"] for s in STANCES}, REAL)
        entry["cost_usd"] = float(sum(d[i].get("cost_usd", d[i].get("cost", 0)) or 0 for i in d))
        if v != "A":
            both = [i for i in ids if i in data["A"] and i in d]
            diff = [data["A"][i]["stance"] != d[i]["stance"] for i in both]
            entry["differs_from_A"] = {"share": float(np.mean(diff)), "n": len(both)}
            pl = [i for i in both if stakes[i]["plays_pickleball"]]
            entry["mcnemar_players_oppose"] = {**mcnemar([data["A"][i]["stance"] == "oppose" for i in pl], [d[i]["stance"] == "oppose" for i in pl]), "n": len(pl)}
            entry["mcnemar_all_neutral"] = {**mcnemar([data["A"][i]["stance"] == "neutral" for i in both], [d[i]["stance"] == "neutral" for i in both]), "n": len(both)}
            entry["mcnemar_all_oppose"] = {**mcnemar([data["A"][i]["stance"] == "oppose" for i in both], [d[i]["stance"] == "oppose" for i in both]), "n": len(both)}
        summary["variants"][v] = entry
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1))

    def pct(x):
        return f"{x['share'] * 100:.0f} ({x['lo'] * 100:.0f}-{x['hi'] * 100:.0f})"

    print("variant | all s/n/o | stake-holders s/n/o | beside court | players | differs | McN players opp | McN neutral | conf | singlish | chars | TV")
    for v in VARIANTS:
        e = summary["variants"][v]
        row = [v]
        for g in ("all", "any_stake", "lives_beside_court", "plays_pickleball"):
            row.append(" / ".join(pct(e[g][s]) for s in STANCES))
        row.append(f"{e['differs_from_A']['share'] * 100:.0f}%" if "differs_from_A" in e else "-")
        row.append(f"{e['mcnemar_players_oppose']['to_true']}/{e['mcnemar_players_oppose']['to_false']} p={e['mcnemar_players_oppose']['p']:.2f}" if "mcnemar_players_oppose" in e else "-")
        row.append(f"{e['mcnemar_all_neutral']['to_true']}/{e['mcnemar_all_neutral']['to_false']} p={e['mcnemar_all_neutral']['p']:.3f}" if "mcnemar_all_neutral" in e else "-")
        row += [f"{e['confusion'] * 100:.0f}%", f"{e['singlish_rate'] * 100:.0f}%", f"{e['mean_reaction_chars']:.0f}", f"{e['tv_stakeholders_vs_real']:.2f}"]
        print(" | ".join(row))
    print("groups", summary["groups"])


if __name__ == "__main__":
    main()
