// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { RecruitNotice } from './recruit-notice'

vi.mock('#/components/link', () => ({
  Link: ({ children, to }: any) => <a href={String(to)}>{children}</a>,
}))

afterEach(cleanup)

test.each([
  [1, 'Recruit 4 more members'],
  [3, 'Recruit 2 more members'],
  [4, 'Recruit 1 more member '],
])('a team of %i is told: %s', (memberCount, expected) => {
  const { container } = render(<RecruitNotice memberCount={memberCount} />)
  expect(container.textContent).toContain(expected)
})

test.each([5, 7])('a team of %i has nothing to recruit', (memberCount) => {
  const { container } = render(<RecruitNotice memberCount={memberCount} />)
  expect(container.innerHTML).toBe('')
})
