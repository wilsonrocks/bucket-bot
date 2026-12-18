// Copy of PAGE_URL_PATTERN in backend/logic/pages/reserved-paths.ts (site/ can't
// import backend code), which matches page_version_url_check in the DB.
// cms-url.test.ts fails if the copies drift apart.
export const CMS_URL_PATTERN = /^(\/[a-z0-9]+(-[a-z0-9]+)*)+$/

/**
 * Whether `path` could be the URL of a CMS page, current or moved. Every page
 * and page version URL has this shape, so a path that fails can 404 without
 * a DB lookup. Junk such as /admin/config.php or /cgi-bin/ from bot scans is
 * rejected here.
 */
export function isPossibleCmsUrl(path: string): boolean {
  return CMS_URL_PATTERN.test(path)
}
