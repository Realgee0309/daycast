import { betterAuth } from "better-auth";
import { authPool, sql } from "./db";
import { appSecret } from "./secret";
import { mailConfigured, sendMail } from "./mail";

type AuthInstance = {
  handler: (request: Request) => Promise<Response>;
  api: {
    getSession: (input: { headers: Headers }) => Promise<{ user: { id: string; email: string; name: string } } | null>;
  };
};

const cache = globalThis as unknown as { daycastAuth?: Promise<AuthInstance> };

export function getAuth(): Promise<AuthInstance> {
  cache.daycastAuth ??= createAuth();
  return cache.daycastAuth;
}

async function createAuth(): Promise<AuthInstance> {
  // Touch the database so local migrations run before Better Auth queries.
  await sql("select 1 as ok");
  const secret = await appSecret("better-auth");
  return betterAuth({
    secret,
    database: authPool(),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      sendResetPassword: async ({ user, token }, request) => {
        if (!mailConfigured()) return;
        const origin = request?.headers.get("origin") || "";
        const link = origin ? `${origin}/reset?token=${encodeURIComponent(token)}` : `Open Daycast and use this reset code: ${token}`;
        await sendMail({
          to: user.email,
          subject: "Reset your Daycast password",
          text: `Use this link to choose a new password. It expires in one hour.\n\n${link}\n\nIf you did not ask for this, you can ignore the message.`,
        });
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      updateAge: 60 * 60 * 24,
    },
    trustedOrigins: async (request) => {
      const origin = request?.headers.get("origin");
      return origin ? [origin] : [];
    },
    advanced: {
      // The published host rewrites Host to the provider address. Cookies stay host-only
      // and are set from the browser's own request, without pinning a guessed public URL.
      useSecureCookies: process.env.NODE_ENV === "production",
      defaultCookieAttributes: {
        sameSite: "lax",
        httpOnly: true,
        path: "/",
      },
    },
  }) as unknown as AuthInstance;
}

export async function sessionUser(request: Request): Promise<{ id: string; email: string; name: string } | null> {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return null;
  return { id: session.user.id, email: session.user.email, name: session.user.name };
}
