import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

const root = process.cwd();
const publicDir = join(root, 'public');
const content = JSON.parse(readFileSync(join(publicDir, 'site-content.json'), 'utf8'));
const allowedExtensions = new Set(['.mp4', '.webm', '.mov', '.m4v']);
const filesByName = new Map();

function getYouTubeInfo(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      return { id: url.pathname.split('/').filter(Boolean)[0] || '', url: url.href };
    }
    if (host !== 'youtube.com' && host !== 'm.youtube.com' && host !== 'youtube-nocookie.com') return null;
    const id = url.searchParams.get('v') || url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] || '';
    return id ? { id, url: url.href } : null;
  } catch {
    return null;
  }
}

// Favorites are scanned first so a matching filename in both folders appears once
// and is always featured. Prefer storing a file in only one folder to avoid copies.
for (const folder of ['favorites', 'videos']) {
  const directory = join(publicDir, folder);
  let files = [];
  try {
    files = readdirSync(directory, { withFileTypes: true });
  } catch {
    continue;
  }

  for (const entry of files) {
    if (!entry.isFile() || !allowedExtensions.has(extname(entry.name).toLowerCase())) continue;
    const key = entry.name.toLocaleLowerCase();
    if (filesByName.has(key)) continue;

    const title = basename(entry.name, extname(entry.name))
      .replace(/[._-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Untitled video';

    filesByName.set(key, {
      id: `folder-${folder}-${entry.name}`,
      title,
      category: 'Other',
      tags: [],
      source: 'static-file',
      file: entry.name,
      url: `/${folder}/${encodeURIComponent(entry.name)}`,
      aspect_ratio: '9:16',
      favorite: folder === 'favorites',
      featured: folder === 'favorites',
      published: true,
      show_in_work: true,
    });
  }
}

const folderProjects = [...filesByName.values()];
const curatedProjects = Array.isArray(content.projects) ? content.projects : [];
const seenYouTubeIds = new Set(curatedProjects
  .map((project) => getYouTubeInfo(project.url || project.external_url || '')?.id)
  .filter(Boolean));
const youtubeProjects = [];
let youtubeLinks = [];
try {
  youtubeLinks = readFileSync(join(publicDir, 'youtube-links.txt'), 'utf8').split(/\r?\n/);
} catch {
  // An empty link file is created for fresh checkouts; missing files are also safe.
}

for (const line of youtubeLinks) {
  const value = line.trim();
  if (!value || value.startsWith('#')) continue;
  const video = getYouTubeInfo(value);
  if (!video || !/^[\w-]{11}$/.test(video.id) || seenYouTubeIds.has(video.id)) continue;
  seenYouTubeIds.add(video.id);
  const isShort = /\/shorts\//.test(new URL(video.url).pathname);
  const number = youtubeProjects.length + 1;
  youtubeProjects.push({
    id: `youtube-link-${video.id}`,
    title: `YouTube edit ${number}`,
    category: isShort ? 'YouTube Shorts' : 'Long-form Video',
    source: 'youtube-link',
    external_url: video.url,
    aspect_ratio: isShort ? '9:16' : '16:9',
    favorite: true,
    featured: true,
    published: true,
    show_in_work: true,
  });
}

const projects = [...folderProjects, ...youtubeProjects, ...curatedProjects];
const categories = [...new Set([
  ...(Array.isArray(content.categories) ? content.categories : []),
  ...projects.map((project) => project.category).filter(Boolean),
])];

writeFileSync(
  join(publicDir, 'site-content.generated.json'),
  `${JSON.stringify({ ...content, projects, categories }, null, 2)}\n`,
);
