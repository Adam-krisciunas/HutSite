import { Marked } from 'marked';

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  colon: ':',
  sol: '/',
  bsol: '\\',
  tab: '\t',
  newline: '\n',
  nbsp: ' ',
};

const RAW_DROP_TAGS = new Set([
  'script',
  'style',
  'xmp',
  'textarea',
  'title',
  'noembed',
  'noframes',
  'noscript',
]);

const VOID_DROP_TAGS = new Set([
  'embed',
  'link',
  'meta',
  'base',
  'input',
  'source',
  'frame',
  'param',
  'track',
  'area',
]);

const NESTED_DROP_TAGS = new Set([
  'iframe',
  'object',
  'svg',
  'math',
  'template',
  'applet',
  'form',
  'frameset',
  'head',
  'select',
  'option',
  'button',
  'audio',
  'video',
  'canvas',
  'dialog',
]);

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'mark',
  'sub',
  'sup',
  'kbd',
  'small',
  'span',
  'div',
  'a',
  'img',
  'figure',
  'figcaption',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
]);

const VOID_TAGS = new Set(['br', 'hr', 'img']);

const CLASS_ALLOWED_TAGS = new Set([
  'figure',
  'figcaption',
  'code',
  'pre',
  'span',
  'div',
  'table',
  'a',
  'img',
]);

const FORBIDDEN_ATTRS = new Set([
  'style',
  'srcdoc',
  'srcset',
  'formaction',
  'action',
  'xlink:href',
  'xmlns',
  'ping',
  'background',
  'dynsrc',
  'lowsrc',
]);

const SAFE_REL_TOKENS = new Set(['noopener', 'noreferrer', 'nofollow']);

/**
 * Escape HTML special characters for safe interpolation into HTML text or attributes.
 * @param {unknown} str
 * @returns {string}
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntitiesOnce(str, { lenient = false } = {}) {
  const hexRe = lenient ? /&#x([0-9a-f]+);?/gi : /&#x([0-9a-f]+);/gi;
  const decRe = lenient ? /&#(\d+);?/g : /&#(\d+);/g;
  const namedRe = lenient ? /&([a-z]+);?/gi : /&([a-z]+);/gi;

  return String(str ?? '')
    .replace(hexRe, (_, hex) => {
      const cp = parseInt(hex, 16);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return '';
      try {
        return String.fromCodePoint(cp);
      } catch {
        return '';
      }
    })
    .replace(decRe, (_, dec) => {
      const cp = parseInt(dec, 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return '';
      try {
        return String.fromCodePoint(cp);
      } catch {
        return '';
      }
    })
    .replace(namedRe, (full, name) => {
      const mapped = NAMED_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    });
}

function decodeHtmlEntities(str, passes = 3, options = {}) {
  let current = String(str ?? '');
  for (let p = 0; p < passes; p += 1) {
    const next = decodeHtmlEntitiesOnce(current, options);
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Validate and normalize a URL against an entity-decoded scheme allowlist.
 * Blocks javascript:, vbscript:, data:, file:, protocol-relative // / \\ / /\ / \/, and obfuscated variants,
 * while preserving legitimate query parameters (e.g. &tab=2&colon=3&newline=4&amp=5) unmangled.
 * @param {unknown} rawUrl
 * @param {{ allowMailto?: boolean }} [options]
 * @returns {string}
 */
