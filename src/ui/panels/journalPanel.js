import { loadWritingBody } from '../../content/contentLoader.js';
import { attachImageFallbacks, escapeHtml, sanitizeUrl } from '../../content/markdown.js';
import { renderLogbookPage } from './logbookPage.js';
import { renderResumePanel } from './resumePanel.js';

const containerRenderSeq = new WeakMap();

function padPage(num) {
  return String(num).padStart(2, '0');
}

/**
 * Render the Leather Field Journal as a multi-page book:
 *   - Page 0 (toc): Table of Contents
 *   - Pages 1..N (writing:<slug>): Essays & Field Notes
 *   - Work history
 *   - Camp Bookshelf (if present)
 *   - Final page: Trail Logbook
 *
 * Returns a small controller with `dispose()` to clean up keyboard page-turn listeners.
 */
export function renderJournalPanel(
  container,
  {
    resume,
    site,
    writingsIndex,
    initialPage = 'toc',
    isStale,
    onPageChange,
    onUpdateHeader,
  }
) {
  if (!container) return { dispose() {} };

  const posts = Array.isArray(writingsIndex?.posts) ? writingsIndex.posts : [];
  const bookshelf = Array.isArray(resume?.bookshelf) ? resume.bookshelf : [];
  const categories = ['All', ...new Set(posts.map((p) => p.category).filter(Boolean))];

  // Build ordered book pages
  const pages = [
    { id: 'toc', kind: 'toc', pageNum: 0, title: 'Table of Contents' },
  ];

  posts.forEach((post, idx) => {
    const postTitle = post.title || post.slug;
    pages.push({
      id: `writing:${post.slug}`,
      kind: 'writing',
      slug: post.slug,
      post,
      pageNum: idx + 1,
      title: postTitle,
    });
  });

  const resumeIdx = pages.length;
  pages.push({ id: 'resume', kind: 'resume', pageNum: resumeIdx, title: 'Work history' });

  if (bookshelf.length > 0) {
    pages.push({
      id: 'bookshelf',
      kind: 'bookshelf',
      pageNum: pages.length,
      title: 'Camp Bookshelf',
    });
  }

  pages.push({
    id: 'logbook',
    kind: 'logbook',
    pageNum: pages.length,
    title: 'Trail Logbook',
  });

  const totalContentPages = pages.length - 1; // exclude TOC from "Page X of Y"

  let currentIdx = Math.max(
    0,
    pages.findIndex((p) => p.id === initialPage)
  );
  let activeCategory = 'All';
  let turnDir = 'none'; // 'forward' | 'backward' | 'none'
  let noticeText = '';
  let disposed = false;

  // Handle unknown writing slug gracefully on TOC
  if (
    typeof initialPage === 'string' &&
    initialPage.startsWith('writing:') &&
    currentIdx === 0 &&
    pages[0].id !== initialPage
  ) {
    const missingSlug = initialPage.slice('writing:'.length);
    noticeText = `Could not find a journal entry named "${missingSlug}". Showing the Table of Contents.`;
  }

  const goToIndex = (nextIdx, { silentHash = false, notice = '' } = {}) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, nextIdx));
    if (clamped === currentIdx && turnDir !== 'none') return;
    turnDir = clamped > currentIdx ? 'forward' : clamped < currentIdx ? 'backward' : 'none';
    currentIdx = clamped;
    noticeText = notice;
    const page = pages[currentIdx];
    if (!silentHash) {
      onPageChange?.(page);
    }
    renderCurrentPage();
    container.scrollTop = 0;
    container.focus({ preventScroll: true });
  };

  const buildShell = (page, innerHtml) => {
    const prevPage = currentIdx > 0 ? pages[currentIdx - 1] : null;
    const nextPage = currentIdx < pages.length - 1 ? pages[currentIdx + 1] : null;

    const animClass =
      turnDir === 'forward'
        ? ' journal-sheet--forward'
        : turnDir === 'backward'
          ? ' journal-sheet--backward'
          : '';

    return `
      <div class="journal-book">
        ${page.kind === 'toc' ? '' : `
          <nav class="journal-folio-bar no-print" aria-label="Journal pages">
            <button class="journal-tab" type="button" data-journal-page="0">← Contents</button>
            <span class="journal-folio-num">Page ${padPage(page.pageNum)} of ${padPage(totalContentPages)}</span>
            ${page.kind === 'writing' ? '<span class="read-progress" aria-hidden="true"></span>' : ''}
          </nav>`}

        <div class="journal-sheet${animClass}" data-journal-current="${escapeHtml(page.id)}">
          <div class="journal-spine" aria-hidden="true"></div>
          <div class="journal-page-content" data-journal-content>
            ${innerHtml}
          </div>
        </div>

        <footer class="journal-turn-bar no-print" aria-label="Turn journal pages">
          <button
            class="btn-ghost journal-turn-btn"
            type="button"
            data-journal-prev
            ${prevPage ? '' : 'disabled'}
          >
            <span class="journal-turn-dir">← Previous</span>
            <span class="journal-turn-title">${prevPage ? escapeHtml(prevPage.title) : 'Front Cover'}</span>
          </button>

          ${
            page.kind !== 'toc'
              ? `<button class="btn-ghost journal-toc-btn" type="button" data-journal-page="0">Contents</button>`
              : `<span class="journal-folio-hint">Use ← / → keys to turn pages</span>`
          }

          <button
            class="btn-ghost journal-turn-btn journal-turn-btn--next"
            type="button"
            data-journal-next
            ${nextPage ? '' : 'disabled'}
          >
            <span class="journal-turn-dir">Next →</span>
            <span class="journal-turn-title">${nextPage ? escapeHtml(nextPage.title) : 'Back Cover'}</span>
          </button>
        </footer>
      </div>
    `;
  };

  const bindShellControls = () => {
    container.querySelectorAll('[data-journal-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-journal-page'));
        if (Number.isInteger(idx)) goToIndex(idx);
      });
    });

    const prevBtn = container.querySelector('[data-journal-prev]');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (currentIdx > 0) goToIndex(currentIdx - 1);
      });
    }

    const nextBtn = container.querySelector('[data-journal-next]');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (currentIdx < pages.length - 1) goToIndex(currentIdx + 1);
      });
    }
  };

  const renderTocHtml = () => {
    const filteredPosts =
      activeCategory === 'All'
        ? posts
        : posts.filter((p) => p.category === activeCategory);

    const filterHtml =
      categories.length > 2
        ? `
          <div class="filter-bar" role="group" aria-label="Filter writings by category" style="margin-bottom: 14px;">
            ${categories
              .map((cat) => {
                const active = cat === activeCategory;
                return `<button class="filter-pill${active ? ' is-active' : ''}" type="button" data-journal-cat="${escapeHtml(cat)}" aria-pressed="${active}">${escapeHtml(cat)}</button>`;
              })
              .join('')}
          </div>
        `
        : '';

    const writingRowsHtml = filteredPosts.length
      ? filteredPosts
          .map((post) => {
            const pageIdx = pages.findIndex((p) => p.id === `writing:${post.slug}`);
            const pNum = pageIdx >= 0 ? padPage(pages[pageIdx].pageNum) : '--';
            return `
              <button class="journal-toc-row" type="button" data-journal-page="${pageIdx}">
                <span class="entry-mark" data-subject="${post.category === 'Books' && pageIdx % 2 === 0 ? 'Moon' : escapeHtml(post.category)}" aria-hidden="true"></span>
                <span class="journal-toc-main">
                  <span class="journal-toc-title">${escapeHtml(post.title || post.slug)}</span>
                  <span class="journal-toc-meta">
                    ${escapeHtml(post.category || 'Essay')}
                    ${post.date ? ` · ${escapeHtml(post.date)}` : ''}
                    ${post.readTime ? ` · ${escapeHtml(post.readTime)}` : ''}
                  </span>
                  ${post.excerpt ? `<span class="journal-toc-excerpt">${escapeHtml(post.excerpt)}</span>` : ''}
                </span>
                <span class="journal-toc-dots" aria-hidden="true"></span>
                <span class="journal-toc-page">p. ${pNum}</span>
              </button>
            `;
          })
          .join('')
      : `<p class="interest-detail">No entries in this category yet.</p>`;

    const bookshelfIdx = pages.findIndex((p) => p.id === 'bookshelf');
    const bookshelfRowHtml =
      bookshelfIdx >= 0
        ? `
          <div class="journal-toc-section">
            <h4 class="journal-toc-heading">Appendix</h4>
            <button class="journal-toc-row" type="button" data-journal-page="${bookshelfIdx}">
              <span class="journal-toc-main">
                <span class="journal-toc-title">Camp Bookshelf</span>
                <span class="journal-toc-meta">${bookshelf.length} books &amp; field reading notes</span>
              </span>
              <span class="journal-toc-dots" aria-hidden="true"></span>
              <span class="journal-toc-page">p. ${padPage(pages[bookshelfIdx].pageNum)}</span>
            </button>
          </div>
        `
        : '';

    const logbookIdx = pages.findIndex((p) => p.id === 'logbook');
    const logbookRowHtml =
      logbookIdx >= 0
        ? `
          <div class="journal-toc-section">
            <h4 class="journal-toc-heading">Camp Register</h4>
            <button class="journal-toc-row journal-toc-row--featured" type="button" data-journal-page="${logbookIdx}">
              <span class="journal-toc-main">
                <span class="journal-toc-title">Trail Logbook</span>
                <span class="journal-toc-meta">Sign the shared visitor register &amp; read notes left at camp</span>
              </span>
              <span class="journal-toc-dots" aria-hidden="true"></span>
              <span class="journal-toc-page">p. ${padPage(pages[logbookIdx].pageNum)}</span>
            </button>
          </div>
        `
        : '';

    const noticeHtml = noticeText
      ? `<div class="panel-card" role="status" style="margin-bottom:14px; border-color: var(--border-warm);"><p style="margin:0; color: var(--ember-bright);">${escapeHtml(noticeText)}</p></div>`
      : '';

    return `
      <div class="journal-toc">
        ${noticeHtml}
        <div class="journal-toc-section">
          <div class="journal-toc-heading-row">
            <h4 class="journal-toc-heading">Writing</h4>
            <span class="resume-meta">${filteredPosts.length} ${filteredPosts.length === 1 ? 'entry' : 'entries'}</span>
          </div>
          ${filterHtml}
          <div class="journal-toc-list">
            ${writingRowsHtml}
          </div>
        </div>

        <div class="journal-toc-section">
          <h4 class="journal-toc-heading">About the author</h4>
          <button class="journal-toc-row" type="button" data-journal-page="${resumeIdx}" data-work-history>
            <span class="journal-toc-main">
              <span class="journal-toc-title">Work history</span>
              <span class="journal-toc-meta">${escapeHtml(resume?.headline || 'Experience')}</span>
            </span>
            <span class="journal-toc-dots" aria-hidden="true"></span>
            <span class="journal-toc-page">p. ${padPage(resumeIdx)}</span>
          </button>
        </div>
        ${bookshelfRowHtml}
        ${logbookRowHtml}
      </div>
    `;
  };

  const renderBookshelfHtml = () => `
    <div class="journal-bookshelf">
      <span class="panel-kicker">READING LOG</span>
      <h3 class="resume-headline" style="margin:4px 0 14px;">Camp Bookshelf</h3>
      <div class="bookshelf-list">
        ${bookshelf.map(book => {
          const essay = posts.find(post => post.slug === book.writing);
          const note = book.note || essay?.excerpt;
          return `
            <div class="bookshelf-item">
              <div class="book-cover" aria-hidden="true">${escapeHtml(book.title)}</div>
              <div>
                <div class="resume-item-head">
                  <strong class="resume-role">${escapeHtml(book.title)}</strong>
                  <span class="resume-period">${escapeHtml(essay?.readTime || book.category || '')}</span>
                </div>
                <div class="resume-meta">${escapeHtml(book.author || '')}</div>
                ${note ? `<p class="interest-detail">${escapeHtml(note)}</p>` : ''}
                ${essay ? `<a class="interest-link" href="#writings/${encodeURIComponent(essay.slug)}">Read notes <span aria-hidden="true">→</span></a>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  const renderCurrentPage = async () => {
    const localRenderId = (containerRenderSeq.get(container) || 0) + 1;
    containerRenderSeq.set(container, localRenderId);

    const isRenderStale = () =>
      disposed || Boolean(isStale?.()) || containerRenderSeq.get(container) !== localRenderId;

    if (isRenderStale()) return;

    const page = pages[currentIdx];

    if (page.kind === 'toc') {
      onUpdateHeader?.({
        kicker: 'After the Treeline',
        title: 'Field Journal',
      });
      container.innerHTML = buildShell(page, renderTocHtml());
      bindShellControls();
      container.querySelectorAll('[data-journal-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCategory = btn.getAttribute('data-journal-cat') || 'All';
          turnDir = 'none';
          renderCurrentPage();
          const selected = container.querySelector('[data-journal-cat][aria-pressed="true"]');
          selected?.focus({ preventScroll: true });
        });
      });
      container.scrollTop = 0;
      return;
    }

    if (page.kind === 'resume') {
      onUpdateHeader?.({
        kicker: 'Field journal',
        title: 'Work history',
      });
      container.innerHTML = buildShell(page, `<div data-journal-resume-mount></div>`);
      const mount = container.querySelector('[data-journal-resume-mount]');
      renderResumePanel(mount, { resume, site });
      bindShellControls();
      container.scrollTop = 0;
      return;
    }

    if (page.kind === 'bookshelf') {
      onUpdateHeader?.({
        kicker: `FIELD JOURNAL // PAGE ${padPage(page.pageNum)}`,
        title: 'Camp Bookshelf',
      });
      container.innerHTML = buildShell(page, renderBookshelfHtml());
      bindShellControls();
      container.scrollTop = 0;
      return;
    }

    if (page.kind === 'logbook') {
      onUpdateHeader?.({
        kicker: `FIELD JOURNAL // PAGE ${padPage(page.pageNum)}`,
        title: 'Trail Logbook',
      });
      container.innerHTML = buildShell(page, `<div data-journal-logbook-mount></div>`);
      const mount = container.querySelector('[data-journal-logbook-mount]');
      renderLogbookPage(mount, { isStale: isRenderStale });
      bindShellControls();
      container.scrollTop = 0;
      return;
    }

    if (page.kind === 'writing') {
      onUpdateHeader?.({
        kicker: `Entry ${padPage(page.pageNum)} · ${page.post.category || 'Essay'}`,
        title: 'Field Journal',
      });
      container.innerHTML = buildShell(
        page,
        `<div class="panel-card"><p style="margin:0; color:var(--text-mist);">Turning to page ${padPage(page.pageNum)}…</p></div>`
      );
      bindShellControls();

      try {
        const article = await loadWritingBody(page.slug);
        if (isRenderStale()) return;

        const indexEntry = page.post || {};
        const title = article.meta?.title || indexEntry.title || page.slug;
        const category = article.meta?.category || indexEntry.category || 'Essay';
        const date = article.meta?.date || indexEntry.date || '';
        const readTime = article.meta?.readTime || indexEntry.readTime || '';
        const coverSrc = sanitizeUrl(article.meta?.coverImage || indexEntry.coverImage || '', {
          allowMailto: false,
        });

        const contentEl = container.querySelector('[data-journal-content]');
        if (contentEl) {
          let proseHtml = article.html || '';
          const leadingH1 = /^\s*<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(proseHtml);
          if (leadingH1) {
            const h1Plain = leadingH1[1].replace(/<[^>]+>/g, '').trim().toLowerCase();
            if (h1Plain === title.trim().toLowerCase()) {
              proseHtml = proseHtml.slice(leadingH1[0].length);
            }
          }
          contentEl.innerHTML = `
            <article class="writing-article">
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
                ${proseHtml}
              </div>
            </article>
          `;
          attachImageFallbacks(contentEl);
        }
        container.scrollTop = 0;
      } catch {
        if (isRenderStale()) return;
        goToIndex(0, { notice: `Could not load "${page.title}". Returned to Table of Contents.` });
      }
    }
  };

  // Keyboard arrow page-turning while Journal is open
  const onKeyDown = (e) => {
    if (disposed || isStale?.() || e.altKey || e.metaKey || e.ctrlKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight') {
      if (currentIdx < pages.length - 1) {
        e.preventDefault();
        goToIndex(currentIdx + 1);
      }
    } else if (e.key === 'ArrowLeft') {
      if (currentIdx > 0) {
        e.preventDefault();
        goToIndex(currentIdx - 1);
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  const updateProgress = () => {
    const progress = container.querySelector('.read-progress');
    if (!progress) return;
    const length = container.scrollHeight - container.clientHeight;
    progress.style.transform = `scaleX(${length > 0 ? container.scrollTop / length : 1})`;
  };
  container.addEventListener('scroll', updateProgress, { passive: true });
  renderCurrentPage();

  return {
    dispose() {
      disposed = true;
      container.removeEventListener('scroll', updateProgress);
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown);
      }
    },
  };
}
