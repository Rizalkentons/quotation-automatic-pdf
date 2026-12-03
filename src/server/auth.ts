/**
 * Optional single shared password, like the earlier Python tool.
 *
 * Set APP_PASSWORD on the server to require it for CHANGING the picture
 * library (add / edit / delete). Viewing pictures and processing a
 * quotation never needs it: quotations are processed in the browser and
 * never reach the server. Without APP_PASSWORD (local use) everything is open.
 */
import { timingSafeEqual } from "node:crypto";
import type { BunRequest } from "bun";

const PASSWORD = process.env.APP_PASSWORD ?? "";
const SECRET = process.env.SESSION_SECRET || PASSWORD;
const COOKIE = "pm_session";

export const authEnabled = PASSWORD.length > 0;

function digest(value: string): Buffer {
  return Buffer.from(new Bun.CryptoHasher("sha256", SECRET).update(value).digest());
}

const sessionToken = new Bun.CryptoHasher("sha256", SECRET).update("picture-marine-session-v1").digest("hex");

export function isAuthed(req: BunRequest): boolean {
  if (!authEnabled) return true;
  const cookie = req.cookies.get(COOKIE) ?? "";
  return timingSafeEqual(digest(cookie), digest(sessionToken));
}

export function session(req: BunRequest): Response {
  return Response.json({ authEnabled, authed: isAuthed(req) });
}

export async function login(req: BunRequest): Promise<Response> {
  if (!authEnabled) return Response.json({ authEnabled, authed: true });
  const body = (await req.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  if (!timingSafeEqual(digest(password), digest(PASSWORD))) {
    await Bun.sleep(600); // slows down guessing
    return Response.json({ error: "Password salah." }, { status: 401 });
  }
  req.cookies.set(COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return Response.json({ authEnabled, authed: true });
}

export function logout(req: BunRequest): Response {
  req.cookies.delete({ name: COOKIE, path: "/" });
  return Response.json({ authEnabled, authed: false });
}

/** Wrap a handler so it answers 401 unless the visitor is logged in. */
export function requireAuth<R extends BunRequest>(handler: (req: R) => Response | Promise<Response>) {
  return (req: R) => (isAuthed(req) ? handler(req) : Response.json({ error: "Silakan login dulu." }, { status: 401 }));
}
