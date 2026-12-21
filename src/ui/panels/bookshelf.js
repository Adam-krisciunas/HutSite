import { escapeHtml } from '../../content/markdown.js';

export function renderBookshelf(books, posts) {
  const slugs = new Set(posts.map(post => post.slug));
  return `<div class="bookshelf-list">${books.map(book => {
    const title = escapeHtml(book.title);
    const writing = book.writing && slugs.has(book.writing);
    return `
      <div class="bookshelf-item">
        <div class="book-cover" aria-hidden="true">${title}</div>
        <div>
          <strong class="resume-role">${writing
            ? `<a class="interest-link" href="#writings/${encodeURIComponent(book.writing)}">${title} <span aria-hidden="true">→</span></a>`
            : title}</strong>
          ${book.author ? `<div class="resume-meta">${escapeHtml(book.author)}</div>` : ''}
        </div>
      </div>`;
  }).join('')}</div>`;
}
