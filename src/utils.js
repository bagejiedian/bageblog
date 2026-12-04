// small shared helpers

// set a one-shot flash message via cookie (read & cleared by i18n middleware)
function setFlash(res, msg) {
  res.cookie('flash', String(msg), { maxAge: 60000, httpOnly: false, sameSite: 'lax' });
}

// turn a string into a url-friendly slug (ascii only); returns '' if nothing usable
function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

module.exports = { setFlash, slugify };
