// One shared team password (env var APP_PASSWORD) in front of the whole app. The session cookie holds an
// expiry time signed with the password, so changing the password signs everybody out. Server only.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "estimator_session";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
export const MIN_PASSWORD_LENGTH = 12;

/** The configured password, or null when it is missing or too short to protect anything. */
export function appPassword(): string | null {
  const p = process.env.APP_PASSWORD ?? "";
  return p.length >= MIN_PASSWORD_LENGTH ? p : null;
}

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
const sign = (expires: number, password: string) => createHmac("sha256", password).update(`session:${expires}`).digest("base64url");

export const passwordMatches = (given: string, password: string) => same(given, password);

export function createSession(password: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + SESSION_SECONDS;
  return `${expires}.${sign(expires, password)}`;
}

export function sessionIsValid(value: string | undefined, password: string, now = Date.now()): boolean {
  const [expires, signature] = (value ?? "").split(".");
  if (!signature || !/^\d+$/.test(expires) || Number(expires) * 1000 <= now) return false;
  return same(signature, sign(Number(expires), password));
}

/** Only paths inside this app: never send someone to another site after signing in. */
export const safeNext = (next: string | null | undefined) => (next && /^\/(?![\/\\])[^\\\s]*$/.test(next) ? next : "/");
