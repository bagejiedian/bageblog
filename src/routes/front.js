const express = require('express');
const router = express.Router();
const { SUPPORTED, pick, hasLang, t } = require('../i18n');
const models = require('../models');
const md = require('../md');
const { setFlash } = require('../utils');
const { requireLogin, safeNext } = require('../auth');
const { getSetting } = require('../db');

// language switcher
router.get('/lang/:code', (req, res) => {
  const code = req.params.code;
  if (SUPPORTED.includes(code)) {
    res.cookie('lang', code, { maxAge: 365 * 24 * 3600 * 1000, httpOnly: false, sameSite: 'lax' });
  }
  // redirect back to a same-origin path only
  const ref = req.get('referer') || '/';
  let target = '/';
  try {
    const u = new URL(ref, `${req.protocol}://${req.get('host')}`);
    target = u.pathname + u.search;
  } catch (e) {
    target = '/';
  }
  res.redirect(target);
});

// homepage (hero + intro + featured + latest grid — left untouched)
router.get('/', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const sort = req.query.sort === 'views' ? 'views' : 'date';
  const featuredCount = Math.max(0, parseInt(res.locals.settings.featured_count, 10) || 3);
  // when the featured block is switched off, its posts stay in the normal latest list
  const featuredEnabled = res.locals.settings.home_featured_enabled !== '0';

  const featured = featuredEnabled ? models.getFeaturedPosts(featuredCount) : [];
  const featuredIds = featured.map((p) => p.id);
  const { posts, totalPages } = models.listPosts({ page, sort, excludeIds: featuredIds });

  res.render('home', {
    featured,
    posts,
    page,
    totalPages,
    sort,
    query: req.query
  });
});

// dedicated blog index — kejilion-style three-column layout
router.get('/blog', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const sort = req.query.sort === 'views' ? 'views' : 'date';

  const { posts, totalPages } = models.listPosts({ page, sort });
  const popular = models.getPopularPosts(6);
  const providers = models.getVpsProviders(true);
  const commentCounts = models.getCommentCounts([
    ...posts.map((p) => p.id),
    ...popular.map((p) => p.id)
  ]);

  const s = res.locals.settings;
  const sidebarType = getSetting('blog_sidebar_module_type', 'vps') === 'ad' ? 'ad' : 'vps';
  const sidebarTitle = pick(s, 'blog_sidebar_module_title', req.lang)
    || t(sidebarType === 'vps' ? 'blog.vpsRecommend' : 'blog.sponsored', req.lang);
  const sidebarText = pick(s, 'blog_sidebar_module_text', req.lang);
  const sidebarImage = getSetting('blog_sidebar_module_image', '');
  const sidebarUrl = getSetting('blog_sidebar_module_url', '');
  const sidebarButton = pick(s, 'blog_sidebar_module_button', req.lang)
    || t(sidebarType === 'vps' ? 'blog.viewAll' : 'blog.learnMore', req.lang);
  const sidebarProviders = providers.filter((p) => p.kind === 'vps').slice(0, 3);
  const sidebarEnabled = getSetting('blog_sidebar_module_enabled', '0') === '1';
  const sidebarVisible = sidebarEnabled && (sidebarType === 'vps' ? sidebarProviders.length > 0 : Boolean(sidebarTitle || sidebarText || sidebarImage));
  const sidebarModule = sidebarVisible ? {
    type: sidebarType,
    title: sidebarTitle,
    text: sidebarText,
    image: sidebarImage,
    url: sidebarUrl,
    button: sidebarButton,
    providers: sidebarProviders
  } : null;

  res.render('blog', {
    posts,
    page,
    totalPages,
    sort,
    popular,
    providers,
    sidebarModule,
    commentCounts,
    cards: models.getBlogCards(true),
    menu: models.getBlogMenu(true),
    query: req.query
  });
});

// curated VPS navigation
// one-click setup cards are part of the tools page now
router.get('/commands', (req, res) => {
  res.redirect('/nav');
});

