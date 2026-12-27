import { FALLBACK_DATA } from 'virtual:camp-content';
import { renderMarkdown } from './markdown.js';

function cloneData(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

/**
 * Validate a writing slug to prevent path traversal or injection.
 * @param {unknown} slug
 * @returns {boolean}
 */
export function isValidSlug(slug) {
  return typeof slug === 'string' && slug.length > 0 && slug.length <= 128 && /^[a-z0-9-]+$/i.test(slug);
}

/**
 * Parse YAML-style frontmatter delimited by --- at the top of a Markdown file.
 * Handles UTF-8 BOM, CRLF/CR line endings, comments, and quoted colons.
 * @param {string} raw
 * @returns {{ meta: Record<string, string>, body: string }}
 */
export function parseFrontmatter(raw) {
  const normalized = String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');

  const emptyMatch = /^---[ \t]*\n---[ \t]*(?:\n|$)/.exec(normalized);
  if (emptyMatch) {
    return {
      meta: {},
      body: normalized.slice(emptyMatch[0].length),
    };
  }

  const blockMatch = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(normalized);
  if (!blockMatch) {
    return {
      meta: {},
      body: normalized,
    };
  }

  const meta = {};
  const lines = blockMatch[1].split('\n');
  for (const line of lines) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;

    const key = line.slice(0, colonIdx).trim();
    if (!key) continue;

    let val = line.slice(colonIdx + 1).trim();
    if (val.length >= 2 && val.startsWith('"') && val.endsWith('"')) {
      val = val
        .slice(1, -1)
        .replace(/\\([\\n"])/g, (_, ch) => (ch === 'n' ? '\n' : ch));
    } else if (val.length >= 2 && val.startsWith("'") && val.endsWith("'")) {
      val = val.slice(1, -1).replace(/''/g, "'");
    }

    meta[key] = val;
  }

  return {
    meta,
    body: normalized.slice(blockMatch[0].length),
  };
}

async function fetchJsonWithFallback(url, fallbackValue, validator) {
  if (typeof fetch !== 'function') {
    return cloneData(fallbackValue);
  }

  try {
    const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout?.(8000) });
    if (!res.ok) {
      return cloneData(fallbackValue);
    }

    const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      return cloneData(fallbackValue);
    }

    const parsed = await res.json();
    if (typeof validator === 'function' && !validator(parsed)) {
      return cloneData(fallbackValue);
    }
    return parsed;
  } catch {
    return cloneData(fallbackValue);
  }
}

/**
 * Use the deployed snapshot or fetch live JSON in development and for custom base URLs.
 * @param {string} [baseUrl]
 * @returns {Promise<{ site: object, resume: object, projects: object, hikes: object, dice: object, secrets: object, writingsIndex: object }>}
 */
export async function loadSiteContent(baseUrl = './content') {
  const base = String(baseUrl || './content').replace(/\/+$/, '');

  // Deployments already include this exact snapshot. Keep live JSON loading
  // for development and callers that specify a separate content directory.
  if (import.meta.env.PROD && base === './content') {
    const { site, resume, projects, hikes, dice, secrets, writingsIndex } = FALLBACK_DATA;
    return cloneData({ site, resume, projects, hikes, dice, secrets, writingsIndex });
  }

  const [site, resume, projects, hikes, dice, secrets, writingsIndex] = await Promise.all([
    fetchJsonWithFallback(
      `${base}/site.json`,
      FALLBACK_DATA.site,
      (d) => Boolean(d && typeof d.title === 'string' && Array.isArray(d.bioParagraphs))
    ),
    fetchJsonWithFallback(
      `${base}/resume.json`,
      FALLBACK_DATA.resume,
      (d) => Boolean(d && typeof d.headline === 'string' && Array.isArray(d.experience))
    ),
    fetchJsonWithFallback(
      `${base}/projects.json`,
      FALLBACK_DATA.projects,
      (d) => Boolean(d && Array.isArray(d.pins))
    ),
    fetchJsonWithFallback(
      `${base}/hikes.json`,
      FALLBACK_DATA.hikes,
      (d) => Boolean(d && Array.isArray(d.hikes))
    ),
    fetchJsonWithFallback(
      `${base}/dice.json`,
      FALLBACK_DATA.dice,
      (d) => Boolean(d && Array.isArray(d.entries) && d.entries.length === 20)
    ),
    fetchJsonWithFallback(
      `${base}/secrets.json`,
      FALLBACK_DATA.secrets,
      (d) => Boolean(d && Array.isArray(d.constellations) && Array.isArray(d.woodsSecrets))
    ),
    fetchJsonWithFallback(
      `${base}/writings/index.json`,
      FALLBACK_DATA.writingsIndex,
      (d) => Boolean(d && Array.isArray(d.posts))
    ),
  ]);

  return {
    site,
    resume,
    projects,
    hikes,
    dice,
    secrets,
    writingsIndex,
  };
}

/**
 * Fetch and render a single Markdown writing by slug, rejecting invalid slugs and Vite HTML fallbacks.
 * Falls back cleanly to FALLBACK_DATA.writingBodies[slug] when fetch fails.
 * @param {string} slug
 * @param {string} [baseUrl]
 * @returns {Promise<{ meta: Record<string, string>, rawMarkdown: string, html: string }>}
 */
export async function loadWritingBody(slug, baseUrl = './content') {
  if (!isValidSlug(slug)) {
    throw new Error(`Invalid writing slug: ${String(slug)}`);
  }

  const base = String(baseUrl || './content').replace(/\/+$/, '');
  let rawText = null;

  if (typeof fetch === 'function') {
    try {
      const res = await fetch(`${base}/writings/${slug}.md`, { cache: 'no-cache', signal: AbortSignal.timeout?.(8000) });
      if (res.ok) {
        const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
        const text = await res.text();
        const looksLikeHtmlFallback =
          contentType.includes('text/html') || /^\s*<!doctype\s+html|^\s*<html[\s>]/i.test(text);
        if (!looksLikeHtmlFallback) {
          rawText = text;
        }
      }
    } catch {
      rawText = null;
    }
  }

  if (rawText === null) {
    const fallbackBody = Object.prototype.hasOwnProperty.call(FALLBACK_DATA.writingBodies, slug)
      ? FALLBACK_DATA.writingBodies[slug]
      : null;
    if (typeof fallbackBody !== 'string') {
      throw new Error(`Writing not found: ${slug}`);
    }
    rawText = fallbackBody;
  }

  const { meta, body } = parseFrontmatter(rawText);
  const html = renderMarkdown(body);

  return {
    meta: { slug, ...meta },
    rawMarkdown: body,
    html,
  };
}
