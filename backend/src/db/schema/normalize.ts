import {
  BLUEPRINT_LIMITS,
  BLUEPRINT_SCHEMA_VERSION,
  HTTP_METHODS,
  blueprintSchema,
  type Blueprint,
  type BlueprintApi,
  type BlueprintEntity,
  type BlueprintField,
  type BlueprintPage,
  type BlueprintUserFlow,
} from "./blueprint";
import {
  MAX_BLUEPRINT_JSON_CHARS,
  isJsonObject,
  parseJsonObject,
  validateBlueprint,
} from "./validation";

/**
 * Turns whatever a model (or an old database row) produced into a blueprint that
 * passes `blueprintSchema`. It never throws and never returns an invalid blueprint.
 *
 * What it does:
 * - Accepts JSON text or an object, unwraps `{ blueprint: {...} }` style wrappers.
 * - Accepts common alias keys (`tables`, `endpoints`, `screens`, ...) and shorthand
 *   forms ("GET /products", "email:string", object maps).
 * - Drops entries it cannot understand, removes duplicates, and enforces every limit.
 * - Removes control, invisible and bidi characters. NUL and lone surrogates are removed
 *   because Postgres jsonb rejects them and would fail the whole insert.
 * - Only reads known keys with own-property checks and builds fresh objects, so extra
 *   or hostile keys (`__proto__`, `constructor`) are never copied.
 *
 * Quota rule for callers:
 * A repaired blueprint can still be empty. Always check `usable`. When `usable` is
 * false, mark the generation `failed` (so the free lifetime run and paid monthly runs
 * are not consumed) and show the person a retry message instead of the empty result.
 */

type Json = Record<string, unknown>;
type HttpMethod = (typeof HTTP_METHODS)[number];

export type NormalizeStatus = "valid" | "repaired" | "fallback";

export interface NormalizeOptions {
  /** Used when the input has no usable app name. */
  fallbackAppName?: string;
  /** Maximum accepted length for JSON text input. */
  maxInputChars?: number;
}

export interface NormalizeResult {
  /** Always passes `blueprintSchema`. */
  blueprint: Blueprint;
  /**
   * valid: the input already matched the contract and nothing was changed.
   * repaired: the input was fixed up.
   * fallback: the input could not be read at all and `blueprint` is an empty placeholder.
   */
  status: NormalizeStatus;
  /** True only when the blueprint has at least one entity. Gate quota and saving on this. */
  usable: boolean;
  /** Human-readable notes, capped at 25 entries. Safe to log. Never contains input values beyond short names. */
  warnings: string[];
}

const DEFAULT_APP_NAME = "Untitled App";
const DEFAULT_FIELD_TYPE = "string";
const MAX_WARNINGS = 25;

const KEYS = {
  appName: ["app_name", "appName", "name", "title"],
  entities: ["entities", "tables", "models", "data_models", "dataModels"],
  apis: ["apis", "api_endpoints", "apiEndpoints", "endpoints", "routes"],
  pages: ["pages", "screens", "views"],
  flows: ["user_flows", "userFlows", "flows", "workflows"],
  entityName: ["name", "entity", "table", "model", "title"],
  entityFields: ["fields", "columns", "attributes", "properties"],
  fieldName: ["name", "field", "column", "key", "title"],
  fieldType: ["type", "data_type", "dataType", "kind"],
  fieldRequired: ["required", "not_null", "notNull"],
  fieldOptional: ["nullable", "optional"],
  apiMethod: ["method", "verb", "http_method", "httpMethod"],
  apiRoute: ["route", "path", "endpoint", "url", "uri"],
  description: ["description", "summary", "purpose", "details"],
  pageName: ["name", "title", "page", "screen", "view"],
  pageRoute: ["route", "path", "url"],
  flowName: ["name", "title", "flow"],
  flowSteps: ["steps", "actions", "stages"],
  stepText: ["description", "step", "text", "action", "name", "title"],
} as const;

const WRAPPER_KEYS = ["blueprint", "data", "schema", "result", "output"] as const;

const METHOD_SET: ReadonlySet<string> = new Set<string>(HTTP_METHODS);

/* -------------------------------------------------------------------------- */
/* Warning log                                                                */
/* -------------------------------------------------------------------------- */

class WarningLog {
  private readonly items: string[] = [];
  private overflowed = false;

  add(message: string): void {
    if (this.items.length < MAX_WARNINGS) {
      this.items.push(message);
    } else {
      this.overflowed = true;
    }
  }

  get size(): number {
    return this.items.length + (this.overflowed ? 1 : 0);
  }