// web directory — icon cards grouped by category, all data from the backend
router.get('/nav', (req, res) => {
  const categories = models.getNavCategories();
  const sites = models.getNavSites(true);
  const byCat = new Map();
  for (const site of sites) {
    const key = site.category_id || 0;
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key).push(site);
  }
  const groups = categories
    .filter((category) => byCat.has(category.id))
    .map((category) => ({
      id: category.id,
      name: req.lang === 'en' && category.name_en ? category.name_en : category.name,
      icon: category.icon,
      sort: category.sort,
      sites: byCat.get(category.id)
    }));
  if (byCat.has(0)) groups.push({ id: 0, name: '', icon: '', sort: Number.MAX_SAFE_INTEGER, sites: byCat.get(0) });
  const commands = models.getQuickCommands(true);
  const commandSection = {
    title: req.lang === 'en' ? getSetting('cmd_section_title_en', 'One-click Setup') : getSetting('cmd_section_title_zh', '一键搭建'),
    icon: getSetting('cmd_section_icon', '⚡'),
    sort: Number(getSetting('cmd_section_sort', '999')) || 999
  };
  // categories and the one-click setup block share one sortable list
  const blocks = groups.map((group) => ({ type: 'category', sort: group.sort, group }));
  if (commands.length) blocks.push({ type: 'commands', sort: commandSection.sort });
  blocks.sort((a, b) => (a.sort - b.sort) || (a.type === 'commands' ? 1 : -1));
  const s = res.locals.settings;
  const dirText = (key, fallback) => {
    const value = s[key + '_' + req.lang];
    return value === undefined || value === null ? fallback : value;
  };
  const pageText = {
    eyebrow: dirText('dir_eyebrow', t('dir.eyebrow', req.lang)),
    title: dirText('dir_title', t('dir.title', req.lang)),
    subtitle: dirText('dir_subtitle', t('dir.subtitle', req.lang)),
    searchPlaceholder: dirText('dir_search_placeholder', t('dir.searchPlaceholder', req.lang)),
    empty: dirText('dir_empty', t('dir.empty', req.lang)),
    noMatch: dirText('dir_no_match', t('dir.noMatch', req.lang)),
    noDesc: dirText('dir_no_desc', t('dir.noDesc', req.lang)),
    uncategorized: dirText('dir_uncategorized', t('dir.uncategorized', req.lang)),
    allLabel: dirText('dir_all_label', t('dir.allTools', req.lang)),
    searchEnabled: s.dir_search_enabled === undefined ? true : s.dir_search_enabled === '1',
    allEnabled: s.dir_all_enabled === undefined ? true : s.dir_all_enabled === '1'
  };
  res.render('nav-directory', { groups, blocks, total: sites.length, commands, commandSection, pageText });
});

// dedicated IP check page — icon cards, all data from the backend
router.get('/ip-check', (req, res) => {
  const s = res.locals.settings;
  const text = (key, fallback) => {
    const value = s[key + '_' + req.lang];
    return value === undefined || value === null ? fallback : value;
  };
  res.render('ip-check', {
    tools: models.getIpTools(true),
    pageText: {
      eyebrow: text('ip_eyebrow', t('ip.eyebrow', req.lang)),
      title: text('ip_title', t('nav.ipCheck', req.lang)),
      subtitle: text('ip_subtitle', t('ip.subtitle', req.lang)),
      empty: text('ip_empty', t('ip.empty', req.lang)),
      noDesc: text('ip_no_desc', t('ip.noDesc', req.lang))
    }
  });
});

// build the sidebar from many-to-many group membership
function buildProviderSidebar(providers, kind) {
  const groupMap = models.getProviderGroupMap(kind);
  const groups = models.getVpsProviderGroups(true, kind).map((g) => ({ ...g, providers: [] }));
  const byId = new Map(groups.map((g) => [g.id, g]));
  const ungrouped = [];
  for (const provider of providers) {
    const ids = (groupMap.get(provider.id) || []).filter((id) => byId.has(id));
    if (!ids.length) ungrouped.push(provider);
    else ids.forEach((id) => byId.get(id).providers.push(provider));
  }
  return { sidebarGroups: groups.filter((g) => g.providers.length), ungrouped };
}

function sortProviders(providers, sort) {
  if (sort === 'score') {
    providers.sort((a, b) => (parseFloat(b.score) || 0) - (parseFloat(a.score) || 0));
  } else if (sort === 'reviews') {
    providers.sort((a, b) => (b.review_count || 0) - (a.review_count || 0));
  }
  return providers;
}

// 给每个服务商挂上所属分组 id，供右侧搜索模块按分组多选筛选
function attachGroupIds(providers, kind) {
  const groupMap = models.getProviderGroupMap(kind);
  providers.forEach((provider) => {
    provider.group_ids = groupMap.get(provider.id) || [];
  });
  return providers;
}

