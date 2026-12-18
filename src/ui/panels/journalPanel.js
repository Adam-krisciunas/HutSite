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
 *   - Page 1 (resume): Resume & Field Experience
 *   - Pages 2..N (writing:<slug>): Essays & Field Notes
 *   - Camp Bookshelf (if present)
 *   - Final Page (logbook): Shared Trail Logbook / Visitor Register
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
    { id: 'toc', kind: 'toc', pageNum: 0, shortLabel: 'Contents', title: 'Table of Contents' },
    { id: 'resume', kind: 'resume', pageNum: 1, shortLabel: 'Resume', title: 'Resume & Experience' },
  ];

  posts.forEach((post, idx) => {
    const postTitle = post.title || post.slug;
    pages.push({
      id: `writing:${post.slug}`,
      kind: 'writing',
      slug: post.slug,
      post,
      pageNum: idx + 2,
      shortLabel: postTitle,
      title: postTitle,
    });
  });

  if (bookshelf.length > 0) {
    pages.push({
      id: 'bookshelf',
      kind: 'bookshelf',
      pageNum: pages.length,
      shortLabel: 'Books',
      title: 'Camp Bookshelf',
    });
  }

  pages.push({
    id: 'logbook',
    kind: 'logbook',
    pageNum: pages.length,
    shortLabel: 'Logbook',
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

  const goToIndex = (nextIdx, { silentHash = false } = {}) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, nextIdx));
    if (clamped === currentIdx && turnDir !== 'none') return;
    turnDir = clamped > currentIdx ? 'forward' : clamped < currentIdx ? 'backward' : 'none';
    currentIdx = clamped;
    noticeText = '';
    const page = pages[currentIdx];
    if (!silentHash) {
      onPageChange?.(page);
    }
    renderCurrentPage();
  };

  const buildShell = (page, innerHtml) => {
    const prevPage = currentIdx > 0 ? pages[currentIdx - 1] : null;
    const nextPage = currentIdx < pages.length - 1 ? pages[currentIdx + 1] : null;

    const tabsHtml = pages
      .map((p, idx) => {
        const active = idx === currentIdx;
        return `
          <button
            class="journal-tab${active ? ' is-active' : ''}"
            type="button"
            data-journal-page="${idx}"
            aria-current="${active ? 'page' : 'false'}"
            title="${escapeHtml(p.title)}"
          >
            ${escapeHtml(p.shortLabel)}
          </button>
        `;
      })
      .join('');

    const folioLabel =
      page.kind === 'toc'
        ? `Contents · ${totalContentPages} pages`
        : `Page ${padPage(page.pageNum)} of ${padPage(totalContentPages)}`;

    const animClass =
      turnDir === 'forward'
        ? ' journal-sheet--forward'
        : turnDir === 'backward'
          ? ' journal-sheet--backward'
          : '';

    return `
      <div class="journal-book">
        <nav class="journal-folio-bar no-print" aria-label="Journal pages">
          <div class="journal-tabs">
            ${tabsHtml}
          </div>
          <span class="journal-folio-num">${escapeHtml(folioLabel)}</span>
        </nav>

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
        <header class="journal-toc-cover">
          <span class="panel-kicker">LEATHER-BOUND FIELD JOURNAL</span>
          <h3 class="journal-cover-title">Table of Contents</h3>
          <p class="interest-detail" style="max-width: 58ch;">
            Resume, essays, reading notes, and a shared visitor logbook bound in one notebook. Select any chapter below or turn pages with the arrows.
          </p>
        </header>

        <div class="journal-toc-section">
          <h4 class="journal-toc-heading">Curriculum Vitae</h4>
          <button class="journal-toc-row journal-toc-row--featured" type="button" data-journal-page="1">
            <span class="journal-toc-main">
              <span class="journal-toc-title">Resume &amp; Work Experience</span>
              <span class="journal-toc-meta">${escapeHtml(resume?.headline || 'Experience, skills, education & print-ready PDF')}</span>
            </span>
            <span class="journal-toc-dots" aria-hidden="true"></span>
            <span class="journal-toc-page">p. 01</span>
          </button>
        </div>

        <div class="journal-toc-section">
          <div class="journal-toc-heading-row">
            <h4 class="journal-toc-heading">Writings &amp; Essays</h4>
            <span class="resume-meta">${posts.length} ${posts.length === 1 ? 'entry' : 'entries'}</span>
          </div>
          ${filterHtml}
          <div class="journal-toc-list">
            ${writingRowsHtml}
          </div>
        </div>

        ${bookshelfRowHtml}
        ${logbookRowHtml}
      </div>
    `;
  };

  const renderBookshelfHtml = () => `
    <div class="journal-bookshelf">
      <span class="panel-kicker">BACK PAGES // READING LOG</span>
      <h3 class="resume-headline" style="margin:4px 0 14px;">Camp Bookshelf</h3>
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
        kicker: 'FIELD JOURNAL // TABLE OF CONTENTS',
        title: 'Field Journal',
      });
      container.innerHTML = buildShell(page, renderTocHtml());
      bindShellControls();
      container.querySelectorAll('[data-journal-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCategory = btn.getAttribute('data-journal-cat') || 'All';
          turnDir = 'none';
          renderCurrentPage();
        });
      });
      container.scrollTop = 0;
      return;
    }

    if (page.kind === 'resume') {
      onUpdateHeader?.({
        kicker: 'FIELD JOURNAL // PAGE 01',
        title: 'Resume',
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
        kicker: `FIELD JOURNAL // PAGE ${padPage(page.pageNum)}`,
        title: page.title,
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

        onUpdateHeader?.({
          kicker: `FIELD JOURNAL // PAGE ${padPage(page.pageNum)} · ${category.toUpperCase()}`,
          title,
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
        noticeText = `Could not load "${page.title}". Returned to Table of Contents.`;
        goToIndex(0);
      }
    }
  };

  // Keyboard arrow page-turning while Journal is open
  const onKeyDown = (e) => {
    if (disposed || isStale?.()) return;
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

  renderCurrentPage();

  return {
    dispose() {
      disposed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown);
      }
    },
  };
}
