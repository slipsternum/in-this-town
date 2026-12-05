# In This Town: Design Decisions

The information architecture below is shared by every visual style. Style variants change surfaces, colour and depth only; structure, copy and numbers stay identical.

## Frame (desktop, 1440x900)

- Top bar, 56 px: product name "In This Town" (left); navigation "Earlier Runs", "Evidence", "Method" (right, icon + label).
- Scene: the 3D estate fills the left area (or the whole viewport in the glass style). Stance legend sits over the scene, top left, only once residents exist.
- Panel: right column, 480 px, scrolls on its own. Each screen has one focal point.

## First Screen (decided)

| Order | Element | Content |
|---|---|---|
| 1 | Heading (focal point) | "Test an announcement before you send it" (user's wording, verbatim) |
| 2 | Announcement box | Textarea, about 10 lines, with the example notice. Toolbar under it: "Add Image", "Clear" (ghost buttons). No badge, no helper paragraph. |
| 3 | Audience control | One summary row labelled "Audience": "150 residents of Sengkang" and "2 stakes". Chevron opens the Audience sheet (reach, towns, stakes, crowd size). |
| 4 | Primary action | "Ask the Town" (user's wording, verbatim), full width, docked at the panel bottom. |
| 5 | The one helper line | "Synthetic residents. A preview of how the notice may be read, not a poll." under the button. |

Retired from this screen: the intro paragraph, "This is a real public notice…", "Editable example" pill, the cost and time line, "Replay a Recorded Run" link (moves to Earlier Runs).

## Result (decided)

Two tabs at the top of the panel: **Summary** and **Details**. Two, not five: Summary fits in one 900 px screen without scrolling, so splitting it would only hide the three blocks that explain the verdict (Hick's law; recognition over recall).

Summary, top to bottom:

1. **Verdict** (focal point). One plain sentence, no fractions: "Most residents are neutral; support comes from those living beside the courts." Under it a stance meter (stacked bar) and three small labelled figures: Support 24%, Neutral 71%, Oppose 5%. Counts and intervals live in Details.
2. **Affected Groups**. One row per stake: short label, residents (n), small stacked meter, leading stance as dot + share.
   - Lives Beside a Court: 37 residents, Support 92%
   - Plays Pickleball: 11 residents, Oppose 73%
3. **Reasons**. Top three by count as compact rows: label, residents, stance dot. Quote on expand (and in the scene on hover). "Show 2 More".
   - No personal impact on daily routine: 85, Neutral
   - Quieter environment for rest: 36, Support
   - Clear guidelines reduce friction: 11, Neutral
4. **Suggested Edits**. Three short verb-first lines, then the action "Rewrite and Rerun".
   - Name the Town Council and list the nine approved courts.
   - Explain why play ends at 7.30pm.
   - State the year and any enforcement.

Details tab: Unclear Points, Stance Statistics (counts, 95% intervals, noise band ±7.3 points), Brief, Run Facts (150 residents, 153 model calls, 5.7 s, USD 0.0005), Method link.

## Rerun (decided; mock only if time)

Focal point **Shift After Rewrite**: one sentence; before and after stance meters; a status component "Beyond Noise" or "Within Noise" (badge with icon, not text). "Residents Who Moved" as a compact table (From, To, Residents). Then the Summary blocks of the new run.

## Copy Rules (from interface-copy-and-heuristics, applied literally)

- Headings and labels are Title Case noun phrases: Verdict, Affected Groups, Reasons, Suggested Edits, Unclear Points, Shift After Rewrite, Audience.
- Buttons are verb + object: Ask the Town, Rewrite and Rerun, Add Image, Edit Audience.
- No second person, no questions, no separator dots; numbers carry units (residents, %, s, USD).
- Helper text: at most one line per screen, stating a source, rule or unit.

## Tokens (house style)

- One typeface: Inter (system sans fallback). Sizes: 22 / 16 / 14 / 13 / 12 px.
- Neutral greys, primary near-black #18181b, border #e4e4e7, radius 10 px, shadow only on floating surfaces.
- Stance colours (from the scene): Support #3d7cc9, Neutral #d9b443, Oppose #d2583a. They mean stance only.
- Icons: lucide, inline SVG, 16 px, stroke 2.
