const test = require('node:test');
const assert = require('node:assert/strict');
const { pack } = require('../tools/pack.cjs');

test('portable edition includes the browser code, fonts, artwork and notices', () => {
  const html = pack();
  assert.doesNotMatch(html, /<script [^>]*src=|<link rel="stylesheet"|src="cove.svg"/);
  assert.equal(html.match(/data:font\/woff2;base64,/g).length, 2);
  assert.match(html, /data:image\/svg\+xml;base64,/);
  assert.match(html, /MIT License/);
  assert.match(html, /The DM Sans Project Authors/);
  assert.match(html, /The Fraunces Project Authors/);
  assert.equal(html.match(/<script>/g).length, 5);
});

test('postcards contain the score alone, even if given a full URL', () => {
  const code = 'c1-IU4W5BsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMBE';
  const html = pack('https://example.test/?private=42#' + code);
  assert.ok(html.includes('data-postcard="' + code + '"'));
  assert.doesNotMatch(html, /example\.test|private=42/);
  assert.throws(() => pack('not-a-loop'), /complete Cove code/);
});
