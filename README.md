# se-capstone: GCS → Mixpanel import pipeline 🐻

This repo contains an automated events import pipeline for a [capstone dataset](https://github.com/ak--47/tech-201/blob/main/capstone.md) stored in a Google Cloud Storage (GCS) bucket. The focus is event backfill at scale: scan millions of events, apply consistent transformations, and import into Mixpanel quickly and repeatably.

The project scope also included a single users file. I did not automate that import because it was a one-time action. I imported the users file using the `mixpanel-import` UI (repo [here](https://github.com/ak--47/mixpanel-import)). After importing, I automated a cleanup step to remove the `$geo_source` user property by generating `$unset` batches and sending them to the `/engage` endpoint via `curl`.

## What this repo is (and isn’t)

What it is:
- A Node.js runner that imports large volumes of historical events into Mixpanel.
- A transform layer that normalizes raw source schema into Mixpanel’s expected event shape.
- A repeatable workflow you can point at any Mixpanel project by setting a token and part range.

What it isn’t:
- A data repo. The real dataset lives in GCS and should not be committed to git.
- An automated users import pipeline. Users were imported via the `mixpanel-import` UI, then cleaned up via script.

## Repo layout

Typical structure:
- `mp-import-node/`
  - `run-import-events*.js` (event import runner)
  - `my-transform.js` (custom transform logic)
  - `package.json` / lockfile
- `sample/`
  - a small gzipped sample event file for quick testing (fake data)
- (local-only) `events/`
  - where you put the "real" event files after downloading from GCS (gitignored)

## How the event import works

Mental model: you have a numbered set of event “parts” (files). The runner loops from `START_PART` to `END_PART`, reads each file, applies a transform, and sends batches to Mixpanel using the `mixpanel-import` library.

The transform exists because the raw source events are not already in the exact `{ event, properties }` shape Mixpanel expects, and some event types carry item details in nested structures that are easier to analyze when flattened.

## Prerequisites

- Node.js installed
- Access to the GCS bucket containing the dataset
- A Mixpanel project token

## Install

From the repo root:

```bash
cd mp-import-node
npm ci
```

## Get the events data from GCS

Keep data out of git. Put downloaded files in a local `events/` directory at the repo root.

Example (adjust bucket and paths to your dataset):

```bash
mkdir -p events
gsutil -m cp gs://<your-bucket>/<path>/* events/
```

Your runner expects a specific filename convention for parts. Make sure the files in `events/` match what the runner constructs.

## Run the event import

From the repo root:

```bash
MP_TOKEN='YOUR_PROJECT_TOKEN' START_PART=1 END_PART=23 node mp-import-node/run-import-events.js
```

Environment variables:
- `MP_TOKEN` (required): Mixpanel project token to import into
- `START_PART` (optional): first part number (default 1)
- `END_PART` (optional): last part number (default 23)

To validate with a single file:

```bash
MP_TOKEN='YOUR_PROJECT_TOKEN' START_PART=1 END_PART=1 node mp-import-node/run-import-events.js
```

## Sample data for quick verification

This repo includes a small gzipped sample file under `sample/` so you can validate the pipeline without pulling the full dataset. This is fake data created for the sole purpose of this capstone. 

If your runner reads from `./events/` at repo root, the simplest local test is to copy the sample into `events/`:

```bash
mkdir -p events
cp sample/events/ic3-capstone-EVENTS-part-1.json.gz events/
MP_TOKEN='YOUR_PROJECT_TOKEN' START_PART=1 END_PART=1 node mp-import-node/run-import-events.js
```

If you prefer not to copy files, update the runner to accept an `EVENTS_DIR` env var and point it at `sample/events`.

## Users file (requirement met, not the pipeline)

The dataset included one users file. I imported it using the Mixpanel `mixpanel-import` UI because it did not need to be automated.

After importing, I needed to remove the `$geo_source` user property. The built-in `mixpanel-import` UI transformation did not successfully remove it in my case, so I automated cleanup instead:
- `make-unset-batches.js` generates batched `$unset` payload files
- I then POST those batches to Mixpanel’s `/engage` endpoint using `curl`

This keeps the repo centered on the events pipeline while still automating the part of the users requirement that benefitted from automation: post-import cleanup.

### Cleanup workflow outline

1) Generate `$unset` batches (paths and inputs depend on your local files):

```bash
node make-unset-batches.js
```

2) Send each batch to `/engage` (example loop):

```bash
for f in ./unset-batches/*.json; do
  curl -sS -X POST \
    --header 'Content-Type: application/json' \
    --data @"$f" \
    "https://api.mixpanel.com/engage?verbose=1"
done
```

Depending on your Mixpanel project setup, you may need to include additional auth details for `/engage`.

## Repo hygiene

This repo intentionally does not include the full dataset. `node_modules/`, local data folders, and run outputs are gitignored.
