// The nori-protocol spec, for the SDK conformance tests (docs: nori_ws
// docs/protocol-conformance.md). Mirrors nori-sdk-py's tests/_spec.py.
//
// Resolution: the NORI_PROTOCOL_DIR env var (THROWS if set and wrong, so a typo'd CI path
// fails instead of skipping green), then <repo>/spec/nori-protocol (what CI checks out),
// then a sibling Nori-Protocol checkout. SPEC_DIR is null when none exists; the suites skip.
import fs from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import type { ValidateFunction } from "ajv";

const FRONTEND = path.resolve(__dirname, "../../..");
const CANDIDATES = [
  path.resolve(FRONTEND, "../spec/nori-protocol"),
  path.resolve(FRONTEND, "../../Nori-Protocol"),
];

function findSpec(): string | null {
  const env = process.env.NORI_PROTOCOL_DIR;
  if (env) {
    if (!fs.existsSync(path.join(env, "VERSION"))) {
      throw new Error(
        `NORI_PROTOCOL_DIR=${env} is not a nori-protocol checkout (no VERSION file); ` +
        "refusing to silently skip conformance");
    }
    return env;
  }
  return CANDIDATES.find((p) => fs.existsSync(path.join(p, "VERSION"))) ?? null;
}

export const SPEC_DIR = findSpec();

export type Frame = Record<string, unknown>;

/** {message type: schema}, session layer first (the dialect a session client speaks). */
export function schemas(): Record<string, Frame> {
  if (!SPEC_DIR) return {};
  const out: Record<string, Frame> = {};
  for (const layer of ["daemon", "session"]) {
    const dir = path.join(SPEC_DIR, "schema", layer);
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith(".json") || file.startsWith("_")) continue;
      out[file.replace(/\.json$/, "")] = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    }
  }
  return out;
}

let compiled: Record<string, ValidateFunction> | null = null;

function validators(): Record<string, ValidateFunction> {
  if (compiled) return compiled;
  // Formats are assertions: a non-UUID request_id fails here, as it does on the robot.
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  if (SPEC_DIR) {
    for (const layer of ["daemon", "session"]) {
      const dir = path.join(SPEC_DIR, "schema", layer);
      for (const file of fs.readdirSync(dir)) {
        if (file.endsWith(".json")) ajv.addSchema(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")));
      }
    }
  }
  compiled = {};
  for (const [type, schema] of Object.entries(schemas())) {
    const fn = ajv.getSchema(String(schema.$id));
    if (fn) compiled[type] = fn;
  }
  return compiled;
}

/** Why `frame` does not conform to the spec; [] when it does. */
export function frameErrors(frame: Frame): string[] {
  const validate = validators()[String(frame.type)];
  if (!validate) return [`no spec schema for type=${JSON.stringify(frame.type)}`];
  if (validate(frame)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath || "<root>"} ${e.message ?? ""}`);
}

/** Every golden fixture, as [relative name, frame]. */
export function fixtures(): Array<[string, Frame]> {
  if (!SPEC_DIR) return [];
  const out: Array<[string, Frame]> = [];
  const root = path.join(SPEC_DIR, "fixtures");
  for (const layer of fs.readdirSync(root).sort()) {
    const dir = path.join(root, layer);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (file.endsWith(".json")) {
        out.push([`${layer}/${file}`, JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"))]);
      }
    }
  }
  return out;
}

export function specVersion(): number {
  return SPEC_DIR ? Number(fs.readFileSync(path.join(SPEC_DIR, "VERSION"), "utf8").trim()) : NaN;
}
