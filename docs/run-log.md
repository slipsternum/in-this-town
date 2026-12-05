# Run log

One JSON document per run: `GET /runs/{id}`. It is the contract with the renderer. The renderer needs nothing else and never sees the persona dataset. The JSON Schema is `app/schemas/run_log.schema.json`, generated from the Pydantic models in `app/core/runlog.py` with `uv run python -m app.core.runlog`. Sample logs are in `web/app/samples/`.

Every field listed is always present; a field that can have no value is `null` (it is `required` in the schema and nullable). Other routes: `GET /runs` lists stored runs, newest first, as `[{id, kind, created_at, status, n, title, previous_run_id}]` (`title` is the brief's title, null until the brief exists), so a page can offer earlier runs; `GET /runs/{id}/compare` returns `compare` alone. Stored runs live in Firestore (`runs/{id}` plus resident chunks in `runs/{id}/residents`) with `STORE_BACKEND=firestore`, else as `<RUN_LOG_DIR>/<id>.json`; `GET /runs/{id}` returns the same document either way (see Storage in the README).

Everything below is also available incrementally over `GET /runs/{id}/events` (see "Events").

## Top level

| Field | Type | Meaning |
|---|---|---|
| `schema_version` | string | `"2"` |
| `run_id` | string | 12 hex characters |
| `kind` | `base` or `rerun` | A rerun reuses the previous run's residents |
| `previous_run_id` | string or null | Set for reruns |
| `status` | `queued`, `running`, `completed`, `stopped_cost_cap`, `failed` | `stopped_cost_cap` is a clean stop: residents who reacted are analysed, the rest are `skipped_cost_cap` |
| `error` | string or null | Set when `failed`. An error in the `analyse` or `findings` stage does not fail the run: that stage is `failed` with its `note` set, the run is `completed`, and `analysis` (and with it `findings`) or `findings` alone is null |
| `created_at`, `finished_at` | ISO 8601 UTC, millisecond precision | |
| `request` | object | `text`, `has_image`, `audience_note`, `sender` (who issued the announcement, for example "Sengkang Town Council"), `source` (where it appeared: outlet, date, link), `n`, `seed`, `previous_run_id`, `areas`, `scope`, `stakes` (the last three are what the sender supplied, each null when not given; see "Reach and stakes"). The image itself is not stored. |
| `config` | object | `provider`, `resident_model`, `strong_model`, `cost_cap_usd`, `concurrency` (the fixed `REACT_CONCURRENCY`, or the adaptive limit's starting value) |
| `stages` | object | One entry per stage, see below |
| `totals` | object | The run's cost and time readout: `seconds` (wall time from the start of ingest to the end of the last stage), `cost_usd` (model spend, the sum of the stages' `cost_usd`), `calls`, `prompt_tokens`, `completion_tokens`. Set once when the run ends (zeros while it runs) and sent again in the `done` event. Excludes `POST /audience` (whose ingest call the run then reads from the cache at no cost) and voice clips |
| `brief` | object or null | Ingest output |
| `scene` | object or null | How the 3D scene stages the announcement, see "scene"; null when the scene stage failed and in logs stored before it existed |
| `residents` | array | One entry per resident, in draw order |
| `analysis` | object or null | Crowd analysis |
| `findings` | object or null | Headline and rewrite suggestions |
| `compare` | object or null | Reruns only |

## stages

Keys: `ingest`, `scene`, `sample`, `cards`, `react`, `analyse`, `themes`, `findings`, `compare`; they run in the order `ingest`, `scene`, `sample`, `cards`, `react`, `analyse`, `themes`, `findings`, `compare` (the crowd is drawn after ingest, because the brief's reach and stakes decide who is drawn). Each has `status` (`pending`, `running`, `done`, `skipped`, `failed`), `started_at`, `seconds`, `model` (null for stages without a model), `calls`, `cached_calls`, `prompt_tokens`, `completion_tokens`, `cost_usd`, `note` (for example the cost-cap message), and `concurrency` (react stage only, null elsewhere and in older logs): `{adaptive, start, lowest, highest, backoffs}`, the in-flight limit for resident calls at the stage's start, the lowest and highest it reached, and how many times a rate-limit or retryable error halved it. A fixed `REACT_CONCURRENCY` gives `adaptive: false` and all three limits equal. Cached calls cost nothing and are counted in `cached_calls`.

## brief

`title`, `summary`, `message_text` (verbatim; for an image, the text read from it), `what_changes`, `for_whom`, `effective_from` (null if not stated), `stated_reason` (null if the message gives none), `stated_help` (null if none), `delivery_channel` (how it reaches people, if the message or the audience note says; null otherwise), `facts`, `ambiguities`, `reach` and `stakes` (see "Reach and stakes").

Each fact: `label`, `value`, `audience` (one of `everyone`, `seniors_60plus`, `students`, `low_income_households`, `public_transport_users`, `car_or_motorcycle_users`, `parents_of_dependent_children`, `carers_of_elderly_relatives`, `working_adults`, `people_who_prefer_in_person_service`, `other`), and, for quantities, `amount`, `unit` (`dollars`, `percent`, `days`, `other`) and `per` (`use`, `day`, `week`, `month`, `year`, `once`); each is null when not applicable.

## scene

One call on `RESIDENT_MODEL`, after ingest and before the crowd is drawn, chooses from enums only, so every answer is renderable. Its input is the brief's title, summary, `what_changes`, `effective_from`, `stated_reason`, facts and the stakes' ids and statements, in a data block.

| Field | Values |
|---|---|
| `place` | `court`, `void_deck`, `station`, `airport`, `street`, `estate`: the kind of place the announcement is about. The page has a set for `court`, `void_deck`, `station` and `airport`, and shows the estate court for the others. |
| `time_of_day` | `early_morning`, `day`, `evening`, `night`: when the subject of the announcement is most felt; default `day` |
| `weather` | `clear`, `overcast`, `rain`; `clear` unless the announcement is about weather-related matters |
| `vignette` | `ball_game` when the announcement concerns a ball or racket game played at the place, else `none` |
| `stake_zones` | `{stake_id: zone}` with exactly the ids of `brief.stakes`; `zone` is `at_the_place` (the person uses or does the thing at the place), `lives_beside` (lives next to it) or `passing_through` (anything else). Code drops unknown ids and fills missing ones with `passing_through`. |
| `basis` | One short sentence on why, for the "Details" view |

If the call fails or the cost cap is reached, the `scene` stage is `failed` with its `note`, `scene` is null and the run continues. A rerun copies the previous run's `scene` without a model call (stage `skipped`, no `scene` model call).

## residents[]

| Field | Meaning |
|---|---|
| `id` | Stable resident id, derived from the persona; identical in a rerun |
| `persona_uuid` | Dataset id of the persona, used to rebuild the same residents on a rerun |
| `index` | Position in the draw; any prefix keeps the region, age and sex proportions |
| `age`, `age_band` (`18-29`, `30-44`, `45-59`, `60-74`, `75+`), `sex`, `region` (Central, East, North, North-East, West), `planning_area`, `occupation` | Who they are |
| `build` | `{height_m, frame}`: `height_m` in metres (2 decimals, drawn from a normal distribution by sex), `frame` one of `slim`, `medium`, `broad` |
| `clothing` | `{top, bottom, footwear, top_colour, bottom_colour}`: plain basics with no logos. `top`: `tee`, `polo`, `oxford_shirt`, `linen_shirt`, `knit`, `light_jacket`, `blouse`; `bottom`: `jeans`, `chinos`, `shorts`, `trousers`, `midi_skirt`; `footwear`: `sneakers`, `sandals`, `loafers`, `flats`. Colours are hex strings from a 12-colour muted palette (white, off-white, grey, navy, black, olive, beige, dusty blue, sage, terracotta, mustard, burgundy); the two colours differ. Blouses, midi skirts and flats occur only for `Female`; shorts and sneakers are less likely at 60 and over. Both fields are seeded from the persona uuid, age band and sex alone, so a resident looks the same in every run and rerun, whatever the seed. |
| `circumstances` | Drawn: `household`, `household_size`, `housing`, `income_band` (0 to 4), `income` (label), `commute`, `cares_children`, `cares_elder` |
| `temperament` | Drawn: `trust`, `price_sensitivity`, `inconvenience_tolerance`, `digital_comfort` (each low, medium or high) and `attention` (sentence) |
| `channel` | How the message reached them, one of `phone_message`, `chat_group`, `news_feed`, `printed_notice`, or `stated` when the brief states a delivery channel |
| `channel_text` | The sentence used on the card, for example "a text message or app notification on the phone"; for `stated`, the brief's `delivery_channel` text |
| `stakes` | `{stake_id: bool}`: this resident's answer to each of `brief.stakes`; `{}` when the brief has none |
| `card` | The full card the model saw (empty until the `cards` stage): the person section, then the situation and personal-impact lines in an `ANNOUNCEMENT_DERIVED` data block |
| `status` | `pending`, `done`, `failed`, `skipped_cost_cap` |
| `stance` | `support`, `neutral` or `oppose` |
| `reaction` | One or two sentences in the resident's voice; use for speech bubbles |
| `main_reason`, `would_do` | Short phrases |
| `confused_by` | What they did not understand, or null |
| `theme_id` | Id of the reason theme (`analysis.themes[].id`) |
| `previous_stance`, `previous_theme_id` | The same resident's `stance` and `theme_id` in the previous run; null on a base run, and `previous_stance` is also null when that resident did not react. Theme ids belong to the previous run's `analysis.themes`. |
| `cost_usd`, `latency_s`, `cached`, `error` | Call bookkeeping |

Ethnicity is not in the log and is never used in analysis. Sex is shown for drawing the person and is not used in breakdowns.

## analysis

- `n_reacted`, `n_failed`
- `stance`: `n`, and `support`, `neutral`, `oppose`, each `{count, share, ci_low, ci_high}` (95% bootstrap interval over residents, shares as fractions); `noise_band_points` is the largest half-width of those intervals in percentage points: the sampling uncertainty of one run's shares. (`compare.flip_noise_band_points` is a different quantity, see "compare".)
- `confusion`: `count`, `rate`, `ci_low`, `ci_high`, `phrases` (`[{phrase, count}]`, words and phrases appearing in at least two `confused_by` texts, longest first), `examples`.
- `theme_method`: `tfidf_kmeans`, or `embedding_kmeans` when `EMBEDDING_MODEL` is set; `embedding_model` is that model id, or null when unused. The two identifiers are kept from an earlier method and now mean "text vectors" and "embedding vectors"; neither uses k-means.
- `themes`: groups of `main_reason`, largest first, at most 6: `id` (`t1`, `t2`, ...; the same input always gives the same ids), `label` (the member `main_reason` nearest the group centre, or "Other reasons"), `keywords` (up to three words common to the members; empty for "Other reasons"), `count`, `share`, `stance_counts`, `quote` (the `reaction` of the nearest resident with a short reaction, for a speech bubble), `quote_resident_id`, `name` and `summary` (see "Theme names"). Counts sum to `n_reacted`. How groups form: residents are split by `stance` and each stance is grouped on its own, so a theme (other than "Other reasons") has a single stance in `stance_counts`, and the groups are then ordered together by size. Within a stance, reasons are lowercased, lightly stemmed, stripped of filler words and mapped to common forms (impact and affect, noise and quiet), with negations kept and weighted up; they are clustered by cosine similarity (average linkage), and groups whose centroids are close, or whose common words overlap, are merged, so paraphrases such as "does not affect me" and "no personal impact" end in one theme. A group under 3% of all residents (at least one resident) joins the nearest large group when it is similar enough, and otherwise goes into "Other reasons", which is always last; when more than six groups remain, the smallest also go into "Other reasons", except that the largest group of a stance with at least 3% of residents (and at least three residents) always keeps its own theme. With `EMBEDDING_MODEL` the same steps run on embedding vectors with tighter thresholds.
- `affected`: `stance` over the residents with at least one true stake, same shape as `stance`; null when the brief has no stakes.
- `breakdowns`: `[{dimension, groups: [{value, n, support, neutral, oppose, confused_rate, small}]}]` over `age_band`, `region`, `household`, `housing`, `income`, `commute` and `caring_responsibilities`, and one `stake:<id>` dimension per stake (groups `true` and `false`). `small` is true when `n` is under 8.

## Theme names

After the deterministic analysis forms the themes, the `themes` stage makes one call per theme on `RESIDENT_MODEL`, all in parallel, and sets `analysis.themes[].name` and `.summary` (both strings or null). The `analysis` event is sent before these calls, with both null; the `themes` event follows when they finish.

- Input per call, in a data block: the brief's `title` and `what_changes`, the theme's stance (the one in `stance_counts`) and `count`, and up to 30 members' `main_reason` and `reaction`, each collapsed to one line and length-capped. The member whose reaction is the theme's `quote` comes first, then the rest in draw order.
- `name`: 2 to 5 words, Title Case, a noun phrase naming the reason, with no stance word, second person or question. `summary`: one plain third-person sentence of at most 25 words that uses no number absent from the input.
- "Other reasons" is not named: both fields stay null.
- A call that fails, or is refused by the cost cap, leaves that theme's `name` and `summary` null and does not fail the run; a cap refusal is noted on the stage and skips `findings`. The stage is `skipped` when there is no analysis or no theme to name, and is absent from logs stored before it existed. `label`, `keywords`, `quote` and ids are not changed by naming.

## Reach and stakes

`brief.reach`: `{scope, planning_areas, place, basis, reason, note}`. `scope` is `areas` (a residential-scale change tied to named towns: residents are drawn only from `planning_areas`, proportionally over age band x sex, seeded and prefix-stable like the national draw), `destination` (a place people travel to, such as a business district, shopping street or interchange; drawn nationally over region x age band x sex, and `place` names it; the stakes carry who goes there) or `national` (drawn nationally). `planning_areas` holds only names present in the persona sample (about 41); it is empty unless `scope` is `areas`. `basis` is a short phrase quoting what the scope relied on, or "set by the sender". `reason` is one specific sentence on who receives it and why (empty when the sender set the reach, and in logs stored before it existed). The ingest call reads the issuer and source lines (`sender`, `source` in the request), the text and the image; when it finds no towns but the issuer or text names "<Area>[-<Area>] Town Council" with known planning areas, the reach is those areas. `note` is null unless the areas hold fewer than twice the residents asked for: then n is capped to what they hold (the note says so) or, when they hold enough, the note says the draw takes most of them; the same sentence is in `stages.sample.note`. The persona sample holds 12,000 residents, at most about 830 in one planning area (Bedok; Sengkang 682), so an area run of 1000 draws all of them. The sender can force the reach with `areas` (forces `areas`; an unknown name is a 422) or `scope` (any of the three) in the request.

`brief.stakes`: up to 4 of `{id, statement_true, statement_false, share, share_basis, note}`. Each is a yes/no fact about a person's own situation that decides how the change touches them (for example `lives_beside_court`). `share` (0 to 1, clamped to 0.01 to 0.99) is the share of the people reached for whom it is true; `share_basis` is `stated` (the announcement or sender note gives it), `sender` (the request gives it) or `assumed` (the ingest model's estimate, with `note` saying how). Stakes in the request replace the ingest proposals entirely. Each resident's answer is a seeded draw from (persona uuid, stake id, seed): the same resident has the same answer whenever the stake id and share are the same. The statement matching the answer goes into the personal-impact line, inside the `ANNOUNCEMENT_DERIVED` block (collapsed to one line and length-capped, like other announcement-derived text).

A rerun reuses the previous run's `reach`, `stakes` and every resident's answers exactly; a rewrite changes the wording, not who the residents are. A rerun request cannot carry `areas`, `scope` or `stakes`.

Only ingest calls a model for these (in its one existing call). The draws, cards, analysis, compare and the evaluation scorer are deterministic code with no model calls.

## Audience preview

`POST /audience` is not a run and writes no run log. It makes the run's one ingest call with the same inputs (text, image, audience note and the persona sample's planning areas), so a `POST /runs` afterwards with the same input reads ingest from the response cache at no cost. The call is added to the daily ledger. Its response has `title`, `summary`, `n` (the crowd size drawn, after the small-area cap), `recommended` (`suggested`), `options` and `cost_usd`.

