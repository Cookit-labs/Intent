import { describe, expect, it } from 'vitest'

import { destination, isAllowed, siteOf } from '../address'

describe('browser address', () => {
  it('opens a site, always over https', () => {
    expect(destination(' jup.ag ')).toBe('https://jup.ag')
    expect(destination('http://app.uniswap.org/swap?a=1')).toBe('https://app.uniswap.org/swap?a=1')
    expect(destination('HTTPS://example.com:8443/x')).toBe('https://example.com:8443/x')
  })

  it('searches for anything else', () => {
    for (const typed of ['best swap', '3.5', 'uniswap', 'javascript:alert(1)', 'a@evil.com']) {
      expect(destination(typed)).toBe(`https://duckduckgo.com/?q=${encodeURIComponent(typed)}`)
    }
    expect(destination('  ')).toBeUndefined()
  })

  it('names the real site, not what an address pretends to be', () => {
    expect(siteOf('https://www.jup.ag/swap')).toBe('jup.ag')
    expect(siteOf('https://jup.ag@evil.com/jup.ag')).toBe('evil.com')
    expect(siteOf('https://evil.com?x=@jup.ag')).toBe('evil.com')
    expect(siteOf('https://jup.ag.evil.com:444#jup.ag')).toBe('jup.ag.evil.com')
  })

  it('refuses links that leave the browser or are not encrypted', () => {
    for (const url of [
      'http://a.com',
      'intent://a',
      'file:///a',
      'javascript:1',
      'data:text/html,a',
    ]) {
      expect(isAllowed(url)).toBe(false)
    }
    expect(isAllowed('https://a.com')).toBe(true)
    expect(isAllowed('about:blank')).toBe(true)
  })
})
