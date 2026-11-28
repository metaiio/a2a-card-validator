#!/usr/bin/env node
// Usage: npx a2a-card-validator <domain | card URL | path to card.json> [--json]
import { readFile } from "node:fs/promises";
import { validateCard, checkCard } from "./validate.js";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const target = args.find(a => !a.startsWith("--"));
if (!target) {
  console.error("Usage: a2a-card-validator <domain | card URL | path to card.json> [--json]");
  process.exit(2);
}

let result;
const isFile = !/^https?:\/\//i.test(target) && /\.json$/i.test(target);
if (isFile) {
  let card;
  try { card = JSON.parse(await readFile(target, "utf8")); }
  catch (e) { console.error(`Could not read ${target}: ${e.message}`); process.exit(2); }
  const v = validateCard(card);
  result = { ok: true, cardUrl: target, valid: v.errors.length === 0, ...v };
} else {
  result = await checkCard(target);
}

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else if (!result.ok) {
  console.log(`Could not check: ${result.error}`);
} else {
  console.log(`${result.cardUrl}`);
  console.log(`Layout: A2A ${result.shape}   Result: ${result.valid ? "VALID" : "INVALID"}`);
  for (const e of result.errors) console.log(`  error    ${e}`);
  for (const w of result.warnings) console.log(`  warning  ${w}`);
  if (!result.errors.length && !result.warnings.length) console.log("  No errors or warnings.");
}
process.exit(result.ok && result.valid ? 0 : 1);
