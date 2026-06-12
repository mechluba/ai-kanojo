import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

describe('App responsive CSS', () => {
  it('collapses debug definition rows on narrow mobile screens', async () => {
    const css = await readFile(`${process.cwd()}/src/App.css`, 'utf8')

    expect(css).toMatch(/@media \(max-width: 480px\)[\s\S]*dl div[\s\S]*grid-template-columns:\s*1fr/)
  })
})
