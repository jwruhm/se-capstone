function transformFunc(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;

  const TARGET_EVENTS = new Set(["add to cart", "save item", "view item"]);
  const PREFIX = "item_";
  const REMOVE_ORIGINAL_ITEM = true;
  const ONLY_SET_IF_MISSING = true;

  const propsIsObject =
    row.properties &&
    typeof row.properties === "object" &&
    !Array.isArray(row.properties);

  // If properties doesn't exist yet, create it NOW so fixData won't copy the whole record
  // into properties (which is what causes properties.event).
  if (!propsIsObject) {
    row.properties = { ...row };
  } else {
    // If properties already exists, make sure we don't drop any top-level fields
    // by moving extras into properties before we clean the top-level shape.
    for (const k of Object.keys(row)) {
      if (k !== "event" && k !== "properties") {
        if (row.properties[k] === undefined) row.properties[k] = row[k];
      }
    }
  }

  // Ensure top-level event exists (in case some input only had properties.event)
  if (!row.event && row.properties.event) {
    row.event = row.properties.event;
  }

  // Remove the nested event key (the thing you want to clean up)
  delete row.properties.event;

  // If we copied a shaped record at any point, avoid nesting properties inside properties
  delete row.properties.properties;

  // Enforce correct Mixpanel event shape: ONLY event + properties at top level
  for (const k of Object.keys(row)) {
    if (k !== "event" && k !== "properties") delete row[k];
  }

  // Flatten item details for single-item events
  if (TARGET_EVENTS.has(row.event)) {
    const item = row.properties.item;

    let itemObj = null;
    if (
      Array.isArray(item) &&
      item.length === 1 &&
      item[0] &&
      typeof item[0] === "object" &&
      !Array.isArray(item[0])
    ) {
      itemObj = item[0];
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      itemObj = item;
    }

    if (itemObj) {
      for (const [k, v] of Object.entries(itemObj)) {
        const outKey = `${PREFIX}${k}`;
        if (!ONLY_SET_IF_MISSING || row.properties[outKey] === undefined) {
          row.properties[outKey] = v;
        }
      }
      if (REMOVE_ORIGINAL_ITEM) delete row.properties.item;
    }
  }

  return row;
}

module.exports = { transformFunc };