  toArray(): string[] {
    return this.overflowed ? [...this.items, "Additional warnings omitted"] : [...this.items];
  }
}

/* -------------------------------------------------------------------------- */
/* Text and value helpers                                                     */
/* -------------------------------------------------------------------------- */

// Keeps tab, line feed and carriage return. Removes the other C0/C1 controls,
// zero-width and bidi override characters, and the BOM.
const UNSAFE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

// Matches a valid surrogate pair first, then any lone surrogate.
const SURROGATES = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;

function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** First own, non-null value among `keys`. */
function pick(record: Json, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (hasOwn(record, key)) {
      const value = record[key];
      if (value !== undefined && value !== null) {
        return value;
      }
    }
  }
  return undefined;
}

function toText(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function stripUnsafe(value: string): string {
  return value.replace(SURROGATES, (match) => (match.length === 2 ? match : "")).replace(UNSAFE_CHARS, "");
}

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  let out = value.slice(0, max);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    out = out.slice(0, -1);
  }
  return out.trimEnd();
}

/** Single-line text: unsafe characters removed, whitespace collapsed, trimmed, length-limited. */
function cleanLine(value: unknown, max: number): string | undefined {
  const text = toText(value);
  if (text === undefined) {
    return undefined;
  }
  const bounded = text.length > max * 4 ? text.slice(0, max * 4) : text;
  const cleaned = truncate(stripUnsafe(bounded).replace(/\s+/g, " ").trim(), max);
  return cleaned === "" ? undefined : cleaned;
}

/** Multi-line text: unsafe characters removed, line breaks normalized, trimmed, length-limited. */
function cleanBody(value: unknown, max: number): string {
  const text = toText(value);
  if (text === undefined) {
    return "";
  }
  const bounded = text.length > max * 4 ? text.slice(0, max * 4) : text;
  return truncate(stripUnsafe(bounded).replace(/\r\n?/g, "\n").trim(), max);
}

function toBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return undefined;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "yes" || normalized === "y" || normalized === "1" || normalized === "required") {
      return true;
    }
    if (normalized === "false" || normalized === "no" || normalized === "n" || normalized === "0" || normalized === "optional") {
      return false;
    }
  }
  return undefined;
}

function negate(value: boolean | undefined): boolean | undefined {
  return value === undefined ? undefined : !value;
}

/* -------------------------------------------------------------------------- */
/* Generic collection helpers                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Turns an array, or an object map, into a bounded list of candidates.
 * At most `cap * 2` candidates are looked at so hostile input cannot force unbounded work.
 */
function toCandidates(
  raw: unknown,
  cap: number,
  fromEntry: (key: string, value: unknown) => unknown,
): unknown[] {
  const limit = cap * 2;
  if (Array.isArray(raw)) {
    return raw.slice(0, limit);
  }
  if (isJsonObject(raw)) {
    return Object.keys(raw)
      .slice(0, limit)
      .map((key) => fromEntry(key, raw[key]));
  }
  return [];
}

function collect<T>(
  candidates: unknown[],
  cap: number,
  normalize: (raw: unknown) => T | undefined,
  keyOf: (item: T) => string,
): { items: T[]; dropped: number } {
  const items: T[] = [];
  const seen = new Set<string>();
  let dropped = 0;

  for (const candidate of candidates) {
    const item = normalize(candidate);
    if (item === undefined) {
      dropped += 1;
      continue;
    }
    const key = keyOf(item);
    if (seen.has(key) || items.length >= cap) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    items.push(item);
  }

  return { items, dropped };
}

function reportDropped(log: WarningLog, dropped: number, label: string): void {
  if (dropped > 0) {
    log.add(`Dropped ${dropped} invalid, duplicate or excess ${label}`);
  }
}

/* -------------------------------------------------------------------------- */
/* Fields                                                                     */
/* -------------------------------------------------------------------------- */

function fieldFromMapEntry(key: string, value: unknown): unknown {
  if (typeof value === "string") {
    return { name: key, type: value };
  }
  if (isJsonObject(value)) {
    return {
      name: key,
      type: pick(value, KEYS.fieldType),
      required: pick(value, KEYS.fieldRequired),
      optional: pick(value, KEYS.fieldOptional),
    };
  }
  return { name: key };
}

