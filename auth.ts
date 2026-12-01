import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { open, seal } from "@/lib/crypto/secret-box";
import { BASE_SCOPES } from "@/lib/google/scopes";
import { loadRuntimeConfig } from "@/lib/server/runtime-config";

export const googleAuthConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim() && process.env.AUTH_SECRET?.trim());

export const allowedEmail = () => process.env.ALLOWED_EMAIL?.trim().toLowerCase() || null;

declare module "next-auth" {
  interface Session {
    scopes?: string[];
    error?: "RefreshFailed";
  }
}

/**
 * JWT contents (encrypted by Auth.js with AUTH_SECRET):
 *  - rt:  Google refresh token, additionally AES-256-GCM sealed (lib/crypto/secret-box)
 *  - at / atExp: short-lived access token + its expiry (unix seconds). Not "exp":
 *    that's the JWT's own expiry claim and Auth.js overwrites it.
 *  - scopes: granted scopes
 * The session sent to the browser only contains name/email/image/scopes — never tokens.
 */
export const { handlers, auth, signIn, signOut } = NextAuth(async (): Promise<NextAuthConfig> => {
  await loadRuntimeConfig(); // Google keys may have been saved from Settings
  return {
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 30 },
  pages: { signIn: "/signin", error: "/signin" },
  providers: googleAuthConfigured()
    ? [
        Google({
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          authorization: {
            params: {
              scope: BASE_SCOPES.join(" "),
              access_type: "offline",
              prompt: "consent",
              include_granted_scopes: "true",
            },
          },
        }),
      ]
    : [],
  callbacks: {
    /** Only the single owner account may sign in. Fails closed if ALLOWED_EMAIL is unset. */
    signIn({ profile }) {
      const owner = allowedEmail();
      const email = profile?.email?.toLowerCase();
      return Boolean(owner && email && email === owner && profile?.email_verified !== false);
    },
    jwt({ token, account }) {
      if (account) {
        const previous = typeof token.rt === "string" ? open(token.rt) : null;
        const refresh = account.refresh_token ?? previous;
        return {
          ...token,
          at: account.access_token,
          atExp: account.expires_at ?? Math.floor(Date.now() / 1000) + 3000,
          rt: refresh ? seal(refresh) : undefined,
          scopes: (account.scope ?? "").split(" ").filter(Boolean),
        };
      }
      return token;
    },
    session({ session, token }) {
      session.scopes = (token.scopes as string[] | undefined) ?? [];
      if (token.error === "RefreshFailed") session.error = "RefreshFailed";
      return session;
    },
  },
  };
});