router.get('/vps', (req, res) => {
  const sort = ['score', 'reviews'].includes(req.query.sort) ? req.query.sort : 'hot';
  const providers = attachGroupIds(sortProviders(models.getVpsProviders(true, 'vps'), sort), 'vps');
  const { sidebarGroups, ungrouped } = buildProviderSidebar(providers, 'vps');

  res.render('vps', {
    providers,
    sort,
    pageBase: '/vps',
    sidebarGroups,
    ungrouped,
    filterGroups: models.getVpsProviderGroups(true, 'vps'),
    openAll: req.query.all === '1',
    headerText: {
      eyebrow: pick(res.locals.settings, 'vps_eyebrow'),
      title: pick(res.locals.settings, 'vps_title'),
      intro: pick(res.locals.settings, 'vps_intro'),
      note: pick(res.locals.settings, 'vps_dedicated_note'),
      disclosure: pick(res.locals.settings, 'vps_disclosure')
    }
  });
});

// residential proxy IP — same layout as /vps, filtered to proxy providers
router.get('/proxy', (req, res) => {
  const sort = ['score', 'reviews'].includes(req.query.sort) ? req.query.sort : 'hot';
  const providers = attachGroupIds(sortProviders(models.getVpsProviders(true, 'proxy'), sort), 'proxy');
  const { sidebarGroups, ungrouped } = buildProviderSidebar(providers, 'proxy');
  const s = res.locals.settings;
  res.render('vps', {
    providers,
    sort,
    pageBase: '/proxy',
    sidebarGroups,
    ungrouped,
    filterGroups: models.getVpsProviderGroups(true, 'proxy'),
    openAll: req.query.all === '1',
    headerText: {
      eyebrow: pick(s, 'proxy_eyebrow') || '',
      title: pick(s, 'proxy_title') || '',
      intro: pick(s, 'proxy_intro') || '',
      note: pick(s, 'proxy_note') || '',
      disclosure: pick(s, 'proxy_disclosure') || ''
    }
  });
});

// single sidebar group page
function renderProviderGroup(req, res) {
  const kind = String(req.path || '').startsWith('/proxy') ? 'proxy' : 'vps';
  const base = '/' + kind;
  const id = parseInt(req.params.id, 10);
  const group = id ? models.getVpsProviderGroupById(id) : null;
  if (!group || group.enabled != 1 || group.kind !== kind) {
    return res.status(404).render('404');
  }
  const sort = ['score', 'reviews'].includes(req.query.sort) ? req.query.sort : 'hot';
  const groupMap = models.getProviderGroupMap(kind);
  const allProviders = models.getVpsProviders(true, kind);
  const providers = attachGroupIds(
    sortProviders(
      allProviders.filter((p) => (groupMap.get(p.id) || []).includes(group.id)),
      sort
    ),
    kind
  );
  const { sidebarGroups, ungrouped } = buildProviderSidebar(allProviders, kind);

  res.render('vps', {
    providers,
    allProviders,
    sort,
    pageBase: base,
    sortBase: base + '/group/' + group.id,
    sidebarGroups,
    ungrouped,
    filterGroups: models.getVpsProviderGroups(true, kind),
    currentGroup: group.id,
    groupTitle: req.lang === 'en' && group.name_en ? group.name_en : group.name_zh,
    headerText: { eyebrow: '', title: '', intro: '', note: '', disclosure: '' }
  });
}
router.get('/vps/group/:id', renderProviderGroup);
router.get('/proxy/group/:id', renderProviderGroup);

// providers that belong to no sidebar group
function renderProviderUngrouped(req, res) {
  const kind = String(req.path || '').startsWith('/proxy') ? 'proxy' : 'vps';
  const base = '/' + kind;
  const sort = ['score', 'reviews'].includes(req.query.sort) ? req.query.sort : 'hot';
  const allProviders = models.getVpsProviders(true, kind);
  const { sidebarGroups, ungrouped } = buildProviderSidebar(allProviders, kind);
  const providers = attachGroupIds(sortProviders(ungrouped.slice(), sort), kind);

  res.render('vps', {
    providers,
    allProviders,
    sort,
    pageBase: base,
    sortBase: base + '/ungrouped',
    sidebarGroups,
    ungrouped,
    filterGroups: models.getVpsProviderGroups(true, kind),
    ungroupedPage: true,
    groupTitle: t('vps.otherGroup', req.lang),
    headerText: { eyebrow: '', title: '', intro: '', note: '', disclosure: '' }
  });
}
router.get('/vps/ungrouped', renderProviderUngrouped);
router.get('/proxy/ungrouped', renderProviderUngrouped);

