const { db, withTransaction } = require('./db');

const PER_PAGE_DEFAULT = 9;

// rows always carry category name + author username for convenience
const POST_SELECT = `
  SELECT p.*, c.name_zh AS cat_name_zh, c.name_en AS cat_name_en, c.slug AS cat_slug,
         u.username AS author_name
  FROM posts p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN users u ON u.id = p.author_id
`;

function listPosts({ page = 1, perPage = PER_PAGE_DEFAULT, sort = 'date', categoryId = null, q = null, status = 'published', excludeIds = [] } = {}) {
  const where = [];
  const params = [];
  if (status) { where.push('p.status = ?'); params.push(status); }
  // hidden posts never leak into public listings; the admin list (status = null) still shows them
  if (status === 'published') where.push('p.hidden = 0');
  if (categoryId) { where.push('p.category_id = ?'); params.push(categoryId); }
  if (excludeIds && excludeIds.length) { where.push('p.id NOT IN (' + excludeIds.map(() => '?').join(',') + ')'); params.push(...excludeIds); }
  if (q) {
    where.push('(p.title_zh LIKE ? OR p.title_en LIKE ? OR p.content_zh LIKE ? OR p.content_en LIKE ? OR p.excerpt_zh LIKE ? OR p.excerpt_en LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const orderBy = 'p.pinned DESC, p.sort ASC, ' + (sort === 'views' ? 'p.views DESC, p.created_at DESC' : 'p.created_at DESC') + ', p.id ASC';

  const total = db.prepare(`SELECT COUNT(*) AS c FROM posts p ${whereSql}`).get(...params).c;
  const offset = (page - 1) * perPage;
  const posts = db
    .prepare(`${POST_SELECT} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, perPage, offset);
  return { posts, total, page, perPage, totalPages: Math.max(1, Math.ceil(total / perPage)) };
}

function getPostById(id) {
  return db.prepare(`${POST_SELECT} WHERE p.id = ?`).get(id);
}

function getPostBySlug(slug) {
  return db.prepare(`${POST_SELECT} WHERE p.slug = ?`).get(slug);
}

function incrementViews(id) {
  db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').run(id);
}

// featured = pinned posts first, then most viewed published posts
function getFeaturedPosts(n) {
  return db
    .prepare(`${POST_SELECT} WHERE p.status = 'published' AND p.hidden = 0 ORDER BY p.pinned DESC, p.sort ASC, p.views DESC, p.created_at DESC LIMIT ?`)
    .all(n);
}

function getRelatedPosts(post, limit = 3) {
  if (!post || !post.category_id) return [];
  return db
    .prepare(`${POST_SELECT} WHERE p.status = 'published' AND p.hidden = 0 AND p.category_id = ? AND p.id != ? ORDER BY p.created_at DESC LIMIT ?`)
    .all(post.category_id, post.id, limit);
}

// most-viewed published posts (for the "hot posts" sidebar)
function getPopularPosts(limit = 6) {
  return db
    .prepare(`${POST_SELECT} WHERE p.status = 'published' AND p.hidden = 0 ORDER BY p.views DESC, p.created_at DESC LIMIT ?`)
    .all(limit);
}

// map of postId -> comment count for the given ids
function getCommentCounts(postIds = []) {
  const map = {};
  if (!postIds.length) return map;
  const placeholders = postIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT post_id, COUNT(*) AS c FROM comments WHERE post_id IN (${placeholders}) GROUP BY post_id`)
    .all(...postIds);
  for (const r of rows) map[r.post_id] = r.c;
  return map;
}

function getCategories() {
  return db.prepare('SELECT * FROM categories ORDER BY sort ASC, id ASC').all();
}

function getCommentsByPost(postId) {
  return db
    .prepare(
      `SELECT c.*, u.username AS author_name, u.role AS author_role
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.post_id = ? ORDER BY c.created_at ASC`
    )
    .all(postId);
}

// ---------- comments (extra) ----------
function createComment(postId, userId, content) {
  return db
    .prepare('INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)')
    .run(postId, userId, content);
}
function getCommentById(id) {
  return db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
}
function deleteComment(id) {
  return db.prepare('DELETE FROM comments WHERE id = ?').run(id);
}

// ---------- users ----------
function getUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}
function getUserByUsername(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}
function getUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
}
function getUserByLogin(identifier) {
  return db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(identifier, identifier);
}
function createUser({ username, email, passwordHash, role = 'user' }) {
  return db
    .prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(username, email, passwordHash, role);
}
function listUsers() {
  return db.prepare('SELECT id, username, email, role, created_at FROM users ORDER BY created_at DESC').all();
}

