/** What the list of Authorizations can be narrowed to: what holds for one today. */
export const authorizationFilters = ['assigned', 'exempt', 'neither'] as const

export type AuthorizationFilter = (typeof authorizationFilters)[number]
