import { escapeHtml } from '../../content/markdown.js';

export function renderBookshelf(books, posts) {
  const slugs = new Set(posts.map(post => post.slug));
  const hasEssay = book => book.writing && slugs.has(book.writing);
  return `
    <div class="shelf-controls no-print">
      <input type="search" aria-label="Search by title or author" placeholder="Title or author">
      ${books.some(hasEssay) ? '<label><input type="checkbox"> With essays</label>' : ''}
      <output>${bookCount(books.length)}</output>
    </div>
    <div class="bookshelf-list">${books.map((book, index) => {
      const title = escapeHtml(book.title);
      return `
        <div class="bookshelf-item">
          <div class="book-cover" aria-hidden="true">${String(index+1).padStart(2, '0')}</div>
          <div>
            <strong class="resume-role">${hasEssay(book)
              ? `<a class="interest-link" href="#writings/${encodeURIComponent(book.writing)}">${title} <span aria-hidden="true">→</span></a>`
              : title}</strong>
            ${book.author ? `<div class="resume-meta">${escapeHtml(book.author)}</div>` : ''}
          </div>
        </div>`;
    }).join('')}</div>`;
}

const bookCount = count => count === 1 ? '1 book' : `${count} books`;

// Match unaccented names and straight/curly apostrophes without changing display text.
function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\p{M}'’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function bindBookshelf(container) {
  const controls = container.querySelector('.shelf-controls');
  if (!controls) return;
  const search = controls.querySelector('[type=search]');
  const essays = controls.querySelector('[type=checkbox]');
  const output = controls.querySelector('output');
  const rows = Array.from(container.querySelectorAll('.bookshelf-item'), row => ({
    row, text: normalize(row.lastElementChild.textContent), linked: !!row.querySelector('a'),
  }));
  controls.oninput = () => {
    const terms = normalize(search.value).split(' ');
    let count = 0;
    for (const { row, text, linked } of rows) {
      row.hidden = (essays?.checked && !linked) || !terms.every(term => text.includes(term));
      if (!row.hidden) count++;
    }
    output.textContent = count ? bookCount(count) : 'No matches';
  };
  search.onkeydown = e => {
    if (e.key !== 'Escape' || !search.value) return;
    e.preventDefault();
    e.stopPropagation();
    search.value = '';
    controls.oninput();
  };
}
