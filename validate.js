// A2A agent card validator. Checks a card against the A2A 0.3 and 1.0 layouts.
// Zero dependencies. Works in Node 18+, Cloudflare Workers, Deno and Bun.
// Hosted version: https://a2ascout.com

const isStr = v => typeof v === "string" && v.trim().length > 0;
const isArr = Array.isArray;
const clean = (v, n) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);

/**
 * Validate a parsed agent card.
 * @param {object} c the parsed JSON document
 * @returns {{shape: "1.0"|"0.3"|"unknown", errors: string[], warnings: string[], summary?: object}}
 */
export function validateCard(c) {
  const errors = [], warnings = [];
  if (!c || typeof c !== "object" || isArr(c)) return { shape: "unknown", errors: ["The document is not a JSON object."], warnings };
  for (const k of ["name", "description", "version"]) if (!isStr(c[k])) errors.push(`"${k}" is missing or not a string.`);

  let shape = "unknown";
  const interfaces = [];
  if (isArr(c.supportedInterfaces)) {
    shape = "1.0";
    if (!c.supportedInterfaces.length) errors.push('"supportedInterfaces" is empty. At least one interface is needed.');
    c.supportedInterfaces.forEach((it, i) => {
      for (const k of ["url", "protocolBinding", "protocolVersion"]) if (!isStr(it?.[k])) errors.push(`supportedInterfaces[${i}]: "${k}" is missing.`);
      if (isStr(it?.url)) interfaces.push({ url: it.url, binding: clean(it.protocolBinding, 30), version: clean(it.protocolVersion, 12) });
    });
    if (isStr(c.url)) warnings.push('Top-level "url" is the 0.3 layout. In 1.0 the endpoint belongs in "supportedInterfaces".');
  } else if (isStr(c.url)) {
    shape = "0.3";
    if (!isStr(c.protocolVersion)) errors.push('"protocolVersion" is missing (required in the 0.3 layout).');
    interfaces.push({ url: c.url, binding: clean(c.preferredTransport || "JSONRPC", 30), version: clean(c.protocolVersion, 12) });
    warnings.push('This card uses the 0.3 layout (top-level "url"). The 1.0 layout declares endpoints in "supportedInterfaces".');
  } else {
    errors.push('No endpoint found. Expected "supportedInterfaces" (1.0) or a top-level "url" (0.3).');
  }
  for (const it of interfaces) {
    let u; try { u = new URL(it.url); } catch { errors.push(`Endpoint "${clean(it.url, 120)}" is not a valid URL.`); continue; }
    if (u.protocol !== "https:") warnings.push(`Endpoint ${u.origin} is not HTTPS.`);
  }

  if (!isArr(c.skills)) errors.push('"skills" is missing or not an array.');
  else {
    if (!c.skills.length) warnings.push('"skills" is empty, so other agents cannot tell what this agent does.');
    c.skills.forEach((s, i) => {
      for (const k of ["id", "name", "description"]) if (!isStr(s?.[k])) errors.push(`skills[${i}]: "${k}" is missing.`);
      if (!isArr(s?.tags)) errors.push(`skills[${i}]: "tags" is missing or not an array.`);
      if (!isArr(s?.examples) || !s.examples.length) warnings.push(`skills[${i}]: no "examples". Examples help callers phrase requests.`);
    });
    const ids = c.skills.map(s => s?.id).filter(isStr);
    if (new Set(ids).size !== ids.length) errors.push("Two or more skills share the same id.");
  }
  if (c.capabilities === undefined) warnings.push('"capabilities" is not declared.');
  else if (typeof c.capabilities !== "object" || isArr(c.capabilities)) errors.push('"capabilities" must be an object.');
  for (const k of ["defaultInputModes", "defaultOutputModes"]) {
    if (c[k] === undefined) warnings.push(`"${k}" is not declared.`);
    else if (!isArr(c[k]) || c[k].some(m => typeof m !== "string")) errors.push(`"${k}" must be an array of strings.`);
  }
  if (c.provider !== undefined && !isStr(c.provider?.organization)) warnings.push('"provider" is present without an "organization" name.');

  const skills = isArr(c.skills) ? c.skills : [];
  const summary = {
    name: clean(c.name, 80), description: clean(c.description, 300), version: clean(c.version, 20),
    provider: clean(c.provider?.organization, 80), interfaces: interfaces.slice(0, 5),
    streaming: !!c.capabilities?.streaming, pushNotifications: !!c.capabilities?.pushNotifications,
    skills: skills.slice(0, 20).map(s => ({ name: clean(s?.name, 60), tags: (isArr(s?.tags) ? s.tags : []).slice(0, 6).map(t => clean(t, 24)) })),
    skillCount: skills.length,
  };
  return { shape, errors, warnings, summary };
}

/** Turn a domain or URL into the card URLs to try, current path first. */
export function cardCandidates(input) {
  let raw = clean(input, 500);
  if (!raw) throw new Error("Enter the agent's URL.");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = "https://" + raw;
  let u; try { u = new URL(raw); } catch { throw new Error("That is not a valid URL."); }
  if (u.protocol !== "https:") throw new Error("Only https:// URLs are checked.");
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || !h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || /\.(local|internal|lan|home|test|localhost)$/.test(h)) throw new Error("That host is not publicly reachable.");
  if (u.port && u.port !== "443") throw new Error("Only the standard HTTPS port is checked.");
  u.hash = ""; u.search = ""; u.username = ""; u.password = "";
  if (u.pathname.endsWith(".json")) return [u.href];
  const base = u.origin + u.pathname.replace(/\/+$/, "");
  return [base + "/.well-known/agent-card.json", base + "/.well-known/agent.json"];
}

/**
 * Fetch and validate the card for a domain or URL.
 * @param {string} input e.g. "example.com" or a full card URL
 */
export async function checkCard(input) {
  let candidates;
  try { candidates = cardCandidates(input); } catch (e) { return { ok: false, error: e.message }; }
  let last = "", weak = "No agent card found.";
  for (const url of candidates) {
    let r;
    try { r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "a2a-card-validator/1.0" }, redirect: "follow", signal: AbortSignal.timeout(8000) }); }
    catch { last = last || `Could not reach ${new URL(url).host}.`; continue; }
    if (!r.ok) { const m = `${new URL(url).pathname} returned HTTP ${r.status}.`; if (r.status === 404) weak = "No agent card found at /.well-known/agent-card.json or /.well-known/agent.json."; else last = last || m; continue; }
    const body = (await r.text()).slice(0, 200000);
    let card; try { card = JSON.parse(body); } catch { last = last || `${new URL(url).pathname} did not return valid JSON.`; continue; }
    const v = validateCard(card);
    const ct = r.headers.get("content-type") || "";
    if (!/json/i.test(ct)) v.warnings.push(`The card is served as "${clean(ct, 60) || "no content type"}", not application/json.`);
    if (!r.headers.get("access-control-allow-origin")) v.warnings.push("No CORS header, so browser-based clients cannot read this card.");
    if (url.endsWith("/.well-known/agent.json")) v.warnings.push("Served at the older /.well-known/agent.json path. Current clients look for /.well-known/agent-card.json.");
    return { ok: true, cardUrl: url, valid: v.errors.length === 0, ...v };
  }
  return { ok: false, error: last || weak };
}