// ---------- dashboard stats ----------
function countPosts(filter = {}) {
  let sql = 'SELECT COUNT(*) AS n FROM posts WHERE 1=1';
  const args = [];
  if (filter.status) { sql += ' AND status = ?'; args.push(filter.status); }
  return db.prepare(sql).get(...args).n;
}
function countComments() {
  return db.prepare('SELECT COUNT(*) AS n FROM comments').get().n;
}
function countUsers() {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
}
function getRecentPosts(limit = 5) {
  return db
    .prepare('SELECT id, title_zh, title_en, status, created_at FROM posts ORDER BY created_at DESC LIMIT ?')
    .all(limit);
}
function getRecentComments(limit = 5) {
  return db
    .prepare(
      `SELECT c.id, c.content, c.created_at, u.username,
              p.id AS post_id, p.title_zh AS post_title_zh, p.title_en AS post_title_en
       FROM comments c
       JOIN users u ON u.id = c.user_id
       JOIN posts p ON p.id = c.post_id
       ORDER BY c.created_at DESC LIMIT ?`
    )
    .all(limit);
}

// ---------- post write ----------
function createPost(data) {
  return db
    .prepare(
      `INSERT INTO posts
        (slug, title_zh, title_en, excerpt_zh, excerpt_en, content_zh, content_en, cover, category_id, author_id, pinned, status,
         title_size, body_size, image_size, video_size, show_cover)
       VALUES (@slug, @title_zh, @title_en, @excerpt_zh, @excerpt_en, @content_zh, @content_en, @cover, @category_id, @author_id, @pinned, @status,
         @title_size, @body_size, @image_size, @video_size, @show_cover)`
    )
    .run(data);
}
function updatePost(id, data) {
  return db
    .prepare(
      `UPDATE posts SET
        slug = @slug, title_zh = @title_zh, title_en = @title_en,
        excerpt_zh = @excerpt_zh, excerpt_en = @excerpt_en,
        content_zh = @content_zh, content_en = @content_en,
        cover = @cover, category_id = @category_id, pinned = @pinned, status = @status,
        title_size = @title_size, body_size = @body_size, image_size = @image_size, video_size = @video_size,
        show_cover = @show_cover,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = @id`
    )
    .run({ ...data, id });
}
function deletePost(id) {
  return db.prepare('DELETE FROM posts WHERE id = ?').run(id);
}

// hidden = 1 keeps the post in the admin list but removes it from every public view
function togglePostHidden(id) {
  const post = db.prepare('SELECT id, hidden FROM posts WHERE id = ?').get(id);
  if (!post) return null;
  const hidden = post.hidden ? 0 : 1;
  db.prepare('UPDATE posts SET hidden = ? WHERE id = ?').run(hidden, id);
  return hidden;
}

// move one post up or down by swapping sort values with its neighbour in the shared post ordering
function movePost(id, direction) {
  const rows = db.prepare('SELECT id, sort FROM posts ORDER BY pinned DESC, sort ASC, created_at DESC, id ASC').all();
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return false;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= rows.length) return false;

  const current = rows[index];
  const neighbour = rows[targetIndex];
  const update = db.prepare('UPDATE posts SET sort = ? WHERE id = ?');
  withTransaction(() => {
    if (current.sort === neighbour.sort) {
      // 历史数据 sort 重复（默认 0）时互换无效，先全量固化一次顺序，之后每次移动只写两行
      rows.forEach((row, i) => update.run((i + 1) * 10, row.id));
      update.run((targetIndex + 1) * 10, current.id);
      update.run((index + 1) * 10, neighbour.id);
      return;
    }
    update.run(neighbour.sort, current.id);
    update.run(current.sort, neighbour.id);
  });
  return true;
}

// batch-assign a category; categoryId = null moves the posts to uncategorized
function bulkUpdatePostCategory(ids, categoryId) {
  if (!ids.length) return { changes: 0 };
  const placeholders = ids.map(() => '?').join(',');
  return db.prepare(`UPDATE posts SET category_id = ? WHERE id IN (${placeholders})`).run(categoryId, ...ids);
}

// ---------- categories (write) ----------
function getCategoryById(id) {
  return db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
}
function getCategoryBySlug(slug) {
  return db.prepare('SELECT * FROM categories WHERE slug = ?').get(slug);
}
function createCategory(data) {
  return db
    .prepare('INSERT INTO categories (name_zh, name_en, slug, sort) VALUES (@name_zh, @name_en, @slug, @sort)')
    .run(data);
}
function updateCategory(id, data) {
  return db
    .prepare('UPDATE categories SET name_zh = @name_zh, name_en = @name_en, slug = @slug, sort = @sort WHERE id = @id')
    .run({ ...data, id });
}
function deleteCategory(id) {
  return db.prepare('DELETE FROM categories WHERE id = ?').run(id);
}