export function sanitizeUrl(rawUrl, { allowMailto = true } = {}) {
  if (typeof rawUrl !== 'string') return '';

  // Strict entity decode (trailing semicolon required) preserves real query parameters unmangled
  const decoded = decodeHtmlEntities(rawUrl, 3, { lenient: false });
  const cleaned = decoded.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';

  // Lenient multi-pass entity decode strictly on the security inspection copy to block obfuscated XSS
  const inspectedDecoded = decodeHtmlEntities(rawUrl, 6, { lenient: true });
  const inspection = inspectedDecoded
    .replace(/[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();

  if (
    !inspection ||
    /^[/\\]{2}/.test(inspection) ||
    inspection.replace(/\\/g, '/').startsWith('//')
  ) {
    return '';
  }

  const cleanedInspection = cleaned
    .replace(/[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();

  if (
    !cleanedInspection ||
    /^[/\\]{2}/.test(cleanedInspection) ||
    cleanedInspection.replace(/\\/g, '/').startsWith('//')
  ) {
    return '';
  }

  const allowed = allowMailto ? ['http', 'https', 'mailto'] : ['http', 'https'];
  for (const candidate of [inspection, cleanedInspection]) {
    const firstColon = candidate.indexOf(':');
    const firstDelim = candidate.search(/[/?#]/);
    if (firstColon !== -1 && (firstDelim === -1 || firstColon < firstDelim)) {
      const scheme = candidate.slice(0, firstColon);
      if (!allowed.includes(scheme)) {
        return '';
      }
    }
  }

  return cleaned;
}

/**
 * Parse a single HTML tag token starting at `<` (index `start`), respecting quoted attribute values.
 * Returns null if the tag is unclosed before EOF.
 * @param {string} html
 * @param {number} start
 */
function parseTagToken(html, start) {
  const len = html.length;
  let i = start + 1;
  let isClosing = false;

  if (i < len && html[i] === '/') {
    isClosing = true;
    i += 1;
  }

  const nameStart = i;
  while (i < len && /[a-zA-Z0-9:-]/.test(html[i])) {
    i += 1;
  }
  const tagName = html.slice(nameStart, i).toLowerCase();
  if (!tagName) return null;

  const attrs = [];
  let selfClosing = false;

  while (i < len) {
    while (i < len && /[\s/]/.test(html[i])) {
      if (html[i] === '/') {
        selfClosing = true;
      }
      i += 1;
    }

    if (i >= len) return null;

    if (html[i] === '>') {
      return {
        isClosing,
        tagName,
        attrs,
        selfClosing,
        endIndex: i + 1,
      };
    }

    // Any character before `>` that starts an attribute name resets selfClosing
    selfClosing = false;

    const attrNameStart = i;
    while (i < len && !/[\s=/>]/.test(html[i])) {
      i += 1;
    }
    const attrName = html.slice(attrNameStart, i).toLowerCase();
    if (!attrName) {
      i += 1;
      continue;
    }

    while (i < len && /\s/.test(html[i])) i += 1;

    let attrVal = '';
    let hasValue = false;
    if (i < len && html[i] === '=') {
      hasValue = true;
      i += 1;
      while (i < len && /\s/.test(html[i])) i += 1;

      if (i < len && (html[i] === '"' || html[i] === "'")) {
        const quote = html[i];
        i += 1;
        const valStart = i;
        while (i < len && html[i] !== quote) {
          i += 1;
        }
        if (i >= len) return null; // unclosed quoted attribute
        attrVal = html.slice(valStart, i);
        i += 1; // consume closing quote
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(html[i])) {
          if (html[i] === '/' && html[i + 1] === '>') break;
          i += 1;
        }
        attrVal = html.slice(valStart, i);
      }
    }

    attrs.push({ name: attrName, value: hasValue ? attrVal : '' });
  }

  return null;
}

function skipNestedDropElement(html, tagName, startPos) {
  let pos = startPos;
  let depth = 1;
  const len = html.length;

  while (pos < len && depth > 0) {
    const nextLt = html.indexOf('<', pos);
    if (nextLt === -1) return len;

    const nextChar = html[nextLt + 1];
    if (nextChar === '!') {
      const closeGt = html.indexOf('>', nextLt + 2);
      pos = closeGt === -1 ? len : closeGt + 1;
      continue;
    }

    if (nextChar !== '/' && !/[a-zA-Z]/.test(nextChar || '')) {
      pos = nextLt + 1;
      continue;
    }

    const token = parseTagToken(html, nextLt);
    if (!token) return len;

    pos = token.endIndex;
    if (token.tagName === tagName) {
      if (token.isClosing) {
        depth -= 1;
      } else if (!token.selfClosing) {
        depth += 1;
      }
    }
  }

  return pos;
}

function sanitizeAttributes(tagName, rawAttrs) {
  const result = new Map();

  for (const { name, value } of rawAttrs) {
    if (!name || name.startsWith('on') || FORBIDDEN_ATTRS.has(name)) {
      continue;
    }

    const decodedVal = decodeHtmlEntitiesOnce(value);

    if (name === 'href' && tagName === 'a') {
      const safe = sanitizeUrl(decodedVal, { allowMailto: true });
      if (safe) result.set('href', safe);
      continue;
    }

    if (name === 'target' && tagName === 'a') {
      if (decodedVal.trim().toLowerCase() === '_blank') {
        result.set('target', '_blank');
      }
      continue;
    }

    if (name === 'rel' && tagName === 'a') {
      const tokens = decodedVal
        .toLowerCase()
        .split(/\s+/)
        .filter((tok) => SAFE_REL_TOKENS.has(tok));
      if (tokens.length > 0) {
        result.set('rel', [...new Set(tokens)].join(' '));
      }
      continue;
    }

    if (name === 'src' && tagName === 'img') {
      const safe = sanitizeUrl(decodedVal, { allowMailto: false });
      if (safe) result.set('src', safe);
      continue;
    }

    if (name === 'alt' && tagName === 'img') {
      result.set('alt', decodedVal);
      continue;
    }

    if (name === 'loading' && tagName === 'img') {
      const normalized = decodedVal.trim().toLowerCase();
      if (normalized === 'lazy' || normalized === 'eager') {
        result.set('loading', normalized);
      }
      continue;
    }

    if (name === 'decoding' && tagName === 'img') {
      const normalized = decodedVal.trim().toLowerCase();
      if (normalized === 'async' || normalized === 'sync' || normalized === 'auto') {
        result.set('decoding', normalized);
      }
      continue;
    }

    if (
      (name === 'width' || name === 'height') &&
      tagName === 'img' &&
      /^\d{1,4}$/.test(decodedVal.trim())
    ) {
      result.set(name, decodedVal.trim());
      continue;
    }

    if (
      (name === 'colspan' || name === 'rowspan') &&
      (tagName === 'th' || tagName === 'td') &&
      /^\d{1,3}$/.test(decodedVal.trim())
    ) {
      result.set(name, decodedVal.trim());
      continue;
    }

    if (name === 'start' && tagName === 'ol' && /^\d{1,4}$/.test(decodedVal.trim())) {
      result.set('start', decodedVal.trim());
      continue;
    }

    if (name === 'align' && (tagName === 'th' || tagName === 'td')) {
      const normalized = decodedVal.trim().toLowerCase();
      if (normalized === 'left' || normalized === 'center' || normalized === 'right') {
        result.set('align', normalized);
      }
      continue;
    }

    if (name === 'title' || name === 'aria-label') {
      result.set(name, decodedVal);
      continue;
    }

    if (name === 'aria-hidden') {
      const normalized = decodedVal.trim().toLowerCase();
      if (normalized === 'true' || normalized === 'false') {
        result.set('aria-hidden', normalized);
      }
      continue;
    }

    if (name === 'class' && CLASS_ALLOWED_TAGS.has(tagName)) {
      const tokens = decodedVal
        .split(/\s+/)
        .filter((tok) => /^[a-zA-Z0-9_-]+$/.test(tok));
      if (tokens.length > 0) {
        result.set('class', [...new Set(tokens)].join(' '));
      }
    }
  }

  if (tagName === 'img' && !result.has('src')) {
    return null; // drop <img> with missing or disallowed src
  }

  if (tagName === 'a') {
    const hrefVal = result.get('href') || '';
    if (/^https?:\/\//i.test(hrefVal)) {
      result.set('target', '_blank');
    }
    if (result.get('target') === '_blank') {
      const existingRel = (result.get('rel') || '').split(/\s+/).filter(Boolean);
      const merged = new Set([...existingRel, 'noopener', 'noreferrer']);
      result.set('rel', [...merged].join(' '));
    }
  }

  return result;
}

/**
 * Deterministic, zero-dependency allowlist HTML sanitizer.
 * Runs identically in Node.js and browsers.
 * @param {string} dirtyHtml
 * @returns {string}
 */
export function sanitizeHtml(dirtyHtml) {
  if (typeof dirtyHtml !== 'string' || !dirtyHtml) return '';

  const html = dirtyHtml.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const len = html.length;
  const out = [];
  const openStack = [];
  let i = 0;

  while (i < len) {
    const nextLt = html.indexOf('<', i);
    if (nextLt === -1) {
      out.push(html.slice(i));
      break;
    }

    if (nextLt > i) {
      out.push(html.slice(i, nextLt));
    }

    const nextChar = html[nextLt + 1];
    if (nextChar === '!') {
      const closeGt = html.indexOf('>', nextLt + 2);
      i = closeGt === -1 ? len : closeGt + 1;
      continue;
    }

    if (nextChar !== '/' && !/[a-zA-Z]/.test(nextChar || '')) {
      out.push('&lt;');
      i = nextLt + 1;
      continue;
    }

    const token = parseTagToken(html, nextLt);
    if (!token) {
      // Drop unclosed / malformed tag at EOF
      break;
    }

    i = token.endIndex;
    const { isClosing, tagName, attrs, selfClosing } = token;

    if (!isClosing && RAW_DROP_TAGS.has(tagName)) {
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
      const rest = html.slice(i);
      const match = closeRe.exec(rest);
      i = match ? i + match.index + match[0].length : len;
      continue;
    }

    if (!isClosing && VOID_DROP_TAGS.has(tagName)) {
      continue;
    }

    if (!isClosing && NESTED_DROP_TAGS.has(tagName)) {
      if (!selfClosing) {
        i = skipNestedDropElement(html, tagName, i);
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      continue;
    }

    if (isClosing) {
      if (VOID_TAGS.has(tagName)) continue;
      const stackIdx = openStack.lastIndexOf(tagName);
      if (stackIdx !== -1) {
        while (openStack.length > stackIdx) {
          const popped = openStack.pop();
          out.push(`</${popped}>`);
        }
      }
      continue;
    }

    const safeAttrs = sanitizeAttributes(tagName, attrs);
    if (safeAttrs === null) {
      continue;
    }

    let attrStr = '';
    for (const [k, v] of safeAttrs.entries()) {
      attrStr += ` ${k}="${escapeHtml(v)}"`;
    }

    if (VOID_TAGS.has(tagName)) {
      out.push(`<${tagName}${attrStr} />`);
    } else {
      out.push(`<${tagName}${attrStr}>`);
      openStack.push(tagName);
    }
  }

  while (openStack.length > 0) {
    out.push(`</${openStack.pop()}>`);
  }

  return out.join('');
}

const mdParser = new Marked({
  gfm: true,
  breaks: false,
  async: false,
});

mdParser.use({
  renderer: {
    paragraph({ tokens }) {
      if (tokens && tokens.length === 1 && tokens[0].type === 'image') {
        return `${this.image(tokens[0])}\n`;
      }
      return `<p>${this.parser.parseInline(tokens)}</p>\n`;
    },
    image({ href, title, text }) {
      const safeSrc = sanitizeUrl(href, { allowMailto: false });
      if (!safeSrc) return '';
      const alt = text ?? '';
      const caption = title || alt;
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      const captionHtml = caption
        ? `<figcaption>${escapeHtml(caption)}</figcaption>`
        : '';
      return `<figure class="writing-figure"><img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async"${titleAttr} />${captionHtml}</figure>`;
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const safeHref = sanitizeUrl(href, { allowMailto: true });
      if (!safeHref) return inner;
      const isExternal = /^https?:\/\//i.test(safeHref);
      const targetAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return `<a href="${escapeHtml(safeHref)}"${titleAttr}${targetAttrs}>${inner}</a>`;
    },
    code({ text, lang }) {
      const cleanLang = String(lang ?? '').trim().split(/\s+/)[0] || '';
      const safeLang = /^[a-z0-9_+-]+$/i.test(cleanLang) ? cleanLang.toLowerCase() : '';
      const classAttr = safeLang ? ` class="language-${escapeHtml(safeLang)}"` : '';
      return `<pre><code${classAttr}>${escapeHtml(text)}</code></pre>\n`;
    },
  },
});

/**
 * Convert Markdown into strictly XSS-sanitized HTML.
 * @param {string} mdString
 * @returns {string}
 */
export function renderMarkdown(mdString) {
  if (typeof mdString !== 'string' || !mdString.trim()) return '';
  const rawHtml = mdParser.parse(mdString, { async: false });
  return sanitizeHtml(rawHtml);
}

/**
 * Attach DOM-level image error fallbacks inside a rendered container without inline onerror attributes.
 * @param {Element | null | undefined} container
 */
export function attachImageFallbacks(container) {
  if (!container || typeof container.querySelectorAll !== 'function') return;

  const handleBroken = (img) => {
    if (img.dataset.fallbackApplied === 'true') return;
    img.dataset.fallbackApplied = 'true';
    img.classList.add('img-broken');
    img.setAttribute('aria-hidden', 'true');

    const parentFigure = img.closest('figure');
    if (parentFigure) {
      parentFigure.classList.add('is-broken');
    }

    const note = img.ownerDocument.createElement('div');
    note.className = 'img-fallback-note';
    const altText = (img.getAttribute('alt') || '').trim();
    note.textContent = altText
      ? `Image unavailable — ${altText}`
      : 'Image unavailable';

    img.insertAdjacentElement('afterend', note);
  };

  const images = container.querySelectorAll('img');
  for (const img of images) {
    if (img.complete && img.naturalWidth === 0) {
      handleBroken(img);
    } else {
      img.addEventListener('error', () => handleBroken(img), { once: true });
    }
  }
}
