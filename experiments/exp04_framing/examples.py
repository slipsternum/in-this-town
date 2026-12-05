"""Print paired example reactions (same resident under A, B, C, D) as markdown: four players and two residents beside a court."""

import json
from pathlib import Path

EXP = Path(__file__).resolve().parent
OUT = EXP / "results"
BASE = Path("/tmp/claude-1001/s/370315834618/scratchpad/pickle_base.json")


def main() -> None:
    base = json.loads(BASE.read_text())
    res = {r["id"]: r for r in base["residents"] if r["status"] == "done"}
    data = {"A": res}
    for v in ("B", "C", "D"):
        data[v] = {r["id"]: r for r in json.loads((OUT / f"reactions_{v}.json").read_text())["results"] if "error" not in r}
    players = [i for i, r in res.items() if r["stakes"]["plays_pickleball"]]
    beside = [i for i, r in res.items() if r["stakes"]["lives_beside_court"] and not r["stakes"]["plays_pickleball"]]
    picks = players[:4] + beside[:2]
    out = []
    for i in picks:
        r = res[i]
        tag = "plays pickleball" if r["stakes"]["plays_pickleball"] else "lives beside a court"
        out.append(f"**{i}** ({r['age']}, {r['occupation'].lower()}; {tag})\n")
        for v in ("A", "B", "C", "D"):
            x = data[v].get(i)
            out.append(f"- {v}: {x['stance']}. \"{x['reaction']}\"" if x else f"- {v}: no reaction")
        out.append("")
    (OUT / "examples.md").write_text("\n".join(out))
    print("\n".join(out))


if __name__ == "__main__":
    main()
