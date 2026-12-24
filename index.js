/**
 * Host half of the DSH Personalization bundle.
 *
 * All behavior lives in the browser half: the settings page and the live
 * appearance layer it drives. This module only satisfies the Loader row and
 * lets the client module scanner discover the package's `./client` export.
 *
 * @module dsh-personalization
 */

/** Cordis plugin name. */
export const name = 'dsh-personalization'

/**
 * Do nothing on the Host; the browser half owns the whole feature.
 * @returns nothing.
 */
export function apply() {}
