import { describe, expect, it } from 'vitest'
import { saveMessage } from './saveFile'

const AGENTS = {
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0',
}
const EMBEDDED = {
  codeTab: `${AGENTS.chrome.replace('Safari/537.36', 'Claude/1.0 Electron/37.0.0 Safari/537.36')}`,
  instagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22H20 Instagram 400.0.0',
  webView: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
}

describe('what a save says', () => {
  it('in a browser of its own, where the file went', () => {
    // Safari has no save dialog for pages, so every save there is a download. It used to say to open the app in Safari.
    for (const [name, agent] of Object.entries(AGENTS)) expect(saveMessage('downloaded', 'pot.stl', agent), name).toBe('Saved pot.stl to your Downloads.')
    expect(saveMessage('saved', 'pot.stl', AGENTS.chrome)).toBe('Saved pot.stl.')
  })

  it('inside another app, what to do if nothing came', () => {
    for (const [name, agent] of Object.entries(EMBEDDED)) expect(saveMessage('downloaded', 'pot.stl', agent), name).toMatch(/^Download requested for pot\.stl\. If no file appears, open Growth Studio in Chrome or Safari\.$/)
  })
})