function renderProviderDetail(req, res) {
  const provider = models.getVpsProviderBySlug(req.params.slug);
  if (!provider || provider.enabled != 1) {
    return res.status(404).render('404');
  }

  const regionMap = new Map();
  models.getVpsPlans(provider.id, true).forEach((plan) => {
    const name = plan.region || '';
    if (!regionMap.has(name)) regionMap.set(name, []);
    regionMap.get(name).push(plan);
  });
  const regions = Array.from(regionMap, ([name, plans]) => ({ name, plans }));
  const detailHtml = md.render(pick(provider, 'detail', req.lang) || '');
  const pageBase = provider.kind === 'proxy' ? '/proxy' : '/vps';
  const allProviders = models.getVpsProviders(true, provider.kind || 'vps');
  const { sidebarGroups, ungrouped } = buildProviderSidebar(allProviders, provider.kind || 'vps');

  const reviews = models.getProviderReviews(provider.id);
  const myReview = req.user ? models.getUserProviderReview(provider.id, req.user.id) : null;

  res.render('vps-detail', {
    provider,
    regions,
    detailHtml,
    allProviders,
    sidebarGroups,
    ungrouped,
    pageBase,
    reviews,
    myReview
  });
}
router.get('/vps/:slug', renderProviderDetail);
router.get('/proxy/:slug', renderProviderDetail);

// submit a provider review (login required; 1 review per user per provider, admin posts are auto-approved)
function submitProviderReview(req, res) {
  const provider = models.getVpsProviderBySlug(req.params.slug);
  if (!provider || provider.enabled != 1) return res.status(404).render('404');
  const back = (provider.kind === 'proxy' ? '/proxy/' : '/vps/') + provider.slug + '#reviews';
  const rating = parseInt(req.body.rating, 10);
  let content = (req.body.content || '').trim();
  if (!(rating >= 1 && rating <= 5)) {
    setFlash(res, t('review.invalidRating', req.lang));
    return res.redirect(back);
  }
  if (!content) {
    setFlash(res, t('review.empty', req.lang));
    return res.redirect(back);
  }
  if (content.length > 1000) content = content.slice(0, 1000);
  const isAdmin = req.user.role === 'admin';
  models.upsertProviderReview({
    provider_id: provider.id,
    user_id: req.user.id,
    rating,
    content,
    status: isAdmin ? 'approved' : 'pending'
  });
  setFlash(res, t(isAdmin ? 'review.postedOk' : 'review.pendingNotice', req.lang));
  res.redirect(back);
}
router.post('/vps/:slug/reviews', requireLogin, submitProviderReview);
router.post('/proxy/:slug/reviews', requireLogin, submitProviderReview);

