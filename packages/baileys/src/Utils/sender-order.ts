import { type BinaryNode, isJidGroup, isJidStatusBroadcast } from '../WABinary'
import type { MessageType } from './offline-node-processor'

// Reserve the sender's place before the offline queue can yield to a live stanza.
export function makeSenderOrder(isOpen: () => boolean) {
	const tails = new Map<string, Promise<void>>()
	const pending = new Set<() => void>()
	let closed = false

	function reserve(type: MessageType, node: BinaryNode) {
		if (closed || (type !== 'message' && type !== 'status')) return
		const { from, participant, offline } = node.attrs
		if (!from || !participant || (!isJidGroup(from) && !isJidStatusBroadcast(from))) return

		const key = JSON.stringify([from, participant])
		const previous = tails.get(key)
		if (!offline && !previous) return

		let release!: () => void
		const tail = new Promise<void>(resolve => {
			release = resolve
		})
		tails.set(key, tail)
		pending.add(release)

		return async (run: () => Promise<void>) => {
			try {
				if (previous) await previous
				if (!closed && isOpen()) await run()
			} finally {
				if (tails.get(key) === tail) tails.delete(key)
				pending.delete(release)
				release()
			}
		}
	}

	function close() {
		closed = true
		for (const release of pending) release()
		pending.clear()
		tails.clear()
	}

	return { reserve, close }
}
