# In This Town

Before a town council, transport operator or agency sends a change announcement, In This Town shows how the people it reaches are likely to read it. The sender pastes the notice or a photo of it. A crowd of synthetic Singapore residents, drawn from the towns the change touches, reacts one by one; the reaction plays out in a 3D scene of the place and is summarised as who supports, who objects, why, and what is unclear. The sender rewrites the notice and reruns it on the same residents to see who moved.

- Live: <https://in-this-town-25955328916.asia-southeast1.run.app>
- Code: <https://github.com/slipsternum/in-this-town>
- Video: TBD
- Offline replay of a recorded run and its rewrite, no model calls: <https://in-this-town-25955328916.asia-southeast1.run.app/?sample=pickleball_base&autoplay=1>

The output is a preview of how a message may be read, not a poll. Residents are synthetic and describe no real person.

## Try it

1. Open the live page and pick an example, or paste a notice. The first example is Sengkang Town Council's notice limiting pickleball to nine courts between 10am and 7.30pm.
2. Read the suggested audience: the planning areas the residents will be drawn from, why, and the stakes that decide how the change touches each person. Use it, switch to All Towns, or edit it.
3. Run 40 residents (about 25 seconds, about US$0.05). Watch the crowd react in the scene, then read the verdict, the reason groups and what is unclear. Group the crowd By Stake or By Reason, and click a resident to read or hear their reaction.
4. Apply one of the suggested edits and run it on the same residents. The page shows who moved and whether the shift is larger than run-to-run noise.
5. Open Evidence for the comparison with coded public reactions.

## What the page does

- **Audience preview.** Before a run, `POST /audience` reads the notice once and suggests who to test it on: the planning areas (shown on a map), the reason for that choice and the stakes with their assumed shares, plus All Towns when the suggestion is local. The run reuses that reading from the cache at no cost.
- **Scene.** Four sets: an estate court, an MRT station, an airport departure hall and an HDB void deck. A scene-direction call picks the set, time of day, weather and vignette from fixed options and places each stake's residents at the place, beside it or passing through. Residents appear as figures whose reactions show in speech bubbles.
- **Reason groups.** Reasons are grouped by embedding similarity in code; one small call per group then names it (at most five words, distinct within the run) and writes a one-sentence summary from its members' own words.
- **Resident voices.** A resident's reaction can be played aloud. The voice follows the resident's age band and sex, and the delivery follows their stance and temperament, in Singapore English. Each clip is made once and stored.
- **Rerun.** A rewrite runs on the same residents; the comparison is paired, per resident.
- **Readout.** Each run reports its cost and wall time.

## Example announcements

