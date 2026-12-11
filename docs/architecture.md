# VeriClaim (Team OBORO): architecture and technical choices

## Pipeline

```mermaid
flowchart TD
    A[Claim folder<br/>claim.json + photos + documents] --> B[Intake & validation<br/>src/agents/validator.py]
    B --> C[Classification<br/>extension + magic bytes]
    C --> O{{Deterministic orchestrator<br/>src/orchestrator.py}}
    O -->|parallel| F[Form agent + policy agent]
    O -->|parallel| I[Image agent<br/>SVG analyser / photo quality gate + YOLO11 damage models]
    O -->|parallel| P[PDF/text agent<br/>pypdf + FR/EN field rules]
    O -->|parallel| T[Transcript agent<br/>oral statement, text file]
    F --> E[(EvidenceStore<br/>Pydantic + JSON Schema)]
    I --> E
    P --> E
    T --> E
    E --> K[Completeness check C-03]
    K --> E
    E --> G[Fraud aggregator<br/>named signals, noisy-OR]
    G --> R[Contract reasoner<br/>BM25 retrieval + clause conditions]
    R --> E
    G --> U[Coherence auditor]
    R --> U
    U --> E
    E -->|snapshot only| Z[BLIND arbiter<br/>src/agents/arbiter.py]
    Z --> V{Citation validator}
    V -->|valid| L[Decision + draft letter]
    V -->|invalid: rejected + logged| S[Safe fallback<br/>human_review, citation_invalid]
    S --> L
```

The fraud aggregator runs before the contract reasoner, so the reasoner knows
whether clause C-04 (fraud review) needs to be retrieved. Both read only the
EvidenceStore.

## Deterministic and probabilistic parts

| Component | Nature | Notes |
|---|---|---|
| Orchestrator, intake, classification | deterministic | plain Python; no LLM decides control flow |
| Form/policy agent | deterministic | parses structured JSON |
| PDF/text agent | deterministic | regex over FR/EN labels; every field carries a confidence |
| Transcript agent | deterministic | date (French month names, dd/mm/yyyy) and damaged zone from the oral statement transcript |
| Image agent, SVG | deterministic | geometry of red damage overlays + drawing labels |
| Image agent, raster photos | probabilistic (optional) | quality gate (decodable, not blank, not tiny), then local YOLO11 models when installed (`src/vision/damage.py`). Without them, or when no car is recognised, a readable photo is "not assessed" and goes to a human |
| Fraud aggregator | deterministic | hand-set weights (see below) |
| Contract reasoner | deterministic | BM25 retrieval + explicit clause condition checks |
| Arbiter | deterministic | decision table; its output still goes through the validator |
| Citation validator | deterministic | final gate; cannot be bypassed |

The whole system runs offline: no model API, no key, a cost of 0 DH per claim.
The only probabilistic part is damage detection on real photos. It decides
nothing: it writes evidence with a confidence, and the arbiter treats that
evidence like any other. With the same weights the output is the same on every
run, so every decision can be replayed and explained line by line.

## Photo analysis (`src/vision/damage.py`)

Optional, CPU only, no network at run time. `python scripts/download_models.py` fetches three
weights into `models/` (git-ignored, checksums pinned in the script):

| File | Role | Source and licence |
|---|---|---|
| `damage/yolo11m-cardd-ft.pt` | main damage detector: dent, scratch, crack, shattered glass, broken lamp, flat tyre | huggingface.co/shanexf/car-damage-yolo11m-ft, fine-tuned on CarDD with undamaged-car negatives; its card reports val mAP50 0.924 and a 4 % false-alarm rate on undamaged cars. No licence stated |
| `damage/yolo11m-cardd.pt` | second opinion: a detection both models agree on (IoU ≥ 0.3) is marked confirmed | github.com/ReverendBayes/YOLO11m-Car-Damage-Detector, MIT |
| `carparts/yolo11n-carparts-seg.pt` | segmentation of car parts (bumpers, bonnet, doors, lights, glass, wheels…) | huggingface.co/konst22/yolo11n-carparts-seg, trained on the Ultralytics carparts-seg dataset (AGPL-3.0). No licence stated |

The inference library, Ultralytics, is AGPL-3.0. That is acceptable for a hackathon prototype; a
production deployment would need an Ultralytics commercial licence or another detector.

