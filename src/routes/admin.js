const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const router = express.Router();

const models = require('../models');
const { setSetting, getSetting, db } = require('../db');
const { t } = require('../i18n');
const { requireAdmin, setAuthCookie, clearAuthCookie } = require('../auth');
const { setFlash, slugify } = require('../utils');
const { CARD_COLORS, DEFAULT_COLOR } = require('../blog-presets');
const { loginLimiter, isValidImageFile, EXT_BY_MIME } = require('../security');
const md = require('../md');
const translate = require('../translate');
const { getAdminMenu } = require('../admin-menu');

// cover image uploads -> public/uploads (served as /uploads/...)
const uploadDir = path.join(__dirname, '..', '..', 'public', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    // extension is derived from a trusted mimetype whitelist, never from the user-supplied filename
    const ext = EXT_BY_MIME[file.mimetype] || '';
    cb(null, `post-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  }
});
const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  // only accept raster image mimetypes (rejects svg/html/etc.); magic-byte check runs after upload
  fileFilter: (req, file, cb) => cb(null, !!EXT_BY_MIME[file.mimetype])
});
// 顶部横幅图片通常较大，单独放宽到 10MB
const bannerUpload = multer({
  storage: uploadStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, !!EXT_BY_MIME[file.mimetype])
});

const PER_PAGE_ADMIN = 20;

// ---- public: admin login ----
router.get('/login', (req, res) => {
  if (req.user && req.user.role === 'admin') return res.redirect('/admin');
  res.render('admin/login', { error: null });
});

router.post('/login', loginLimiter, (req, res) => {
  const identifier = (req.body.username || '').trim();
  const password = req.body.password || '';
  const fail = () => res.render('admin/login', { error: t('auth.loginFailed', req.lang) });
  if (!identifier || !password) return fail();
  const user = models.getUserByLogin(identifier);
  if (!user || user.role !== 'admin' || !bcrypt.compareSync(password, user.password_hash)) return fail();
  setAuthCookie(res, user.id);
  res.redirect('/admin');
});

router.all('/logout', (req, res) => {
  clearAuthCookie(res);
  res.redirect('/admin/login');
});

// ---- everything below requires an admin session ----
router.use(requireAdmin);

// sidebar menu order shared by every admin page
router.use((req, res, next) => {
  res.locals.adminMenu = getAdminMenu(getSetting('admin_menu_order', ''));
  next();
});

router.get('/', (req, res) => {
  const counts = {
    posts: models.countPosts(),
    comments: models.countComments(),
    users: models.countUsers()
  };
  const recentPosts = models.getRecentPosts(5);
  const recentComments = models.getRecentComments(5);
  res.render('admin/dashboard', { counts, recentPosts, recentComments });
});

// ---- posts CRUD ----
router.get('/menu-order', (req, res) => {
  res.render('admin/menu-order');
});
router.post('/menu-order/move', (req, res) => {
  const key = String(req.body.key || '');
  const direction = req.body.direction === 'up' ? 'up' : 'down';
  const order = getAdminMenu(getSetting('admin_menu_order', '')).map((item) => item.key);
  const index = order.indexOf(key);
  if (index >= 0) {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target >= 0 && target < order.length) {
      const current = order[index];
      order[index] = order[target];
      order[target] = current;
      setSetting('admin_menu_order', order.join(','));
    }
  }
  res.redirect('/admin/menu-order');
});

function postDataFromBody(req) {
  const b = req.body;
  // only allow the preset sizes offered in the editor, so no arbitrary CSS can be injected
  const pickSize = (value, allowed, fallback) => {
    const n = parseInt(value, 10);
    return allowed.indexOf(n) !== -1 ? n : fallback;
  };
  return {
    title_zh: (b.title_zh || '').trim(),
    title_en: (b.title_en || '').trim(),
    excerpt_zh: (b.excerpt_zh || '').trim(),
    excerpt_en: (b.excerpt_en || '').trim(),
    content_zh: b.content_zh || '',
    content_en: b.content_en || '',
    slug: (b.slug || '').trim(),
    category_id: b.category_id ? parseInt(b.category_id, 10) : null,
    cover: req.file ? '/uploads/' + req.file.filename : (b.cover_url || '').trim(),
    pinned: b.pinned === '1' ? 1 : 0,
    status: b.status === 'draft' ? 'draft' : 'published',
    title_size: pickSize(b.title_size, [0, 26, 30, 34, 38, 44, 52], 0),
    body_size: pickSize(b.body_size, [0, 15, 16, 17, 18, 20], 0),
    image_size: pickSize(b.image_size, [25, 50, 75, 100], 100),
    video_size: pickSize(b.video_size, [25, 50, 75, 100], 100),
    show_cover: b.show_cover === '1' ? 1 : 0
  };
}

function ensureUniqueSlug(slug, excludeId) {
  let candidate = slug;
  let i = 2;
  while (true) {
    const found = models.getPostBySlug(candidate);
    if (!found || found.id === excludeId) return candidate;
    candidate = `${slug}-${i++}`;
  }
}

router.get('/posts', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const q = (req.query.q || '').toString().trim();
  const statusParam = ['published', 'draft'].includes(req.query.status) ? req.query.status : null;
  const result = models.listPosts({ page, perPage: PER_PAGE_ADMIN, sort: 'date', q: q || null, status: statusParam });
  res.render('admin/posts', {
    posts: result.posts,
    page: result.page,
    totalPages: result.totalPages,
    q,
    statusFilter: req.query.status || ''
  });
});

router.get('/posts/new', (req, res) => {
  res.render('admin/post-form', { post: null, error: null });
});

router.get('/posts/:id/edit', (req, res) => {
  const post = models.getPostById(parseInt(req.params.id, 10));
  if (!post) return res.status(404).render('404');
  res.render('admin/post-form', { post, error: null });
});

router.post('/posts', upload.single('cover_file'), (req, res) => {
  // reject spoofed/non-raster uploads (mimetype can be faked) -> delete the file and error
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return res.render('admin/post-form', {
      post: { ...postDataFromBody(req), id: req.body.id ? parseInt(req.body.id, 10) : null },
      error: t('admin.coverInvalid', req.lang)
    });
  }
  const data = postDataFromBody(req);
  if (!data.title_zh) {
    return res.render('admin/post-form', {
      post: { ...data, id: req.body.id ? parseInt(req.body.id, 10) : null },
      error: t('admin.postTitleRequired', req.lang)
    });
  }
  let slug = data.slug ? slugify(data.slug) : slugify(data.title_zh);
  if (!slug) slug = 'post-' + Date.now();
  const editingId = req.body.id ? parseInt(req.body.id, 10) : null;
  slug = ensureUniqueSlug(slug, editingId);

  if (editingId) {
    // keep existing cover when no new cover provided on edit
    if (!data.cover) {
      const existing = models.getPostById(editingId);
      data.cover = existing ? existing.cover || '' : '';
    }
    models.updatePost(editingId, { ...data, slug });
    setFlash(res, t('admin.postSaved', req.lang));
    return res.redirect('/admin/posts/' + editingId + '/edit');
  }
  const info = models.createPost({ ...data, slug, author_id: req.user.id });
  setFlash(res, t('admin.postSaved', req.lang));
  res.redirect('/admin/posts/' + info.lastInsertRowid + '/edit');
});

router.post('/posts/:id/delete', (req, res) => {
  models.deletePost(parseInt(req.params.id, 10));
  setFlash(res, t('admin.postDeleted', req.lang));
  res.redirect('/admin/posts');
});

// keep the current filter / page when returning to the post list after a row action
function postsRedirect(req, res) {
  const params = new URLSearchParams();
  if (req.body.q) params.set('q', req.body.q);
  if (req.body.status) params.set('status', req.body.status);
  const page = parseInt(req.body.page, 10);
  if (page > 1) params.set('page', String(page));
  const qs = params.toString();
  res.redirect('/admin/posts' + (qs ? '?' + qs : ''));
}

router.post('/posts/:id/toggle-hidden', (req, res) => {
  const hidden = models.togglePostHidden(parseInt(req.params.id, 10));
  if (hidden === null) return res.status(404).render('404');
  setFlash(res, t(hidden ? 'admin.postHidden' : 'admin.postShown', req.lang));
  postsRedirect(req, res);
});

router.post('/posts/:id/move', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const direction = req.body.direction === 'up' ? 'up' : 'down';
  if (!models.getPostById(id)) return res.status(404).render('404');
  if (!models.movePost(id, direction)) setFlash(res, t('admin.cmdMoveEdge', req.lang));
  postsRedirect(req, res);
});

router.post('/posts/bulk-category', (req, res) => {
  const raw = req.body.ids;
  const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const ids = [...new Set(list.map((value) => positiveId(value)).filter(Boolean))].slice(0, 500);
  if (!ids.length) {
    setFlash(res, t('admin.batchNoneSelected', req.lang));
    return postsRedirect(req, res);
  }
  const rawCategory = (req.body.category_id || '').trim();
  let categoryId = null;
  if (rawCategory) {
    const category = positiveId(rawCategory) ? models.getCategoryById(positiveId(rawCategory)) : null;
    if (!category) return res.status(400).send('Bad request');
    categoryId = category.id;
  }
  models.bulkUpdatePostCategory(ids, categoryId);
  setFlash(res, t('admin.bulkCategoryDone', req.lang).replace('{n}', ids.length));
  postsRedirect(req, res);
});

// live Markdown preview used by the article editor (same renderer as the public site)
router.post('/markdown/preview', (req, res) => {
  res.json({ html: md.render((req.body && req.body.content) || '') });
});

// generic Chinese -> English translation used by every admin form
router.post('/translate', async (req, res) => {
  const rawItems = req.body && Array.isArray(req.body.items) ? req.body.items : [];
  const items = rawItems
    .slice(0, 60)
    .filter((item) => item && String(item.text || '').trim());
  if (!items.length) {
    return res.status(400).json({ error: t('admin.translateEmpty', req.lang) });
  }

  const translations = {};
  const errors = [];
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++];
      const key = String(item.key == null ? '' : item.key).slice(0, 80);
      if (!key) continue;
      try {
        const text = String(item.text || '');
        translations[key] = item.markdown
          ? await translate.translateMarkdown(text)
          : await translate.translateText(text);
      } catch (error) {
        errors.push({ key, error: error.message || t('admin.translateFailed', req.lang) });
      }
    }
  }

  await Promise.all([worker(), worker()]);

  if (!Object.keys(translations).length) {
    return res.status(502).json({
      error: errors[0] ? errors[0].error : t('admin.translateFailed', req.lang)
    });
  }
  res.json({ translations, errors });
});

// one-click Chinese -> English translation for title, excerpt and Markdown body
router.post('/posts/translate', async (req, res) => {
  const title = String((req.body && req.body.title) || '').trim();
  const excerpt = String((req.body && req.body.excerpt) || '').trim();
  const content = String((req.body && req.body.content) || '');
  if (!title && !excerpt && !content.trim()) {
    return res.status(400).json({ error: t('admin.translateEmpty', req.lang) });
  }

  try {
    const [titleEn, excerptEn, contentEn] = await Promise.all([
      title ? translate.translateText(title) : Promise.resolve(''),
      excerpt ? translate.translateText(excerpt) : Promise.resolve(''),
      content.trim() ? translate.translateMarkdown(content) : Promise.resolve('')
    ]);
    res.json({ title: titleEn, excerpt: excerptEn, content: contentEn });
  } catch (error) {
    res.status(502).json({ error: error.message || t('admin.translateFailed', req.lang) });
  }
});

// upload an image inserted into the article body
router.post('/posts/media', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: t('admin.uploadFailed', req.lang) });
  if (!isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return res.status(400).json({ error: t('admin.uploadFailed', req.lang) });
  }
  res.json({ url: '/uploads/' + req.file.filename });
});

// ---- categories (article taxonomy: 1111 / VPS / ...) ----
function renderCategoryForm(req, res, category, error, status = 200) {
  res.status(status).render('admin/category-form', {
    active: 'categories',
    category: category || { name_zh: '', name_en: '', slug: '', sort: 0 },
    error: error || null
  });
}
router.get('/categories', (req, res) => {
  res.render('admin/categories', { active: 'categories', categories: models.getCategories() });
});
router.get('/categories/new', (req, res) => {
  renderCategoryForm(req, res, null, null);
});
router.get('/categories/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const category = id ? models.getCategoryById(id) : null;
  if (!category) return res.status(404).send('Not found');
  renderCategoryForm(req, res, category, null);
});
router.post('/categories', (req, res) => {
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getCategoryById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const name_zh = (req.body.name_zh || '').trim();
  const name_en = (req.body.name_en || '').trim();
  let slug = (req.body.slug || '').trim();
  const sort = Number(req.body.sort || 0);

  if (!name_zh) {
    return renderCategoryForm(req, res, { ...req.body, id: rawId || null }, t('admin.categoryNameRequired', req.lang), 400);
  }
  if (!slug) slug = slugify(name_zh);
  const dup = models.getCategoryBySlug(slug);
  if (dup && (!id || dup.id !== id)) {
    return renderCategoryForm(req, res, { ...req.body, id: rawId || null }, t('admin.categorySlugExists', req.lang), 400);
  }

  const data = { name_zh, name_en: name_en || name_zh, slug, sort };
  if (id) models.updateCategory(id, data);
  else models.createCategory(data);
  setFlash(res, t('admin.categorySaved', req.lang));
  res.redirect('/admin/categories');
});
router.post('/categories/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getCategoryById(id)) return res.status(404).send('Not found');
  models.deleteCategory(id);
  setFlash(res, t('admin.categoryDeleted', req.lang));
  res.redirect('/admin/categories');
});

// ---- blog page content: quick cards + left feature menu ----
function blogCommonData(req) {
  return {
    icon: (req.body.icon || '').trim(),
    label_zh: (req.body.label_zh || '').trim(),
    label_en: (req.body.label_en || '').trim(),
    url: (req.body.url || '').trim() || '#',
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled ? 1 : 0
  };
}

function renderBlogCardForm(req, res, card, error, status = 200) {
  res.status(status).render('admin/blog-card-form', {
    active: 'blog',
    card: card || { icon: '', label_zh: '', label_en: '', url: '', color: DEFAULT_COLOR, sort: 0, enabled: 1 },
    colors: CARD_COLORS,
    error: error || null
  });
}

function renderBlogMenuForm(req, res, item, error, status = 200) {
  res.status(status).render('admin/blog-menu-form', {
    active: 'blog',
    item: item || { icon: '', label_zh: '', label_en: '', url: '', sort: 0, enabled: 1 },
    error: error || null
  });
}

router.get('/blog', (req, res) => {
  res.render('admin/blog', {
    active: 'blog',
    cards: models.getBlogCards(),
    menu: models.getBlogMenu(),
    sidebarModule: {
      enabled: getSetting('blog_sidebar_module_enabled', '0') === '1',
      type: getSetting('blog_sidebar_module_type', 'vps'),
      title_zh: getSetting('blog_sidebar_module_title_zh', ''),
      title_en: getSetting('blog_sidebar_module_title_en', ''),
      text_zh: getSetting('blog_sidebar_module_text_zh', ''),
      text_en: getSetting('blog_sidebar_module_text_en', ''),
      image: getSetting('blog_sidebar_module_image', ''),
      url: getSetting('blog_sidebar_module_url', ''),
      button_zh: getSetting('blog_sidebar_module_button_zh', ''),
      button_en: getSetting('blog_sidebar_module_button_en', '')
    }
  });
});

router.post('/blog/sidebar', upload.single('sidebar_image'), (req, res) => {
  let image = (req.body.image || '').trim();
  if (req.file) {
    if (!isValidImageFile(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (_) {}
      setFlash(res, t('admin.coverInvalid', req.lang));
      return res.redirect('/admin/blog');
    }
    image = '/uploads/' + req.file.filename;
  }

  setSetting('blog_sidebar_module_enabled', req.body.enabled ? '1' : '0');
  setSetting('blog_sidebar_module_type', req.body.type === 'ad' ? 'ad' : 'vps');
  setSetting('blog_sidebar_module_title_zh', (req.body.title_zh || '').trim());
  setSetting('blog_sidebar_module_title_en', (req.body.title_en || '').trim());
  setSetting('blog_sidebar_module_text_zh', (req.body.text_zh || '').trim());
  setSetting('blog_sidebar_module_text_en', (req.body.text_en || '').trim());
  setSetting('blog_sidebar_module_image', image);
  setSetting('blog_sidebar_module_url', (req.body.url || '').trim());
  setSetting('blog_sidebar_module_button_zh', (req.body.button_zh || '').trim());
  setSetting('blog_sidebar_module_button_en', (req.body.button_en || '').trim());

  setFlash(res, t('admin.blogSidebarSaved', req.lang));
  res.redirect('/admin/blog');
});

// quick cards
router.get('/blog/cards/new', (req, res) => renderBlogCardForm(req, res, null, null));
router.get('/blog/cards/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const card = id ? models.getBlogCardById(id) : null;
  if (!card) return res.status(404).send('Not found');
  renderBlogCardForm(req, res, card, null);
});
router.post('/blog/cards', (req, res) => {
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getBlogCardById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const data = blogCommonData(req);
  const color = (req.body.color || '').trim();
  data.color = CARD_COLORS.some((c) => c.key === color) ? color : DEFAULT_COLOR;

  if (!data.label_zh) {
    return renderBlogCardForm(req, res, { ...data, id: rawId || null }, t('admin.blogLabelRequired', req.lang), 400);
  }
  if (id) models.updateBlogCard(id, data);
  else models.createBlogCard(data);
  setFlash(res, t('admin.blogSaved', req.lang));
  res.redirect('/admin/blog');
});
router.post('/blog/cards/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getBlogCardById(id)) return res.status(404).send('Not found');
  models.deleteBlogCard(id);
  setFlash(res, t('admin.blogDeleted', req.lang));
  res.redirect('/admin/blog');
});

// left feature menu
router.get('/blog/menu/new', (req, res) => renderBlogMenuForm(req, res, null, null));
router.get('/blog/menu/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const item = id ? models.getBlogMenuItemById(id) : null;
  if (!item) return res.status(404).send('Not found');
  renderBlogMenuForm(req, res, item, null);
});
router.post('/blog/menu', (req, res) => {
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getBlogMenuItemById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const data = blogCommonData(req);
  if (!data.label_zh) {
    return renderBlogMenuForm(req, res, { ...data, id: rawId || null }, t('admin.blogLabelRequired', req.lang), 400);
  }
  if (id) models.updateBlogMenuItem(id, data);
  else models.createBlogMenuItem(data);
  setFlash(res, t('admin.blogSaved', req.lang));
  res.redirect('/admin/blog');
});
router.post('/blog/menu/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getBlogMenuItemById(id)) return res.status(404).send('Not found');
  models.deleteBlogMenuItem(id);
  setFlash(res, t('admin.blogDeleted', req.lang));
  res.redirect('/admin/blog');
});

// ---- navigation and curated VPS content ----
const NAV_PLACEMENTS = ['header', 'social', 'footer'];
const NAV_KINDS = ['link', 'group', 'placeholder'];
const NAV_ICONS = ['youtube', 'github', 'email', 'telegram', 'rss', 'admin'];
const VPS_SETTING_KEYS = [
  'vps_eyebrow_zh', 'vps_eyebrow_en', 'vps_title_zh', 'vps_title_en',
  'vps_intro_zh', 'vps_intro_en', 'vps_dedicated_note_zh', 'vps_dedicated_note_en',
  'vps_disclosure_zh', 'vps_disclosure_en',
  'vps_eyebrow_size', 'vps_title_size', 'vps_intro_size',
  'proxy_eyebrow_zh', 'proxy_eyebrow_en', 'proxy_title_zh', 'proxy_title_en',
  'proxy_intro_zh', 'proxy_intro_en', 'proxy_note_zh', 'proxy_note_en',
  'proxy_disclosure_zh', 'proxy_disclosure_en',
  'proxy_eyebrow_size', 'proxy_title_size', 'proxy_intro_size'
];

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
function validNavUrl(value) {
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (value.startsWith('/')) {
    if (value.startsWith('//') || value.startsWith('/\\') || value.includes('\\')) return false;
    try {
      return new URL(value, 'http://localhost').origin === 'http://localhost';
    } catch {
      return false;
    }
  }
  try {
    const url = new URL(value);
    if (url.protocol === 'mailto:') return !!url.pathname;
    return (url.protocol === 'http:' || url.protocol === 'https:') && !!url.hostname;
  } catch {
    return false;
  }
}
function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !!url.hostname;
  } catch {
    return false;
  }
}
function navGroups(excludeId = null) {
  return models.getNavItems().filter((item) =>
    item.placement === 'header' && item.kind === 'group' && !item.parent_id && item.id !== excludeId
  );
}
function renderNavForm(req, res, item, error, status = 200) {
  return res.status(status).render('admin/nav-form', {
    item,
    groups: navGroups(positiveId(item && item.id)),
    error
  });
}
function renderProviderForm(req, res, provider, error, status = 200) {
  const kind = provider && provider.kind === 'proxy' ? 'proxy' : 'vps';
  return res.status(status).render('admin/vps-provider-form', {
    provider,
    error,
    groups: models.getVpsProviderGroups(false, kind),
    providerGroupIds: provider && provider.id ? models.getProviderGroupIds(provider.id) : []
  });
}

router.get('/navigation', (req, res) => {
  res.render('admin/navigation', { items: models.getNavItems() });
});
router.post('/navigation/:id/toggle', (req, res) => {
  const id = positiveId(req.params.id);
  const item = id ? models.getNavItemById(id) : null;
  if (!item) return res.status(404).send('Not found');
  const nextEnabled = item.enabled ? 0 : 1;
  models.updateNavItem(id, {
    parent_id: item.parent_id,
    placement: item.placement,
    kind: item.kind,
    label_zh: item.label_zh,
    label_en: item.label_en,
    url: item.url,
    icon: item.icon,
    target_blank: item.target_blank,
    enabled: nextEnabled,
    sort: item.sort
  });
  setFlash(res, t(nextEnabled ? 'admin.navShown' : 'admin.navHidden', req.lang));
  res.redirect('/admin/navigation');
});
router.get('/navigation/new', (req, res) => {
  renderNavForm(req, res, null, null);
});
router.get('/navigation/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const item = id ? models.getNavItemById(id) : null;
  if (!item) return res.status(404).render('404');
  renderNavForm(req, res, item, null);
});
router.post('/navigation', (req, res) => {
  const rawId = (req.body.id || '').trim();
  const editingId = rawId ? positiveId(rawId) : null;
  const rawParentId = (req.body.parent_id || '').trim();
  const parentId = rawParentId ? positiveId(rawParentId) : null;
  const data = {
    placement: (req.body.placement || '').trim(),
    kind: (req.body.kind || '').trim(),
    parent_id: parentId,
    label_zh: (req.body.label_zh || '').trim(),
    label_en: (req.body.label_en || '').trim(),
    url: (req.body.url || '').trim(),
    icon: (req.body.icon || '').trim(),
    target_blank: req.body.target_blank === '1' ? 1 : 0,
    enabled: req.body.enabled === '1' ? 1 : 0,
    sort: Number(req.body.sort || 0)
  };
  const fail = (key) => renderNavForm(req, res, { ...data, id: rawId || null }, t(key, req.lang), 400);
  const existing = editingId ? models.getNavItemById(editingId) : null;
  if ((rawId && !editingId) || (editingId && !existing)) return fail('admin.invalidId');
  if (!NAV_PLACEMENTS.includes(data.placement)) return fail('admin.invalidNavPlacement');
  if (!NAV_KINDS.includes(data.kind)) return fail('admin.invalidNavKind');
  if (!data.label_zh) return fail('admin.navNameRequired');
  if (!Number.isSafeInteger(data.sort)) return fail('admin.invalidSort');
  if (!NAV_ICONS.includes(data.icon) && data.icon !== '') return fail('admin.invalidNavIcon');
  if ((rawParentId && !parentId) || (parentId && (data.kind !== 'link' || data.placement !== 'header'))) {
    return fail('admin.invalidNavParent');
  }
  if (data.placement !== 'header' && data.kind !== 'link') return fail('admin.invalidNavKind');

  if (data.kind === 'link') {
    if (!validNavUrl(data.url)) return fail('admin.invalidNavUrl');
    if (parentId) {
      const parent = models.getNavItemById(parentId);
      if (!parent || parent.id === editingId || parent.kind !== 'group' || parent.placement !== 'header' || parent.parent_id) {
        return fail('admin.invalidNavParent');
      }
    }
  } else {
    data.parent_id = null;
    data.url = '';
    data.icon = '';
    data.target_blank = 0;
  }

  if (existing && existing.kind === 'group' && (data.kind !== 'group' || data.placement !== 'header')) {
    const hasChildren = models.getNavItems().some((item) => item.parent_id === editingId);
    if (hasChildren) return fail('admin.navGroupHasChildren');
  }

  if (editingId) models.updateNavItem(editingId, data);
  else models.createNavItem(data);
  setFlash(res, t('admin.navSaved', req.lang));
  res.redirect('/admin/navigation');
});
router.post('/navigation/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return res.status(404).render('404');
  models.deleteNavItem(id);
  setFlash(res, t('admin.navDeleted', req.lang));
  res.redirect('/admin/navigation');
});

// ---- IP check tools ----
function renderIpToolForm(req, res, tool, error, status = 200) {
  return res.status(status).render('admin/ip-tool-form', { tool, error });
}
function ipToolData(req, existing) {
  return {
    name: (req.body.name || '').trim(),
    url: (req.body.url || '').trim(),
    description_zh: (req.body.description_zh || '').trim(),
    description_en: (req.body.description_en || '').trim(),
    icon: req.file ? '/uploads/' + req.file.filename : ((req.body.icon_url || '').trim() || (existing ? existing.icon || '' : '')),
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled === '1' ? 1 : 0
  };
}

const IP_PAGE_TEXT_KEYS = [
  'ip_eyebrow_zh', 'ip_eyebrow_en', 'ip_title_zh', 'ip_title_en',
  'ip_subtitle_zh', 'ip_subtitle_en', 'ip_empty_zh', 'ip_empty_en',
  'ip_no_desc_zh', 'ip_no_desc_en'
];

router.get('/ip-tools', (req, res) => {
  const ipTextDefaults = [
    ['ip_eyebrow', 'ip.eyebrow'],
    ['ip_title', 'nav.ipCheck'],
    ['ip_subtitle', 'ip.subtitle'],
    ['ip_empty', 'ip.empty'],
    ['ip_no_desc', 'ip.noDesc']
  ];
  const pageText = {};
  for (const [key, i18nKey] of ipTextDefaults) {
    pageText[key + '_zh'] = getSetting(key + '_zh', t(i18nKey, 'zh'));
    pageText[key + '_en'] = getSetting(key + '_en', t(i18nKey, 'en'));
  }
  res.render('admin/ip-tools', { tools: models.getIpTools(false), pageText });
});
router.post('/ip-tools/page-text', (req, res) => {
  for (const key of IP_PAGE_TEXT_KEYS) setSetting(key, (req.body[key] ?? '').toString());
  setFlash(res, t('admin.ipPageTextSaved', req.lang));
  res.redirect('/admin/ip-tools');
});
router.get('/ip-tools/new', (req, res) => {
  renderIpToolForm(req, res, null, null);
});
router.get('/ip-tools/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const tool = id ? models.getIpToolById(id) : null;
  if (!tool) return res.status(404).send('Not found');
  renderIpToolForm(req, res, tool, null);
});
router.post('/ip-tools', upload.single('icon_file'), (req, res) => {
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return renderIpToolForm(req, res, { ...req.body, id: req.body.id || null }, t('admin.coverInvalid', req.lang), 400);
  }
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getIpToolById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const data = ipToolData(req, existing);
  const fail = (key) => renderIpToolForm(req, res, { ...data, id: rawId || null }, t(key, req.lang), 400);
  if (!data.name) return fail('admin.ipToolNameRequired');
  if (!validHttpUrl(data.url)) return fail('admin.ipToolUrlInvalid');

  if (id) models.updateIpTool(id, data);
  else models.createIpTool(data);
  setFlash(res, t('admin.ipToolSaved', req.lang));
  res.redirect('/admin/ip-tools');
});
router.post('/ip-tools/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getIpToolById(id)) return res.status(404).send('Not found');
  models.deleteIpTool(id);
  setFlash(res, t('admin.ipToolDeleted', req.lang));
  res.redirect('/admin/ip-tools');
});

// ---- web directory (nav sites) ----
function renderNavSiteForm(req, res, site, error, status = 200) {
  return res.status(status).render('admin/nav-site-form', { site, error, categories: models.getNavCategories() });
}
function navSiteData(req, existing) {
  const categoryId = positiveId(req.body.category_id);
  const category = categoryId ? models.getNavCategoryById(categoryId) : null;
  return {
    category: category ? category.name : '',
    category_id: category ? category.id : null,
    target: req.body.target === 'self' ? 'self' : 'blank',
    name: (req.body.name || '').trim(),
    url: (req.body.url || '').trim(),
    description_zh: (req.body.description_zh || '').trim(),
    description_en: (req.body.description_en || '').trim(),
    icon: req.file ? '/uploads/' + req.file.filename : ((req.body.icon_url || '').trim() || (existing ? existing.icon || '' : '')),
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled === '1' ? 1 : 0
  };
}

// ---- directory categories ----
const NAV_PRESET_ICONS = ['category', 'star', 'cloud', 'server', 'ai', 'tools', 'globe', 'media', 'mail', 'disk', 'card', 'download', 'social'];
function renderNavCategoryForm(req, res, category, error, status = 200) {
  return res.status(status).render('admin/nav-category-form', { category, error, presets: NAV_PRESET_ICONS });
}
function navCategoryIcon(req, existing) {
  if (req.file) return '/uploads/' + req.file.filename;
  const rawPreset = (req.body.preset_icon || '').trim();
  const presetName = rawPreset.indexOf('preset:') === 0 ? rawPreset.slice(7) : rawPreset;
  if (presetName && NAV_PRESET_ICONS.includes(presetName)) return 'preset:' + presetName;
  const url = (req.body.icon_url || '').trim();
  return url || (existing ? existing.icon || '' : '');
}

const DIR_PAGE_TEXT_KEYS = [
  'dir_eyebrow_zh', 'dir_eyebrow_en',
  'dir_title_zh', 'dir_title_en',
  'dir_subtitle_zh', 'dir_subtitle_en',
  'dir_search_placeholder_zh', 'dir_search_placeholder_en',
  'dir_empty_zh', 'dir_empty_en',
  'dir_no_match_zh', 'dir_no_match_en',
  'dir_no_desc_zh', 'dir_no_desc_en',
  'dir_uncategorized_zh', 'dir_uncategorized_en',
  'dir_all_label_zh', 'dir_all_label_en'
];

router.get('/nav-categories', (req, res) => {
  const categories = models.getNavCategories();
  const sites = models.getNavSites(false);
  const byCat = new Map();
  for (const site of sites) {
    const key = site.category_id || 0;
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key).push(site);
  }
  const groups = categories.map((category) => ({ ...category, sites: byCat.get(category.id) || [] }));
  const pageText = {};
  const dirTextDefaults = [
    ['dir_eyebrow', 'dir.eyebrow'],
    ['dir_title', 'dir.title'],
    ['dir_subtitle', 'dir.subtitle'],
    ['dir_search_placeholder', 'dir.searchPlaceholder'],
    ['dir_empty', 'dir.empty'],
    ['dir_no_match', 'dir.noMatch'],
    ['dir_no_desc', 'dir.noDesc'],
    ['dir_uncategorized', 'dir.uncategorized'],
    ['dir_all_label', 'dir.allTools']
  ];
  for (const [settingKey, i18nKey] of dirTextDefaults) {
    pageText[settingKey + '_zh'] = getSetting(settingKey + '_zh', t(i18nKey, 'zh'));
    pageText[settingKey + '_en'] = getSetting(settingKey + '_en', t(i18nKey, 'en'));
  }
  pageText.search_enabled = getSetting('dir_search_enabled', '1') === '1';
  pageText.all_enabled = getSetting('dir_all_enabled', '1') === '1';
  res.render('admin/nav-categories', {
    categories,
    groups,
    uncategorized: byCat.get(0) || [],
    commands: models.getQuickCommands(false),
    pageText,
    commandSection: {
      title_zh: getSetting('cmd_section_title_zh', '一键搭建'),
      title_en: getSetting('cmd_section_title_en', 'One-click Setup'),
      icon: getSetting('cmd_section_icon', '⚡'),
      sort: Number(getSetting('cmd_section_sort', '999')) || 999
    }
  });
});

router.post('/nav-categories/page-text', (req, res) => {
  for (const key of DIR_PAGE_TEXT_KEYS) setSetting(key, (req.body[key] ?? '').toString());
  setSetting('dir_search_enabled', req.body.search_enabled ? '1' : '0');
  setSetting('dir_all_enabled', req.body.all_enabled ? '1' : '0');
  setFlash(res, t('admin.pageTextSaved', req.lang));
  res.redirect('/admin/nav-categories');
});
router.get('/nav-categories/new', (req, res) => {
  renderNavCategoryForm(req, res, null, null);
});
router.get('/nav-categories/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const category = id ? models.getNavCategoryById(id) : null;
  if (!category) return res.status(404).send('Not found');
  renderNavCategoryForm(req, res, category, null);
});
router.post('/nav-categories', upload.single('icon_file'), (req, res) => {
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return renderNavCategoryForm(req, res, { ...req.body, id: req.body.id || null }, t('admin.coverInvalid', req.lang), 400);
  }
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getNavCategoryById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const data = {
    name: (req.body.name || '').trim(),
    name_en: (req.body.name_en || '').trim(),
    icon: navCategoryIcon(req, existing),
    sort: Number(req.body.sort || 0)
  };
  if (!data.name) return renderNavCategoryForm(req, res, { ...data, id: rawId || null }, t('admin.navCategoryNameRequired', req.lang), 400);

  if (id) models.updateNavCategory(id, data);
  else models.createNavCategory(data);
  setFlash(res, t('admin.navCategorySaved', req.lang));
  res.redirect('/admin/nav-categories');
});
router.post('/nav-categories/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getNavCategoryById(id)) return res.status(404).send('Not found');
  models.deleteNavCategory(id);
  setFlash(res, t('admin.navCategoryDeleted', req.lang));
  res.redirect('/admin/nav-categories');
});

// ---- quick commands ----
function renderCommandForm(req, res, item, error, status = 200) {
  return res.status(status).render('admin/commands-form', { item, error });
}

router.get('/commands', (req, res) => {
  res.redirect('/admin/nav-categories');
});
router.get('/commands/new', (req, res) => {
  renderCommandForm(req, res, null, null);
});
router.get('/commands/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const item = id ? models.getQuickCommandById(id) : null;
  if (!item) return res.status(404).send('Not found');
  renderCommandForm(req, res, item, null);
});
router.post('/commands', upload.single('icon_file'), (req, res) => {
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return renderCommandForm(req, res, { ...req.body, id: req.body.id || null }, t('admin.coverInvalid', req.lang), 400);
  }
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getQuickCommandById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const data = {
    title: (req.body.title || '').trim(),
    icon: req.file ? '/uploads/' + req.file.filename : ((req.body.icon || '').trim() || (existing ? existing.icon || '' : '')),
    command: (req.body.command || '').trim(),
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled === '1' ? 1 : 0
  };
  const fail = (key) => renderCommandForm(req, res, { ...data, id: rawId || null }, t(key, req.lang), 400);
  if (!data.title) return fail('admin.cmdTitleRequired');
  if (!data.command) return fail('admin.cmdTextRequired');

  if (id) models.updateQuickCommand(id, data);
  else models.createQuickCommand(data);
  setFlash(res, t('admin.cmdSaved', req.lang));
  res.redirect('/admin/nav-categories');
});
router.post('/commands/:id/move', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getQuickCommandById(id)) return res.status(404).send('Not found');
  const direction = req.body.direction === 'up' ? 'up' : 'down';
  if (!models.moveQuickCommand(id, direction)) {
    setFlash(res, t('admin.cmdMoveEdge', req.lang));
  }
  res.redirect('/admin/nav-categories');
});
router.post('/commands/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getQuickCommandById(id)) return res.status(404).send('Not found');
  models.deleteQuickCommand(id);
  setFlash(res, t('admin.cmdDeleted', req.lang));
  res.redirect('/admin/nav-categories');
});

router.post('/commands/settings', (req, res) => {
  setSetting('cmd_section_title_zh', (req.body.title_zh || '').trim() || '一键搭建');
  setSetting('cmd_section_title_en', (req.body.title_en || '').trim() || 'One-click Setup');
  setSetting('cmd_section_icon', (req.body.icon || '').trim() || '⚡');
  const rawSort = (req.body.sort || '').trim();
  const sort = rawSort ? Number(rawSort) : 999;
  setSetting('cmd_section_sort', String(Number.isFinite(sort) ? sort : 999));
  setFlash(res, t('admin.cmdSectionSaved', req.lang));
  res.redirect('/admin/nav-categories');
});

router.get('/nav-sites', (req, res) => {
  res.redirect('/admin/nav-categories');
});
router.get('/nav-sites/new', (req, res) => {
  const categoryId = positiveId(req.query.category_id);
  renderNavSiteForm(req, res, categoryId ? { category_id: categoryId } : null, null);
});
router.get('/nav-sites/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const site = id ? models.getNavSiteById(id) : null;
  if (!site) return res.status(404).send('Not found');
  renderNavSiteForm(req, res, site, null);
});
router.post('/nav-sites', upload.single('icon_file'), (req, res) => {
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return renderNavSiteForm(req, res, { ...req.body, id: req.body.id || null }, t('admin.coverInvalid', req.lang), 400);
  }
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  const existing = id ? models.getNavSiteById(id) : null;
  if ((rawId && !id) || (id && !existing)) return res.status(400).send('Bad request');

  const data = navSiteData(req, existing);
  const fail = (key) => renderNavSiteForm(req, res, { ...data, id: rawId || null }, t(key, req.lang), 400);
  if (!data.name) return fail('admin.navSiteNameRequired');
  if (data.url && !validHttpUrl(data.url)) return fail('admin.navSiteUrlInvalid');

  if (id) models.updateNavSite(id, data);
  else models.createNavSite(data);
  setFlash(res, t('admin.navSiteSaved', req.lang));
  res.redirect('/admin/nav-categories');
});
router.post('/nav-sites/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id || !models.getNavSiteById(id)) return res.status(404).send('Not found');
  models.deleteNavSite(id);
  setFlash(res, t('admin.navSiteDeleted', req.lang));
  // keep the admin on the same category section instead of jumping to the top
  res.redirect('/admin/nav-categories' + navAnchor(req.body.anchor));
});

// only allow the anchors rendered by nav-categories.ejs
function navAnchor(value) {
  const raw = String(value || '').trim();
  return /^cat-[a-zA-Z0-9_-]+$/.test(raw) ? '#' + raw : '';
}

// bulk actions for the tools list (enable / disable / delete / move)
router.post('/nav-sites/batch', (req, res) => {
  const raw = req.body.ids;
  const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const ids = [...new Set(list.map((value) => positiveId(value)).filter(Boolean))].slice(0, 500);
  const action = req.body.action;
  if (!ids.length) {
    setFlash(res, t('admin.batchNoneSelected', req.lang));
    return res.redirect('/admin/nav-categories');
  }

  if (action === 'enable' || action === 'disable') {
    models.bulkUpdateNavSites(ids, { enabled: action === 'enable' ? 1 : 0 });
  } else if (action === 'delete') {
    models.bulkDeleteNavSites(ids);
  } else if (action === 'move') {
    const rawTarget = (req.body.target_category_id || '').trim();
    if (!rawTarget) {
      models.bulkUpdateNavSites(ids, { category_id: null, category: '' });
    } else {
      const targetId = positiveId(rawTarget);
      const target = targetId ? models.getNavCategoryById(targetId) : null;
      if (!target) return res.status(400).send('Bad request');
      models.bulkUpdateNavSites(ids, { category_id: target.id, category: target.name });
    }
  } else {
    return res.status(400).send('Bad request');
  }

  setFlash(res, t('admin.batchDone', req.lang).replace('{n}', ids.length));
  res.redirect('/admin/nav-categories' + navAnchor(req.body.anchor));
});

router.get('/vps', (req, res) => {
  const kind = req.query.kind === 'proxy' ? 'proxy' : 'vps';
  res.render('admin/vps', {
    providers: models.getVpsProviders(false, kind),
    kind,
    groups: models.getVpsProviderGroups(false, kind),
    groupMap: models.getProviderGroupMap(kind)
  });
});

// bulk provider/group membership: add to groups, remove from groups, or clear all groups
router.post('/vps/providers/bulk-group', (req, res) => {
  const kind = req.body.kind === 'proxy' ? 'proxy' : 'vps';
  const back = kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps';
  const ids = [...new Set([].concat(req.body.ids || []).map((value) => positiveId(value)).filter(Boolean))];
  const groupIds = [...new Set([].concat(req.body.group_ids || []).map((value) => positiveId(value)).filter(Boolean))];
  const action = ['add', 'remove', 'clear'].includes(req.body.action) ? req.body.action : 'add';

  if (!ids.length) {
    setFlash(res, t('admin.bulkNoneSelected', req.lang));
    return res.redirect(back);
  }

  if (action === 'clear') {
    models.clearProviderGroups(ids);
  } else {
    if (!groupIds.length) {
      setFlash(res, t('admin.bulkGroupNoneSelected', req.lang));
      return res.redirect(back);
    }
    if (action === 'remove') models.removeProvidersFromGroups(ids, groupIds);
    else models.addProvidersToGroups(ids, groupIds);
  }

  setFlash(res, t('admin.bulkGroupSaved', req.lang).replace('{n}', String(ids.length)));
  res.redirect(back);
});

// provider sidebar groups
router.post('/vps/groups', (req, res) => {
  const kind = req.body.kind === 'proxy' ? 'proxy' : 'vps';
  const back = kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps';
  const rawId = (req.body.id || '').trim();
  const id = rawId ? positiveId(rawId) : null;
  if (rawId && (!id || !models.getVpsProviderGroupById(id))) return res.status(400).send('Bad request');
  const name_zh = (req.body.name_zh || '').trim();
  if (!name_zh) {
    setFlash(res, t('admin.groupNameRequired', req.lang));
    return res.redirect(back);
  }
  const data = {
    kind,
    name_zh,
    name_en: (req.body.name_en || '').trim() || name_zh,
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled ? 1 : 0
  };
  if (id) models.updateVpsProviderGroup(id, data);
  else models.createVpsProviderGroup(data);
  setFlash(res, t('admin.groupSaved', req.lang));
  res.redirect(back);
});
router.post('/vps/groups/:id/move', (req, res) => {
  const id = positiveId(req.params.id);
  const group = id ? models.getVpsProviderGroupById(id) : null;
  if (!group) return res.status(404).send('Not found');
  const direction = req.body.dir === 'up' ? -1 : 1;
  const ordered = models.getVpsProviderGroups(false, group.kind).map((g) => g.id);
  const from = ordered.indexOf(group.id);
  const to = from + direction;
  if (from >= 0 && to >= 0 && to < ordered.length) {
    ordered.splice(to, 0, ordered.splice(from, 1)[0]);
    models.reorderVpsProviderGroups(ordered);
  }
  setFlash(res, t('admin.groupSaved', req.lang));
  res.redirect(group.kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps');
});
router.post('/vps/groups/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  const group = id ? models.getVpsProviderGroupById(id) : null;
  if (!group) return res.status(404).send('Not found');
  models.deleteVpsProviderGroup(id);
  setFlash(res, t('admin.groupDeleted', req.lang));
  res.redirect(group.kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps');
});
router.post('/vps/settings', (req, res) => {
  // only update fields that were actually submitted, so saving the VPS copy
  // never clears the proxy copy (and vice versa)
  for (const key of VPS_SETTING_KEYS) {
    if (req.body[key] !== undefined) setSetting(key, req.body[key].toString());
  }
  setFlash(res, t('admin.vpsSettingsSaved', req.lang));
  res.redirect(req.body.kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps');
});
// 侧边栏设置单独保存，避免与页面文案互相覆盖
router.post('/vps/sidebar', (req, res) => {
  // 复选框只会提交 '1'（未勾选则字段缺失），显式判断避免字符串 '0' 被当成真值
  const flag = (value) => (value === '1' ? '1' : '0');
  for (const key of ['vps_sidebar_title_zh', 'vps_sidebar_title_en', 'vps_sidebar_all_label_zh', 'vps_sidebar_all_label_en']) {
    if (req.body[key] !== undefined) setSetting(key, (req.body[key] || '').toString().trim());
  }
  setSetting('vps_sidebar_title_enabled', flag(req.body.vps_sidebar_title_enabled));
  setSetting('vps_sidebar_all_enabled', flag(req.body.vps_sidebar_all_enabled));
  // 各段文字大小分别保存（px，0 表示默认）
  for (const key of ['vps_sidebar_title_size', 'vps_sidebar_all_size', 'vps_group_size']) {
    if (req.body[key] !== undefined) {
      const size = Math.max(0, Math.min(30, parseInt(req.body[key], 10) || 0));
      setSetting(key, String(size));
    }
  }
  setFlash(res, t('admin.vpsSettingsSaved', req.lang));
  res.redirect(req.body.kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps');
});
// 前台顶部搜索框（搜索框 + 分组筛选）显示开关，按 VPS / 住宅代理分别保存
router.post('/vps/search', (req, res) => {
  const kind = req.body.kind === 'proxy' ? 'proxy' : 'vps';
  // 横幅图片下方的介绍内容（留空则前台不显示）
  for (const lang of ['zh', 'en']) {
    const field = 'banner_intro_' + lang;
    if (req.body[field] !== undefined) setSetting(kind + '_' + field, String(req.body[field] || '').trim());
  }
  setSetting(kind + '_search_enabled', req.body.search_enabled === '1' ? '1' : '0');
  setFlash(res, t('admin.vpsSettingsSaved', req.lang));
  res.redirect(kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps');
});

// 前台 VPS / 住宅代理页顶部横幅：管理员在前台模块里上传，保存为站点设置，所有访客可见
router.post(
  '/vps/banner',
  (req, res, next) => {
    // multer 错误（超大文件、非法格式）时给出提示而不是 500 页面
    bannerUpload.single('banner_file')(req, res, (err) => {
      if (!err) return next();
      const kind = req.body && req.body.kind === 'proxy' ? 'proxy' : 'vps';
      setFlash(res, t('admin.coverInvalid', req.lang));
      return res.redirect(kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps');
    });
  },
  (req, res) => {
  const kind = req.body.kind === 'proxy' ? 'proxy' : 'vps';
  const back = kind === 'proxy' ? '/admin/vps?kind=proxy' : '/admin/vps';
  const wantsJson = req.xhr || String(req.get('accept') || '').includes('application/json');
  const fail = (key) => {
    if (wantsJson) return res.status(400).json({ error: t(key, req.lang) });
    setFlash(res, t(key, req.lang));
    return res.redirect(back);
  };

  const key = kind + '_banner_image';
  const previous = (getSetting(key, '') || '').trim();

  // 移除横幅：清空设置并删除旧文件（前台随之不再显示整个模块）
  if (req.body.action === 'remove') {
    setSetting(key, '');
    if (previous.startsWith('/uploads/')) {
      try { fs.unlinkSync(path.join(uploadDir, path.basename(previous))); } catch (_) {}
    }
    setFlash(res, t('admin.vpsSettingsSaved', req.lang));
    return wantsJson ? res.json({ url: '' }) : res.redirect(back);
  }

  if (!req.file) return fail('admin.uploadFailed');
  if (!isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return fail('admin.coverInvalid');
  }
  const url = '/uploads/' + req.file.filename;
  setSetting(key, url);
  // 清理被替换掉的自上传横幅文件
  if (previous && previous !== url && previous.startsWith('/uploads/')) {
    try { fs.unlinkSync(path.join(uploadDir, path.basename(previous))); } catch (_) {}
  }
  if (wantsJson) return res.json({ url });
  setFlash(res, t('admin.vpsSettingsSaved', req.lang));
  return res.redirect(back);
  }
);

router.get('/vps/providers/new', (req, res) => {
  renderProviderForm(req, res, { kind: req.query.kind === 'proxy' ? 'proxy' : 'vps' }, null);
});
router.get('/vps/providers/:id/edit', (req, res) => {
  const id = positiveId(req.params.id);
  const provider = id ? models.getVpsProviderById(id) : null;
  if (!provider) return res.status(404).render('404');
  renderProviderForm(req, res, provider, null);
});
router.post('/vps/providers', upload.single('icon_file'), (req, res) => {
  // reject spoofed/non-raster logo uploads
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    return renderProviderForm(req, res, { ...req.body, id: req.body.id || null }, t('admin.coverInvalid', req.lang), 400);
  }
  const rawId = (req.body.id || '').trim();
  const editingId = rawId ? positiveId(rawId) : null;
  const existing = editingId ? models.getVpsProviderById(editingId) : null;
  const iconFromUrl = (req.body.icon_url || '').trim();
  // multi-select group membership (a provider may live in several groups)
  const groupIds = [...new Set([].concat(req.body.group_ids || [])
    .map((value) => positiveId(value))
    .filter(Boolean))];
  const data = {
    kind: req.body.kind === 'proxy' ? 'proxy' : 'vps',
    group_id: groupIds[0] || 0,
    name_zh: (req.body.name_zh || '').trim(),
    name_en: (req.body.name_en || '').trim(),
    short: (req.body.short || '').trim(),
    url: (req.body.url || '').trim(),
    test_ip_url: (req.body.test_ip_url || '').trim(),
    test_ip_label: (req.body.test_ip_label || '').trim(),
    description_zh: (req.body.description_zh || '').trim(),
    description_en: (req.body.description_en || '').trim(),
    score: (req.body.score || '').trim(),
    review_count: Math.max(0, parseInt(req.body.review_count, 10) || 0),
    ticket_speed: (req.body.ticket_speed || '').trim(),
    refund_policy: (req.body.refund_policy || '').trim(),
    real_name: (req.body.real_name || '').trim(),
    payment_methods: (req.body.payment_methods || '').trim(),
    rating: (req.body.rating || '').trim(),
    detail_zh: req.body.detail_zh || '',
    detail_en: req.body.detail_en || '',
    notice_zh: (req.body.notice_zh || '').trim(),
    notice_en: (req.body.notice_en || '').trim(),
    icon: req.file ? '/uploads/' + req.file.filename : (iconFromUrl || (existing ? existing.icon || '' : '')),
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled === '1' ? 1 : 0
  };
  const fail = (key) => renderProviderForm(req, res, { ...data, id: rawId || null }, t(key, req.lang), 400);
  if ((rawId && !editingId) || (editingId && !existing)) return fail('admin.invalidId');
  if (!data.name_zh) return fail('admin.providerNameRequired');
  if (!validHttpUrl(data.url)) return fail('admin.invalidProviderUrl');
  if (data.test_ip_url && !validHttpUrl(data.test_ip_url)) return fail('admin.invalidProviderUrl');
  if (!Number.isSafeInteger(data.sort)) return fail('admin.invalidSort');

  // slug for the public detail page; keep the existing one on edit, auto-generate+uniquify otherwise
  let slug = slugify((req.body.slug || '').trim());
  if (!slug) slug = editingId && existing && existing.slug ? existing.slug : (slugify(data.name_en || data.name_zh) || 'provider-' + Date.now());
  let slugCandidate = slug;
  let si = 2;
  while (true) {
    const f = models.getVpsProviderBySlug(slugCandidate);
    if (!f || f.id === editingId) break;
    slugCandidate = `${slug}-${si++}`;
  }
  data.slug = slugCandidate;

  if (editingId) models.updateVpsProvider(editingId, data);
  else models.createVpsProvider(data);
  const saved = editingId || Number(models.getVpsProviderBySlug(data.slug).id);
  models.setProviderGroups(saved, groupIds);
  setFlash(res, t('admin.providerSaved', req.lang));
  res.redirect('/admin/vps?kind=' + data.kind);
});
router.post('/vps/providers/:id/delete', (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return res.status(404).render('404');
  const existing = models.getVpsProviderById(id);
  models.deleteVpsProvider(id);
  setFlash(res, t('admin.providerDeleted', req.lang));
  res.redirect('/admin/vps?kind=' + ((existing && existing.kind === 'proxy') ? 'proxy' : 'vps'));
});

// ---- VPS plans ----
router.get('/vps/providers/:id/plans', (req, res) => {
  const provider = models.getVpsProviderById(positiveId(req.params.id));
  if (!provider) return res.status(404).render('404');
  res.render('admin/vps-plans', { provider, plans: models.getVpsPlans(provider.id, false) });
});
router.get('/vps/providers/:id/plans/new', (req, res) => {
  const provider = models.getVpsProviderById(positiveId(req.params.id));
  if (!provider) return res.status(404).render('404');
  res.render('admin/vps-plan-form', { provider, plan: null, error: null });
});
router.get('/vps/plans/:planId/edit', (req, res) => {
  const plan = models.getVpsPlanById(positiveId(req.params.planId));
  if (!plan) return res.status(404).render('404');
  const provider = models.getVpsProviderById(plan.provider_id);
  if (!provider) return res.status(404).render('404');
  res.render('admin/vps-plan-form', { provider, plan, error: null });
});
router.post('/vps/plans', (req, res) => {
  const providerId = positiveId(req.body.provider_id);
  const provider = providerId ? models.getVpsProviderById(providerId) : null;
  if (!provider) return res.status(404).render('404');
  const rawId = (req.body.id || '').trim();
  const editingId = rawId ? positiveId(rawId) : null;
  const data = {
    provider_id: provider.id,
    region: (req.body.region || '').trim(),
    name: (req.body.name || '').trim(),
    price: (req.body.price || '').trim(),
    price_en: (req.body.price_en || '').trim(),
    cpu: (req.body.cpu || '').trim(),
    memory: (req.body.memory || '').trim(),
    storage: (req.body.storage || '').trim(),
    traffic: (req.body.traffic || '').trim(),
    bandwidth: (req.body.bandwidth || '').trim(),
    note: (req.body.note || '').trim(),
    url: (req.body.url || '').trim(),
    sort: Number(req.body.sort || 0),
    enabled: req.body.enabled === '1' ? 1 : 0
  };
  const fail = (key) => res.status(400).render('admin/vps-plan-form', {
    provider, plan: { ...data, id: rawId || null }, error: t(key, req.lang)
  });
  const existing = editingId ? models.getVpsPlanById(editingId) : null;
  if ((rawId && !editingId) || (editingId && !existing)) return fail('admin.invalidId');
  if (!data.name) return fail('admin.planNameRequired');
  if (data.url && !validHttpUrl(data.url)) return fail('admin.invalidProviderUrl');
  if (!Number.isSafeInteger(data.sort)) return fail('admin.invalidSort');

  if (editingId) models.updateVpsPlan(editingId, data);
  else models.createVpsPlan(data);
  setFlash(res, t('admin.planSaved', req.lang));
  res.redirect(`/admin/vps/providers/${provider.id}/plans`);
});
router.post('/vps/plans/:planId/delete', (req, res) => {
  const plan = models.getVpsPlanById(positiveId(req.params.planId));
  if (!plan) return res.status(404).render('404');
  models.deleteVpsPlan(plan.id);
  setFlash(res, t('admin.planDeleted', req.lang));
  res.redirect(`/admin/vps/providers/${plan.provider_id}/plans`);
});

// ---- comments ----
router.get('/comments', (req, res) => {
  const postId = req.query.post ? parseInt(req.query.post, 10) : null;
  const comments = models.listComments(postId ? { postId } : {});
  const posts = models.listPosts({ perPage: 100, sort: 'date' }).posts;
  res.render('admin/comments', { comments, posts, postFilter: postId || '' });
});
router.post('/comments/:id/delete', (req, res) => {
  models.deleteComment(parseInt(req.params.id, 10));
  setFlash(res, t('comment.deletedOk', req.lang));
  res.redirect('/admin/comments' + (req.body.post ? '?post=' + req.body.post : ''));
});

// ---- provider reviews (VPS / proxy) ----
router.get('/provider-reviews', (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : '';
  const reviews = models.listProviderReviews(status ? { status } : {});
  const providers = models.getVpsProviders(false);
  res.render('admin/provider-reviews', { reviews, providers, statusFilter: status, pendingCount: models.countPendingProviderReviews() });
});

function providerReviewBack(extra) {
  return '/admin/provider-reviews' + (extra || '');
}
router.post('/provider-reviews/:id/status', (req, res) => {
  const status = req.body.status === 'approved' ? 'approved' : 'rejected';
  const providerId = models.setProviderReviewStatus(parseInt(req.params.id, 10), status);
  setFlash(res, t(status === 'approved' ? 'admin.reviewApprovedOk' : 'admin.reviewRejectedOk', req.lang));
  res.redirect(providerReviewBack(req.body.status_filter ? '?status=' + encodeURIComponent(req.body.status_filter) : ''));
});
router.post('/provider-reviews/:id/delete', (req, res) => {
  models.deleteProviderReview(parseInt(req.params.id, 10));
  setFlash(res, t('admin.reviewDeletedOk', req.lang));
  res.redirect(providerReviewBack(req.body.status_filter ? '?status=' + encodeURIComponent(req.body.status_filter) : ''));
});
// admin posts a review on behalf of the admin account — auto-approved
router.post('/provider-reviews/create', (req, res) => {
  const provider = models.getVpsProviderById(parseInt(req.body.provider_id, 10));
  const rating = parseInt(req.body.rating, 10);
  const content = (req.body.content || '').trim().slice(0, 1000);
  if (!provider || !(rating >= 1 && rating <= 5) || !content) {
    setFlash(res, t('review.invalidRating', req.lang));
    return res.redirect('/admin/provider-reviews');
  }
  models.upsertProviderReview({
    provider_id: provider.id,
    user_id: req.user.id,
    rating,
    content,
    status: 'approved'
  });
  setFlash(res, t('admin.reviewCreatedOk', req.lang));
  res.redirect('/admin/provider-reviews');
});

// ---- users (read-only) ----
router.get('/users', (req, res) => {
  res.render('admin/users', { users: models.listUsers() });
});

// ---- top announcement bar + left/right side ad slots ----
const ANNOUNCE_TEXT_KEYS = [
  'announce_text_zh', 'announce_text_en',
  'announce_button_zh', 'announce_button_en'
];

router.get('/announcement', (req, res) => {
  res.render('admin/announcement');
});

router.post('/announcement/announce', (req, res) => {
  const link = (req.body.announce_link || '').trim();
  if (link && !validNavUrl(link)) {
    setFlash(res, t('admin.announceLinkInvalid', req.lang));
    return res.redirect('/admin/announcement');
  }
  setSetting('announce_enabled', req.body.announce_enabled === '1' ? '1' : '0');
  for (const key of ANNOUNCE_TEXT_KEYS) {
    if (req.body[key] !== undefined) setSetting(key, String(req.body[key]).trim());
  }
  setSetting('announce_link', link);
  setFlash(res, t('admin.announceSaved', req.lang));
  res.redirect('/admin/announcement');
});

router.post(
  '/announcement/ads',
  upload.fields([{ name: 'ad_left_file', maxCount: 1 }, { name: 'ad_right_file', maxCount: 1 }]),
  (req, res) => {
    const files = req.files || {};
    const sides = ['left', 'right'];
    for (const side of sides) {
      const file = files['ad_' + side + '_file'] && files['ad_' + side + '_file'][0];
      if (file && !isValidImageFile(file.path)) {
        try { fs.unlinkSync(file.path); } catch (_) {}
        setFlash(res, t('admin.coverInvalid', req.lang));
        return res.redirect('/admin/announcement');
      }
      const url = (req.body['ad_' + side + '_url'] || '').trim();
      const imageUrl = (req.body['ad_' + side + '_image_url'] || '').trim();
      if ((url && !validNavUrl(url)) || (imageUrl && !validNavUrl(imageUrl))) {
        setFlash(res, t('admin.adUrlInvalid', req.lang));
        return res.redirect('/admin/announcement');
      }
    }
    for (const side of sides) {
      const file = files['ad_' + side + '_file'] && files['ad_' + side + '_file'][0];
      setSetting('ad_' + side + '_enabled', req.body['ad_' + side + '_enabled'] === '1' ? '1' : '0');
      setSetting('ad_' + side + '_url', (req.body['ad_' + side + '_url'] || '').trim());
      setSetting('ad_' + side + '_alt', (req.body['ad_' + side + '_alt'] || '').trim());
      // an uploaded file takes priority over the URL field
      setSetting(
        'ad_' + side + '_image',
        file ? '/uploads/' + file.filename : (req.body['ad_' + side + '_image_url'] || '').trim()
      );
    }
    setFlash(res, t('admin.adSaved', req.lang));
    res.redirect('/admin/announcement');
  }
);

// ---- site settings ----
const SETTING_KEYS = [
  'site_name_zh', 'site_name_en', 'tagline_zh', 'tagline_en',
  'hero_zh', 'hero_en', 'intro_zh', 'intro_en',
  'hero_primary_text_zh', 'hero_primary_text_en', 'hero_primary_url',
  'hero_secondary_text_zh', 'hero_secondary_text_en', 'hero_secondary_url',
  'about_zh', 'about_en',
  'contact_title_zh', 'contact_title_en', 'contact_desc_zh', 'contact_desc_en',
  'contact_wechat', 'contact_qq', 'contact_telegram', 'contact_email'
];
// module visibility switches live in the same settings form; an unchecked box means "0"
const SETTING_TOGGLE_KEYS = [
  'home_hero_enabled', 'home_intro_enabled', 'home_featured_enabled', 'home_latest_enabled',
  'about_body_enabled', 'about_contact_enabled'
];

router.get('/settings', (req, res) => {
  res.render('admin/settings', { pwdError: null });
});

router.post('/settings', upload.single('site_icon_file'), (req, res) => {
  if (req.file && !isValidImageFile(req.file.path)) {
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    setFlash(res, t('admin.coverInvalid', req.lang));
    return res.redirect('/admin/settings');
  }
  // only update keys actually present in the submitted form, so a partial post never wipes other settings
  for (const k of SETTING_KEYS) {
    if (req.body[k] !== undefined) setSetting(k, String(req.body[k]));
  }
  for (const k of SETTING_TOGGLE_KEYS) setSetting(k, req.body[k] === '1' ? '1' : '0');
  if (req.file) setSetting('site_icon', '/uploads/' + req.file.filename);
  else if (req.body.site_icon_url !== undefined) setSetting('site_icon', String(req.body.site_icon_url).trim());
  let fc = parseInt(req.body.featured_count, 10);
  if (!fc || fc < 1) fc = 3;
  if (fc > 20) fc = 20;
  setSetting('featured_count', String(fc));
  setFlash(res, t('admin.settingsSaved', req.lang));
  res.redirect('/admin/settings');
});

router.post('/password', (req, res) => {
  const { old_password, new_password, confirm_password } = req.body;
  const fail = (m) => res.render('admin/settings', { pwdError: m });
  if (!old_password || !new_password) return fail(t('admin.pwdRequired', req.lang));
  const user = models.getUserById(req.user.id);
  if (!user || !bcrypt.compareSync(old_password, user.password_hash)) return fail(t('admin.pwdOldWrong', req.lang));
  if (new_password.length < 6) return fail(t('auth.passwordShort', req.lang));
  if (new_password !== confirm_password) return fail(t('auth.passwordMismatch', req.lang));
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(new_password, 10), req.user.id);
  setFlash(res, t('admin.pwdChanged', req.lang));
  res.redirect('/admin/settings');
});

module.exports = router;