// ---------- navigation ----------
function getNavItems(enabledOnly = false) {
  const where = enabledOnly ? 'WHERE enabled = 1' : '';
  return db.prepare(`SELECT * FROM nav_items ${where} ORDER BY sort ASC, id ASC`).all();
}
function getNavItemById(id) {
  return db.prepare('SELECT * FROM nav_items WHERE id = ?').get(id);
}
function getNavItemBySeedKey(seedKey) {
  return db.prepare('SELECT * FROM nav_items WHERE seed_key = ?').get(seedKey);
}
function createNavItem(data) {
  return db.prepare(
    `INSERT INTO nav_items
      (parent_id, placement, kind, label_zh, label_en, url, icon, target_blank, enabled, sort)
     VALUES (@parent_id, @placement, @kind, @label_zh, @label_en, @url, @icon, @target_blank, @enabled, @sort)`
  ).run(data);
}
function updateNavItem(id, data) {
  return db.prepare(
    `UPDATE nav_items SET
      parent_id = @parent_id, placement = @placement, kind = @kind,
      label_zh = @label_zh, label_en = @label_en, url = @url, icon = @icon,
      target_blank = @target_blank, enabled = @enabled, sort = @sort,
      updated_at = datetime('now','localtime')
     WHERE id = @id`
  ).run({ ...data, id });
}
function deleteNavItem(id) {
  return db.prepare('DELETE FROM nav_items WHERE id = ?').run(id);
}

// ---------- curated VPS providers ----------
function getVpsProviders(enabledOnly = false, kind = null) {
  const clauses = [];
  if (enabledOnly) clauses.push('enabled = 1');
  if (kind) clauses.push('kind = @kind');
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const sql = `SELECT * FROM vps_providers ${where} ORDER BY sort ASC, id ASC`;
  return kind ? db.prepare(sql).all({ kind }) : db.prepare(sql).all();
}
function getVpsProviderById(id) {
  return db.prepare('SELECT * FROM vps_providers WHERE id = ?').get(id);
}
function getVpsProviderBySlug(slug) {
  return db.prepare('SELECT * FROM vps_providers WHERE slug = ?').get(slug);
}
function createVpsProvider(data) {
  const d = {
    slug: null, kind: 'vps', group_id: 0, score: '', review_count: 0, ticket_speed: '', refund_policy: '',
    real_name: '', payment_methods: '', rating: '', detail_zh: '', detail_en: '',
    icon: '', notice_zh: '', notice_en: '', test_ip_url: '', test_ip_label: '', ...data
  };
  return db.prepare(
    `INSERT INTO vps_providers
      (slug, kind, group_id, name_zh, name_en, short, url, test_ip_url, test_ip_label, description_zh, description_en,
       score, review_count, ticket_speed, refund_policy, real_name, payment_methods, rating, detail_zh, detail_en,
       icon, notice_zh, notice_en, sort, enabled)
     VALUES (@slug, @kind, @group_id, @name_zh, @name_en, @short, @url, @test_ip_url, @test_ip_label, @description_zh, @description_en,
       @score, @review_count, @ticket_speed, @refund_policy, @real_name, @payment_methods, @rating, @detail_zh, @detail_en,
       @icon, @notice_zh, @notice_en, @sort, @enabled)`
  ).run(d);
}
function updateVpsProvider(id, data) {
  const d = {
    slug: null, kind: 'vps', group_id: 0, score: '', review_count: 0, ticket_speed: '', refund_policy: '',
    real_name: '', payment_methods: '', rating: '', detail_zh: '', detail_en: '',
    icon: '', notice_zh: '', notice_en: '', test_ip_url: '', test_ip_label: '', ...data, id
  };
  return db.prepare(
    `UPDATE vps_providers SET
      slug = @slug, kind = @kind, group_id = @group_id, name_zh = @name_zh, name_en = @name_en, short = @short, url = @url,
      test_ip_url = @test_ip_url, test_ip_label = @test_ip_label,
      description_zh = @description_zh, description_en = @description_en,
      score = @score, review_count = @review_count, ticket_speed = @ticket_speed,
      refund_policy = @refund_policy, real_name = @real_name, payment_methods = @payment_methods,
      rating = @rating, detail_zh = @detail_zh, detail_en = @detail_en,
      icon = @icon, notice_zh = @notice_zh, notice_en = @notice_en,
      sort = @sort, enabled = @enabled, updated_at = datetime('now','localtime')
     WHERE id = @id`
  ).run(d);
}
function deleteVpsProvider(id) {
  return db.prepare('DELETE FROM vps_providers WHERE id = ?').run(id);
}

