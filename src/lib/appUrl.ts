/**
 * A link to a page of this site that works on any static host: the demo uses hash routes ("#/admin/orders"),
 * so the host only ever serves index.html (Zoho Catalyst, or any host without page rewrites), at a domain's
 * root or under a sub-path.
 */
export const appUrl = (path: string): string => `#${path.startsWith('/') ? path : `/${path}`}`

/** Go to a page and load the site again (after a reset or restore) */
export function reloadAt(path: string): void {
  window.location.hash = appUrl(path)
  window.location.reload()
}
