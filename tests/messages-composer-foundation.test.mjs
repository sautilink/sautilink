import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('native Messages composer uses the upward send icon and original transport controls', async () => {
 const ui=await read('src/native-messages-presentation.js'),css=await read('app/assets/messages-composer.css');
 assert.match(ui,/memberIcon\('send-up'\)/);
 assert.match(ui,/target\.files=capture\.files/);
 assert.match(ui,/target\.dispatchEvent\(new Event\('change'/);
 assert.match(css,/background:var\(--native-blue\)/);
 assert.match(css,/max-height:132px/);
 assert.doesNotMatch(ui,/fetch\(|getUserMedia|requestSubmit/);
});

test('Messages composer override remains scoped to the Messages surface', async () => {
  const css = (await read('app/assets/messages-composer.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = css
    .split('{')
    .slice(0, -1)
    .map((part) => part.split('}').pop().trim())
    .filter((selector) => selector && !selector.startsWith('@'));

  for (const selector of selectors) {
    assert.ok(
      selector.includes('#messages-surface') || selector.includes('from') || selector.includes('to'),
      `unscoped Messages composer selector: ${selector}`,
    );
  }
});
