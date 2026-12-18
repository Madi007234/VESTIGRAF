import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const w = JSON.parse(read('../workflows/evidence-telegram.json'));
const urls = w.nodes.filter(n => n.type.endsWith('.httpRequest'));

test('import starts inactive, with a bounded schedule and execution logging off', () => {
  assert.equal(w.active, false);
  assert.equal(w.settings.saveManualExecutions, false);
  assert.equal(w.settings.saveDataErrorExecution, 'none');
  assert.equal(w.settings.saveDataSuccessExecution, 'none');
  assert.equal(w.nodes.find(n=>n.type.endsWith('.scheduleTrigger')).parameters.rule.interval[0].expression, '*/30 * * * * *');
});
test('only a pending update and ready result reach the reply', () => {
  const edge = (name, index) => w.connections[name].main[index].map(e=>e.node);
  assert.deepEqual(edge('Manual check', 0), ['Poll for one update']);
  assert.deepEqual(edge('Every 30 seconds', 0), ['Poll for one update']);
  assert.deepEqual(edge('Poll for one update', 0), ['Has pending update?']);
  assert.deepEqual(edge('Has pending update?', 0), ['Run the search']);
  assert.deepEqual(edge('Has pending update?', 1), []);
  assert.deepEqual(edge('Run the search', 0), ['Search result is ready?']);
  assert.deepEqual(edge('Search result is ready?', 0), ['Send authorized reply']);
  assert.deepEqual(edge('Search result is ready?', 1), []);
  const predicates = w.nodes.filter(n=>n.type.endsWith('.if')).map(n=>n.parameters.conditions.conditions[0]);
  assert.deepEqual(predicates.map(x=>x.leftValue),['={{ $json.pending }}','={{ $json.ready }}']);
  assert.ok(predicates.every(x=>x.operator.operation==='true'));
});
test('requests use the local gateway bearer contract and only update IDs', () => {
  assert.deepEqual(urls.map(n=>n.parameters.url), ['http://gateway:3098/poll','http://gateway:3098/search','http://gateway:3098/reply']);
  for(const {parameters:p} of urls){
    assert.equal(p.method,'POST');
    assert.equal(p.specifyBody,'json');
    assert.deepEqual(p.headerParameters.parameters,[{name:'Authorization',value:'={{ "Bearer " + $env.EVIDENCE_GATEWAY_TOKEN }}'}]);
  }
  assert.equal(urls[0].parameters.jsonBody,'{}');
  assert.ok(urls.slice(1).every(n=>n.parameters.jsonBody==='={{ JSON.stringify({ update_id: $json.update_id }) }}'));
  assert.doesNotMatch(JSON.stringify(w),/TELEGRAM_(?:BOT_TOKEN|CHAT_ID)/);
});
for (const [label, ending] of [['LF', '\n'], ['CRLF', '\r\n']]) {
 test(`stack isolates the gateway and publishes only loopback n8n with ${label}`, () => {
  const compose = read('../compose.yaml').replace(/\r?\n/g, ending);
  const [gateway, n8n] = compose.split(/\r?\n  n8n:\r?\n/);
  assert.ok(gateway && n8n, 'expected distinct gateway and n8n blocks');
  assert.doesNotMatch(gateway,/^\s+ports:/m);
  assert.match(gateway,/EVIDENCE_GATEWAY_HOST: 0\.0\.0\.0/);
  assert.match(gateway,/EVIDENCE_GATEWAY_PORT: "3098"/);
  assert.match(gateway,/EVIDENCE_STATE_FILE: \/state\/offset\.json/);
  assert.match(n8n,/127\.0\.0\.1:5678:5678/);
  assert.match(n8n,/image: docker\.n8n\.io\/n8nio\/n8n:\d+\.\d+\.\d+/);
  assert.doesNotMatch(n8n,/TELEGRAM_(?:BOT_TOKEN|CHAT_ID)/);
  assert.match(read('../Dockerfile.bot'),/USER node/);
  assert.match(read('../.gitignore'),/^\.env$/m);
});
}
