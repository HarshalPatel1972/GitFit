import NextAuth from "next-auth"
import { getToken, type JWT } from "next-auth/jwt"
import GitHub from "next-auth/providers/github"
import { headers } from "next/headers"
import { BASE_SCOPE, parseScopes } from "@/lib/scopes"

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    GitHub({
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
      authorization: {
        params: {
          // repo: manage repos, issues, stars · read:org: org repos/issues
          // read:user + user:email: sign-in profile. delete_repo is asked for separately,
          // only when someone first deletes repositories (see lib/actions/access.ts).
          scope: BASE_SCOPE,
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token
        // What GitHub actually granted, so the app knows whether delete access was given
        token.githubScopes = account.scope
      }
      return token
    },
    // The GitHub token stays inside the encrypted JWT cookie. It is deliberately
    // NOT copied onto the session, because the session is readable from the browser.
  },
})

/** Server-only: the decrypted session cookie, or null when not signed in. */
async function readToken(): Promise<JWT | null> {
  const reqHeaders = await headers()
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  // Cookie name depends on whether the site runs over HTTPS ("__Secure-" prefix).
  for (const secureCookie of [true, false]) {
    const token = await getToken({ req: { headers: reqHeaders }, secret, secureCookie })
    if (typeof token?.accessToken === "string") return token
  }
  return null
}

/**
 * Server-only: reads the GitHub access token from the encrypted session cookie.
 * Never return this value to the client.
 */
export async function getAccessToken(): Promise<string> {
  const token = await readToken()
  if (!token) throw new Error("Not authenticated")
  return token.accessToken as string
}

/** Server-only: the GitHub scopes this session was granted, or null if unknown. */
export async function getGrantedScopes(): Promise<string[] | null> {
  const token = await readToken()
  if (!token) throw new Error("Not authenticated")
  return parseScopes(token.githubScopes)
}
