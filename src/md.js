const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');

marked.setOptions({ gfm: true, breaks: true });

// Sanitize rendered markdown: allow a safe tag/attribute set, neutralize javascript:/data: URLs,
// escape (not strip) disallowed tags so content remains visible without executing.
const SANITIZE_OPTS = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat([
    'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
    'iframe', 'video', 'source'
  ]),
  allowedAttributes: {
    a: ['href', 'title', 'rel', 'target'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    iframe: ['src', 'title', 'loading', 'allow', 'allowfullscreen', 'width', 'height', 'frameborder', 'referrerpolicy', 'class'],
    video: ['src', 'controls', 'playsinline', 'preload', 'poster', 'width', 'height', 'loop', 'muted', 'class'],
    source: ['src', 'type'],
    code: ['class']
  },
  allowedClasses: {
    iframe: ['video-embed'],
    video: ['video-embed'],
    code: ['language-*']
  },
  allowedIframeHostnames: ['www.youtube.com', 'player.bilibili.com'],
  allowedSchemes: ['http', 'https', 'mailto', 'relative'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'escape'
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

function videoEmbed(match, rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch (e) {
    return match;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return match;
  const host = url.hostname.replace(/^www\./, '');

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'm.youtube.com') {
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    else if (url.pathname === '/watch') id = url.searchParams.get('v') || '';
    else if (url.pathname.startsWith('/embed/')) id = url.pathname.split('/')[2] || '';
    if (!id) return match;
    return `<iframe class="video-embed" src="https://www.youtube.com/embed/${encodeURIComponent(id)}" title="YouTube video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
  }

  if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
    const bvid = String(rawUrl).match(/BV[0-9A-Za-z]+/);
    if (!bvid) return match;
    return `<iframe class="video-embed" src="https://player.bilibili.com/player.html?bvid=${bvid[0]}&high_quality=1" title="Bilibili video" loading="lazy" allowfullscreen></iframe>`;
  }

  if (/\.(mp4|webm|ogg)$/i.test(url.pathname)) {
    return `<video class="video-embed" src="${escapeHtml(rawUrl)}" controls playsinline preload="metadata"></video>`;
  }

  return `<a href="${escapeHtml(rawUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(rawUrl)}</a>`;
}

function render(md) {
  if (!md) return '';
  const withVideo = String(md).replace(/@\[video\]\(([^)\s]+)\)/g, videoEmbed);
  return sanitizeHtml(marked.parse(withVideo), SANITIZE_OPTS);
}

module.exports = { render };
