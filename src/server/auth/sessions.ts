import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, lte, sql } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { sessions, users } from '../db/schema.ts'

/** A session ends after 12 hours at most; nothing renews it (spec section 11). */
export const sessionLifetimeSeconds = 12 * 60 * 60

export type SessionUser = { id: string; displayName: string; email: string | null }

export type Identity = {
  issuer: string
  subject: string
  displayName: string
  email: string | null
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * Users and their sessions. The browser's token is opaque and random; only
 * its hash is stored.
 */
export function sessionStore(db: Database, now: () => Date) {
  return {
    /** Records the login of an identity: creates its User or updates what was last seen. */
    async recordLogin(identity: Identity): Promise<string> {
      const at = now()
      const [user] = await db
        .insert(users)
        .values({ ...identity, firstLoginAt: at, lastLoginAt: at })
        .onConflictDoUpdate({
          target: [users.issuer, users.subject],
          set: { displayName: identity.displayName, email: identity.email, lastLoginAt: at },
        })
        .returning({ id: users.id })
      if (!user) throw new Error('the User record was not written')
      return user.id
    },

    /** Starts a session and returns the token for the browser. */
    async start(userId: string, idToken: string): Promise<string> {
      const at = now()
      await db.delete(sessions).where(lte(sessions.expiresAt, at))
      const token = randomBytes(32).toString('base64url')
      await db.insert(sessions).values({
        tokenHash: hash(token),
        userId,
        idToken,
        createdAt: at,
        expiresAt: new Date(at.getTime() + sessionLifetimeSeconds * 1000),
      })
      return token
    },

    /** The User of a live session, or nothing when the token is unknown or expired. */
    async userOf(token: string): Promise<SessionUser | undefined> {
      const [row] = await db
        .select({ id: users.id, displayName: users.displayName, email: users.email })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, now())))
      return row
    },

    /** Ends a session; returns its ID token if it was still live. */
    async end(token: string): Promise<string | undefined> {
      const [row] = await db
        .delete(sessions)
        .where(eq(sessions.tokenHash, hash(token)))
        .returning({
          idToken: sessions.idToken,
          live: sql<boolean>`${sessions.expiresAt} > ${now()}`,
        })
      return row?.live ? row.idToken : undefined
    },
  }
}

export type SessionStore = ReturnType<typeof sessionStore>
