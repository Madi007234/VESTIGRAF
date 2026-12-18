import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const read = path => readFileSync(new URL('../node-red/' + path, import.meta.url), 'utf8')
const flow = JSON.parse(read('flows.json'))
const action = flow.find(node => node.type === 'function')
const run = new (Object.getPrototypeOf(async function () {}).constructor)('context', 'global', 'node', action.func)

function harness(responses) {
  const calls = []
  const logs = []
  const state = new Map()
  const post = async (stage, body) => {
    calls.push([stage, body])
    const response = responses.shift()
    if (response instanceof Error) throw response
    return response
  }
  const globals = {get: key => key === 'post' ? post : undefined}
  const node = {log: text => logs.push(text), warn: text => logs.push(text)}
  return {tick: () => run(state, globals, node), calls, logs, state}
}

test('Node-RED polls every 30 seconds and keeps the gateway credentials separate', () => {
  const inject = flow.find(node => node.type === 'inject')
  assert.equal(inject.repeat, '30')
  assert.deepEqual(inject.wires, [[action.id]])
  const compose = read('compose.yaml')
  assert.match(compose, /^\s+image: nodered\/node-red:[^\s]+@sha256:[a-f0-9]{64}$/m)
  assert.doesNotMatch(compose, /TELEGRAM_(BOT_TOKEN|CHAT_ID)|^\s+ports:/m)
  assert.match(compose, /EVIDENCE_GATEWAY_TOKEN/)
  const settings = read('settings.cjs')
  assert.match(settings, /httpAdminRoot: false/)
  assert.match(settings, /httpNodeRoot: false/)
  assert.match(settings, /redirect: 'error'/)
})

test('Node-RED sends a reply only for the same prepared update', async () => {
  const h = harness([{pending:true, update_id:17},{ready:true, update_id:17},{acknowledged:true, update_id:17}])
  await h.tick()
  assert.deepEqual(h.calls, [['poll', {}], ['search', {update_id:17}], ['reply', {update_id:17}]])
  assert.deepEqual(h.logs, ['reply acknowledged'])
})

test('Node-RED does not send for empty, malformed or unprepared updates', async () => {
  const samples = [
    [[{pending:false}], ['poll']],
    [[{pending:true, update_id:-1}], ['poll']],
    [[{pending:true, update_id:17},{ready:true, update_id:18}], ['poll','search']],
    [[{pending:true, update_id:17},{ready:false, update_id:17}], ['poll','search']]
  ]
  for (const [input, stages] of samples) {
    const h = harness(input)
    await h.tick()
    assert.deepEqual(h.calls.map(([stage]) => stage), stages)
    assert.equal(h.state.get('busy'), false)
  }
})

test('Node-RED serializes updates and does not log gateway errors verbatim', async () => {
  const h = harness([new Error('upstream response contains untrusted details'), {pending:false}])
  const first = h.tick()
  await h.tick()
  await first
  assert.equal(h.calls.length, 1)
  assert.deepEqual(h.logs, ['poll failed'])
  await h.tick()
  assert.equal(h.calls.length, 2)
})
