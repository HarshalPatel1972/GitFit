"use server"

import { getGrantedScopes, signIn } from "@/lib/auth"
import { BASE_SCOPE, DELETE_SCOPE, canDelete } from "@/lib/scopes"

/** Whether the signed-in user has already given GitFit permission to delete repositories. */
export async function hasDeleteAccess(): Promise<boolean> {
  return canDelete(await getGrantedScopes())
}

/** Sends the user to GitHub to add delete permission, then back to the dashboard. */
export async function requestDeleteAccess(): Promise<void> {
  await signIn("github", { redirectTo: "/dashboard" }, { scope: `${BASE_SCOPE} ${DELETE_SCOPE}` })
}
