#!/usr/bin/env node
/**
 * Build Mixpanel Engage $unset payloads from a users file (JSON array or NDJSON).
 *
 * Usage (batched):
 *   node make-unset-batches.js <input_file> <token> <out_dir> [batch_size]
 *
 * Example:
 *   node make-unset-batches.js /path/to/users.json YOUR_TOKEN ./unset_batches 2000
 */

const fs = require("fs");
const path = require("path");

const [,, inputFile, token, outDir, batchSizeArg] = process.argv;

if (!inputFile || !token || !outDir) {
  console.error(
    "Usage: node make-unset-batches.js <input_file> <token> <out_dir> [batch_size]"
  );
  process.exit(1);
}

const BATCH = batchSizeArg ? Number(batchSizeArg) : 2000;

function* iterRecords(text) {
  const trimmed = text.trim();
  if (!trimmed) return;

  // JSON array
  if (trimmed[0] === "[") {
    const arr = JSON.parse(trimmed);
    if (!Array.isArray(arr)) throw new Error("Input JSON is not an array.");
    for (const r of arr) yield r;
    return;
  }

  // NDJSON
  for (const line of text.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    yield JSON.parse(l);
  }
}

function getDistinctId(rec) {
  return rec.$distinct_id || rec.distinct_id;
}

const raw = fs.readFileSync(inputFile, "utf8");

const seen = new Set();
const ids = [];

for (const rec of iterRecords(raw)) {
  const id = getDistinctId(rec);
  if (!id) continue;
  if (!seen.has(id)) {
    seen.add(id);
    ids.push(id);
  }
}

fs.mkdirSync(outDir, { recursive: true });

let batch = [];
let part = 1;

function flush() {
  if (!batch.length) return;
  const fname = path.join(outDir, `unset-geo-${String(part).padStart(4, "0")}.json`);
  fs.writeFileSync(fname, JSON.stringify(batch));
  console.log(`Wrote ${batch.length} records -> ${fname}`);
  batch = [];
  part += 1;
}

for (const id of ids) {
  batch.push({
    $token: token,
    $distinct_id: id,
    $unset: ["$geo_source"],
  });
  if (batch.length >= BATCH) flush();
}
flush();

console.log(`Total unique distinct_ids: ${ids.length}`);