For each detection: the box is intersected with the car mask; it is dropped when it is physically
implausible (a dent on glass, a lamp or a wheel; a scratch only on glass; shattered glass away from
any glass; a broken lamp away from any light; a flat tyre away from a wheel). It is attributed to
the part that covers most of it among the parts this damage type can be on, which gives the zone
in the shared vocabulary (front / rear / side / glass). Severity is the share of that part covered,
with per-type thresholds taken from the team's v7 prototype. Confidence is the best detection
score, plus 0.1 when the second model confirms (capped at 0.95). A photo where the car covers at
least 15 % of the frame and nothing is found counts as "no visible damage" (confidence 0.6, below
the 0.70 automatic threshold); a photo with no recognisable car is "not assessed".

Measured here: on the two real photos of `data/test-kit/kit-001` the models find two cracks on the
front bumper and a dent on the bonnet, all confirmed by the second model, so the correct claim is
settled automatically and the falsified one gains a photo-versus-estimate contradiction. On the
held-out split the only raster photo is a drawing with no recognisable car, so its result does not
change. On 338 real photos of another public set the models find damage on 62 % of damaged photos (right zone
50 %) and raise an alarm on 24 % of undamaged cars: see `docs/evaluation.md`. The handler sees every box on the
photo and confirms it.

## How the arbiter is kept blind

* `RulesArbiter.decide(store: EvidenceStore)` takes only a deep-copied snapshot
  and raises `TypeError` for anything else (for example a `ClaimBundle` or a dict).
* `src/agents/arbiter.py` imports no filesystem module (`os`, `pathlib`, `io`,
  `shutil`, `glob`) and never calls `open`. A test checks this with `ast`.
* `tests/test_arbiter_blindness.py` builds the store, deletes the raw claim folder,
  monkeypatches `open`, `io.open`, `os.open` and `Path.read_*` to raise, then runs
  the arbiter. The decision is identical to the normal run.
* Everything the arbiter needs (clause text, policy facts, unusable-file markers)
  is written into the store as evidence by the specialists.

## How invented citations are detected (`src/evidence_store/validator.py`)

A decision is rejected if any of these hold:

1. it cites an `evidence_id` that is not in the store;
2. it cites a clause missing from the contract file, or not retrieved into the store;
3. a statement has no evidence citation, or a statement cites something missing from `citations`;
4. the support rules fail:
   * `covered` needs C-01, C-05, the estimate amount and the deductible, and the arithmetic must match;
   * `not_covered` needs an exclusion clause whose `applies` is true;
   * `fraud_review` needs C-04;
   * `automatic` needs confidence ≥ 0.70 and a fraud score below the threshold;
   * the fraud score must equal the store's score;
5. its wording presents fraud as a certainty.

A rejected output is kept in `PipelineResult.rejected_outputs` (reasons + full
payload) and in the trace. The arbiter is deterministic, so a retry would give the
same answer: the pipeline emits a conservative `human_review` decision with error
state `citation_invalid` instead.

## Error states

| State | Raised when |
|---|---|
| `invalid_input` | claim.json missing or invalid, unparseable date, unsupported/empty/missing attachment, path escaping the folder |
| `low_quality` | image cannot be decoded, is blank or too small; document empty or binary; SVG with DOCTYPE/ENTITY |
| `extraction_failed` | estimate without a readable total; a specialist agent crashed |
| `citation_invalid` | arbiter output rejected by the validator |
| `needs_human_review` | every non-automatic route |

Only an unusable claim form blocks the specialists. Every other failure becomes
evidence and the pipeline continues, so the reviewer always receives a usable,
partially analysed file.

## Cases that must go to a human (decision table in `arbiter.py`)

1. Claim form unusable.
2. Evidence gap: missing or unusable photo, estimate or description (C-03).
3. Fraud score ≥ 0.50, any material contradiction, or consistency = `inconsistent`: `fraud_review` (C-04).
   A material contradiction outranks a missing document; the gaps are then listed for the reviewer.
4. Coverage not established: incident outside the policy period, incident type
   not covered by any clause (glass, theft), or unknown policy.
5. Consistency `ambiguous`, or decision confidence below 0.70.

Exception: an exclusion clause (C-02) that applies, with a low fraud score, is
decided automatically as `not_covered`. The exclusion follows from the
declarant's own statement, so the damage evidence is not needed.

## Multimodal common scheme

Every modality is projected onto one vocabulary (`src/utils/vocab.py`):

* regions: front, rear, side, glass, mechanical;
* severity: none < minor < moderate < severe.

