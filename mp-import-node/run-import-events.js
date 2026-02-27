const fs = require("fs");
const path = require("path");
const mpImport = require("mixpanel-import");
const { transformFunc } = require("./my-transform");

// ---- Config you’ll likely tweak ----
const TOKEN = process.env.MP_TOKEN; // required
const WORKERS = Number(process.env.WORKERS || 20);
const DRY_RUN = String(process.env.DRY_RUN || "").toLowerCase() === "true";

// If you already imported some parts, set START_PART accordingly.
// Example: START_PART=5 END_PART=23
const START_PART = Number(process.env.START_PART || 1);
const END_PART = Number(process.env.END_PART || 23);

// Directory containing events-1.json.gz ... events-23.json.gz
// Assumes ../events relative to this mp-import-node folder
const EVENTS_DIR = path.resolve(__dirname, "../events");

// Same aliases/tags you’ve been using
const ALIASES = {
  event: "event",
  time: "time",
  insert_id: "insert_id",
  user_id: "user_id",
  device_id: "device_id",
};


// ---- Script ----
function fileForPart(n) {
  return path.join(EVENTS_DIR, `events-${n}.json.gz`);
}

function summarize(result) {
  return {
    total: result.total,
    success: result.success,
    failed: result.failed,
    duplicates: result.duplicates,
    empty: result.empty,
    unparsable: result.unparsable,
    durationHuman: result.durationHuman,
    requests: result.requests,
    batches: result.batches,
    eps: result.eps,
    dryRun: result.dryRun === true,
  };
}

async function run() {
  if (!TOKEN) {
    console.error("Missing MP_TOKEN. Run like: MP_TOKEN=xxx node run-import-events.js");
    process.exit(1);
  }

  const resultsByPart = [];
  let grand = {
    total: 0,
    success: 0,
    failed: 0,
    duplicates: 0,
    empty: 0,
    unparsable: 0,
    requests: 0,
    batches: 0,
  };

  for (let part = START_PART; part <= END_PART; part++) {
    const filePath = fileForPart(part);

    if (!fs.existsSync(filePath)) {
      console.warn(`Part ${part}: missing file, skipping -> ${filePath}`);
      continue;
    }

    console.log(`\n=== Part ${part}/${END_PART}: ${path.basename(filePath)} ===`);

    const tags = { file_number: part };

    const res = await mpImport(
      { token: TOKEN },
      filePath,
      {
        recordType: "event",
        workers: WORKERS,
        stream: true,
        compress: true,

        // “Auto-Fix Data Shape & Issues” + time parsing
        fixData: true,
        fixTime: true,

        // Cleanup + guardrails
        strict: true,
        removeNulls: true,
        dedupe: true,

        // Your custom transform (runs before fixData)
        transformFunc,

        aliases: ALIASES,
        tags,

        dryRun: DRY_RUN,
      }
    );

    const s = summarize(res);
    resultsByPart.push({ part, file: path.basename(filePath), ...s });

    // roll up
    grand.total += res.total || 0;
    grand.success += res.success || 0;
    grand.failed += res.failed || 0;
    grand.duplicates += res.duplicates || 0;
    grand.empty += res.empty || 0;
    grand.unparsable += res.unparsable || 0;
    grand.requests += res.requests || 0;
    grand.batches += res.batches || 0;

    console.log(`Part ${part} summary:`, s);
  }

  console.log("\n=== FINAL ROLLUP ===");
  console.log(grand);

  const outPath = path.resolve(__dirname, `import-results-${Date.now()}.json`);
  fs.writeFileSync(outPath, JSON.stringify({ resultsByPart, grand }, null, 2));
  console.log(`Saved per-part results to: ${outPath}`);
}

run().catch((err) => {
  console.error("\nIMPORT FAILED:");
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});