function normalizeField(raw: unknown): BlueprintField | undefined {
  const max = BLUEPRINT_LIMITS.maxNameLength;

  if (typeof raw === "string") {
    const separator = raw.indexOf(":");
    const name = cleanLine(separator === -1 ? raw : raw.slice(0, separator), max);
    if (name === undefined) {
      return undefined;
    }
    const type = separator === -1 ? undefined : cleanLine(raw.slice(separator + 1), max);
    return { name, type: type ?? DEFAULT_FIELD_TYPE, required: true };
  }

  if (!isJsonObject(raw)) {
    return undefined;
  }

  const name = cleanLine(pick(raw, KEYS.fieldName), max);
  if (name === undefined) {
    return undefined;
  }

  const type = cleanLine(pick(raw, KEYS.fieldType), max) ?? DEFAULT_FIELD_TYPE;
  const required =
    toBoolean(pick(raw, KEYS.fieldRequired)) ?? negate(toBoolean(pick(raw, KEYS.fieldOptional))) ?? true;

  return { name, type, required };
}

function normalizeFields(raw: unknown, entityName: string, log: WarningLog): BlueprintField[] {
  const cap = BLUEPRINT_LIMITS.maxFieldsPerEntity;
  const { items, dropped } = collect(
    toCandidates(raw, cap, fieldFromMapEntry),
    cap,
    normalizeField,
    (field) => field.name.toLowerCase(),
  );
  reportDropped(log, dropped, `field(s) in "${entityName}"`);
  return items;
}

/* -------------------------------------------------------------------------- */
/* Entities                                                                   */
/* -------------------------------------------------------------------------- */

function entityFromMapEntry(key: string, value: unknown): unknown {
  if (isJsonObject(value)) {
    return { name: key, fields: pick(value, KEYS.entityFields) ?? value };
  }
  return { name: key, fields: value };
}

function normalizeEntities(raw: unknown, log: WarningLog): BlueprintEntity[] {
  const cap = BLUEPRINT_LIMITS.maxEntities;

  const normalizeEntity = (candidate: unknown): BlueprintEntity | undefined => {
    if (typeof candidate === "string") {
      const name = cleanLine(candidate, BLUEPRINT_LIMITS.maxNameLength);
      return name === undefined ? undefined : { name, fields: [] };
    }
    if (!isJsonObject(candidate)) {
      return undefined;
    }
    const name = cleanLine(pick(candidate, KEYS.entityName), BLUEPRINT_LIMITS.maxNameLength);
    if (name === undefined) {
      return undefined;
    }
    return { name, fields: normalizeFields(pick(candidate, KEYS.entityFields), name, log) };
  };

  const { items, dropped } = collect(
    toCandidates(raw, cap, entityFromMapEntry),
    cap,
    normalizeEntity,
    (entity) => entity.name.toLowerCase(),
  );
  reportDropped(log, dropped, "entity(ies)");
  return items;
}

/* -------------------------------------------------------------------------- */
/* APIs                                                                       */
/* -------------------------------------------------------------------------- */

function normalizeMethod(value: unknown): HttpMethod | undefined {
  const text = cleanLine(value, 16)?.toUpperCase();
  return text !== undefined && METHOD_SET.has(text) ? (text as HttpMethod) : undefined;
}

/** Makes a route path: strips scheme and host, replaces spaces, adds the leading slash, limits length. */
function normalizeRoute(value: unknown): string | undefined {
  const text = cleanLine(value, BLUEPRINT_LIMITS.maxRouteLength * 2);
  if (text === undefined) {
    return undefined;
  }

  let route = text.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/\s]*/i, "").replace(/\s+/g, "-");
  if (route === "") {
    route = "/";
  }
  if (!route.startsWith("/")) {
    route = `/${route}`;
  }
  return truncate(route, BLUEPRINT_LIMITS.maxRouteLength);
}

const API_LINE = /^([A-Za-z]{3,7})\s+(\S+)(?:\s+[-:]?\s*(.*))?$/;

/** Parses shorthand like "GET /products - List products". */
function parseApiLine(value: unknown): BlueprintApi | undefined {
  const line = cleanLine(value, BLUEPRINT_LIMITS.maxRouteLength + BLUEPRINT_LIMITS.maxTextLength);
  if (line === undefined) {
    return undefined;
  }
  const match = API_LINE.exec(line);
  const method = normalizeMethod(match?.[1]);
  const route = normalizeRoute(match?.[2]);
  if (method === undefined || route === undefined) {
    return undefined;
  }
  return { method, route, description: cleanBody(match?.[3], BLUEPRINT_LIMITS.maxTextLength) };
}

function apiFromMapEntry(key: string, value: unknown): unknown {
  return typeof value === "string" ? `${key} - ${value}` : key;
}