// ---------- VPS provider sidebar groups ----------
function getVpsProviderGroups(enabledOnly = false, kind = 'vps') {
  const clauses = ['kind = @kind'];
  if (enabledOnly) clauses.unshift('enabled = 1');
  return db
    .prepare(`SELECT * FROM vps_provider_groups WHERE ${clauses.join(' AND ')} ORDER BY sort ASC, id ASC`)
    .all({ kind });
}
function getVpsProviderGroupById(id) {
  return db.prepare('SELECT * FROM vps_provider_groups WHERE id = ?').get(id);
}
function createVpsProviderGroup(data) {
  const d = { kind: 'vps', name_zh: '', name_en: '', sort: 0, enabled: 1, ...data };
  return db.prepare(
    'INSERT INTO vps_provider_groups (kind, name_zh, name_en, sort, enabled) VALUES (@kind, @name_zh, @name_en, @sort, @enabled)'
  ).run(d);
}
function updateVpsProviderGroup(id, data) {
  return db.prepare(
    'UPDATE vps_provider_groups SET name_zh = @name_zh, name_en = @name_en, sort = @sort, enabled = @enabled WHERE id = @id'
  ).run({
    name_zh: data.name_zh,
    name_en: data.name_en,
    sort: data.sort,
    enabled: data.enabled,
    id
  });
}
function deleteVpsProviderGroup(id) {
  db.prepare('UPDATE vps_providers SET group_id = 0 WHERE group_id = ?').run(id);
  db.prepare('DELETE FROM vps_provider_group_links WHERE group_id = ?').run(id);
  return db.prepare('DELETE FROM vps_provider_groups WHERE id = ?').run(id);
}
// 按给定顺序重写分组排序值（0,1,2...）
function reorderVpsProviderGroups(ids) {
  const stmt = db.prepare('UPDATE vps_provider_groups SET sort = ? WHERE id = ?');
  ids.forEach((id, index) => stmt.run(index, id));
}

// ---------- provider <-> group membership (many-to-many) ----------
function getProviderGroupIds(providerId) {
  return db
    .prepare('SELECT group_id FROM vps_provider_group_links WHERE provider_id = ? ORDER BY group_id')
    .all(providerId)
    .map((row) => row.group_id);
}

// map of providerId -> [groupIds] for one provider kind
function getProviderGroupMap(kind = 'vps') {
  const rows = db
    .prepare(
      `SELECT l.provider_id, l.group_id
       FROM vps_provider_group_links l
       JOIN vps_providers p ON p.id = l.provider_id
       JOIN vps_provider_groups g ON g.id = l.group_id
       WHERE p.kind = ? AND g.kind = ?
       ORDER BY l.group_id`
    )
    .all(kind, kind);
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.provider_id)) map.set(row.provider_id, []);
    map.get(row.provider_id).push(row.group_id);
  }
  return map;
}

// replace the full group set of one provider (legacy group_id mirrors the first group)
function setProviderGroups(providerId, groupIds) {
  db.prepare('DELETE FROM vps_provider_group_links WHERE provider_id = ?').run(providerId);
  const insert = db.prepare('INSERT OR IGNORE INTO vps_provider_group_links (provider_id, group_id) VALUES (?, ?)');
  for (const groupId of groupIds) insert.run(providerId, groupId);
  db.prepare('UPDATE vps_providers SET group_id = ? WHERE id = ?').run(groupIds[0] || 0, providerId);
}

function addProvidersToGroups(providerIds, groupIds) {
  const insert = db.prepare('INSERT OR IGNORE INTO vps_provider_group_links (provider_id, group_id) VALUES (?, ?)');
  withTransaction(() => {
    for (const providerId of providerIds) {
      for (const groupId of groupIds) insert.run(providerId, groupId);
    }
  });
  syncLegacyGroupId(providerIds);
}

function removeProvidersFromGroups(providerIds, groupIds) {
  const del = db.prepare('DELETE FROM vps_provider_group_links WHERE provider_id = ? AND group_id = ?');
  withTransaction(() => {
    for (const providerId of providerIds) {
      for (const groupId of groupIds) del.run(providerId, groupId);
    }
  });
  syncLegacyGroupId(providerIds);
}

