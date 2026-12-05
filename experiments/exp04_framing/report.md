# Experiment 4: prompt framing

Question: does the reaction prompt work better when it does not break the fourth wall, and when the card addresses the resident as "you"?

Setup: the pickleball restriction announcement on the same 150 Sengkang residents (44 with a stake: 37 living beside a court, 11 players), `gemini-3.5-flash-lite`, temperature 1.0, same output schema, announcement-derived text in the same hash-tagged data block in every variant.

- A: the current prompt (role-play framing, third-person card).
- A2: A again with the cache bypassed, as the noise floor.
- B: no fourth wall ("You live in Singapore. A message has reached you..."), third-person card.
- C: B with the card rewritten in the second person.
- D: B with one sentence licensing blunt reactions in either direction.

Shares are support / neutral / oppose in per cent.

| | A | A2 | B | C | D |
|---|---|---|---|---|---|
| Overall | 26 / 73 / 1 | 27 / 72 / 1 | 27 / 72 / 1 | 27 / 71 / 2 | 23 / 76 / 1 |
| Residents with a stake | 84 / 14 / 2 | 84 / 11 / 5 | 84 / 11 / 5 | 84 / 9 / 7 | 80 / 18 / 2 |
| Beside a court | 97 / 0 / 3 | 97 / 0 / 3 | 97 / 0 / 3 | 97 / 0 / 3 | 95 / 3 / 3 |
| Players | 36 / 55 / 9 | 36 / 45 / 18 | 36 / 45 / 18 | 36 / 36 / 27 | 18 / 73 / 9 |
| Players who oppose (of 11) | 1 | 2 | 2 | 3 | 1 |
| Residents whose stance differs from A | | 1.3% | 2.7% | 3.4% | 2.7% |
| Reactions with Singlish particles | 14% | 16% | 41% | 28% | 25% |
| Mean reaction length (characters) | 157 | 158 | 126 | 132 | 117 |
| Distance of stake-holders from coded real comments (59 / 24 / 18), total variation | 0.26 | 0.26 | 0.26 | 0.26 | 0.21 |

Conclusion:

- No variant moves stance beyond the noise floor. Two identical runs differ on 1.3% of residents; the variants differ from A on 2.7% to 3.4% (4 or 5 residents), and no paired test is significant.
- Framing changes voice, not stance: reactions get shorter and, under B, Singlish particles nearly triple.
- C moves in the intended direction (3 of 11 players oppose) but differs from the noise run by one resident.
- D makes more residents neutral, the opposite of its intent.
- Stance follows the card's content (stakes and impact lines), so the stake statements are the lever, not the framing. That is not tested here.
- Not shown: any effect on 11 players is too small to detect; one announcement, one model, one seed; the real comparison is 17 self-selected comments.

Decision: the current prompt stays. Cost: US$0.37.

Files: `run.py` (variants), `analyse.py` (metrics), `results/summary.json`, `results/examples.md` (six residents under all four prompts).
