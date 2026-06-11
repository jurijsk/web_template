import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Engages/releases the drive lock in the already-running dev browser
 * (scripts/browser/dev-browser.ps1, CDP on :9222): injects drive-lock.js into
 * every open scriptable page and calls the requested action. The bottom-left
 * chip stays the human's toggle (click = unlock, click again = re-lock).
 *
 *   npx tsx scripts/browser/lock.ts [lock|unlock|state]
 *
 * The injection lives in the page documents, not in this process — the script
 * exits immediately and the lock stays. A page navigated AFTER the user
 * unlocks loses the injection (and its chip); whoever drives next re-runs
 * this. chrome:// pages (new tab, settings) are not scriptable and are
 * skipped; if no scriptable page exists, one is opened so there is something
 * to drive.
 */

const action = process.argv[2] ?? 'lock'
if (!['lock', 'unlock', 'state'].includes(action)) {
  console.error('usage: npx tsx scripts/browser/lock.ts [lock|unlock|state]')
  process.exit(1)
}
const payload = readFileSync(path.join(import.meta.dirname, 'drive-lock.js'), 'utf8')
  // The file opens with a defensive `;` — strip it so the IIFE parses as an
  // expression under page.evaluate(string).
  .replace(/^\s*;/, '')

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
const scriptable = (url: string) => /^(https?:|about:blank)/.test(url)

for (const context of browser.contexts()) {
  // Covers documents created while this connection lives; already-open pages
  // are handled below via evaluate.
  await context.addInitScript(payload)

  let lockable = context.pages().filter((page) => scriptable(page.url()))
  if (!lockable.length && action === 'lock') {
    const fresh = await context.newPage()
    await fresh.goto('about:blank')
    lockable = [fresh]
  }
  for (const page of context.pages()) {
    if (!scriptable(page.url())) {
      console.log(`skip    ${page.url()} (not scriptable)`)
      continue
    }
    try {
      await page.evaluate('globalThis.__name ||= (f) => f')
      await page.evaluate(payload)
      const state = await page.evaluate(
        (wanted) => {
          const driveLock = (window as unknown as { __driveLock: { lock(): void; unlock(): void; state(): object } }).__driveLock
          if (wanted === 'lock') driveLock.lock()
          if (wanted === 'unlock') driveLock.unlock()
          return driveLock.state()
        },
        action,
      )
      console.log(`${action.padEnd(7)} ${page.url()} -> ${JSON.stringify(state)}`)
    } catch (error) {
      console.log(`error   ${page.url()} ${(error as Error).message}`)
    }
  }
}
await browser.close()
