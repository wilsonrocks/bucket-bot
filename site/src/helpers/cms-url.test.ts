import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { PAGE_URL_PATTERN } from '../../../backend/logic/pages/reserved-paths'
import { CMS_URL_PATTERN, isPossibleCmsUrl } from './cms-url'

describe('CMS_URL_PATTERN', () => {
  it('matches the backend page URL pattern', () => {
    expect(CMS_URL_PATTERN.source).toBe(PAGE_URL_PATTERN.source)
  })

  it('matches the page_version_url_check constraint', () => {
    const schema = readFileSync(fileURLToPath(new URL('../../../db/schema.sql', import.meta.url)), 'utf8')
    const constraint = schema.match(/page_version_url_check CHECK \(\(url ~ '([^']+)'/)
    expect(constraint).not.toBeNull()
    // RegExp escapes "/" in .source, so compare through RegExp rather than as raw text.
    expect(new RegExp(constraint![1]!).source).toBe(CMS_URL_PATTERN.source)
  })
})

describe('isPossibleCmsUrl', () => {
  it.each(['/how-it-works', '/guides/new-players', '/a', '/2026', '/admin', '/wp-login'])('accepts %s', (path) => {
    expect(isPossibleCmsUrl(path)).toBe(true)
  })

  it.each([
    '/',
    '/admin.php',
    '/admin/',
    '/admin/config.php',
    '/cgi-bin/',
    '/bin/screenconnect.clientsetup.msi',
    '/.env',
    '/wp_admin',
    '/double--hyphen',
    '/-leading',
    '/trailing-',
    '//empty-segment',
    '/How-It-Works',
  ])('rejects %s', (path) => {
    expect(isPossibleCmsUrl(path)).toBe(false)
  })
})
