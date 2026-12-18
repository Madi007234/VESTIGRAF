import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const run = (...args) => execFileSync(process.execPath, ['src/cli.js', ...args], {
  cwd: root, encoding: 'utf8', timeout: 15000
})
const lf = value => value.replace(/\r\n/g, '\n')
const content = value => lf(value)
  .replace(/SHA-256: [0-9a-f]{64}/g, 'SHA-256: <snapshot hash>')
  .replace(/<code>[0-9a-f]{64}<\/code>/g, '<code>snapshot hash</code>')
const read = file => readFile(join(root, file), 'utf8')

test('the README offline demo finds two sample posts and reproduces a verifiable report', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'workbench-readme-'))
  try {
    const result = JSON.parse(run(
      'search', 'public transport', '--telegram-archive',
      'examples/telegram-public-demo.json', '--offline', '--limit', '2'
    ))
    assert.equal(result.mode, 'offline')
    assert.equal(result.items.length, 2)
    const recorded = JSON.parse(await read('docs/demo/search.json'))
    // Git checkout may normalize fixture line endings, changing its bytes and hash.
    const withoutHash = report => ({
      ...report, items: report.items.map(({ archive_id, ...item }) => item)
    })
    assert.deepEqual(withoutHash(result), withoutHash(recorded))

    const input = 'examples/transit/case.json'
    const output = join(temp, 'readme-demo')
    run('analyze', input, output)
    assert.match(run('verify', input, join(output, 'manifest.json')), /Integrity verified/)
    for (const file of ['report.md', 'report.html']) {
      const generated = await readFile(join(output, file), 'utf8')
      assert.equal(content(generated), content(await read('docs/demo/' + file)), file)
    }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