// RSS 2.0 feed (use ?lang=en for the English feed)
function escapeXml(value) {
  return String(value ?? '').replace(/[<>&'\"]/g, (char) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  })[char]);
}
function rssDate(value) {
  const date = new Date(String(value || '').replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString();
}
router.get('/rss.xml', (req, res) => {
  const lang = SUPPORTED.includes(req.query.lang) ? req.query.lang : req.lang;
  const settings = res.locals.settings;
  const { posts } = models.listPosts({ page: 1, perPage: 20 });
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const siteName = pick(settings, 'site_name', lang);
  const timestamps = posts.map((post) => new Date(String(post.created_at).replace(' ', 'T')).getTime()).filter(Number.isFinite);
  const lastBuildDate = rssDate(timestamps.length ? new Date(Math.max(...timestamps)).toISOString() : '');

  const items = posts.map((post) => {
    const url = `${baseUrl}/post/${post.id}`;
    const description = pick(post, 'excerpt', lang) || String(pick(post, 'content', lang)).slice(0, 500);
    return [
      '<item>',
      `<title>${escapeXml(pick(post, 'title', lang))}</title>`,
      `<link>${escapeXml(url)}</link>`,
      `<guid isPermaLink="true">${escapeXml(url)}</guid>`,
      `<pubDate>${rssDate(post.created_at)}</pubDate>`,
      `<description>${escapeXml(description)}</description>`,
      post.cat_slug ? `<category>${escapeXml(pick(post, 'cat_name', lang))}</category>` : '',
      '</item>'
    ].filter(Boolean).join('');
  }).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(siteName)}</title>
    <link>${escapeXml(baseUrl + '/')}</link>
    <description>${escapeXml(pick(settings, 'tagline', lang))}</description>
    <language>${lang === 'zh' ? 'zh-cn' : 'en'}</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <generator>Bage Node</generator>
    ${items}
  </channel>
</rss>`;
  res.set('Content-Type', 'application/rss+xml; charset=utf-8').send(xml);
});

// post detail
router.get('/post/:id', (req, res) => {  const id = parseInt(req.params.id, 10);
  const post = id ? models.getPostById(id) : null;
  if (!post || post.status !== 'published' || post.hidden) {
    return res.status(404).render('404');
  }
  models.incrementViews(post.id);
  const related = models.getRelatedPosts(post, 3);
  const comments = models.getCommentsByPost(post.id);

  const lang = req.lang;
  const titleFallback = !hasLang(post, 'title', lang);
  const contentFallback = !hasLang(post, 'content', lang);
  const contentHtml = md.render(pick(post, 'content', lang));

  res.render('post', {
    post,
    related,
    comments,
    contentHtml,
    titleFallback,
    contentFallback
  });
});

// category listing
router.get('/category/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const cat = (res.locals.categories || []).find((c) => c.id === id);
  if (!cat) return res.status(404).render('404');
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const { posts, totalPages } = models.listPosts({ categoryId: id, page });
  res.render('category', { cat, posts, page, totalPages });
});

// search
router.get('/search', (req, res) => {
  const q = (req.query.q || '').toString().trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const result = q ? models.listPosts({ q, page }) : { posts: [], totalPages: 1 };
  res.render('search', { q, posts: result.posts, page, totalPages: result.totalPages });
});

// about
router.get('/about', (req, res) => {
  const s = res.locals.settings;
  const fallback = !hasLang(s, 'about', req.lang);
  const aboutHtml = md.render(pick(s, 'about', req.lang));
  // contact cards are fully backend-driven; empty fields hide their card
  const def = (key, fallbackValue) => (s[key] === undefined ? fallbackValue : String(s[key]).trim());
  const telegram = def('contact_telegram', 'bage1818');
  const contact = {
    wechat: def('contact_wechat', 'bagejiedian'),
    qq: def('contact_qq', '837631478'),
    telegram,
    telegramUrl: telegram ? (/^https?:\/\//i.test(telegram) ? telegram : 'https://t.me/' + telegram.replace(/^@/, '')) : '',
    email: def('contact_email', 'liwenpu1314@gmail.com'),
    title: pick(s, 'contact_title') || t('about.contactTitle', req.lang),
    desc: pick(s, 'contact_desc') || t('about.contactDesc', req.lang)
  };
  contact.visible = s.about_contact_enabled !== '0'
    && Boolean(contact.wechat || contact.qq || contact.telegram || contact.email);
  res.render('about', { aboutHtml, fallback, contact });
});

// create comment (login required)
router.post('/posts/:id/comments', requireLogin, (req, res) => {
  const postId = parseInt(req.params.id, 10);
  const post = models.getPostById(postId);
  if (!post) return res.status(404).render('404');
  const content = (req.body.content || '').trim();
  if (!content) {
    setFlash(res, t('comment.empty', req.lang));
    return res.redirect('/post/' + postId);
  }
  models.createComment(postId, req.user.id, content);
  setFlash(res, t('comment.postedOk', req.lang));
  res.redirect('/post/' + postId);
});

// delete comment (admin or the comment author)
router.post('/comments/:id/delete', requireLogin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const c = models.getCommentById(id);
  const back = safeNext(req.body.next);
  if (!c) { setFlash(res, t('comment.notFound', req.lang)); return res.redirect(back); }
  if (req.user.role !== 'admin' && req.user.id !== c.user_id) {
    setFlash(res, t('comment.noPerm', req.lang));
    return res.redirect(back);
  }
  models.deleteComment(id);
  setFlash(res, t('comment.deletedOk', req.lang));
  res.redirect(back);
});

module.exports = router;
