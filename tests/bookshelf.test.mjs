import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBookshelf } from '../src/ui/panels/bookshelf.js';

test('only published writing makes a book title clickable and no book has a summary', () => {
  const books = [
    { title: 'First', author: 'A & B', writing: 'first', note: 'User note' },
    { title: 'Second', writing: 'missing' },
    { title: 'Third' },
  ];
  const html = renderBookshelf(books, [{ slug: 'first', excerpt: 'Post summary' }]);
  assert.deepEqual(html.match(/href="[^"]+"/g), ['href="#writings/first"']);
  assert.match(html, />First <span/);
  assert.match(html, /A &amp; B/);
  assert.match(html, />Second<\/strong>/);
  assert.match(html, />Third<\/strong>/);
  assert.doesNotMatch(html, /User note|Post summary|missing/);
});
