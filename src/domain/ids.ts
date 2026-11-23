/** Identifiers are UUIDs generated on the client, so they stay valid when data is synced to a server later. */
export type Id = string

export function createId(): Id {
  return crypto.randomUUID()
}
