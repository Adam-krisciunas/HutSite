import { attachImageFallbacks, escapeHtml, sanitizeUrl } from '../../content/markdown.js';

/**
 * Render the Personal Stuff panel (from the 3D Canvas Tent prop).
 */
export function renderPersonalPanel(container, { site, onExplore }) {
  if (!container) return;

  const data = site || {};
  const bioParagraphs = Array.isArray(data.bioParagraphs) ? data.bioParagraphs : [];
  const interests = Array.isArray(data.interests) ? data.interests : [];
  const gallery = Array.isArray(data.gallery) ? data.gallery : [];
  const links = Array.isArray(data.links) ? data.links : [];

  const bioHtml = bioParagraphs
    .map((para) => `<p>${escapeHtml(para)}</p>`)
    .join('');

  const interestsHtml = interests
    .map((item) => {
      const prop = ['map', 'dice'].includes(item.prop) ? item.prop : null;
      return `
        <div class="interest-card">
          <div class="interest-label">${escapeHtml(item.label || '')}</div>
          <h4 class="interest-value">${escapeHtml(item.value || '')}</h4>
          <p class="interest-detail">${escapeHtml(item.detail || '')}</p>
          ${prop ? `<button class="interest-link" data-explore="${prop}" type="button">${prop === 'map' ? 'Explore the trails' : 'Visit the dice tray'} <span aria-hidden="true">→</span></button>` : ''}
        </div>
      `;
    })
    .join('');

  const galleryHtml = gallery
    .map((photo) => {
      const src = sanitizeUrl(photo.src, { allowMailto: false });
      const alt = photo.alt || photo.caption || 'Camp gallery photo';
      return `
        <figure class="gallery-item">
          ${
            src
              ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="eager" />`
              : `<div class="img-fallback-note">${escapeHtml(alt)}</div>`
          }
          <figcaption class="gallery-caption">
            <span>${escapeHtml(photo.caption || '')}</span>
            ${photo.location ? `<span class="gallery-location">${escapeHtml(photo.location)}</span>` : ''}
          </figcaption>
        </figure>
      `;
    })
    .join('');

  const linksHtml = links
    .map((lnk) => {
      const safeHref = sanitizeUrl(lnk.url, { allowMailto: true });
      if (!safeHref) return '';
      const isExternal = /^https?:\/\//i.test(safeHref);
      const attrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `
        <a class="link-card" href="${escapeHtml(safeHref)}"${attrs}>
          <strong class="resume-role">${escapeHtml(lnk.label || safeHref)}</strong>
          ${lnk.note ? `<span class="interest-detail">${escapeHtml(lnk.note)}</span>` : ''}
        </a>
      `;
    })
    .join('');

  container.innerHTML = `
    <section class="panel-section about-intro">
      <div class="resume-header" style="margin-bottom: 18px;">
        <div>
          <h3 class="resume-headline">${escapeHtml(data.tagline || 'Welcome inside the tent.')}</h3>
          <div class="resume-meta">
            ${data.location ? `<span>${escapeHtml(data.location)}</span>` : ''}
            ${data.status ? ` · <span>${escapeHtml(data.status)}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="personal-bio">
        ${bioHtml}
      </div>
    </section>

    ${
      interests.length
        ? `
          <section class="panel-section about-interests">
            <h3 class="panel-section-title">Interests</h3>
            <div class="interests-grid">
              ${interestsHtml}
            </div>
          </section>
        `
        : ''
    }

    ${
      gallery.length
        ? `
          <section class="panel-section about-gallery">
            <h3 class="panel-section-title">From camp</h3>
            <div class="photo-gallery">
              ${galleryHtml}
            </div>
          </section>
        `
        : ''
    }

    ${
      linksHtml
        ? `
          <section class="panel-section about-links">
            <h3 class="panel-section-title">Get in touch</h3>
            <div class="links-grid">
              ${linksHtml}
            </div>
          </section>
        `
        : ''
    }
  `;

  for (const button of container.querySelectorAll('[data-explore]')) {
    button.addEventListener('click', () => onExplore(button.dataset.explore));
  }
  attachImageFallbacks(container);
}
