const SEARCH = 'https://duckduckgo.com/?q='

/** A name with a dot and a real ending, such as `jup.ag/swap`. */
const SITE = /^(?:[\p{L}\p{N}-]+\.)+\p{L}[\p{L}\p{N}-]+(?::\d+)?(?:[/?#]\S*)?$/u

/** Where to go for what was typed: the site itself, always over https, or a search for the words. */
export function destination(typed: string): string | undefined {
  const text = typed.trim()
  if (text === '') return undefined
  const site = text.replace(/^https?:\/\//i, '')
  return SITE.test(site) ? `https://${site}` : SEARCH + encodeURIComponent(text)
}

/** The site a page belongs to, which is what tells a real app from a copy. */
export function siteOf(url: string): string {
  const site = /^https?:\/\/(?:[^/?#]*@)?([^/?#:]+)/i.exec(url)?.[1] ?? url
  return site.toLowerCase().replace(/^www\./, '')
}

/** Whether a page may load. The rest would leave the browser, or load without encryption. */
export const isAllowed = (url: string): boolean => /^(?:https:|blob:https:|about:)/i.test(url)