function clearProviderGroups(providerIds) {
  const del = db.prepare('DELETE FROM vps_provider_group_links WHERE provider_id = ?');
  withTransaction(() => {
    for (const providerId of providerIds) del.run(providerId);
  });
  syncLegacyGroupId(providerIds);
}

// keep the deprecated single group_id column pointing at the first membership
function syncLegacyGroupId(providerIds) {
  const update = db.prepare('UPDATE vps_providers SET group_id = ? WHERE id = ?');
  for (const providerId of providerIds) {
    const first = db
      .prepare('SELECT group_id FROM vps_provider_group_links WHERE provider_id = ? ORDER BY group_id LIMIT 1')
      .get(providerId);
    update.run(first ? first.group_id : 0, providerId);
  }
}

// ---------- VPS plans (packages) ----------
function getVpsPlans(providerId, enabledOnly = false) {
  const where = enabledOnly ? 'AND enabled = 1' : '';
  return db.prepare(`SELECT * FROM vps_plans WHERE provider_id = ? ${where} ORDER BY sort ASC, id ASC`).all(providerId);
}
function getVpsPlanById(id) {
  return db.prepare('SELECT * FROM vps_plans WHERE id = ?').get(id);
}
function createVpsPlan(data) {
  return db.prepare(
    `INSERT INTO vps_plans
      (provider_id, region, name, price, price_en, cpu, memory, storage, traffic, bandwidth, note, url, sort, enabled)
     VALUES (@provider_id, @region, @name, @price, @price_en, @cpu, @memory, @storage, @traffic, @bandwidth, @note, @url, @sort, @enabled)`
  ).run(data);
}
function updateVpsPlan(id, data) {
  return db.prepare(
    `UPDATE vps_plans SET
      provider_id = @provider_id, region = @region, name = @name, price = @price, price_en = @price_en, cpu = @cpu, memory = @memory,
      storage = @storage, traffic = @traffic, bandwidth = @bandwidth, note = @note, url = @url,
      sort = @sort, enabled = @enabled, updated_at = datetime('now','localtime')
     WHERE id = @id`
  ).run({ ...data, id });
}
function deleteVpsPlan(id) {
  return db.prepare('DELETE FROM vps_plans WHERE id = ?').run(id);
}

// ---------- IP check tools ----------
function getIpTools(enabledOnly = false) {
  const where = enabledOnly ? 'WHERE enabled = 1' : '';
  return db.prepare(`SELECT * FROM ip_tools ${where} ORDER BY sort ASC, id ASC`).all();
}
function getIpToolById(id) {
  return db.prepare('SELECT * FROM ip_tools WHERE id = ?').get(id);
}
function createIpTool(data) {
  return db.prepare(
    `INSERT INTO ip_tools (name, url, icon, description_zh, description_en, sort, enabled)
     VALUES (@name, @url, @icon, @description_zh, @description_en, @sort, @enabled)`
  ).run(data);
}
function updateIpTool(id, data) {
  return db.prepare(
    `UPDATE ip_tools SET name = @name, url = @url, icon = @icon,
      description_zh = @description_zh, description_en = @description_en,
      sort = @sort, enabled = @enabled, updated_at = datetime('now','localtime')
     WHERE id = @id`
  ).run({ ...data, id });
}
function deleteIpTool(id) {
  return db.prepare('DELETE FROM ip_tools WHERE id = ?').run(id);
}

// ---------- web directory (nav_categories + nav_sites) ----------
function getNavCategories() {
  return db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM nav_sites s WHERE s.category_id = c.id AND s.enabled = 1) AS site_count
       FROM nav_categories c ORDER BY c.sort ASC, c.id ASC`
    )
    .all();
}
function getNavCategoryById(id) {
  return db.prepare('SELECT * FROM nav_categories WHERE id = ?').get(id);
}
function createNavCategory(data) {
  return db.prepare('INSERT INTO nav_categories (name, name_en, icon, sort) VALUES (@name, @name_en, @icon, @sort)').run(data);
}
function updateNavCategory(id, data) {
  return db
    .prepare("UPDATE nav_categories SET name = @name, name_en = @name_en, icon = @icon, sort = @sort, updated_at = datetime('now','localtime') WHERE id = @id")
    .run({ ...data, id });
}
function deleteNavCategory(id) {
  return db.prepare('DELETE FROM nav_categories WHERE id = ?').run(id);
}

const NAV_SITE_SELECT = `
  SELECT s.*, c.name AS category_name
  FROM nav_sites s
  LEFT JOIN nav_categories c ON c.id = s.category_id
