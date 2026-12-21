/** GitHub permissions asked for at sign-in: enough to read and change repos, but not delete them. */
export const BASE_SCOPE = "repo read:org read:user user:email"

/** Asked for only when someone first tries to delete repositories. */
export const DELETE_SCOPE = "delete_repo"

/** GitHub reports granted scopes comma-separated ("repo,delete_repo"); be lenient about spaces too. */
export function parseScopes(raw: unknown): string[] | null {
  if (typeof raw !== "string") return null
  return raw.split(/[\s,]+/).filter(Boolean)
}

/**
 * Whether the session may delete repositories. Sessions from before delete access became
 * opt-in don't record their scopes; those tokens were issued with delete_repo, so they pass.
 */
export function canDelete(scopes: string[] | null): boolean {
  return scopes === null || scopes.includes(DELETE_SCOPE)
}
