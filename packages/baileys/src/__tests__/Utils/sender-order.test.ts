import { makeSenderOrder } from '../../Utils/sender-order'

const stanza = (offline = false, participant = '1@lid', from = '2@g.us') => ({
	tag: 'message',
	attrs: { from, participant, ...(offline ? { offline: '1' } : {}) }
})

describe('sender order', () => {
	it('leaves unrelated participants, groups and non-message traffic independent', () => {
		const order = makeSenderOrder(() => true)
		order.reserve('message', stanza(true))
		expect(order.reserve('message', stanza(false, '3@lid'))).toBeUndefined()
		expect(order.reserve('message', stanza(false, '1@lid', '4@g.us'))).toBeUndefined()
		expect(order.reserve('receipt', stanza(true))).toBeUndefined()
		expect(order.reserve('message', stanza(true, '1@lid', '2@lid'))).toBeUndefined()
		order.close()
	})

	it('releases live work after a failed handler and removes the idle tail', async () => {
		const order = makeSenderOrder(() => true)
		const first = order.reserve('message', stanza(true))!
		const second = order.reserve('message', stanza())!
		let done = false
		const live = second(async () => {
			done = true
		})
		expect(done).toBe(false)
		await expect(
			first(async () => {
				throw new Error('failed')
			})
		).rejects.toThrow('failed')
		await live
		expect(done).toBe(true)
		expect(order.reserve('message', stanza())).toBeUndefined()
	})

	it('drops waiting work on disconnect even when the offline handler never starts', async () => {
		const order = makeSenderOrder(() => true)
		order.reserve('message', stanza(true))
		const live = order.reserve('message', stanza())!(async () => {
			throw new Error('closed socket ran')
		})
		order.close()
		await live
	})

	it('preserves the order of a large backlog and live arrivals', async () => {
		const order = makeSenderOrder(() => true)
		const calls: number[] = []
		const run = Array.from({ length: 1000 }, (_, i) => order.reserve('message', stanza(i < 900))!)
		await Promise.all(
			run.reverse().map((task, i) =>
				task(async () => {
					calls.push(999 - i)
				})
			)
		)
		expect(calls).toEqual(Array.from({ length: 1000 }, (_, i) => i))
	})
})