With one vocabulary, the modalities can be compared directly: description
vs photo location, description vs photo severity, estimate vs photo location,
declared amount vs estimate amount, estimate date vs incident date, and the oral
statement's date and zone vs the form. The plate on the estimate is compared with
the declared plate, and the estimate's line items with its total. A
document that does not concern the declared incident type (for example a
bodywork estimate attached to an engine-failure claim) is marked
`unrelated_attachment` and kept out of the amount and date checks.

## Fraud score

Each signal has a hand-set prior weight `w` and the confidence `c` of the
evidence it is computed from. The score is a noisy-OR of the contributions:
`score = 1 - Π(1 - w·c)`. Every point of the score is therefore attributable
to a named signal and to evidence ids.

| Signal | w | Material (C-04)? | Known false-positive risks |
|---|---|---|---|
| amount_mismatch (ratio ≥ 1.5) | 0.25 / 0.35 if ≥ 2× | yes | the estimate covers only part of the damage; towing or rental included in the declared amount |
| document_predates_incident | 0.30 | yes | typo in a date; a pre-existing estimate for an earlier, unrelated repair |
| damage_location_contradiction | 0.25 | yes | description written loosely ("front-left" read as front); photo of the wrong side |
| estimate_photo_location_mismatch | 0.20 | yes | estimate lists every part touched by the repair, not only the damaged ones |
| severity_mismatch (gap ≥ 2 / gap 1) | 0.20 / 0.08 | gap ≥ 2 and photo confidence ≥ 0.70 | lay people exaggerate ("major"); hidden structural damage is not visible on photos |
| declared_area_undamaged_in_photo | 0.20 | no | photo taken from the wrong angle |
| declared_before_incident | 0.30 | yes | timezone or date-format error |
| late_declaration (> 30 days) | 0.10 | no | hospitalisation, travel |
| early_claim (≤ 30 days after policy start) | 0.10 | no | new car bought with new insurance, so a common legitimate pattern |
| unrelated_attachment | 0.05 | no | claimant attached the wrong file |
| estimate_declaration_location_mismatch | 0.25 | yes | estimate lists parts on both sides of the car |
| plate_mismatch (estimate vs declared plate) | 0.30 | yes | typo in the plate on the estimate |
| estimate_arithmetic_error (lines ≠ total excl. tax) | 0.15 | no | rounding, a discount line the parser missed |
| amount_above_estimate (1.05 ≤ ratio < 1.5) | 0.08 | no | towing or rental added to the declared amount |
| oral_date_contradiction (transcript vs form) | 0.25 | yes | the claimant misspoke; transcription error |
| oral_zone_contradiction (transcript vs form) | 0.20 | yes | loose wording ("derrière" for the rear door) |

The last six signals and the transcript agent come from the team's earlier v7 prototype and were
designed on its test kit (`data/test-kit/`). The transcript is a text file provided with the claim;
there is no speech recognition. Scanned documents (accident report, registration document) are
attached and shown to the reviewer but not read (no OCR), so a registration document naming another
car model goes unnoticed. A requested reimbursement that does not subtract the deductible is
reported as information only.

Routing to fraud review uses the score (≥ 0.50) and also the presence of any
material contradiction, because on the held-out split a single material
contradiction scores 0.29 to 0.40, so the score alone would miss it (see
`docs/evaluation.md`). The score is never presented as proof. The validator
rejects certainty wording, and the letter sent to the policyholder never
mentions fraud.

A signal on "vague wording" in the description (e.g. *alleged*, *overnight*) was
tried and removed: it penalised honest claimants whose parked car was damaged
without a witness, and its trigger words happened to match a dev case.

## API and user interface

`src/api/main.py` (FastAPI) is a thin layer over the orchestrator and makes no decision itself.

