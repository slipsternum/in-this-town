"""Compare: paired per-resident movement between a run and the rerun on the same residents."""

import numpy as np

from app.core.runlog import Compare, ResidentEntry, ResidentMove, StanceChange, Transition

STANCES = ("support", "neutral", "oppose")
RANK = {"oppose": 0, "neutral": 1, "support": 2}
# Share of residents whose stance differs between two runs of the same text (experiments 1 to 3: 5% to 12%).
FLIP_RATE_FLOOR = 0.11
N_BOOT = 2000


def compare(previous_run_id: str, before: list[ResidentEntry], after: list[ResidentEntry], seed: int) -> Compare:
    prev = {e.id: e for e in before if e.status == "done"}
    pairs = [(prev[e.id], e) for e in after if e.status == "done" and e.id in prev]
    n = len(pairs)
    moves = []
    seen = set()
    for b, a in pairs:
        seen.add(a.id)
        d = RANK[a.stance] - RANK[b.stance]  # type: ignore[index]
        moves.append(ResidentMove(resident_id=a.id, before=b.stance, after=a.stance, direction="toward_support" if d > 0 else "toward_oppose" if d < 0 else "unchanged"))
    moves += [ResidentMove(resident_id=e.id, before=None, after=e.stance, direction="unpaired") for e in after if e.id not in seen]

    trans = [
        Transition(before=b, after=a, count=sum(1 for x, y in pairs if x.stance == b and y.stance == a))  # type: ignore[arg-type]
        for b in STANCES
        for a in STANCES
    ]
    band = round(1.96 * (FLIP_RATE_FLOOR / n) ** 0.5 * 100, 1) if n else 0.0
    rng = np.random.default_rng(seed + 2)
    changes = []
    for s in STANCES:
        x = np.array([b.stance == s for b, _ in pairs], dtype=float)
        y = np.array([a.stance == s for _, a in pairs], dtype=float)
        if n:
            idx = rng.integers(0, n, (N_BOOT, n))
            diffs = (y[idx] - x[idx]).mean(axis=1)
            lo, hi = (float(v) * 100 for v in np.percentile(diffs, [2.5, 97.5]))
        else:
            lo = hi = 0.0
        change = (float(y.mean()) - float(x.mean())) * 100 if n else 0.0
        changes.append(
            StanceChange(
                stance=s,
                before=float(x.mean()) if n else 0.0,
                after=float(y.mean()) if n else 0.0,
                change_points=round(change, 1),
                ci_low_points=round(lo, 1),
                ci_high_points=round(hi, 1),
                exceeds_noise=bool(n and (lo > 0 or hi < 0) and abs(change) > band),
            )
        )
    conf_b = float(np.mean([bool(b.confused_by) for b, _ in pairs])) if n else 0.0
    conf_a = float(np.mean([bool(a.confused_by) for _, a in pairs])) if n else 0.0
    top = max(changes, key=lambda c: abs(c.change_points))
    verdict = "exceeds" if top.exceeds_noise else "does not exceed"
    statement = (
        f"{top.stance.capitalize()} moved from {top.before:.0%} to {top.after:.0%} ({top.change_points:+.1f} points, "
        f"interval {top.ci_low_points:+.1f} to {top.ci_high_points:+.1f}); this {verdict} the noise band of {band:.1f} points at n = {n}. "
        f"Confusion moved from {conf_b:.0%} to {conf_a:.0%}."
        if n
        else "No residents are paired between the two runs."
    )
    return Compare(
        previous_run_id=previous_run_id,
        n_paired=n,
        transitions=trans,
        toward_support=sum(m.direction == "toward_support" for m in moves),
        toward_oppose=sum(m.direction == "toward_oppose" for m in moves),
        unchanged=sum(m.direction == "unchanged" for m in moves),
        changes=changes,
        confusion_before=conf_b,
        confusion_after=conf_a,
        flip_noise_band_points=band,
        flip_rate_floor=FLIP_RATE_FLOOR,
        statement=statement,
        moves=moves,
    )
