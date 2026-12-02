import { loadWritingBody } from '../../content/contentLoader.js';
import { attachImageFallbacks, escapeHtml, sanitizeUrl } from '../../content/markdown.js';

const containerRenderSeq = new WeakMap();

/**
 * Render the Writings index + bookshelf, or a specific essay reader if `slug` is provided.
 * Gracefully falls back to the index view if an unknown slug is requested.
 */
export async function renderWritingsPanel(
  container,
  {
    writingsIndex,
    resume,
    slug = null,
    isStale,
    onSelectSlug,
    onLoadedSlug,
    onClearSlug,
    onUpdateHeader,
  }
) {
  if (!container) return;

  const localRenderId = (containerRenderSeq.get(container) || 0) + 1;
  containerRenderSeq.set(container, localRenderId);

  const isRenderStale = () =>
    Boolean(isStale?.()) || containerRenderSeq.get(container) !== localRenderId;

  if (isRenderStale()) return;

  const posts = Array.isArray(writingsIndex?.posts) ? writingsIndex.posts : [];
  const bookshelf = Array.isArray(resume?.bookshelf) ? resume.bookshelf : [];
  const categories = ['All', ...new Set(posts.map((p) => p.category).filter(Boolean))];

  let activeCategory = 'All';
  let noticeText = '';

  const renderIndex = () => {
    if (isRenderStale()) return;
    onUpdateHeader?.({ kicker: 'FIELD NOTES & ESSAYS', title: 'Writings' });

    const filtered = activeCategory === 'All'
      ? posts
      : posts.filter((p) => p.category === activeCategory);

    const filterHtml = categories
      .map((cat) => {
        const active = cat === activeCategory;
        return `<button class="filter-pill${active ? ' is-active' : ''}" type="button" data-writing-category="${escapeHtml(cat)}" aria-pressed="${active}">${escapeHtml(cat)}</button>`;
      })
      .join('');

    const cardsHtml = filtered.length
      ? filtered
          .map((post) => {
            const cover = sanitizeUrl(post.coverImage, { allowMailto: false });
            const coverHtml = cover
              ? `<img class="writing-card-cover" src="${escapeHtml(cover)}" alt="${escapeHtml(post.title || 'Essay cover')}" loading="lazy" decoding="async" />`
              : '';
            return `
              <button class="writing-card" type="button" data-writing-slug="${escapeHtml(post.slug)}">
                ${coverHtml}
                <div class="writing-card-meta">
                  <span>${escapeHtml(post.category || 'Essay')}</span>
                  ${post.date ? `<span>· ${escapeHtml(post.date)}</span>` : ''}
                  ${post.readTime ? `<span>· ${escapeHtml(post.readTime)}</span>` : ''}
                </div>
                <h3 class="writing-card-title">${escapeHtml(post.title || post.slug)}</h3>
                <p class="writing-card-excerpt">${escapeHtml(post.excerpt || '')}</p>
              </button>
            `;
          })
          .join('')
      : `<div class="panel-card"><p>No writings match this category yet.</p></div>`;

    const bookshelfHtml = bookshelf.length
      ? `
        <section class="panel-section">
          <h3 class="panel-section-title">Camp Bookshelf</h3>
          <div class="bookshelf-list">
            ${bookshelf
              .map(
                (book) => `
                  <div class="bookshelf-item">
                    <div class="resume-item-head">
                      <strong class="resume-role">${escapeHtml(book.title)}</strong>
                      <span class="resume-period">${escapeHtml(book.category || '')}</span>
                    </div>
                    <div class="resume-meta">${escapeHtml(book.author || '')}</div>
                    ${book.note ? `<p class="interest-detail" style="margin-top:6px;">${escapeHtml(book.note)}</p>` : ''}
                  </div>
                `
              )
              .join('')}
          </div>
        </section>
      `
      : '';

    const noticeHtml = noticeText
      ? `<div class="panel-card" role="status" style="margin-bottom:16px; border-color: var(--border-warm);"><p style="margin:0; color: var(--ember-bright);">${escapeHtml(noticeText)}</p></div>`
      : '';

    container.innerHTML = `
      ${noticeHtml}
      <section class="panel-section">
        <div class="filter-bar" role="group" aria-label="Filter writings by category">
          ${filterHtml}
        </div>
        <div class="writings-grid">
          ${cardsHtml}
        </div>
      </section>
      ${bookshelfHtml}
    `;

    attachImageFallbacks(container);

    container.querySelectorAll('[data-writing-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isRenderStale()) return;
        activeCategory = btn.getAttribute('data-writing-category') || 'All';
        noticeText = '';
        renderIndex();
      });
    });

    container.querySelectorAll('[data-writing-slug]').forEach((card) => {
      card.addEventListener('click', () => {
        if (isRenderStale()) return;
        const nextSlug = card.getAttribute('data-writing-slug');
        if (nextSlug) {
          onSelectSlug?.(nextSlug);
        }
      });
    });
  };

  if (!slug) {
    renderIndex();
    return;
  }

  // If slug is not in the indexed writings list, fall back cleanly without triggering a 404 network error
  if (posts.length > 0 && !posts.some((p) => p.slug === slug)) {
    noticeText = `Could not find a dispatch named "${slug}". Showing all writings instead.`;
    onClearSlug?.({ silentRender: true });
    renderIndex();
    return;
  }

  // Reader view for a specific writing slug
  container.innerHTML = `<div class="panel-card"><p style="margin:0; color:var(--text-mist);">Loading writing…</p></div>`;

  try {
    const article = await loadWritingBody(slug);
    if (isRenderStale()) return;

    const indexEntry = posts.find((p) => p.slug === slug) || {};
    const title = article.meta?.title || indexEntry.title || slug;
    const category = article.meta?.category || indexEntry.category || 'Essay';
    const date = article.meta?.date || indexEntry.date || '';
    const readTime = article.meta?.readTime || indexEntry.readTime || '';
    const coverSrc = sanitizeUrl(article.meta?.coverImage || indexEntry.coverImage || '', {
      allowMailto: false,
    });

    onUpdateHeader?.({ kicker: `WRITINGS // ${category.toUpperCase()}`, title });

    container.innerHTML = `
      <article class="writing-article">
        <button class="btn-ghost writing-back-btn no-print" type="button" data-writing-back>
          ← Back to Writings
        </button>
        <div class="writing-card-meta">
          <span>${escapeHtml(category)}</span>
          ${date ? `<span>· ${escapeHtml(date)}</span>` : ''}
          ${readTime ? `<span>· ${escapeHtml(readTime)}</span>` : ''}
        </div>
        <h1 class="writing-article-title">${escapeHtml(title)}</h1>
        ${
          coverSrc
            ? `<img class="writing-cover" src="${escapeHtml(coverSrc)}" alt="${escapeHtml(title)}" loading="eager" decoding="async" />`
            : ''
        }
        <div class="writing-prose">
          ${article.html}
        </div>
      </article>
    `;

    attachImageFallbacks(container);
    onLoadedSlug?.(slug);

    const backBtn = container.querySelector('[data-writing-back]');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        if (isRenderStale()) return;
        onClearSlug?.();
      });
    }
  } catch {
    if (isRenderStale()) return;
    noticeText = `Could not find a dispatch named "${slug}". Showing all writings instead.`;
    onClearSlug?.({ silentRender: true });
    renderIndex();
  }
}
