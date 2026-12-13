import { describe, expect, it } from "vitest";
// A plain JavaScript script (no types). Vitest does not type check tests, and tsc only checks src.
import { scanText } from "../../scripts/secret-scan.mjs";

/** The CI secret scan. Fake keys are built from pieces so this file never holds a key-shaped text itself. */

const rand = (n: number) => Array.from({ length: n }, (_, i) => "Qw7Zp3KxR9mT2vLs"[(i * 7 + 3) % 16]).join("");
const kinds = (text: string) => scanText(text).map((f: { rule: string }) => f.rule);

describe("secret scan", () => {
  it("finds the common key shapes and names the kind, not the secret", () => {
    expect(kinds("const k = '" + "sk-" + "ant-api03-" + rand(40) + "';")).toEqual(["Anthropic API key"]);
    expect(kinds("AWS=" + "AK" + "IA" + "Q7ZP3KXR9MT2VLSW")).toEqual(["AWS access key id"]);
    expect(kinds("token " + "gh" + "p_" + rand(36))).toEqual(["GitHub token"]);
    expect(kinds("-----BEGIN " + "RSA PRIVATE KEY-----")).toEqual(["Private key block"]);
    expect(kinds("sk_" + "live_" + rand(24))).toEqual(["Stripe live key"]);
    expect(kinds("DATABASE_URL=postgres://app_user:" + rand(12) + "@db.internal.example.org/app").length).toBe(0); // "example" marks it as a sample
    expect(kinds("DATABASE_URL=postgres://app_user:" + rand(12) + "@ep-cool-123.neon.tech/neondb")).toEqual(["Database address with a password"]);
  });

  it("reports the line number", () => {
    const hits = scanText("one\ntwo\n" + "sk-" + "ant-" + rand(30) + "\nfour");
    expect(hits).toEqual([{ line: 3, rule: "Anthropic API key" }]);
  });

  it("ignores samples, placeholders, local databases and an alphabet run", () => {
    expect(scanText("ANTHROPIC_API_KEY=sk-" + "ant-your-key-here-xxxxxxxxxxxxxxxx")).toEqual([]);
    expect(scanText("const k = 'sk-" + "ant-api03-abcdefghijklmnopqrstuvwxyz';")).toEqual([]);
    expect(scanText("postgres://user:password@localhost:5432/app")).toEqual([]);
    expect(scanText("postgres://postgres:secret123@127.0.0.1/app")).toEqual([]);
    expect(scanText("DATABASE_URL=")).toEqual([]);
  });

  it("skips very long lines (minified or data)", () => {
    expect(scanText("sk-" + "ant-" + rand(30) + " ".repeat(5000))).toEqual([]);
  });
});