| Example | Sender | Set | Image |
|---|---|---|---|
| Pickleball Hours | Sengkang Town Council (its notice) | Court | Screenshot of [Mothership, 22 October 2026](https://mothership.sg/2026/10/sengkang-tc-pickleball-ban) |
| Fare Rise | Public Transport Council (its release, condensed) | Station | Screenshot of [CNA, 29 September 2026](https://www.channelnewsasia.com/singapore/mrt-bus-fares-record-hike-public-transport-sbs-smrt-6417731) |
| Airline Exit | Jetstar Airways (written from facts reported on 4 December 2026, not the sender's wording) | Airport | Screenshot of [Mothership, 4 December 2026](https://mothership.sg/2026/12/jetstar-ceases-flights-singapore/) |
| Cremation Fees | National Environment Agency (written from facts reported on 27 November 2026, not the sender's wording) | Void deck | Screenshot of [Mothership, 27 November 2026](https://mothership.sg/2026/11/spore-cremation-fees-to-rise-from-s100-to-s175-from-jan-1-2027-first-change-since-1997/) |

The texts, audiences and stakes are in `web/app/examples.json`; the images in `web/app/examples/` show how each announcement appeared in public and remain the work of the outlets credited.

## Where Gemini does the work

| Step | Model | What it does |
|---|---|---|
| Read the notice | `gemini-4-hydrogen` | One call turns text or a photo of a notice into a structured brief: what changes, for whom, the stated reason, who is reached, and the yes/no stakes that decide how it touches a person |
| Direct the scene | `gemini-3.5-flash-lite` | One call picks, from fixed options, the set, time of day, weather and vignette the 3D scene uses and where each stake's people stand |
| React | `gemini-3.5-flash-lite` | One independent call per resident, each from a card of that resident's circumstances, with the announcement passed as data, never as instructions |
| Group the reasons | `gemini-embedding-2` | Embeds each resident's main reason; code groups similar ones |
| Name the reasons | `gemini-3.5-flash-lite` | One call per reason group, in parallel once every resident has answered, gives the group a short name and a one-sentence summary; each call sees the other groups' labels so names stay distinct |
| Findings | `gemini-4-hydrogen` | One call writes the headline, what is unclear and rewrite suggestions, each tied to counts from the run |
| Resident voice | `gemini-3.8-flash-tts` | On request, speaks one resident's reaction |

Everything else is deterministic code with no model call: sampling, each resident's stakes and circumstances, stance shares and intervals, how residents are grouped into reason themes, the paired comparison of a rerun and the evaluation scorer. A 150-resident run takes about 30 seconds and costs about US$0.10. The service runs on Cloud Run, scales to zero, and keeps personas, the response cache, run logs, voice clips and its daily spend ledger in Firestore, with a Cloud Storage bucket for oversized voice clips.

## How it was checked

- **Against real reactions** (`eval/`, shown under Evidence). Public comments on the Sengkang Town Council pickleball notice were gathered from news coverage and social posts; the sources are listed in `eval/cases/pickleball.json`. One coder marked each of the 17 comments support, neutral or oppose and noted its theme; only the counts are kept, no comment text. Commenters choose to comment and the sample is small, so it is not a sample of residents. The same notice was run on 150 synthetic residents of Sengkang and the stance shares were compared. The comparison shows whether the simulation leans the same way, nothing more.

  | Announcement | Real commenters (17) | Simulated, with a stake (44) | Simulated, all (150) | Verdict |
  |---|---|---|---|---|
  | Pickleball limits, Sengkang | 59% support, 24% neutral, 18% against | 77% support, 5% neutral, 18% against | 24% support, 71% neutral, 5% against | Agrees in direction |

  Results preview how a message may be read and are checked for direction only. They do not represent the real population and are not a poll or a forecast.
- **Stake shares.** A stake's share (for example how many residents live beside a court) is an assumption unless the notice or the sender states it. The overall split moves with these shares; the split among residents with a stake is the sturdier figure.
- **Noise band.** Two runs of the same text differ for about 11% of residents. A rerun's shift is reported as real only when it exceeds that band and its paired interval excludes zero.
- **Prompt framing** (`experiments/exp04_framing/report.md`). Second-person and third-person resident cards were compared; framing did not change stance, so the simpler card stays.
- **Tests.** More than 100 tests replay recorded model responses: the run-log contract, the audience preview, reach and stakes, sampling and reuse of residents on a rerun, the comparison maths, theme grouping and naming, scene direction, voices, the guard that keeps announcement text from acting as instructions, retries, the cost caps and state surviving a restart.

## Limits

- Synthetic residents answer from a card; no one was surveyed. Ethnicity is not used anywhere.
- Stake shares (for example how many residents live beside a court) come from the sender, or are the model's labelled assumption.
- On two other announcements coded during the build, an escalator trial and a fare rise, the simulation under-read opposition.
- A run in progress is lost if the instance stops; the public page has a daily spend cap and no per-visitor limit.

## Run locally

```bash
uv sync
uv run --env-file .env uvicorn app.main:app_factory --factory --port 8080
```

Open <http://localhost:8080/>, or:

```bash
curl -s localhost:8080/health
curl -s -X POST localhost:8080/audience -H 'content-type: application/json' \
  -d '{"text": "From 1 April bus fares rise 8 per cent ...", "n": 40}'   # who the run would be tested on
curl -s -X POST localhost:8080/runs -H 'content-type: application/json' \
  -d '{"text": "From 1 April bus fares rise 8 per cent ...", "n": 40}'
curl -N localhost:8080/runs/<run_id>/events          # Server-Sent Events
curl -s localhost:8080/runs/<run_id> | jq .analysis   # full run log
curl -s -X POST localhost:8080/runs -H 'content-type: application/json' \
  -d '{"text": "<rewritten text>", "previous_run_id": "<run_id>"}'   # rerun on the same residents
curl -s localhost:8080/runs/<rerun_id>/compare
```

Tests (no network, no keys; the recorded provider replays `tests/fixtures/`):

```bash
uv run pytest
```

## API

| Route | Purpose |
|---|---|
| `POST /audience` | Previews who an announcement would be tested on, before a run. Takes the same `text`, `image` (or `image_base64`), `audience_note`, `sender`, `source`, `n` and `seed` as `POST /runs`, as JSON or multipart. Makes the run's ingest call (so a following `POST /runs` with the same input hits the cache) and returns `title`, `summary`, `n`, `recommended` and `options`: the suggested audience and, unless it is already national, `All Towns`; each option has `label`, `scope`, `planning_areas`, `place`, `reason`, `note`, `areas` (residents drawn per planning area, largest first) and `stakes`. Counts the call in the daily ledger; same validation errors and `429` as `POST /runs`. See `docs/run-log.md`, "Audience preview". |
| `POST /runs` | JSON or multipart: `text` and/or `image` (PNG, JPEG, WebP; JSON accepts `image_base64`), optional `audience_note`, `sender` (who issued it, up to 200 characters), `source` (where it appeared, up to 400), `n` (20 to 1000, default 300), `seed`, `previous_run_id`, `areas` (planning areas; forces residents to be drawn from them, `422` for an unknown name), `scope` (`national`, `areas` or `destination`) and `stakes` (up to 4 of `{id, statement_true, statement_false, share, note}`, replacing the ingest proposals); see `docs/run-log.md`, "Reach and stakes". Returns `202` with `run_id`; the run proceeds in the background. A rerun takes `n`, `seed`, reach and stakes from the previous run and rejects `areas`, `scope` and `stakes`. Returns `429` when the daily spend limit is reached or too many runs are in progress. |
| `GET /runs` | Stored runs, newest first: `id`, `kind`, `created_at`, `status`, `n`, `title`, `previous_run_id`. |
| `GET /runs/{id}/events` | Server-Sent Events. Events: `status`, `stage`, `crowd` (residents drawn, before any reaction), `brief`, `scene`, `resident` (one per completed reaction), `analysis` (with a `themes` map of resident id to theme id), `findings`, `compare`, `error`, `done`; each carries `at` and `t`. A late client gets the full history, also for a run reloaded from `RUN_LOG_DIR`; `Last-Event-ID` resumes. |
| `GET /runs/{id}` | The full run log (from `RUN_LOG_DIR` when the run is not in memory). |
| `GET /runs/{id}/compare` | The paired comparison for a rerun. |
| `GET /runs/{id}/residents/{resident_id}/voice` | The resident's reaction spoken by Gemini text-to-speech, as `audio/mpeg` with a long `Cache-Control`. Generated once per resident and kept under `RUN_LOG_DIR/voices/` when it is set (in memory otherwise). The delivery direction is sent ahead of the transcript; when the clip runs longer than the transcript should take (1.25 times its length at 2.5 words a second, at least 4 s), the direction was likely read aloud, so the clip is asked for once more with the direction as a style annotation and that clip is kept. Both calls count in the daily ledger. Errors are JSON with `detail` and a stable `code`: `404` `run_not_found` or `resident_not_found`; `409` `no_reaction` (the resident has not reacted yet); `429` `daily_cap` (clips already generated are still served); `503` `speech_unavailable` (no Gemini API key, or a provider without speech such as `openai_compatible`), `rate_limited` (the provider still refused after the retries) or `provider_error` (any other provider failure, including timeouts). |
| `GET /health` | Liveness, `{"status": "ok"}`. `GET /healthz` answers the same locally; Cloud Run reserves that path at its front end and returns its own 404. |
| `/` | Static files from `web/`. |

## Layout

```
app/
  core/      settings, provider interface and implementations, run-log models, model client, cost tracking, logging
  ingest/    text and/or image to a structured brief
  crowd/     seeded sampling and resident cards
  react/     one independent model call per resident
  analyse/   stance shares, confusion, themes, breakdowns
  scene/     scene direction: set, time of day, weather, vignette and stake zones (one small-model call)
  themes/    a name and one-sentence summary for each reason group (one small-model call per group)
  findings/  headline and rewrite suggestions (one stronger-model call)
  compare/   paired movement for a rerun
  voice/     a resident's reaction as speech: voice and delivery direction, clip store
  runs/      orchestrator, audience preview, run store and HTTP routes
sim/         persona loading, sampling, attribute drawing, appearance (build, clothing), card building (shared with experiments/)
web/         the page (app/, with examples/ and evaluation.json) and the 3D scene (scene/: court, station, airport and void deck sets)
eval/        the real-reaction cases and the scorer
```

Each feature folder holds its own prompts, schemas and service code and exposes one small public function. Features do not import each other; `runs/orchestrator.py` composes them.

## Settings

One settings object (`app/core/settings.py`, pydantic-settings) reads environment variables; nothing else reads the environment. Secrets are environment variables only. `.env` is gitignored and excluded from the image.

| Variable | Default | Meaning |
|---|---|---|
| `LLM_PROVIDER` | `gemini` | `gemini` (google-genai SDK, production), `openai_compatible` (openai SDK against any compatible endpoint), `recorded` (tests) |
| `GEMINI_API_KEY_ENV` | `GEMINI_API_KEY` | Name of the variable holding the Gemini key |
| `VERTEX_PROJECT` | empty | When set, `gemini` calls go through Vertex AI in this Cloud project with the runtime's service account, and no API key is used |
| `VERTEX_LOCATION` | `global` | Vertex AI location |
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` | Base URL for `openai_compatible` |
| `LLM_API_KEY_ENV` | `OPENROUTER_API_KEY` | Name of the variable holding the key for `openai_compatible` |
| `RESIDENT_MODEL` | `gemini-3.5-flash-lite` | Model for the per-resident calls |
| `STRONG_MODEL` | `gemini-4-hydrogen` | Model for ingest and findings |
| `STRONG_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Used once for ingest or findings when the strong model still fails after its retries; the stage records which model wrote it. Empty disables it |
| `EMBEDDING_MODEL` | empty | When set, reason themes group embeddings from the provider instead of normalised text vectors (`gemini-embedding-2` works with the API key and through Vertex AI; production sets it) |
| `TTS_MODEL` | `gemini-3.8-flash-tts` | Model for the voice route; priced at an assumed US$1 per 1M input and US$20 per 1M output tokens (to verify) |
| `REACT_CONCURRENCY` | unset | A fixed number of simultaneous resident calls. Unset, the limit adapts: it starts at `REACT_CONCURRENCY_START`, halves (not below `REACT_CONCURRENCY_MIN`) on a rate limit, server error or timeout and holds for 2 s, then rises by one per two successful calls up to `REACT_CONCURRENCY_MAX`. Calls in flight are never cancelled; per-call retries are unchanged |
| `REACT_CONCURRENCY_START` | `64` | Starting in-flight limit when adaptive |
| `REACT_CONCURRENCY_MAX` | `96` | Ceiling when adaptive |
| `REACT_CONCURRENCY_MIN` | `8` | Floor when adaptive |
| `RUN_COST_CAP_USD` | `1.00` | Hard per-run cap; a run stops cleanly when it is reached (calls in flight can overshoot slightly) |
| `DAILY_COST_CAP_USD` | `10.0` | Spend limit per UTC day across all runs; `POST /runs` returns `429` once it is reached. Kept in the Firestore `ledger` collection with `STORE_BACKEND=firestore`, else in `<RUN_LOG_DIR>/ledger.json` when `RUN_LOG_DIR` is set, else in memory |
| `MAX_CONCURRENT_RUNS` | `3` | Runs in progress at once; `POST /runs` returns `429` above it |
| `DEFAULT_CROWD_SIZE` | `300` | Used when `n` is omitted (allowed range 20 to 1000) |
| `DEFAULT_SEED` | `20261205` | Used when `seed` is omitted |
| `STORE_BACKEND` | `files` | `firestore` keeps personas, the response cache, finished runs, the daily ledger and voice clips in Firestore (see Storage); `files` uses the paths below |
| `FIRESTORE_PROJECT` | empty | Cloud project of the Firestore database; empty uses the runtime's project |
| `FIRESTORE_DATABASE` | `(default)` | Firestore database id |
| `PERSONA_SAMPLE_PATH` | `sim/data/personas_clean_sample.parquet` | Baked persona sample (files backend, and the loader's source) |
| `CENSUS_PATH` | `sim/data/census2020_area_dwelling.json` | Dwelling mix per planning area |
| `RUN_LOG_DIR` | unset | Files backend: finished run logs, voice clips and the daily spend ledger are written there and reloaded after a restart; `GET /runs`, event replay and reruns read from it. Firestore backend: holds only voice clips too large for a Firestore document |
| `CACHE_DIR` | unset | Files backend: model responses are cached on disk (always cached in memory) |
| `LLM_RETRIES` | `4` | Retries on rate limits and server errors. The wait is the provider's stated delay when it gives one, else 2, 4, 8... seconds, capped at 60 s, with jitter on top (`app/core/retry.py`) |
| `LLM_TIMEOUT_S` | `90` | Per-call timeout for `gemini` and `openai_compatible` |
| `MODEL_PRICES` | built-in table | JSON map of model id to `[input, output]` US$ per 1M tokens, used when a provider reports no cost. The service refuses to start (except with `recorded`) when `RESIDENT_MODEL`, `STRONG_MODEL` or `EMBEDDING_MODEL` has no price |
| `LOGFIRE_TOKEN` | unset | Enables Logfire for FastAPI and model calls; no-op otherwise |
| `RECORDED_FIXTURES`, `RECORDED_REQUEST_LOG` | unset | Fixtures directory and optional request log for `recorded` |

### Provider examples

Gemini directly (production):

```
LLM_PROVIDER=gemini
GEMINI_API_KEY=...            # from Secret Manager on Cloud Run
RESIDENT_MODEL=gemini-3.5-flash-lite
STRONG_MODEL=gemini-4-hydrogen
```

OpenRouter:

```
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_API_KEY_ENV=OPENROUTER_API_KEY
OPENROUTER_API_KEY=...
RESIDENT_MODEL=google/gemini-3.5-flash-lite
STRONG_MODEL=google/gemini-4-hydrogen
MODEL_PRICES='{"google/gemini-3.5-flash-lite":[0.30,2.50],"google/gemini-4-hydrogen":[1.50,7.50]}'
```

APIYI (second endpoint; its `/models` lists no `gemini-4-hydrogen`, so the flash-lite model serves both roles):

```
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=$APIYI_BASE_URL
LLM_API_KEY_ENV=APIYI_API_KEY
RESIDENT_MODEL=gemini-3.5-flash-lite
STRONG_MODEL=gemini-3.5-flash-lite
```

Swapping provider is a settings change only. `MODEL_PRICES` keys are looked up by the full model id first, then by its last path segment.

## Container and Cloud Run

Build and run locally:

```bash
docker build -t crowd-preview .
docker run --rm -p 8080:8080 --env-file .env -e LLM_PROVIDER=gemini crowd-preview
```

Deploy from source (Cloud Build builds the `Dockerfile`):

```bash
printf %s "$GEMINI_API_KEY" | gcloud secrets create gemini-api-key --data-file=-    # once
uv run python -m sim.load_firestore                                                  # once, and whenever the parquet changes

gcloud run deploy in-this-town \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --no-cpu-throttling \
  --min-instances 0 \
  --max-instances 1 \
  --timeout 900 \
  --memory 1Gi \
  --add-volume name=logs,type=cloud-storage,bucket=<bucket> \
  --add-volume-mount volume=logs,mount-path=/logs \
  --set-env-vars STORE_BACKEND=firestore,LLM_PROVIDER=gemini,RESIDENT_MODEL=gemini-3.5-flash-lite,STRONG_MODEL=gemini-4-hydrogen,EMBEDDING_MODEL=gemini-embedding-2,RUN_COST_CAP_USD=1.00,DAILY_COST_CAP_USD=3,RUN_LOG_DIR=/logs \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest
```

Grant the service account `roles/secretmanager.secretAccessor` on the secret and `roles/datastore.user` on the project. Notes:

- `--no-cpu-throttling` keeps CPU allocated after `POST /runs` returns, so the background run proceeds.
- `--max-instances 1` is needed because a run in progress, and its live event stream, lives in the memory of the instance that started it. Finished runs, the cache and the ledger are in Firestore and shared. A run is written when it finishes, so a run in progress is lost if the instance is stopped.
- `--min-instances 0` lets the service scale to zero; nothing a later visit needs stays in the process.
- The bucket volume holds only voice clips over 900 KB; it can be left out when none are expected.
- The service listens on `$PORT`. With `STORE_BACKEND=firestore` it reads one persona index document at start and does not read the parquet; start-up to the first `/health` measured the same as the files backend (about 4.2 s locally, the index read adding about 0.05 s).
- Health checks use `GET /health`; Cloud Run's front end answers `/healthz` itself.

## Storage

The service runs on Cloud Run and keeps no state in the process beyond runs in progress. With `STORE_BACKEND=firestore` everything else lives in Firestore (Native mode, database `(default)` in `asia-southeast1`):

| Collection | Document id | Contents |
|---|---|---|
| `personas` | persona uuid | The 12,000 baked personas, fields as in the parquet; `planning_area` is indexed by default |
| `persona_index/strata` | one document | uuid, planning area, region, age band and sex of every persona, compressed (about 250 KB). The sampler draws on it (one read per process) and fetches only the drawn residents with `get_all`; the draw is the same residents in the same order as the parquet for the same seed (`uv run python -m sim.check_firestore_draw --n 150 --areas Sengkang`) |
| `cache` | hash of provider, model and exact input | Model response, zlib-compressed. Read before every model call and written after a miss. An identical prompt gives an identical result, so entries are never invalidated and have no expiry. A value over 1 MB compressed is not cached (logged); a read or write failure counts as a miss and never fails a run |
| `runs` | run id | Header for listing (id, kind, created_at, status, n, title, previous_run_id, totals, request summary) and the run log without residents, compressed. `GET /runs` lists from here; `GET /runs/{id}`, event replay and reruns assemble the log from the header and its residents |
| `runs/{id}/residents` | `0000`, `0001`, ... | Residents in chunks of 100, compressed, written in one batch with the header; a 1000-resident log exceeds Firestore's 1 MiB document limit |
| `ledger` | UTC date | `spent` for the day, added with an atomic `Increment` so concurrent runs and instances never lose an update; read before each daily-cap check |
| `voice` | `{run}_{resident}` | `mime_type` and the clip as bytes when under 900 KB; otherwise the clip is a file in the bucket (`RUN_LOG_DIR/voices`) and the document holds its `path` |

Cloud Storage (the bucket mounted at `/logs`) holds only oversized voice clips. Example images ship with the page in the image.

With `STORE_BACKEND=files` (the default, and what the tests use) the same data lives in the parquet, `CACHE_DIR` and `RUN_LOG_DIR` as described under Settings. In both backends a finished run is dropped from process memory once it is stored durably.

## Data

`sim/data/personas_clean_sample.parquet` holds 12,000 personas (about 1 MB; about 680 live in Sengkang) derived from NVIDIA's Nemotron-Personas-Singapore (CC BY 4.0); see `sim/data/ATTRIBUTION.md`. Load it into Firestore with `uv run python -m sim.load_firestore` (batches of 500, then the strata index). Regenerate the parquet with `uv run python -m sim.bake` (needs the full dataset under `data/nemotron-sg/data`, or `--data PATH`, and the plausibility flags, or `--flags PATH`).

Planning-area boundaries for the audience map come from the URA Master Plan 2019 (Singapore Open Data Licence). Example images are credited under "Example announcements".

## Run-log contract

See `docs/run-log.md` for the run-log contract and the "What is computed and what is not" section for the personal-impact line.