| Endpoint | Purpose |
|---|---|
| `GET /api/cases` | the 2 test-kit cases, the 4 mandatory cases and the 15 held-out cases |
| `POST /api/claims/run/{case_id}` | process a provided case |
| `POST /api/claims/upload` | process an uploaded folder (`claim.json` + attachments, or a whole dropped folder: sub-paths are reduced to the file name, `.DS_Store`/`Thumbs.db`/hidden files skipped, duplicate names refused); max 20 files, 15 MB each, 60 MB in all, names sanitised, the temporary folder is deleted after processing (files are kept in memory only, to display them); a broken `claim.json` gives an `invalid_input` result, not an HTTP error |
| `GET /api/claims?needs_review=true` | review queue |
| `POST /api/claims/run/{case_id}/degrade/{key}` | copy a provided case to a temporary folder, degrade it (`GET /api/degradations` lists the options) and process it; the source data is not modified |
| `GET /api/claims/{run_id}`, `/decision`, `/evidence` | full result with the incoming file, decision, EvidenceStore |
| `GET /api/claims/{run_id}/files/{name}` | one attachment, served with a CSP that blocks scripts |
| `POST /api/claims/{run_id}/tamper` | falsify the decision on purpose (invented citation, certainty wording, unsupported coverage) and return the validator's verdict; nothing is stored |
| `POST /api/claims/{run_id}/review` | reviewer action: `approve`, `override` (comment required) or `request_documents` |
| `POST /api/claims/{run_id}/notes` | a handler's note on the claim or on one document; notes never change the decision (appended to `results/notes.jsonl`) |
| `GET /api/claims/{run_id}/export` | the whole case as one JSON file: result, notes, reviewer actions and the attachments (base64) |
| `POST /api/claims/import` | reopen an exported case with its notes and actions; the decision is not recomputed but goes through the citation validator again, so an edited export whose decision no longer matches its evidence is refused (`tampered_export`); file names are sanitised and only known media types are kept |
| `GET /api/security` | the protections in place, each exercised live (8 self-checks), and the limits |
| `GET /api/dashboard` | activity figures over every processed claim (routes, statuses, cities, days, frequent signals, amounts in DH) |
| `GET /api/metrics` | `results/metrics.json` |

## Security

`src/api/security.py`, no extra dependency. `GET /api/security` returns the protections and runs the
self-checks below against the running code each time it is called.

| Protection | How |
|---|---|
| Security headers on every response | page CSP (`script-src 'self'`, no inline script, `object-src 'none'`, `frame-ancestors 'self'`), `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP/CORP, `Cache-Control: no-store` on the API |
| Attachments cannot run code | served with `default-src 'none'` and `nosniff`; an imported case can only declare known media types |
| Cross-site requests (CSRF) | a write request (`POST`…) carrying another site's `Origin`, or `Sec-Fetch-Site: cross-site`, gets 403 |
| Rate limit | per client, in memory: 30 analyses and 120 other writes a minute; 429 with `Retry-After` |
| Request size | bodies above 70 MB refused before reading (413); upload limits above |
| Error hygiene | a 500 returns an incident id only, details go to the server log; 422 lists fields and reasons, never the submitted values |
| Intake | path escapes and absolute paths refused, content sniffed by magic bytes, SVG with DOCTYPE/ENTITY refused |
| Offline | no pipeline module imports a network client or an AI SDK (checked by AST) |

Self-checks: an invented citation is rejected; the arbiter imports no filesystem or network module; `../../etc/passwd`
is refused; a PDF renamed `photo.jpg` is spotted; an SVG with an external entity is refused; `../../app/<script>.html`
is cleaned; no pipeline module imports a network client; no uploaded file is left on disk.

Limits: no accounts or passwords (the reviewer name is declarative; production needs company SSO and roles), plain
HTTP on the local machine (production goes behind an HTTPS proxy), in-memory store and unencrypted append-only logs,
a per-process rate limit.

Reviewer actions are stored next to the automated decision (in memory and appended to
`results/reviews.jsonl`), never in place of it, so the audit trail keeps both. Errors are JSON
(`{"error": {"code", "message"}}`) and never expose a stack trace.

The React UI (`frontend/`, Vite + TypeScript + Tailwind) is in French for claim handlers and avoids
technical vocabulary: sources are named after the document they come from ("devis.pdf", "Clause C-01"),
not by evidence id. It is built into `frontend/dist`, which FastAPI serves at `/`, so running it needs
only Python. At start-up the API processes the 60 fictional claims of `data/portfolio/`
(`scripts/build_portfolio.py`, fixed seed; demo data only, never used to set rules). Front and rear impacts carry a
real damage photo (40 claims, MIT, plates blurred, see `data/photos-real/SOURCES.md`); side impacts and glass keep a
drawing. With the vision models this takes about a minute in the background (`GET /api/health` shows progress) so the dashboard
and the claims list have activity; `VERICLAIM_PORTFOLIO=off` turns this off. Pages: dashboard, claims
list (search, filters, import), claim page (summary with one action per problem, handler decision and
notes, documents with a viewer that zooms, rotates and draws the detected damage, comparison table,
justification, letter, history), printable case report, new claim, and a plain-language reliability
page. Amounts are shown in dirhams; the schema keeps its `_eur` field names from the organisers' contract.

All user-facing text (evidence claims, signal descriptions, explanations, letters) is in French;
machine values (decision, route, evidence kinds, signal names, error states) stay in English so
they match the schema and the expected results. Contract clause text is quoted as provided.
