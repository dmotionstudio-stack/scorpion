import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTable, rank, phase, installApp } from '../src/main/winget.js';

const TABLE = ['\r   - \r', 'Name                 Id                      Version Match                Source\r', '-'.repeat(80) + '\r',
  'Stremio (Beta)       Stremio.Stremio.Beta    5.0.31  Moniker: stremio     winget\r', 'Stremio Kai          Allecsc.StremioKai      4.6.2   Tag: stremio         winget\r',
  'Stremio              Stremio.Stremio         4.4.181 ProductCode: stremio winget\r', ''].join('\n');

test("winget's table is read by its columns, whatever language the titles are in", () => {
  const rows = parseTable(TABLE);
  assert.deepEqual(rows.map((r) => r.id), ['Stremio.Stremio.Beta', 'Allecsc.StremioKai', 'Stremio.Stremio']);
  assert.deepEqual(rows[2], { name: 'Stremio', id: 'Stremio.Stremio', version: '4.4.181' });
  assert.equal(parseTable(TABLE.replace('Name ', 'Nom  ').replace('Match ', 'Corr. ')).length, 3);
  assert.deepEqual(parseTable('No package found matching input criteria.'), []);
});

test('the program itself comes before its beta and what others made of it', () => {
  assert.equal(rank(parseTable(TABLE), 'stremio')[0].id, 'Stremio.Stremio');
  assert.equal(rank(parseTable(TABLE), 'Stremio (Beta)')[0].id, 'Stremio.Stremio.Beta');
});

test('what it is doing, in words', () => {
  assert.match(phase('Downloading https://dl.strem.io/x.exe'), /installer/);
  assert.equal(phase('  ██████▒▒▒▒  12.0 MB / 96.4 MB'), 'Downloading: 12.0 MB of 96.4 MB');
  assert.match(phase('Starting package install...'), /permission/);
  assert.equal(phase('   \\ '), null);
});

test('an id that is not one never reaches winget', async () => {
  for (const id of ['', 'x; calc', '--override', 'a b', '$(x)']) await assert.rejects(installApp({ id }), /find_apps/, id);
});
