"""Add the reviewer's reading to a merged evaluation file: a one-paragraph verdict per case and theme matches made by reading.

    uv run python -m eval.review web/app/evaluation.json

The scorer's word-overlap theme matching misses paraphrases (noise relief, quieter environment) and pairs unrelated labels that share
a word, so the published table carries matches made by reading the real and simulated theme lists side by side. No model calls.
"""

import json
import sys
from pathlib import Path

READ_NOTE = " Theme matches were made by one reader comparing the two theme lists, not computed."

REVIEW = {
    "Sengkang Town Council": {
        "verdict": (
            "Agrees in direction among the people the change touches. Real commenters were 59% in support and 18% against; simulated "
            "residents with a stake (living beside a court, or playing) were 77% in support and 18% against. Across all simulated "
            "residents 71% are neutral, because most neither live beside a court nor play, and such people rarely comment."
        ),
        "themes": {
            "noise relief": "Quieter environment for rest",
            "ban too strict": "restricted playing hours and courts",
            "consideration for neighbours": "Clear guidelines reduce neighborhood friction",
        },
    },
    "SMRT trial": {
        "verdict": (
            "Disagrees. Real commenters were 63% against; the simulated crowd was 9% against, and 15% among residents with a stake. "
            "The simulation finds the same reasons (walking is slowed for people in a hurry; safety and capacity) but underestimates "
            "how strongly people object to a change of habit, and who chooses to comment."
        ),
        "themes": {
            "keep right for walking": "slows down walking on escalators",
            "blocked by slower riders": "slows down walking on escalators",
            "slower for those in a hurry": "slows down walking on escalators",
            "walking unsafe": "improves commuter safety",
            "capacity gain": "improves commuter safety",
        },
    },
    "Public Transport Council": {
        "verdict": (
            "Disagrees on stance. Real commenters were 65% against and 15% in support; the simulated crowd was 6% against and 79% "
            "neutral, and 8% against among residents with a stake. Most simulated residents take a small, partly offset rise "
            "(monthly passes unchanged, vouchers up) as unremarkable, where the people who comment object to fares rising at all. "
            "The support share matches (15% in both). The simulation flagged the unexplained \"quantum\" and percentage figures; "
            "real commenters doubted the justification, but their confusion was not coded, so that is not counted as a match."
        ),
        "themes": {},
    },
}


def main() -> None:
    path = Path(sys.argv[1])
    data = json.loads(path.read_text())
    for case in data["cases"]:
        review = next(v for k, v in REVIEW.items() if case["title"].startswith(k))
        case["verdict"] = review["verdict"]
        for t in case["theme_overlap"]:
            t["matched_sim_theme"] = review["themes"].get(t["real_theme"])
        if READ_NOTE not in case["notes"]:
            case["notes"] += READ_NOTE
    path.write_text(json.dumps(data, indent=2) + "\n")
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