function normalizeApi(raw: unknown): BlueprintApi | undefined {
  if (typeof raw === "string") {
    return parseApiLine(raw);
  }
  if (!isJsonObject(raw)) {
    return undefined;
  }

  const routeRaw = pick(raw, KEYS.apiRoute);
  let method = normalizeMethod(pick(raw, KEYS.apiMethod));
  let route: string | undefined;
  let description = cleanBody(pick(raw, KEYS.description), BLUEPRINT_LIMITS.maxTextLength);

  if (typeof routeRaw === "string") {
    const parsed = parseApiLine(routeRaw);
    if (parsed !== undefined) {
      route = parsed.route;
      method = method ?? parsed.method;
      if (description === "") {
        description = parsed.description;
      }
    }
  }

  route = route ?? normalizeRoute(routeRaw);

  if (method === undefined || route === undefined) {
    return undefined;
  }
  return { method, route, description };
}

function normalizeApis(raw: unknown, log: WarningLog): BlueprintApi[] {
  const cap = BLUEPRINT_LIMITS.maxApis;
  const { items, dropped } = collect(
    toCandidates(raw, cap, apiFromMapEntry),
    cap,
    normalizeApi,
    (api) => `${api.method} ${api.route.toLowerCase()}`,
  );
  reportDropped(log, dropped, "API endpoint(s)");
  return items;
}

/* -------------------------------------------------------------------------- */
/* Pages                                                                      */
/* -------------------------------------------------------------------------- */

function pageFromMapEntry(key: string, value: unknown): unknown {
  if (typeof value === "string") {
    return { name: key, route: value };
  }
  if (isJsonObject(value)) {
    return {
      name: key,
      route: pick(value, KEYS.pageRoute),
      description: pick(value, KEYS.description),
    };
  }
  return { name: key };
}

function normalizePage(raw: unknown): BlueprintPage | undefined {
  if (typeof raw === "string") {
    const name = cleanLine(raw, BLUEPRINT_LIMITS.maxNameLength);
    return name === undefined ? undefined : { name, description: "" };
  }
  if (!isJsonObject(raw)) {
    return undefined;
  }

  const name = cleanLine(pick(raw, KEYS.pageName), BLUEPRINT_LIMITS.maxNameLength);
  if (name === undefined) {
    return undefined;
  }

  const route = normalizeRoute(pick(raw, KEYS.pageRoute));
  const description = cleanBody(pick(raw, KEYS.description), BLUEPRINT_LIMITS.maxTextLength);
  return route === undefined ? { name, description } : { name, route, description };
}

function normalizePages(raw: unknown, log: WarningLog): BlueprintPage[] {
  const cap = BLUEPRINT_LIMITS.maxPages;
  const { items, dropped } = collect(
    toCandidates(raw, cap, pageFromMapEntry),
    cap,
    normalizePage,
    (page) => page.name.toLowerCase(),
  );
  reportDropped(log, dropped, "page(s)");
  return items;
}

/* -------------------------------------------------------------------------- */
/* User flows                                                                 */
/* -------------------------------------------------------------------------- */

function flowFromMapEntry(key: string, value: unknown): unknown {
  return { name: key, steps: value };
}

function normalizeSteps(raw: unknown): string[] {
  const cap = BLUEPRINT_LIMITS.maxStepsPerFlow;
  let items: unknown[];

  if (typeof raw === "string") {
    items = raw.slice(0, BLUEPRINT_LIMITS.maxTextLength * 4).split(/\r?\n|->|\u2192/);
  } else if (Array.isArray(raw)) {
    items = raw.slice(0, cap * 2);
  } else {
    return [];
  }

  const steps: string[] = [];
  for (const item of items) {
    const text = isJsonObject(item)
      ? cleanLine(pick(item, KEYS.stepText), BLUEPRINT_LIMITS.maxTextLength)
      : cleanLine(item, BLUEPRINT_LIMITS.maxTextLength);
    if (text !== undefined) {
      steps.push(text);
    }
    if (steps.length >= cap) {
      break;
    }
  }
  return steps;
}

function normalizeFlow(raw: unknown): BlueprintUserFlow | undefined {
  if (typeof raw === "string") {
    const name = cleanLine(raw, BLUEPRINT_LIMITS.maxNameLength);
    return name === undefined ? undefined : { name, steps: [] };
  }
  if (!isJsonObject(raw)) {
    return undefined;
  }

  const name = cleanLine(pick(raw, KEYS.flowName), BLUEPRINT_LIMITS.maxNameLength);
  if (name === undefined) {
    return undefined;
  }
  return { name, steps: normalizeSteps(pick(raw, KEYS.flowSteps)) };
}

function normalizeFlows(raw: unknown, log: WarningLog): BlueprintUserFlow[] {
  const cap = BLUEPRINT_LIMITS.maxUserFlows;
  const { items, dropped } = collect(
    toCandidates(raw, cap, flowFromMapEntry),
    cap,
    normalizeFlow,
    (flow) => flow.name.toLowerCase(),
  );
  reportDropped(log, dropped, "user flow(s)");
  return items;
}

