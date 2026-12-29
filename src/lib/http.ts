import { sessionUser } from "./auth";
import { bad, ensureActor, type Actor } from "./access";
import { refreshPlan } from "./payments";

export async function actorFrom(request: Request): Promise<Actor | Response> {
  const user = await sessionUser(request);
  if (!user) return bad("Sign in to continue.", 401);
  await refreshPlan(user.id);
  return ensureActor(user);
}

export function isResponse(value: Actor | Response): value is Response {
  return value instanceof Response;
}

/** State-changing requests must come from this site. */
export function rejectCrossSite(request: Request): Response | null {
  if (request.method === "GET" || request.method === "HEAD") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) return bad("Cross-site request refused.", 403);
  const origin = request.headers.get("origin");
  if (!origin) return bad("Cross-site request refused.", 403);
  return null;
}
