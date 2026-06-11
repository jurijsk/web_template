/**
 * Drive lock — blocks real user input while an agent drives a visible browser,
 * so a watching human can't accidentally click/scroll/type into a test run.
 * Standalone and framework-free on purpose: NOT part of any extension or app,
 * reusable in any project where driving a browser is a thing.
 *
 * Sideloading:
 *  - Playwright: `context.addInitScript({ path })` → installs on every page,
 *    and the lock state then survives navigation (sessionStorage); plus
 *    `page.evaluate(fileContent)` for a page that's already open.
 *  - Playwright MCP: `--init-script <path>` CLI flag.
 *  - chrome-devtools MCP: pass as `initScript` to navigate_page, or run via
 *    evaluate_script.
 *
 * API (window.__driveLock):
 *  - .lock()   — engage; shows the chip (bottom-left)
 *  - .unlock() — agent-side full teardown: input restored, chip removed
 *  - .state()  — { locked, unlockedByUser } (poll unlockedByUser to notice the
 *                human pulling the handbrake mid-run)
 *
 * The chip is the human's toggle: clicking it while locked unlocks but KEEPS
 * the chip (in an unlocked look) so the human can click again to re-lock.
 * Only agent .unlock() removes the chip.
 *
 * Semantics: any event with isTrusted=true is cancelled in the capture phase —
 * the human AND trusted CDP input (Playwright click/press tools) alike; drive
 * via JS evaluation while locked. The chip is the one trusted exception.
 * Known gap: dragging the native scrollbar thumb isn't JS-cancelable; wheel,
 * trackpad, and keyboard scrolling are blocked.
 */
;(() => {
	if (window.__driveLock) return

	const STORE_KEY = 'drive_lock' // '1' locked · '0' unlocked, chip kept
	const CHIP_ID = 'drive_lock_chip'
	const EVENTS = [
		'wheel', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu',
		'keydown', 'keyup', 'keypress', 'touchstart', 'touchmove', 'touchend',
		'pointerdown', 'pointerup', 'pointermove', 'selectstart', 'dragstart',
	]

	const CHIP_BASE = [
		'all: initial',
		'position: fixed',
		'left: 8px',
		'bottom: 8px',
		'z-index: 2147483647',
		'font: 11px/1.6 system-ui, sans-serif',
		'padding: 3px 9px',
		'border-radius: 6px',
		'opacity: 0.92',
		'cursor: pointer',
		'user-select: none',
	].join(';')

	let locked = false
	let unlockedByUser = false
	let chip = null

	const onChip = (e) => {
		if (!chip) return false
		return e.composedPath ? e.composedPath().includes(chip) : chip.contains(e.target)
	}

	const block = (e) => {
		if (e.isTrusted && !onChip(e)) {
			e.stopImmediatePropagation()
			e.preventDefault()
		}
	}

	const paintChip = () => {
		if (!chip) return
		if (locked) {
			chip.textContent = '🔒 Locked — driven by Claude · click to unlock'
			chip.title = 'An agent is driving this browser. Click to unlock your input.'
			chip.style.cssText = `${CHIP_BASE};background:#7c2d12;color:#fed7aa`
		} else {
			chip.textContent = '🔓 Unlocked · click to lock'
			chip.title = 'Your input is live. Click to hand the browser back to the agent.'
			chip.style.cssText = `${CHIP_BASE};background:#14532d;color:#bbf7d0`
		}
	}

	const showChip = () => {
		const attach = () => {
			if (!chip) {
				chip = document.createElement('div')
				chip.id = CHIP_ID
				chip.addEventListener('click', () => {
					if (locked) {
						unlockedByUser = true
						setLocked(false, { keepChip: true })
					} else {
						setLocked(true)
					}
				})
			}
			if (!document.getElementById(CHIP_ID)) {
				;(document.body ?? document.documentElement).appendChild(chip)
			}
			paintChip()
		}
		if (document.body) attach()
		else document.addEventListener('DOMContentLoaded', attach, { once: true })
	}

	const setLocked = (on, { keepChip = false } = {}) => {
		locked = on
		for (const t of EVENTS) {
			if (on) window.addEventListener(t, block, { capture: true, passive: false })
			else window.removeEventListener(t, block, { capture: true })
		}
		if (on) unlockedByUser = false
		if (on || keepChip) showChip()
		else {
			document.getElementById(CHIP_ID)?.remove()
			chip = null
		}
		try {
			if (on) sessionStorage.setItem(STORE_KEY, '1')
			else if (keepChip) sessionStorage.setItem(STORE_KEY, '0')
			else sessionStorage.removeItem(STORE_KEY)
		} catch { /* sandboxed page: works, just won't survive navigation */ }
	}

	window.__driveLock = {
		lock: () => setLocked(true),
		unlock: () => setLocked(false),
		state: () => ({ locked, unlockedByUser }),
	}

	// Installed as an init script: restore the pre-navigation state.
	try {
		const stored = sessionStorage.getItem(STORE_KEY)
		if (stored === '1') setLocked(true)
		else if (stored === '0') setLocked(false, { keepChip: true })
	} catch { /* ignore */ }
})()