/* -------------------------------------------------------------------------- */
/* Input resolution                                                           */
/* -------------------------------------------------------------------------- */

function looksLikeBlueprint(record: Json): boolean {
  const markers: readonly string[] = [
    "app_name",
    "appName",
    ...KEYS.entities,
    ...KEYS.apis,
    ...KEYS.pages,
    ...KEYS.flows,
  ];
  return markers.some((key) => hasOwn(record, key));
}

/** Unwraps one level of `{ blueprint: {...} }` style wrapping. */
function unwrap(record: Json, log: WarningLog): Json {
  if (looksLikeBlueprint(record)) {
    return record;
  }
  for (const key of WRAPPER_KEYS) {
    if (hasOwn(record, key)) {
      const inner = record[key];
      if (isJsonObject(inner) && looksLikeBlueprint(inner)) {
        log.add(`Unwrapped blueprint from "${key}"`);
        return inner;
      }
    }
  }
  return record;
}

/** Safely reads a human-readable failure reason off a failed parse result, whatever its exact shape. */
function extractFailureReason(parsed: unknown): string {
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "reason" in parsed &&
    typeof (parsed as { reason?: unknown }).reason === "string"
  ) {
    return (parsed as { reason: string }).reason;
  }
  return "Failed to parse input as JSON";
}

function resolveRecord(input: unknown, maxChars: number, log: WarningLog): Json | undefined {
  let value: unknown = input;

  if (typeof value === "string") {
    const parsed = parseJsonObject(value, maxChars);
    if (!parsed.success) {
      log.add(extractFailureReason(parsed));
      return undefined;
    }
    value = parsed.value;
  }

  if (!isJsonObject(value)) {
    log.add("Input is not a JSON object");
    return undefined;
  }

  return unwrap(value, log);
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/** An empty, schema-valid placeholder. It has no entities, so it is never `usable`. */
export function createFallbackBlueprint(appName: string = DEFAULT_APP_NAME): Blueprint {
  return {
    schema_version: BLUEPRINT_SCHEMA_VERSION,
    app_name: cleanLine(appName, BLUEPRINT_LIMITS.maxNameLength) ?? DEFAULT_APP_NAME,
    entities: [],
    apis: [],
    pages: [],
    user_flows: [],
  };
}

export function normalizeBlueprint(input: unknown, options: NormalizeOptions = {}): NormalizeResult {
  const log = new WarningLog();
  const maxChars = options.maxInputChars ?? MAX_BLUEPRINT_JSON_CHARS;
  const fallbackName =
    cleanLine(options.fallbackAppName, BLUEPRINT_LIMITS.maxNameLength) ?? DEFAULT_APP_NAME;

  const fallback = (): NormalizeResult => ({
    blueprint: createFallbackBlueprint(fallbackName),
    status: "fallback",
    usable: false,
    warnings: log.toArray(),
  });

  const record = resolveRecord(input, maxChars, log);
  if (record === undefined) {
    return fallback();
  }

  const version = record["schema_version"];
  if (typeof version === "number" && version > BLUEPRINT_SCHEMA_VERSION) {
    log.add(`Blueprint schema_version ${version} is newer than supported version ${BLUEPRINT_SCHEMA_VERSION}`);
  }

  const appName = cleanLine(pick(record, KEYS.appName), BLUEPRINT_LIMITS.maxNameLength);
  if (appName === undefined) {
    log.add(`Missing app name, using "${fallbackName}"`);
  }

  const candidate = {
    schema_version: BLUEPRINT_SCHEMA_VERSION,
    app_name: appName ?? fallbackName,
    entities: normalizeEntities(pick(record, KEYS.entities), log),
    apis: normalizeApis(pick(record, KEYS.apis), log),
    pages: normalizePages(pick(record, KEYS.pages), log),
    user_flows: normalizeFlows(pick(record, KEYS.flows), log),
  };

  const parsed = blueprintSchema.safeParse(candidate);
  if (!parsed.success) {
    log.add("Normalized output failed the blueprint schema, using an empty placeholder");
    return fallback();
  }

  const strict = validateBlueprint(record);
  const unchanged =
    strict.success && log.size === 0 && JSON.stringify(strict.data) === JSON.stringify(parsed.data);

  return {
    blueprint: parsed.data,
    status: unchanged ? "valid" : "repaired",
    usable: parsed.data.entities.length > 0,
    warnings: log.toArray(),
  };
  }
