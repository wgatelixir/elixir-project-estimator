// Checks that every page and API handler checks sign-in itself, and that only
// verified accounts of the Workspace are accepted. Run: npm run verify-auth
import { readdirSync, readFileSync } from "node:fs";
import { isAllowedGoogleProfile } from "../src/lib/auth";

const problems: string[] = [];
let handlers = 0;

for (const entry of readdirSync("src/app", { recursive: true }) as string[]) {
  const file = entry.replaceAll("\\", "/");
  if (file.startsWith("api/auth/") || file === "login/page.tsx") continue;
  const isRoute = file.endsWith("route.ts");
  if (!isRoute && !file.endsWith("page.tsx")) continue;

  const source = readFileSync(`src/app/${file}`, "utf8");
  const pattern = isRoute
    ? /export (?:async function|function|const) (?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/g
    : /export default (?:async )?function/g;
  const guard = isRoute
    ? /^[^\n]*\{\n\s*const denied = await denyAnonymous\(\);\n\s*if \(denied\) return denied;/
    : /^[^\n]*\{\n\s*await requirePageUser\(\);/;
  const found = [...source.matchAll(pattern)];
  if (found.length === 0) problems.push(`${file}: no handler recognised`);
  for (const match of found) {
    handlers++;
    if (!guard.test(source.slice(match.index))) problems.push(`${file}: "${match[0]}" does not check sign-in first`);
  }
}

process.env.EXTRA_ALLOWED_EMAILS = " Guest@Example.com , ";
const guest = { email: "guest@example.com", email_verified: true };
const ok = { hd: "elixir-solutions.nl", email: "a@elixir-solutions.nl", email_verified: true };
const cases: [unknown, boolean][] = [
  [ok, true],
  [{ ...ok, hd: undefined }, false],
  [{ ...ok, hd: "other.nl" }, false],
  [{ ...ok, hd: "elixir-solutions.nl.evil.com" }, false],
  [{ ...ok, email_verified: false }, false],
  [undefined, false],
  [guest, true],
  [{ ...guest, hd: "example.com" }, true],
  [{ ...guest, email_verified: false }, false],
  [{ ...guest, email: "other@example.com" }, false],
  [{ ...guest, email: "" }, false],
];
for (const [profile, expected] of cases) {
  if (isAllowedGoogleProfile(profile) !== expected) problems.push(`profile ${JSON.stringify(profile)} should be ${expected}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${handlers} pages and API handlers check sign-in; ${cases.length} account cases as expected.`);
