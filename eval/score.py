"""Score a simulated run against the coded real reactions to the same announcement.

    uv run python -m eval.score RUN_LOG.json CASE.json [--out PATH]
    uv run python -m eval.score --merge RESULT.json [RESULT.json ...] --out PATH

No model calls: stance shares come from the run log, real counts from the case file, and themes are matched by word overlap.
"""

import argparse
import json
import re
from pathlib import Path

STANCES = ("support", "neutral", "oppose")
OUT_DIR = Path(__file__).parent / "out"
MATCH_THRESHOLD = 0.5  # share of a real theme label's content words that must appear in a simulated theme's label or keywords
STOP = {"a", "an", "and", "are", "as", "at", "be", "by", "for", "in", "is", "it", "of", "on", "or", "the", "to", "too", "with", "no", "not"}

NOTES = (
    "The real reactions are online comments and news vox pops: people choose to comment, so they are not a sample of residents and often skew "
    "towards those with strong feelings. The number of coded reactions is small, so the real shares are rough. The stance and theme codes are "
    "one coder's judgement. The simulated crowd is synthetic residents answering from a card, not a measurement of anyone. "
    "Read the table as a sanity check on direction and themes, not as an accuracy score."
)


def words(text: str) -> set[str]:
    out = set()
    for w in re.findall(r"[a-z]+", text.lower()):
        if w in STOP or len(w) < 3:
            continue
        out.add(w[:-1] if w.endswith("s") and len(w) > 3 else w)
    return out


def match_theme(real_label: str, themes: list[dict]) -> str | None:
    """The simulated theme label sharing the most content words with the real label, if at least MATCH_THRESHOLD of its words."""
    target = words(real_label)
    if not target:
        return None
    best, best_score = None, 0.0
    for t in themes:
        score = len(target & words(" ".join([t["label"], *t["keywords"]]))) / len(target)
        if score > best_score:
            best, best_score = t["label"], score
    return best if best_score >= MATCH_THRESHOLD else None


def shares(stance: dict) -> dict:
    return {
        "n": stance["n"],
        **{s: stance[s]["share"] for s in STANCES},
        "ci": {s: [stance[s]["ci_low"], stance[s]["ci_high"]] for s in STANCES},
    }


def score(run: dict, case: dict) -> dict:
    counts = case["stance_counts"]
    n = case["n_coded"]
    analysis = run.get("analysis")
    if not analysis:
        raise SystemExit("the run log has no analysis (the run did not finish)")
    reach = (run.get("brief") or {}).get("reach") or {}
    notes = NOTES
    if reach.get("scope") == "areas":
        notes += f" The simulated crowd was drawn from {', '.join(reach['planning_areas'])} only."
    if reach.get("note"):
        notes += f" {reach['note']}"
    return {
        "title": case["title"],
        "source_note": case["source_note"],
        "real": {"n": n, **{s: counts[s] / n for s in STANCES}},
        "simulated": shares(analysis["stance"]),
        "simulated_affected": shares(analysis["affected"]) if analysis.get("affected") else None,
        "theme_overlap": [{"real_theme": t["label"], "matched_sim_theme": match_theme(t["label"], analysis["themes"])} for t in case["themes"]],
        "notes": notes,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+", help="RUN_LOG CASE, or with --merge the result files")
    ap.add_argument("--merge", action="store_true")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    if args.merge:
        cases = [c for f in args.files for c in json.loads(Path(f).read_text())["cases"]]
        out = args.out or OUT_DIR / "evaluation.json"
    else:
        if len(args.files) != 2:
            ap.error("give a run log and a case file")
        run, case = (json.loads(Path(f).read_text()) for f in args.files)
        cases = [score(run, case)]
        out = args.out or OUT_DIR / f"{case['id']}.json"
    result = {"cases": cases}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