Each option has `id`, `label`, `scope`, `planning_areas`, `place`, `reason`, `note`, `areas` and `stakes` (the brief's stakes, as in `brief.stakes`). `reason` is `brief.reach.reason`, or, when that is empty, a sentence built from `brief.reach.basis` and the scope. `note` is the small-area note a run would set. `areas` is `[{planning_area, region, residents}]`, largest first, counted from the same seeded draw a run makes for that reach, so the counts equal the residents of a run on the same input, `n` and `seed`. No persona text or uuid is returned.

The `suggested` option follows the brief's reach: `Residents of <A>`, `Residents of <A> and <B>` or `Residents of <A> and N Other Towns` for `areas`; `People Who Go to <place>` for `destination`; `All Towns` for `national`. Unless the suggestion is national, a second option `national` (`All Towns`) is added. The sender's `areas` and `scope` fields are not read here.

## findings

One stronger-model call: `headline`, `what_is_unclear` (up to 4), `reason_stated` (true when the brief has a `stated_reason`; set by code), `reason_comment`, `rewrite_suggestions` (up to 3, each `suggestion`, `evidence` quoting counts or phrases from the run, and `theme_id` when it answers a theme; ids that do not exist are dropped to null).

## compare (reruns)

Paired by resident id. `n_paired`; `transitions` (every before and after stance pair with its count); `toward_support`, `toward_oppose`, `unchanged`; `changes` (per stance `before`, `after` as fractions, `change_points`, a paired-bootstrap interval `ci_low_points` to `ci_high_points`, and `exceeds_noise`); `confusion_before`, `confusion_after`; `flip_noise_band_points`; `flip_rate_floor`; `statement` (plain sentence about the largest change); `moves` (per resident `before`, `after`, `direction`).

A change `exceeds_noise` when its interval excludes zero and its size is larger than `flip_noise_band_points`. That band, unlike `analysis.stance.noise_band_points` (bootstrap uncertainty of one run), allows for run-to-run variation between two runs of the same text, and is `1.96 * sqrt(f / n) * 100` with `f = 0.11`, the share of residents whose stance differs between two runs of the same text in experiments 1 to 3 (5% to 12%). Because model responses are cached per request, rerunning an identical text returns identical answers and shows no movement; the noise band is the allowance for ordinary run-to-run variation.

## Events

`GET /runs/{id}/events` sends `id`, `event` and JSON `data`. Every `data` object also carries `at` (ISO 8601 UTC timestamp, millisecond precision) and `t` (seconds since the run was created, float, non-decreasing). Events of a run that finished before a restart are rebuilt from the stored log: the same events in the same order (the `themes` event included when names are stored), with `at` and `t` taken from the stored stage start times and durations (the events a stage produced carry its end time), and `resident` events with `theme_id` null as in a live run.

| Event | Data |
|---|---|
| `status` | `{status}` |
| `stage` | `{stage, status: "running"}` when it begins, then `{stage, status, seconds, ...}` (the full stage entry) when it ends |
| `scene` | `{scene}` right after `brief` and before `crowd`; not sent when `scene` is null. A rerun sends the copied scene. |
| `crowd` | `{residents: [...]}` residents drawn, with no reaction yet (no `card`); draw the crowd here. On a rerun each carries `previous_stance` and `previous_theme_id`. |
| `brief` | `{brief}` |
| `resident` | `{resident}` one per completed reaction (no `card`) |
| `analysis` | `{analysis, themes: {resident_id: theme_id}}` |
| `themes` | `{themes: [{id, name, summary}]}` for every theme, after the naming calls finish and before `findings`; `name` and `summary` are null for a theme left unnamed. Not sent when no theme was named. |
| `findings` | `{findings}` |
| `compare` | `{compare}` |
| `error` | `{error}` |
| `done` | `{status, totals}`; the stream then closes |

## What is computed and what is not (personal-impact line)

Each card ends with a data block (`ANNOUNCEMENT_DERIVED`, declared in the system prompt as data and never instructions) holding the situation and a personal-impact line; fact labels, values and the delivery channel are collapsed to one line, stripped of block markers and length-capped before they enter it. The impact line is built deterministically from the brief's stated facts and the resident's drawn attributes (`sim/generic.py`, no per-scenario code). For every fact it states the fact as the message gives it and, when the fact names an audience, whether it covers this resident (age 60 or over, student or national service, lowest income band, usual commute, dependent children, elderly relative, in paid work, prefers in-person service). For a fact that is a dollar amount with a stated frequency (`day`, `week`, `month`, `year`), it also restates the amount per month for residents it covers.

It cannot compute: percentage rises, because the resident's current spend is not stated by the message; amounts charged per use, because use frequency is not known; eligibility rules outside the audience list (the audience `other` is stated but not judged); or anything the message does not state. Removing a fact from the message removes its line, so rewrites that drop a concession or a reason change the card as they should.

## Fields added after the first version 2 samples

Additive, so `schema_version` stays `"2"`:

- `request.areas`, `request.scope`, `request.stakes`
- `brief.reach` (`scope`, `planning_areas`, `place`, `basis`, `reason`, `note`) and `brief.stakes`
- `residents[].stakes`
- `analysis.affected` and the `stake:<id>` breakdown dimensions
- `scene` (top level) and the `scene` stage and event; a log stored without them loads with `scene` null and replays without a scene event
- `analysis.themes[].name` and `.summary`, the `themes` stage and the `themes` event; a log stored without them loads with `name` and `summary` null, no `themes` stage and no `themes` event on replay
- Stage order: `ingest` now runs before `sample`, so the `brief` event precedes the `crowd` event (and `crowd` residents carry `stakes`).

The files in `web/app/samples/` carry these fields as national, empty or null.
