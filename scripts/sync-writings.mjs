import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_WRITINGS_DIR = path.resolve(__dirname, '../public/content/writings');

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

function slugToTitle(slug) {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function extractMarkdownTitle(body) {
  const match = /^\s*#\s+(.+?)\s*#*$/m.exec(String(body ?? ''));
  if (!match) return '';
  return match[1]
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

function estimateReadTime(body) {
  const plain = String(body ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .trim();
  const words = plain ? plain.split(/\s+/).length : 0;
  const minutes = Math.max(1, Math.round(words / 220));
  return `${minutes} min`;
}

function deriveExcerpt(body) {
  const withoutCode = String(body ?? '').replace(/```[\s\S]*?```/g, '');
  const paragraphs = withoutCode
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk && !chunk.startsWith('#') && !chunk.startsWith('![') && !chunk.startsWith('>'));

  const first = (paragraphs[0] || '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (first.length <= 180) return first;
  return `${first.slice(0, 177).trimEnd()}...`;
}

/**
 * Scan Markdown files in writingsDir and regenerate index.json sorted newest-first.
 * @param {string} [writingsDir]
 * @returns {{ posts: Array<{ slug: string, title: string, date: string, category: string, readTime: string, coverImage: string, excerpt: string }> }}
 */
export function syncWritings(writingsDir = DEFAULT_WRITINGS_DIR) {
  fs.mkdirSync(writingsDir, { recursive: true });

  const entries = fs.readdirSync(writingsDir, { withFileTypes: true });
  const posts = [];

  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.') || !entry.name.endsWith('.md')) {
      continue;
    }

    const slug = entry.name.slice(0, -3);
    if (!/^[a-z0-9-]+$/i.test(slug)) {
      console.warn(`[sync-writings] Skipping "${entry.name}": filename must contain only letters, numbers, and hyphens.`);
      continue;
    }

    const filePath = path.join(writingsDir, entry.name);
    const raw = fs.readFileSync(filePath, 'utf8');
    const { meta, body } = parseFrontmatter(raw);

    posts.push({
      slug,
      title: meta.title || extractMarkdownTitle(body) || slugToTitle(slug),
      date: meta.date || '',
      category: meta.category || 'Field Notes',
      readTime: meta.readTime || estimateReadTime(body),
      coverImage: meta.coverImage || '',
      excerpt: meta.excerpt || deriveExcerpt(body),
    });
  }

  posts.sort((a, b) => {
    const aHasDate = /^\d{4}-\d{2}-\d{2}$/.test(a.date);
    const bHasDate = /^\d{4}-\d{2}-\d{2}$/.test(b.date);
    if (aHasDate && bHasDate && a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    if (aHasDate !== bHasDate) {
      return aHasDate ? -1 : 1;
    }
    return a.slug.localeCompare(b.slug, 'en');
  });

  const payload = { posts };
  const outputPath = path.join(writingsDir, 'index.json');
  fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return payload;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const result = syncWritings();
  console.log(`[sync-writings] Indexed ${result.posts.length} writing(s) -> public/content/writings/index.json`);
}
