import { escapeHtml, sanitizeUrl } from '../../content/markdown.js';

/**
 * Render the recruiter-ready Resume & Work Experience panel (from leather journal prop).
 * Uses print.css & modals.css classes for clean black-on-white Print / Save PDF output.
 */
export function renderResumePanel(container, { resume, site }) {
  if (!container) return;

  const data = resume || {};
  const experience = Array.isArray(data.experience) ? data.experience : [];
  const skills = Array.isArray(data.skills) ? data.skills : [];
  const education = Array.isArray(data.education) ? data.education : [];
  const email = data.email || site?.email || '';
  const mailHref = email ? sanitizeUrl(`mailto:${email}`, { allowMailto: true }) : '';

  const experienceHtml = experience
    .map((item) => {
      const points = Array.isArray(item.points) ? item.points : [];
      return `
        <article class="resume-item">
          <div class="resume-item-head">
            <h4 class="resume-role">
              ${escapeHtml(item.role || '')}
              ${item.org ? ` · <span class="resume-org">${escapeHtml(item.org)}</span>` : ''}
            </h4>
            <span class="resume-period">${escapeHtml(item.period || '')}${item.location ? ` · ${escapeHtml(item.location)}` : ''}</span>
          </div>
          ${
            points.length
              ? `<ul class="resume-points">${points.map((pt) => `<li>${escapeHtml(pt)}</li>`).join('')}</ul>`
              : ''
          }
        </article>
      `;
    })
    .join('');

  const skillsHtml = skills
    .map((group) => {
      const items = Array.isArray(group.items) ? group.items : [];
      return `
        <div class="skill-group">
          <h4 class="skill-group-title">${escapeHtml(group.group || '')}</h4>
          <div class="chip-row">
            ${items.map((skill) => `<span class="chip">${escapeHtml(skill)}</span>`).join('')}
          </div>
        </div>
      `;
    })
    .join('');

  const educationHtml = education
    .map(
      (ed) => `
        <div class="education-item">
          <div class="resume-item-head">
            <h4 class="resume-role">${escapeHtml(ed.degree || '')}</h4>
            <span class="resume-period">${escapeHtml(ed.period || '')}</span>
          </div>
          <div class="resume-meta">${escapeHtml(ed.school || '')}</div>
          ${ed.details ? `<p class="interest-detail" style="margin-top:6px;">${escapeHtml(ed.details)}</p>` : ''}
        </div>
      `
    )
    .join('');

  container.innerHTML = `
    <div class="resume-header">
      <div>
        <h3 class="resume-headline">${escapeHtml(data.headline || 'Software Engineer')}</h3>
        <div class="resume-meta">
          ${site?.name ? `<span>${escapeHtml(site.name)}</span> · ` : ''}
          ${data.location ? `<span>${escapeHtml(data.location)}</span>` : ''}
          ${mailHref ? ` · <a href="${escapeHtml(mailHref)}">${escapeHtml(email)}</a>` : ''}
        </div>
      </div>
      <button class="btn-ember btn-print no-print" type="button" data-print-resume>
        Print / Save PDF
      </button>
    </div>

    ${data.summary ? `<p class="resume-summary">${escapeHtml(data.summary)}</p>` : ''}

    <section class="panel-section">
      <h3 class="panel-section-title">Experience</h3>
      <div class="resume-timeline">
        ${experienceHtml}
      </div>
    </section>

    <section class="panel-section">
      <h3 class="panel-section-title">Technical Skills</h3>
      <div class="skills-grid">
        ${skillsHtml}
      </div>
    </section>

    ${
      education.length
        ? `
          <section class="panel-section">
            <h3 class="panel-section-title">Education</h3>
            <div class="education-list">
              ${educationHtml}
            </div>
          </section>
        `
        : ''
    }
  `;

  const printBtn = container.querySelector('[data-print-resume]');
  if (printBtn) {
    printBtn.addEventListener('click', () => {
      if (typeof window !== 'undefined' && typeof window.print === 'function') {
        window.print();
      }
    });
  }
}