`;

function getNavSites(enabledOnly = false) {
  const where = enabledOnly ? 'WHERE s.enabled = 1' : '';
  return db
    .prepare(`${NAV_SITE_SELECT} ${where} ORDER BY COALESCE(c.sort, 999999) ASC, c.id ASC, s.sort ASC, s.id ASC`)
    .all();
}
function getNavSiteById(id) {
  return db.prepare(`${NAV_SITE_SELECT} WHERE s.id = ?`).get(id);
}
function createNavSite(data) {
  return db.prepare(
    `INSERT INTO nav_sites (category, category_id, target, name, url, icon, description_zh, description_en, sort, enabled)
     VALUES (@category, @category_id, @target, @name, @url, @icon, @description_zh, @description_en, @sort, @enabled)`
  ).run(data);
}
function updateNavSite(id, data) {
  return db.prepare(
    `UPDATE nav_sites SET category = @category, category_id = @category_id, target = @target,
      name = @name, url = @url, icon = @icon,
      description_zh = @description_zh, description_en = @description_en,
      sort = @sort, enabled = @enabled, updated_at = datetime('now','localtime')
     WHERE id = @id`
  ).run({ ...data, id });
}
function deleteNavSite(id) {
  return db.prepare('DELETE FROM nav_sites WHERE id = ?').run(id);
}
function bulkUpdateNavSites(ids, patch) {
  if (!ids.length) return { changes: 0 };
  const fields = [];
  const params = [];
  if (patch.enabled != null) { fields.push('enabled = ?'); params.push(patch.enabled); }
  if ('category_id' in patch) {
    fields.push('category_id = ?', 'category = ?');
    params.push(patch.category_id, patch.category || '');
  }
  if (!fields.length) return { changes: 0 };
  fields.push("updated_at = datetime('now','localtime')");
  const placeholders = ids.map(() => '?').join(',');
  return db.prepare(`UPDATE nav_sites SET ${fields.join(', ')} WHERE id IN (${placeholders})`).run(...params, ...ids);
}
function bulkDeleteNavSites(ids) {
  if (!ids.length) return { changes: 0 };
  const placeholders = ids.map(() => '?').join(',');
  return db.prepare(`DELETE FROM nav_sites WHERE id IN (${placeholders})`).run(...ids);
}

// ---------- quick commands ----------
function getQuickCommands(enabledOnly = false) {
  const where = enabledOnly ? 'WHERE enabled = 1' : '';
  return db.prepare(`SELECT * FROM quick_commands ${where} ORDER BY sort ASC, id ASC`).all();
}
function getQuickCommandById(id) {
  return db.prepare('SELECT * FROM quick_commands WHERE id = ?').get(id);
}
function createQuickCommand(data) {
  return db.prepare(
    'INSERT INTO quick_commands (title, icon, command, sort, enabled) VALUES (@title, @icon, @command, @sort, @enabled)'
  ).run(data);
}
function updateQuickCommand(id, data) {
  return db.prepare(
    `UPDATE quick_commands SET title = @title, icon = @icon, command = @command,
      sort = @sort, enabled = @enabled, updated_at = datetime('now','localtime')
     WHERE id = @id`
  ).run({ ...data, id });
}
function deleteQuickCommand(id) {
  return db.prepare('DELETE FROM quick_commands WHERE id = ?').run(id);
}
// move one command up or down by swapping sort values with its neighbour
function moveQuickCommand(id, direction) {
  const rows = db.prepare('SELECT id, sort FROM quick_commands ORDER BY sort ASC, id ASC').all();
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return false;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= rows.length) return false;

  const current = rows[index];
  const neighbour = rows[targetIndex];
  const update = db.prepare("UPDATE quick_commands SET sort = ?, updated_at = datetime('now','localtime') WHERE id = ?");
  withTransaction(() => {
    if (current.sort === neighbour.sort) {
      // 历史数据 sort 重复（默认 0）时互换无效，先全量固化一次顺序，之后每次移动只写两行
      rows.forEach((row, i) => update.run((i + 1) * 10, row.id));
      update.run((targetIndex + 1) * 10, current.id);
      update.run((index + 1) * 10, neighbour.id);
      return;
    }
    update.run(neighbour.sort, current.id);
    update.run(current.sort, neighbour.id);
  });
  return true;
}

// ---------- blog quick cards (the colored entry cards on /blog) ----------
function getBlogCards(enabledOnly = false) {
  const where = enabledOnly ? 'WHERE enabled = 1' : '';
  return db.prepare(`SELECT * FROM blog_cards ${where} ORDER BY sort ASC, id ASC`).all();
}
function getBlogCardById(id) {
  return db.prepare('SELECT * FROM blog_cards WHERE id = ?').get(id);
}
function createBlogCard(data) {
  return db.prepare(
    `INSERT INTO blog_cards (icon, label_zh, label_en, url, color, sort, enabled)
     VALUES (@icon, @label_zh, @label_en, @url, @color, @sort, @enabled)`
  ).run(data);
}
function updateBlogCard(id, data) {
  return db.prepare(
    `UPDATE blog_cards SET icon = @icon, label_zh = @label_zh, label_en = @label_en,
       url = @url, color = @color, sort = @sort, enabled = @enabled,
       updated_at = datetime('now','localtime') WHERE id = @id`
  ).run({ ...data, id });
}
function deleteBlogCard(id) {
  return db.prepare('DELETE FROM blog_cards WHERE id = ?').run(id);
}

// ---------- blog left feature menu ----------
function getBlogMenu(enabledOnly = false) {
  const where = enabledOnly ? 'WHERE enabled = 1' : '';
  return db.prepare(`SELECT * FROM blog_menu ${where} ORDER BY sort ASC, id ASC`).all();
}
function getBlogMenuItemById(id) {
  return db.prepare('SELECT * FROM blog_menu WHERE id = ?').get(id);
}
function createBlogMenuItem(data) {
  return db.prepare(
    `INSERT INTO blog_menu (icon, label_zh, label_en, url, sort, enabled)
     VALUES (@icon, @label_zh, @label_en, @url, @sort, @enabled)`
  ).run(data);
}
function updateBlogMenuItem(id, data) {
  return db.prepare(
    `UPDATE blog_menu SET icon = @icon, label_zh = @label_zh, label_en = @label_en,
       url = @url, sort = @sort, enabled = @enabled,
       updated_at = datetime('now','localtime') WHERE id = @id`
  ).run({ ...data, id });
}
function deleteBlogMenuItem(id) {
  return db.prepare('DELETE FROM blog_menu WHERE id = ?').run(id);
}

// ---------- comments (admin list) ----------
function listComments(filter = {}) {
  let sql = `SELECT c.*, u.username, u.role,
                    p.id AS post_id, p.title_zh AS post_title_zh, p.title_en AS post_title_en
             FROM comments c
             JOIN users u ON u.id = c.user_id
             JOIN posts p ON p.id = c.post_id
             WHERE 1=1`;
  const args = [];
  if (filter.postId) { sql += ' AND c.post_id = ?'; args.push(filter.postId); }
  sql += ' ORDER BY c.created_at DESC LIMIT 300';
  return db.prepare(sql).all(...args);
}

// ---------- provider reviews (VPS / proxy) ----------
// users submit 1-5 star ratings; admin approves before they show.
// approved average (x2 for the 0-10 score scale) feeds score/review_count automatically.
function recomputeProviderScore(providerId) {
  const agg = db
    .prepare("SELECT COUNT(*) AS n, AVG(rating) AS avg FROM provider_reviews WHERE provider_id = ? AND status = 'approved'")
    .get(providerId);
  if (agg.n > 0) {
    const score = (Math.round(parseFloat(agg.avg) * 2 * 10) / 10).toFixed(1);
    db.prepare('UPDATE vps_providers SET score = ?, review_count = ? WHERE id = ?').run(score, agg.n, providerId);
  } else {
    // no approved reviews left — clear the count but keep the manually entered score
    db.prepare('UPDATE vps_providers SET review_count = 0 WHERE id = ?').run(providerId);
  }
}

function getProviderReviews(providerId) {
  return db
    .prepare(
      `SELECT r.*, u.username AS author_name, u.role AS author_role
       FROM provider_reviews r JOIN users u ON u.id = r.user_id
       WHERE r.provider_id = ? AND r.status = 'approved'
       ORDER BY r.created_at DESC LIMIT 100`
    )
    .all(providerId);
}

function getUserProviderReview(providerId, userId) {
  return db
    .prepare('SELECT * FROM provider_reviews WHERE provider_id = ? AND user_id = ?')
    .get(providerId, userId);
}

function getProviderReviewById(id) {
  return db.prepare('SELECT * FROM provider_reviews WHERE id = ?').get(id);
}

// one review per user per provider: resubmitting updates it (and resets moderation state)
function upsertProviderReview({ provider_id, user_id, rating, content, status }) {
  const existing = db
    .prepare('SELECT id FROM provider_reviews WHERE provider_id = ? AND user_id = ?')
    .get(provider_id, user_id);
  if (existing) {
    db.prepare(
      "UPDATE provider_reviews SET rating = ?, content = ?, status = ?, updated_at = datetime('now','localtime') WHERE id = ?"
    ).run(rating, content, status, existing.id);
  } else {
    db.prepare(
      'INSERT INTO provider_reviews (provider_id, user_id, rating, content, status) VALUES (?, ?, ?, ?, ?)'
    ).run(provider_id, user_id, rating, content, status);
  }
  recomputeProviderScore(provider_id);
}

function setProviderReviewStatus(id, status) {
  const row = db.prepare('SELECT id, provider_id FROM provider_reviews WHERE id = ?').get(id);
  if (!row) return null;
  db.prepare('UPDATE provider_reviews SET status = ?, updated_at = datetime(\'now\',\'localtime\') WHERE id = ?').run(status, id);
  recomputeProviderScore(row.provider_id);
  return row.provider_id;
}

function deleteProviderReview(id) {
  const row = db.prepare('SELECT id, provider_id FROM provider_reviews WHERE id = ?').get(id);
  if (!row) return null;
  db.prepare('DELETE FROM provider_reviews WHERE id = ?').run(id);
  recomputeProviderScore(row.provider_id);
  return row.provider_id;
}

function listProviderReviews(filter = {}) {
  let sql = `SELECT r.*, u.username,
                    p.name_zh AS provider_name_zh, p.name_en AS provider_name_en,
                    p.slug AS provider_slug, p.kind AS provider_kind
             FROM provider_reviews r
             JOIN users u ON u.id = r.user_id
             JOIN vps_providers p ON p.id = r.provider_id
             WHERE 1=1`;
  const args = [];
  if (filter.status) { sql += ' AND r.status = ?'; args.push(filter.status); }
  sql += ' ORDER BY r.created_at DESC LIMIT 300';
  return db.prepare(sql).all(...args);
}

function countPendingProviderReviews() {
  return db.prepare("SELECT COUNT(*) AS n FROM provider_reviews WHERE status = 'pending'").get().n;
}

module.exports = {
  PER_PAGE_DEFAULT,
  listPosts,
  getPostById,
  getPostBySlug,
  incrementViews,
  getFeaturedPosts,
  getRelatedPosts,
  getPopularPosts,
  getCommentCounts,
  getCategories,
  getCommentsByPost,
  createComment,
  getCommentById,
  deleteComment,
  getUserById,
  getUserByUsername,
  getUserByEmail,
  getUserByLogin,
  createUser,
  listUsers,
  countPosts,
  countComments,
  countUsers,
  getRecentPosts,
  getRecentComments,
  createPost,
  updatePost,
  deletePost,
  togglePostHidden,
  movePost,
  bulkUpdatePostCategory,
  getCategoryById,
  getCategoryBySlug,
  createCategory,
  updateCategory,
  deleteCategory,
  getNavItems,
  getNavItemById,
  getNavItemBySeedKey,
  createNavItem,
  updateNavItem,
  deleteNavItem,
  getVpsProviders,
  getVpsProviderById,
  getVpsProviderBySlug,
  createVpsProvider,
  updateVpsProvider,
  deleteVpsProvider,
  getVpsProviderGroups,
  getVpsProviderGroupById,
  createVpsProviderGroup,
  updateVpsProviderGroup,
  deleteVpsProviderGroup,
  reorderVpsProviderGroups,
  getProviderGroupIds,
  getProviderGroupMap,
  setProviderGroups,
  addProvidersToGroups,
  removeProvidersFromGroups,
  clearProviderGroups,
  getVpsPlans,
  getVpsPlanById,
  createVpsPlan,
  updateVpsPlan,
  deleteVpsPlan,
  getIpTools,
  getIpToolById,
  createIpTool,
  updateIpTool,
  deleteIpTool,
  getNavSites,
  getNavSiteById,
  createNavSite,
  updateNavSite,
  deleteNavSite,
  bulkUpdateNavSites,
  bulkDeleteNavSites,
  getNavCategories,
  getNavCategoryById,
  createNavCategory,
  updateNavCategory,
  deleteNavCategory,
  getQuickCommands,
  getQuickCommandById,
  createQuickCommand,
  updateQuickCommand,
  deleteQuickCommand,
  moveQuickCommand,
  getBlogCards,
  getBlogCardById,
  createBlogCard,
  updateBlogCard,
  deleteBlogCard,
  getBlogMenu,
  getBlogMenuItemById,
  createBlogMenuItem,
  updateBlogMenuItem,
  deleteBlogMenuItem,
  listComments,
  recomputeProviderScore,
  getProviderReviews,
  getUserProviderReview,
  getProviderReviewById,
  upsertProviderReview,
  setProviderReviewStatus,
  deleteProviderReview,
  listProviderReviews,
  countPendingProviderReviews
};
