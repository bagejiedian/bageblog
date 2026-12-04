const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const directoryTools = require('./directory-tools-data');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'public', 'uploads');
for (const d of [DATA_DIR, UPLOAD_DIR]) {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

const db = new DatabaseSync(path.join(DATA_DIR, 'bageblog.db'));
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_zh TEXT,
  name_en TEXT,
  slug TEXT UNIQUE,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE,
  title_zh TEXT,
  title_en TEXT,
  excerpt_zh TEXT,
  excerpt_en TEXT,
  content_zh TEXT,
  content_en TEXT,
  cover TEXT,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  title_size INTEGER NOT NULL DEFAULT 0,
  body_size INTEGER NOT NULL DEFAULT 0,
  image_size INTEGER NOT NULL DEFAULT 100,
  video_size INTEGER NOT NULL DEFAULT 100,
  show_cover INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'published',
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS nav_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  parent_id INTEGER REFERENCES nav_items(id) ON DELETE CASCADE,
  placement TEXT NOT NULL DEFAULT 'header' CHECK (placement IN ('header', 'social', 'footer')),
  kind TEXT NOT NULL DEFAULT 'link' CHECK (kind IN ('link', 'group', 'placeholder')),
  label_zh TEXT NOT NULL DEFAULT '',
  label_en TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  target_blank INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS vps_providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  slug TEXT UNIQUE,
  name_zh TEXT NOT NULL DEFAULT '',
  name_en TEXT NOT NULL DEFAULT '',
  short TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  test_ip_url TEXT NOT NULL DEFAULT '',
  test_ip_label TEXT NOT NULL DEFAULT '',
  description_zh TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  score TEXT NOT NULL DEFAULT '',
  review_count INTEGER NOT NULL DEFAULT 0,
  ticket_speed TEXT NOT NULL DEFAULT '',
  refund_policy TEXT NOT NULL DEFAULT '',
  real_name TEXT NOT NULL DEFAULT '',
  payment_methods TEXT NOT NULL DEFAULT '',
  rating TEXT NOT NULL DEFAULT '',
  detail_zh TEXT NOT NULL DEFAULT '',
  detail_en TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  notice_zh TEXT NOT NULL DEFAULT '',
  notice_en TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS vps_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id INTEGER NOT NULL REFERENCES vps_providers(id) ON DELETE CASCADE,
  region TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  price_en TEXT NOT NULL DEFAULT '',
  cpu TEXT NOT NULL DEFAULT '',
  memory TEXT NOT NULL DEFAULT '',
  storage TEXT NOT NULL DEFAULT '',
  traffic TEXT NOT NULL DEFAULT '',
  bandwidth TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS ip_tools (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  description_zh TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS nav_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  name_en TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS nav_sites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  category TEXT NOT NULL DEFAULT '',
  category_id INTEGER REFERENCES nav_categories(id) ON DELETE SET NULL,
  target TEXT NOT NULL DEFAULT 'blank',
  name TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  description_zh TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS quick_commands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  command TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS blog_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  icon TEXT NOT NULL DEFAULT '',
  label_zh TEXT NOT NULL DEFAULT '',
  label_en TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'slate',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS blog_menu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  icon TEXT NOT NULL DEFAULT '',
  label_zh TEXT NOT NULL DEFAULT '',
  label_en TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS provider_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id INTEGER NOT NULL REFERENCES vps_providers(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category_id);
CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
CREATE INDEX IF NOT EXISTS idx_provider_reviews_provider ON provider_reviews(provider_id);
`);

// migrate databases created before post pinning was introduced
const postColumns = db.prepare('PRAGMA table_info(posts)').all();
if (!postColumns.some((column) => column.name === 'pinned')) {
  db.exec('ALTER TABLE posts ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
}
if (!postColumns.some((column) => column.name === 'hidden')) {
  db.exec('ALTER TABLE posts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0');
}
if (!postColumns.some((column) => column.name === 'sort')) {
  db.exec('ALTER TABLE posts ADD COLUMN sort INTEGER NOT NULL DEFAULT 0');
}
// per-post typography / media sizing (0 = follow the site default)
if (!postColumns.some((column) => column.name === 'title_size')) {
  db.exec('ALTER TABLE posts ADD COLUMN title_size INTEGER NOT NULL DEFAULT 0');
}
if (!postColumns.some((column) => column.name === 'body_size')) {
  db.exec('ALTER TABLE posts ADD COLUMN body_size INTEGER NOT NULL DEFAULT 0');
}
if (!postColumns.some((column) => column.name === 'image_size')) {
  db.exec('ALTER TABLE posts ADD COLUMN image_size INTEGER NOT NULL DEFAULT 100');
}
if (!postColumns.some((column) => column.name === 'video_size')) {
  db.exec('ALTER TABLE posts ADD COLUMN video_size INTEGER NOT NULL DEFAULT 100');
}
if (!postColumns.some((column) => column.name === 'show_cover')) {
  db.exec('ALTER TABLE posts ADD COLUMN show_cover INTEGER NOT NULL DEFAULT 1');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_posts_order ON posts(hidden, pinned, sort, created_at)');
db.exec('CREATE INDEX IF NOT EXISTS idx_posts_pinned ON posts(pinned, created_at)');
db.exec('CREATE INDEX IF NOT EXISTS idx_nav_placement ON nav_items(placement, parent_id, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_vps_providers_order ON vps_providers(enabled, sort, id)');
db.exec(`CREATE TABLE IF NOT EXISTS vps_provider_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seed_key TEXT UNIQUE,
  kind TEXT NOT NULL DEFAULT 'vps',
  name_zh TEXT NOT NULL DEFAULT '',
  name_en TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
)`);
// groups are scoped per kind (vps / proxy); older tables lack the kind column
const groupColumns = db.prepare('PRAGMA table_info(vps_provider_groups)').all().map((c) => c.name);
if (!groupColumns.includes('kind')) {
  db.exec("ALTER TABLE vps_provider_groups ADD COLUMN kind TEXT NOT NULL DEFAULT 'vps'");
}
db.exec('CREATE INDEX IF NOT EXISTS idx_vps_provider_groups_order ON vps_provider_groups(enabled, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_vps_provider_groups_kind ON vps_provider_groups(kind, enabled, sort, id)');

// a provider can belong to several sidebar groups at once
db.exec(`CREATE TABLE IF NOT EXISTS vps_provider_group_links (
  provider_id INTEGER NOT NULL REFERENCES vps_providers(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES vps_provider_groups(id) ON DELETE CASCADE,
  PRIMARY KEY (provider_id, group_id)
)`);
db.exec('CREATE INDEX IF NOT EXISTS idx_vps_group_links_group ON vps_provider_group_links(group_id)');

// group title font size in the public sidebar (0 = site default)
if (!groupColumns.includes('font_size')) {
  db.exec('ALTER TABLE vps_provider_groups ADD COLUMN font_size INTEGER NOT NULL DEFAULT 0');
}

// migrate the legacy single group_id into the link table (once)
const legacyGrouped = db
  .prepare('SELECT id, group_id FROM vps_providers WHERE group_id > 0')
  .all();
const linkExists = db.prepare('SELECT 1 FROM vps_provider_group_links WHERE provider_id = ? AND group_id = ?');
const insertLink = db.prepare('INSERT OR IGNORE INTO vps_provider_group_links (provider_id, group_id) VALUES (?, ?)');
for (const row of legacyGrouped) {
  if (!linkExists.get(row.id, row.group_id)) insertLink.run(row.id, row.group_id);
}
db.exec('CREATE INDEX IF NOT EXISTS idx_vps_plans_provider ON vps_plans(provider_id, enabled, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_ip_tools_order ON ip_tools(enabled, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_nav_sites_order ON nav_sites(category, sort, id)');

// upgrade older nav_sites tables to the category-entity model
const navSiteColumns = db.prepare('PRAGMA table_info(nav_sites)').all();
if (!navSiteColumns.some((column) => column.name === 'category_id')) {
  db.exec('ALTER TABLE nav_sites ADD COLUMN category_id INTEGER REFERENCES nav_categories(id) ON DELETE SET NULL');
}
if (!navSiteColumns.some((column) => column.name === 'target')) {
  db.exec("ALTER TABLE nav_sites ADD COLUMN target TEXT NOT NULL DEFAULT 'blank'");
}
const navCategoryColumns = db.prepare('PRAGMA table_info(nav_categories)').all();
if (!navCategoryColumns.some((column) => column.name === 'name_en')) {
  db.exec("ALTER TABLE nav_categories ADD COLUMN name_en TEXT NOT NULL DEFAULT ''");
}
db.exec('CREATE INDEX IF NOT EXISTS idx_nav_sites_category ON nav_sites(category_id, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_blog_cards_order ON blog_cards(enabled, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_blog_menu_order ON blog_menu(enabled, sort, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_quick_commands_order ON quick_commands(enabled, sort, id)');

// migrate vps_providers created before the detail-page system was introduced
const providerColumns = db.prepare('PRAGMA table_info(vps_providers)').all().map((c) => c.name);
const newProviderColumns = {
  slug: "TEXT",
  score: "TEXT NOT NULL DEFAULT ''",
  review_count: 'INTEGER NOT NULL DEFAULT 0',
  ticket_speed: "TEXT NOT NULL DEFAULT ''",
  refund_policy: "TEXT NOT NULL DEFAULT ''",
  real_name: "TEXT NOT NULL DEFAULT ''",
  payment_methods: "TEXT NOT NULL DEFAULT ''",
  rating: "TEXT NOT NULL DEFAULT ''",
  detail_zh: "TEXT NOT NULL DEFAULT ''",
  detail_en: "TEXT NOT NULL DEFAULT ''",
  icon: "TEXT NOT NULL DEFAULT ''",
  notice_zh: "TEXT NOT NULL DEFAULT ''",
  notice_en: "TEXT NOT NULL DEFAULT ''",
  kind: "TEXT NOT NULL DEFAULT 'vps'",
  group_id: 'INTEGER NOT NULL DEFAULT 0',
  test_ip_url: "TEXT NOT NULL DEFAULT ''",
  test_ip_label: "TEXT NOT NULL DEFAULT ''"
};
for (const [col, def] of Object.entries(newProviderColumns)) {
  if (!providerColumns.includes(col)) {
    db.exec(`ALTER TABLE vps_providers ADD COLUMN ${col} ${def}`);
  }
}

// bilingual plan pricing; existing price values remain the Chinese/fallback text
const planColumns = db.prepare('PRAGMA table_info(vps_plans)').all().map((c) => c.name);
if (!planColumns.includes('price_en')) {
  db.exec("ALTER TABLE vps_plans ADD COLUMN price_en TEXT NOT NULL DEFAULT ''");
}

// backfill slug from seed_key for existing providers, then enforce uniqueness
db.prepare("UPDATE vps_providers SET slug = seed_key WHERE (slug IS NULL OR slug = '') AND seed_key IS NOT NULL").run();
db.prepare("UPDATE vps_providers SET slug = 'provider-' || id WHERE slug IS NULL OR slug = ''").run();
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_vps_providers_slug ON vps_providers(slug)');

// simple transaction helper (node:sqlite has no .transaction() sugar)
function withTransaction(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw e;
  }
}

// ---------- settings ----------
function getSetting(key, def = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : def;
}
function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}
function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const o = {};
  for (const r of rows) o[r.key] = r.value;
  return o;
}

// ---------- seed ----------
let seeded = false;
function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount > 0) return; // already seeded

  withTransaction(() => {
    // default admin
    const adminPass = process.env.ADMIN_PASSWORD || 'bageblog123';
    const hash = bcrypt.hashSync(adminPass, 10);
    const adminInfo = db
      .prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('admin', 'admin@bage.node', hash, 'admin');
    const adminId = adminInfo.lastInsertRowid;

    // persistent session secret
    setSetting('session_secret', crypto.randomBytes(32).toString('hex'));

    // default site settings
    const defaults = {
      site_name_zh: '八哥节点',
      site_name_en: 'Bage Node',
      tagline_zh: '换个角度，发现不一样的美',
      tagline_en: 'Discover beauty from a different angle',
      hero_zh: '你好，我是八哥。这里记录我折腾服务器、网络与 AI 的点点滴滴。',
      hero_en:
        "Hi, I'm Bage. This is where I document my journey tinkering with servers, networking and AI.",
      intro_zh:
        '八哥节点是一个专注于 VPS、Linux、网络、AI 工具与建站经验的个人技术博客。从一行命令到完整站点，用最低成本搭建属于你自己的云端世界。',
      intro_en:
        'Bage Node is a personal tech blog focused on VPS, Linux, networking, AI tools and web building. From a single command to a full site — build your own cloud world at the lowest cost.',
      about_zh:
        '## 关于我\n\n我是**八哥**，一名热爱折腾的技术爱好者。这个博客用来记录我在 VPS、Linux 运维、网络、AI 工具与建站方面的实践与思考。\n\n### 我在折腾什么\n\n- VPS 选购与评测\n- Linux 服务器运维\n- 网络与科学上网\n- AI 工具与自动化\n- 从零开始建站\n\n> 换个角度，你会发现不一样的美。\n\n欢迎通过页脚的方式联系我，一起交流。',
      about_en:
        '## About Me\n\nI am **Bage**, a tech enthusiast who loves tinkering. This blog records my hands-on experience and thoughts on VPS, Linux ops, networking, AI tools and building websites.\n\n### What I am tinkering with\n\n- VPS selection & reviews\n- Linux server operations\n- Networking & proxies\n- AI tools & automation\n- Building sites from scratch\n\n> From a different angle, you will discover beauty you never noticed.\n\nFeel free to reach me via the links in the footer.',
      social_github: 'https://github.com/bagejiedian',
      social_email: 'admin@bage.node',
      social_telegram: '',
      social_youtube: 'https://www.youtube.com/@bageli',
      featured_count: '3'
    };
    for (const [k, v] of Object.entries(defaults)) {
      if (getSetting(k) === '') setSetting(k, v);
    }

    // categories
    const cats = [
      { name_zh: 'VPS', name_en: 'VPS', slug: 'vps', sort: 1 },
      { name_zh: '网络相关', name_en: 'Networking', slug: 'networking', sort: 2 },
      { name_zh: 'AI 智能', name_en: 'AI', slug: 'ai', sort: 3 },
      { name_zh: '实用工具', name_en: 'Tools', slug: 'tools', sort: 4 },
      { name_zh: '建站教程', name_en: 'Web Building', slug: 'web', sort: 5 }
    ];
    const catIds = {};
    const insCat = db.prepare('INSERT INTO categories (name_zh, name_en, slug, sort) VALUES (?, ?, ?, ?)');
    for (const c of cats) {
      const r = insCat.run(c.name_zh, c.name_en, c.slug, c.sort);
      catIds[c.slug] = r.lastInsertRowid;
    }

    // sample posts (bilingual, with markdown); covers are local gradient SVGs in public/images
    const insPost = db.prepare(
      `INSERT INTO posts
        (slug, title_zh, title_en, excerpt_zh, excerpt_en, content_zh, content_en, cover, category_id, author_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    insPost.run(
      'hello-bage-node',
      '欢迎来到八哥节点：这个博客是怎么搭起来的',
      'Welcome to Bage Node: How this blog was built',
      '从一行命令开始，用 Node.js + SQLite 在本地搭一个中英双语博客。',
      'Starting from a single command, build a bilingual blog locally with Node.js + SQLite.',
      `## 为什么自己搭博客\n\n用过不少现成方案，但总想要一个**完全可控**、能在本地随时编辑、还能中英双语的小站。于是有了八哥节点。\n\n### 技术选型\n\n- **后端**：Node.js + Express\n- **数据库**：SQLite（单文件，零配置）\n- **模板**：EJS 服务端渲染\n- **样式**：Tailwind + 自定义 CSS\n- **正文**：Markdown\n\n### 一条命令启动\n\n\`\`\`bash\nnpm install\nnpm start\n\`\`\`\n\n打开 http://localhost:3000 就能看到首页，访问 \`/admin\` 进入后台。\n\n> 默认管理员账号：\`admin\`，密码：\`bageblog123\`，请尽快修改。\n\n祝写作愉快！`,
      `## Why build my own blog\n\nI have tried many ready-made solutions, but I always wanted a small site that is **fully controllable**, editable locally at any time, and bilingual. Hence Bage Node.\n\n### Tech stack\n\n- **Backend**: Node.js + Express\n- **Database**: SQLite (single file, zero config)\n- **Templates**: EJS server rendering\n- **Styling**: Tailwind + custom CSS\n- **Content**: Markdown\n\n### Start with one command\n\n\`\`\`bash\nnpm install\nnpm start\n\`\`\`\n\nOpen http://localhost:3000 for the homepage, and \`/admin\` for the dashboard.\n\n> Default admin: \`admin\`, password: \`bageblog123\`. Change it as soon as possible.\n\nHappy writing!`,
      '/images/cover-web.svg',
      catIds.web,
      adminId,
      'published'
    );

    insPost.run(
      'oracle-cloud-free-tier',
      '甲骨文永久免费 VPS 入门：从零注册到开机器',
      'Getting started with Oracle Cloud Free Tier: from signup to instance',
      '甲骨文永久免费套餐是很多人 VPS 之旅的起点，本文记录完整流程。',
      "Oracle's Always Free tier is the starting point of many people's VPS journey.",
      `## 为什么选甲骨文\n\n甲骨文（Oracle Cloud）提供**永久免费**的 VPS 套餐，适合新手练手。\n\n### 注册流程\n\n1. 准备一张信用卡（仅验证，不扣费）\n2. 打开 [Oracle Cloud](https://www.oracle.com/cloud/) 注册\n3. 选择就近区域（如日本、韩国）\n4. 完成身份验证\n\n### 创建实例\n\n- 选择 **Always Free Eligible** 的镜像（如 Ubuntu）\n- 形状选 \`VM.Standard.E2.1.Micro\`\n- 添加 SSH 公钥\n- 点击创建\n\n\`\`\`bash\nssh ubuntu@<你的公网IP>\n\`\`\`\n\n### 注意事项\n\n- 免费账号有资源限制，勿长期占满\n- 闲置实例可能被回收，保持一定活跃度\n- 开启防火墙时记得放行对应端口`,
      `## Why Oracle\n\nOracle Cloud offers an **Always Free** VPS tier, great for beginners to practice.\n\n### Signup steps\n\n1. Prepare a credit card (for verification only, no charge)\n2. Register at [Oracle Cloud](https://www.oracle.com/cloud/)\n3. Pick a nearby region (e.g. Japan, Korea)\n4. Complete identity verification\n\n### Create an instance\n\n- Choose an **Always Free Eligible** image (e.g. Ubuntu)\n- Shape: \`VM.Standard.E2.1.Micro\`\n- Add your SSH public key\n- Click Create\n\n\`\`\`bash\nssh ubuntu@<your-public-ip>\n\`\`\`\n\n### Notes\n\n- Free accounts have resource limits; do not max them out long-term\n- Idle instances may be reclaimed, keep some activity\n- Remember to open the relevant ports in the firewall`,
      '/images/cover-vps.svg',
      catIds.vps,
      adminId,
      'published'
    );

    insPost.run(
      'ai-coding-tools-2026',
      '2026 年我常用的 AI 编程工具盘点',
      'AI coding tools I use in 2026',
      '从补全到全栈生成，聊聊这些年真正提升效率的 AI 编程助手。',
      'From completion to full-stack generation, the AI coding assistants that truly boost productivity.',
      `## 写在前面\n\nAI 编程工具这两年爆发式增长，挑选适合自己的能极大提升效率。\n\n### 我的主力工具\n\n- **代码补全**：行内补全 + 整函数生成\n- **对话编程**：把需求描述给 AI，生成可运行代码\n- **Terminal 助手**：自然语言转命令\n\n### 一个简单例子\n\n让 AI 写一个 Express 路由：\n\n\`\`\`javascript\napp.get('/hello', (req, res) => {\n  res.json({ message: 'Hello from Bage Node' });\n});\n\`\`\`\n\n### 心得\n\n1. 把需求拆小，一次让 AI 做一件事\n2. 始终 review 生成的代码，别盲信\n3. 让 AI 写测试，自己写核心逻辑\n\n> AI 是放大器，基础知识越扎实，放大效果越好。`,
      `## Intro\n\nAI coding tools have exploded in the last couple of years. Picking the right ones can massively boost productivity.\n\n### My main tools\n\n- **Code completion**: inline + whole-function generation\n- **Conversational coding**: describe the need, get runnable code\n- **Terminal assistant**: natural language to commands\n\n### A quick example\n\nAsking AI to write an Express route:\n\n\`\`\`javascript\napp.get('/hello', (req, res) => {\n  res.json({ message: 'Hello from Bage Node' });\n});\n\`\`\`\n\n### Takeaways\n\n1. Break the task down; ask AI to do one thing at a time\n2. Always review generated code, never trust blindly\n3. Let AI write tests while you write the core logic\n\n> AI is an amplifier — the stronger your fundamentals, the bigger the boost.`,
      '/images/cover-ai.svg',
      catIds.ai,
      adminId,
      'published'
    );

    insPost.run(
      'xray-reality-2026',
      'Xray Reality 协议 2026 实测：配置、避坑与性能对比',
      'Xray Reality in 2026: setup, pitfalls and performance',
      'Reality 凭借无需域名、抗封锁的特性成为近年热门协议，本文记录从零配置到踩坑的全过程。',
      'Reality needs no domain and resists blocking — here is my end-to-end setup and the pitfalls I hit.',
      `## 为什么用 Reality\n\n相比传统 TLS 伪装，**Reality** 不需要自己买域名、不用申请证书，握手时借用一个真实大站的证书，成本几乎为零。\n\n### 服务端安装\n\n\`\`\`bash\nbash -c "$(curl -L https://github.com/XTLS/Xray-install/raw/main/install-release.sh)" @ install\n\`\`\`\n\n生成密钥对：\n\n\`\`\`bash\nxray x25519\n\`\`\`\n\n### 关键配置要点\n\n1. **dest 与 serverNames**：选一个真实、支持 TLS 1.3 的大站（如微软、苹果），且服务器到该站延迟低。\n2. **shortId**：可留空，但建议填一个 8–16 位的十六进制串。\n3. **客户端指纹**：务必开启 \`fingerprint: chrome\`，否则特征明显。\n\n### 常见坑\n\n- 端口被墙：换端口或改用 \`443\` + **回落**（fallback）到伪装站。\n- 速度慢：检查 \`mtu\` 与服务器到目标站的路由。\n\n| 项目 | 推荐值 |\n| --- | --- |\n| 协议 | VLESS + Reality |\n| 传输 | TCP / GRPC |\n| 指纹 | chrome |\n| shortId | 自定义 8–16 位 hex |\n\n> 没有万能协议，适合自己线路的才是最好的。`,
      `## Why Reality\n\nUnlike classic TLS camouflage, **Reality** needs no domain and no certificate — it borrows a real big site's certificate during the handshake, so the cost is basically zero.\n\n### Install the server\n\n\`\`\`bash\nbash -c "$(curl -L https://github.com/XTLS/Xray-install/raw/main/install-release.sh)" @ install\n\`\`\`\n\nGenerate a key pair:\n\n\`\`\`bash\nxray x25519\n\`\`\`\n\n### Key config points\n\n1. **dest & serverNames**: pick a real site that supports TLS 1.3 (e.g. Microsoft, Apple) with low latency from your server.\n2. **shortId**: can be empty, but an 8–16 char hex string is recommended.\n3. **Client fingerprint**: always enable \`fingerprint: chrome\`, or the fingerprint is obvious.\n\n### Common pitfalls\n\n- Port blocked: change the port or use \`443\` with a **fallback** to the camouflage site.\n- Slow speeds: check \`mtu\` and the route from server to the target site.\n\n| Item | Recommended |\n| --- | --- |\n| Protocol | VLESS + Reality |\n| Transport | TCP / GRPC |\n| Fingerprint | chrome |\n| shortId | custom 8–16 char hex |\n\n> No protocol is perfect — the one that suits your line is the best.`,
      '/images/cover-networking.svg',
      catIds.networking,
      adminId,
      'published'
    );

    insPost.run(
      'self-hosted-toolkit',
      '我自托管的 6 个实用工具：笔记、RSS、图床与监控',
      '6 self-hosted tools I rely on: notes, RSS, image host and monitoring',
      '把数据握在自己手里：一份我日常在用的自托管工具清单与部署心得。',
      'Keep your data in your own hands — a list of self-hosted tools I use daily and how I deploy them.',
      `## 为什么自托管\n\n数据在别人服务器上始终不踏实。自托管并不难，一台便宜 VPS + Docker 就能跑起一整套。\n\n### 我的工具清单\n\n| 用途 | 工具 | 说明 |\n| --- | --- | --- |\n| 笔记 | Memos | 轻量碎片笔记，支持 Markdown |\n| RSS | FreshRSS | 订阅博客与资讯，告别算法推荐 |\n| 图床 | Chevereto / Lsky | 自有图片存储与外链 |\n| 监控 | Uptime Kuma | 服务可用率与告警 |\n| 密码 | Vaultwarden | 自托管 Bitwarden 兼容服务端 |\n| 网盘 | Alist | 聚合多家网盘为一个入口 |\n\n### 部署建议\n\n统一用 **Docker Compose** 管理，每个服务一个目录，配置与数据卷分离：\n\n\`\`\`yaml\nservices:\n  memos:\n    image: ghcr.io/usememos/memos:latest\n    ports:\n      - "5230:5230"\n    volumes:\n      - ./memos:/var/opt/memos\n    restart: unless-stopped\n\`\`\`\n\n### 注意事项\n\n- 数据卷定期备份（\`tar\` + 异地复制）。\n- 反向代理用 Nginx/Caddy，统一 HTTPS。\n- 非必要不暴露公网，走 WireGuard 内网访问。\n\n> 自托管的快乐在于：一切尽在掌握。`,
      `## Why self-host\n\nYour data on someone else's server never feels fully yours. Self-hosting is not hard — one cheap VPS + Docker runs a whole stack.\n\n### My toolkit\n\n| Purpose | Tool | Notes |\n| --- | --- | --- |\n| Notes | Memos | lightweight Markdown scratch notes |\n| RSS | FreshRSS | subscribe to blogs, escape algorithm feeds |\n| Image host | Chevereto / Lsky | own storage & direct links |\n| Monitoring | Uptime Kuma | uptime checks & alerts |\n| Passwords | Vaultwarden | self-hosted Bitwarden-compatible server |\n| Drive | Alist | aggregate many cloud drives in one place |\n\n### Deployment tips\n\nManage everything with **Docker Compose**, one folder per service, separating config from data volumes:\n\n\`\`\`yaml\nservices:\n  memos:\n    image: ghcr.io/usememos/memos:latest\n    ports:\n      - "5230:5230"\n    volumes:\n      - ./memos:/var/opt/memos\n    restart: unless-stopped\n\`\`\`\n\n### Caveats\n\n- Back up data volumes regularly (\`tar\` + off-site copy).\n- Put everything behind Nginx/Caddy for unified HTTPS.\n- Don't expose to the public internet unless needed — use a WireGuard LAN.\n\n> The joy of self-hosting: everything is under your control.`,
      '/images/cover-tools.svg',
      catIds.tools,
      adminId,
      'published'
    );
  });
  seeded = true;
}

// Navigation and VPS content are initialized independently from the sample-blog seed,
// so existing installations are upgraded without recreating deleted items on restart.
function initializeContentManagement() {
  if (getSetting('navigation_vps_cms_version') === '1') return;

  withTransaction(() => {
    const insNav = db.prepare(
      `INSERT OR IGNORE INTO nav_items
        (seed_key, parent_id, placement, kind, label_zh, label_en, url, icon, target_blank, enabled, sort)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    function addNav(item) {
      insNav.run(
        item.key,
        item.parentId || null,
        item.placement || 'header',
        item.kind || 'link',
        item.labelZh || '',
        item.labelEn || '',
        item.url || '',
        item.icon || '',
        item.targetBlank ? 1 : 0,
        item.enabled === false ? 0 : 1,
        item.sort || 0
      );
      return db.prepare('SELECT id FROM nav_items WHERE seed_key = ?').get(item.key).id;
    }

    addNav({ key: 'header-home', labelZh: '首页', labelEn: 'Home', url: '/', sort: 10 });
    addNav({ key: 'header-blog', labelZh: '博客', labelEn: 'Blog', url: '/#posts', sort: 20 });

    const categories = db.prepare('SELECT * FROM categories ORDER BY sort ASC, id ASC').all();
    let headerSort = 30;
    for (const cat of categories) {
      if (cat.slug === 'vps') {
        addNav({ key: 'header-vps', labelZh: 'VPS精选', labelEn: 'VPS Picks', url: '/vps', sort: headerSort });
      } else if (cat.slug === 'networking') {
        const groupId = addNav({ key: 'header-ip-check', kind: 'group', labelZh: 'IP检测', labelEn: 'IP Check', sort: headerSort });
        const ipLinks = [
          ['itdog', 'ITDog', 'https://www.itdog.cn/'],
          ['ipinfo', 'IPinfo', 'https://ipinfo.io/dashboard'],
          ['ping0', 'Ping0', 'https://ping0.cc/'],
          ['whoer', 'Whoer', 'https://whoer.net/']
        ];
        ipLinks.forEach(([key, label, url], index) => addNav({
          key: `header-ip-${key}`,
          parentId: groupId,
          labelZh: label,
          labelEn: label,
          url,
          targetBlank: true,
          sort: (index + 1) * 10
        }));
      } else if (cat.slug === 'web') {
        addNav({ key: 'header-subconvert', labelZh: '订阅转换', labelEn: 'Subscription Converter', url: 'https://la.sloby.cn/', targetBlank: true, sort: headerSort });
      } else {
        addNav({
          key: `header-category-${cat.slug}`,
          labelZh: cat.name_zh,
          labelEn: cat.name_en,
          url: `/category/${cat.id}`,
          sort: headerSort
        });
      }
      headerSort += 10;
    }

    addNav({ key: 'header-about', labelZh: '关于', labelEn: 'About', url: '/about', sort: headerSort });
    addNav({ key: 'header-placeholder-1', kind: 'placeholder', labelZh: '预留位置 1', labelEn: 'Placeholder 1', sort: headerSort + 10 });
    addNav({ key: 'header-placeholder-2', kind: 'placeholder', labelZh: '预留位置 2', labelEn: 'Placeholder 2', sort: headerSort + 20 });

    const youtube = getSetting('social_youtube');
    const github = getSetting('social_github');
    const email = getSetting('social_email');
    const telegram = getSetting('social_telegram');
    addNav({ key: 'social-youtube', placement: 'social', labelZh: 'YouTube', labelEn: 'YouTube', url: youtube, icon: 'youtube', targetBlank: true, enabled: !!youtube, sort: 10 });
    addNav({ key: 'social-github', placement: 'social', labelZh: 'GitHub', labelEn: 'GitHub', url: github, icon: 'github', targetBlank: true, enabled: !!github, sort: 20 });
    addNav({ key: 'footer-email', placement: 'footer', labelZh: 'Email', labelEn: 'Email', url: email ? (email.startsWith('mailto:') ? email : `mailto:${email}`) : '', icon: 'email', enabled: !!email, sort: 10 });
    addNav({ key: 'footer-telegram', placement: 'footer', labelZh: 'Telegram', labelEn: 'Telegram', url: telegram, icon: 'telegram', targetBlank: true, enabled: !!telegram, sort: 20 });
    addNav({ key: 'footer-rss', placement: 'footer', labelZh: 'RSS', labelEn: 'RSS', url: '/rss.xml', icon: 'rss', targetBlank: true, sort: 30 });
    addNav({ key: 'footer-admin', placement: 'footer', labelZh: '后台', labelEn: 'Admin', url: '/admin', icon: 'admin', sort: 40 });

    const vpsSettings = {
      vps_eyebrow_zh: 'VPS Collection',
      vps_eyebrow_en: 'VPS Collection',
      vps_title_zh: 'VPS精选',
      vps_title_en: 'VPS Picks',
      vps_intro_zh: '精选高性价比 VPS 服务商，按线路、价格与退款政策整理，方便快速比较和查看套餐。',
      vps_intro_en: 'A curated list of cost-effective VPS providers, organized by routes, pricing and refund policies for quick comparison.',
      vps_dedicated_note_zh: '提示：Dedicated Servers（独立服务器）一般不支持退款。',
      vps_dedicated_note_en: 'Note: Dedicated Servers generally do not offer refunds.',
      vps_disclosure_zh: '部分链接为推广链接。价格、库存、配置及退款政策可能变化，请以服务商最新信息为准。',
      vps_disclosure_en: 'Some links are affiliate links. Prices, stock, specifications and refund policies may change; check the provider for current details.'
    };
    const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    for (const [key, value] of Object.entries(vpsSettings)) insSetting.run(key, value);

    const providers = [
      ['cloudcone', 'CloudCone（CC）', 'CloudCone (CC)', 'CC', 'https://app.cloudcone.com/?ref=14934', '价格便宜，SC2 可按小时计费，支持实时退款。', 'Budget-friendly pricing; SC2 supports hourly billing and real-time refunds.'],
      ['bandwagonhost', 'BandwagonHost（搬瓦工）', 'BandwagonHost', 'B', 'https://bandwagonhost.com/aff.php?aff=75423', '三网优化，超稳定、速度超快，30 天可退款。', 'Optimized routes for all major Chinese carriers, with stable and fast service plus a 30-day refund window.'],
      ['racknerd', 'RackNerd', 'RackNerd', 'RN', 'https://my.racknerd.com/aff.php?aff=21989', '价格便宜、机房多，对联通和电信用户友好。', 'Affordable plans and many data centers, with routes friendly to China Unicom and China Telecom users.'],
      ['hostdare', 'HostDare', 'HostDare', 'HD', 'https://bill.hostdare.com/aff.php?aff=4833', '便宜的 CN2 GIA，3 天可退款。', 'Affordable CN2 GIA service with a 3-day refund window.'],
      ['dedirock', 'Dedirock', 'Dedirock', 'DR', 'https://billing.dedirock.com/aff.php?aff=1073', '年付最便宜、配置高；提交订单不付款也可注册账户。', 'Low-cost annual plans with strong specifications; register by submitting an order without payment.'],
      ['jtti', 'Jtti', 'Jtti', 'J', 'https://www.jtti.cc/zh/activity/y2026-blackfive.html?k=KU1VY9', '轻量云性价比高。', 'Cost-effective lightweight cloud servers.'],
      ['greencloudvps', 'GreenCloudVPS（绿云）', 'GreenCloudVPS', 'GC', 'https://greencloudvps.com/billing/aff.php?aff=10831', '提交订单不付款也可注册账户；解锁流媒体，价格适中，新用户 7 天可退款。', 'Register by submitting an order without payment; streaming support, moderate pricing and a 7-day refund window for new users.'],
      ['vmiss', 'VMISS（加拿大 IP）', 'VMISS (Canadian IP)', 'V', 'https://app.vmiss.com/aff.php?aff=7569', '解锁流媒体，对联通、移动用户友好。', 'Streaming support with routes friendly to China Unicom and China Mobile users.'],
      ['dmit', 'DMIT（大妈）', 'DMIT', 'D', 'https://www.dmit.io/aff.php?aff=30098', '三网优化，稳定、速度快，30 天可退款。', 'Stable and fast routes optimized for major Chinese carriers, with a 30-day refund window.'],
      ['dogyun', '狗云', 'DogYun', '狗', 'https://www.dogyun.com/?ref=bage13', '非常便宜。', 'Very low-cost plans.'],
      ['lcayun', '莱卡云', 'Lcayun', '莱', 'https://www.lcayun.com/aff/BOWLAKCX', '原生 IP，性价比高；24 小时全额退，3 天内按已使用天数折算退款。', 'Native IP addresses and strong value; full refund within 24 hours and prorated refunds within 3 days.'],
      ['lisahost', '丽萨主机', 'LisaHost', '丽', 'https://lisahost.com/aff.php?aff=1461', '原生双 ISP，48 小时可退。', 'Native dual-ISP service with a 48-hour refund window.'],
      ['666clouds', '六六云服', '666Clouds', '六', 'https://666clouds.com/aff.php?aff=1128', '原生双 ISP，48 小时可退。', 'Native dual-ISP service with a 48-hour refund window.'],
      ['evoxt', 'EVOXT', 'EVOXT', 'E', 'https://console.evoxt.com/aff.php?aff=1335', '原生双 ISP。', 'Native dual-ISP service.']
    ];
    const insProvider = db.prepare(
      `INSERT OR IGNORE INTO vps_providers
        (seed_key, name_zh, name_en, short, url, description_zh, description_en, sort)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    providers.forEach((provider, index) => insProvider.run(...provider, (index + 1) * 10));
    db.prepare("UPDATE vps_providers SET slug = seed_key WHERE (slug IS NULL OR slug = '') AND seed_key IS NOT NULL").run();

    setSetting('navigation_vps_cms_version', '1');
  });
}

seed();
initializeContentManagement();

// IP check tools: migrate the old "IP检测" dropdown into a dedicated page with icon cards
function initializeIpTools() {
  if (getSetting('ip_tools_version') === '1') return;

  withTransaction(() => {
    const defaults = [
      ['itdog', 'ITDog', 'https://www.itdog.cn/', '多地 Ping、TCPing 与网站测速，国内节点覆盖全。', 'Multi-location ping, TCPing and website speed tests with wide coverage in China.'],
      ['ipinfo', 'IPinfo', 'https://ipinfo.io/dashboard', '查询 IP 归属地、ASN 与运营商信息。', 'Look up IP geolocation, ASN and ISP information.'],
      ['ping0', 'Ping0', 'https://ping0.cc/', 'IP 纯净度、原生 IP 与风险检测。', 'Check IP purity, native IP status and risk.'],
      ['whoer', 'Whoer', 'https://whoer.net/', '检测 IP 匿名度、DNS 泄漏与浏览器指纹。', 'Check IP anonymity, DNS leaks and browser fingerprint.']
    ];
    const ins = db.prepare(
      'INSERT OR IGNORE INTO ip_tools (seed_key, name, url, description_zh, description_en, sort) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const navChildren = db
      .prepare("SELECT * FROM nav_items WHERE seed_key LIKE 'header-ip-%' AND parent_id IS NOT NULL ORDER BY sort ASC, id ASC")
      .all();
    if (navChildren.length) {
      navChildren.forEach((child, index) => {
        const key = child.seed_key.replace('header-ip-', '');
        const preset = defaults.find((d) => d[0] === key);
        ins.run(key, child.label_zh || (preset ? preset[1] : 'Tool'), child.url, preset ? preset[3] : '', preset ? preset[4] : '', (index + 1) * 10);
      });
    } else {
      defaults.forEach((d, index) => ins.run(d[0], d[1], d[2], d[3], d[4], (index + 1) * 10));
    }

    // turn the old group into a direct link to the new page, and drop its children
    const group = db.prepare("SELECT id FROM nav_items WHERE seed_key = 'header-ip-check'").get();
    if (group) {
      db.prepare("UPDATE nav_items SET kind = 'link', url = '/ip-check', icon = '', target_blank = 0 WHERE id = ?").run(group.id);
      db.prepare('DELETE FROM nav_items WHERE parent_id = ?').run(group.id);
    }

    setSetting('ip_tools_version', '1');
  });
}

initializeIpTools();

// web directory ("网址导航"): a public card page with a backend editor for icon + description
function initializeNavSites() {
  if (getSetting('nav_sites_version') === '1') return;

  withTransaction(() => {
    // header entry, right after the IP check link
    db.prepare(
      "INSERT OR IGNORE INTO nav_items (seed_key, placement, kind, label_zh, label_en, url, sort) VALUES ('header-nav-sites', 'header', 'link', '实用工具', 'Tools', '/nav', 45)"
    ).run();

    const ins = db.prepare(
      `INSERT OR IGNORE INTO nav_sites (seed_key, category, name, url, icon, description_zh, description_en, sort)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // seed from the existing IP check tools
    const tools = db.prepare('SELECT * FROM ip_tools ORDER BY sort ASC, id ASC').all();
    tools.forEach((tool, index) => {
      ins.run('tool-' + tool.id, 'IP 检测', tool.name, tool.url, tool.icon || '', tool.description_zh || '', tool.description_en || '', 10 + index * 10);
    });

    // seed from the first few VPS providers
    const providers = db.prepare('SELECT * FROM vps_providers ORDER BY sort ASC, id ASC LIMIT 4').all();
    providers.forEach((provider, index) => {
      ins.run('vps-' + provider.id, 'VPS 服务商', provider.name_zh || provider.name_en || '', provider.url || '', provider.icon || '', provider.description_zh || '', provider.description_en || '', 110 + index * 10);
    });

    setSetting('nav_sites_version', '1');
  });
}

initializeNavSites();

// promote legacy text categories on nav_sites into real nav_categories rows
function initializeNavCategories() {
  if (getSetting('nav_categories_version') === '1') return;

  withTransaction(() => {
    const rows = db
      .prepare(
        "SELECT category, MIN(sort) AS s FROM nav_sites WHERE category IS NOT NULL AND category <> '' GROUP BY category ORDER BY s ASC, category ASC"
      )
      .all();
    const insCat = db.prepare('INSERT INTO nav_categories (name, sort) VALUES (?, ?)');
    const link = db.prepare('UPDATE nav_sites SET category_id = ? WHERE category = ? AND category_id IS NULL');
    rows.forEach((row, index) => {
      const info = insCat.run(row.category, (index + 1) * 10);
      link.run(info.lastInsertRowid, row.category);
    });
    setSetting('nav_categories_version', '1');
  });
}

initializeNavCategories();

// curated directory collections, imported once so later admin edits and deletions persist
function initializeDirectoryTools() {
  if (getSetting('directory_tools_version') === '1') return;

  withTransaction(() => {
    const insCategory = db.prepare(
      'INSERT OR IGNORE INTO nav_categories (seed_key, name, name_en, icon, sort) VALUES (?, ?, ?, ?, ?)'
    );
    const findCategory = db.prepare('SELECT id FROM nav_categories WHERE seed_key = ?');
    const insSite = db.prepare(
      `INSERT OR IGNORE INTO nav_sites
        (seed_key, category, category_id, target, name, url, icon, description_zh, description_en, sort, enabled)
       VALUES (?, ?, ?, 'blank', ?, ?, ?, ?, ?, ?, 1)`
    );

    directoryTools.forEach((category) => {
      const categoryKey = `directory-${category.key}`;
      insCategory.run(categoryKey, category.name, category.nameEn, category.icon, category.sort);
      const categoryId = findCategory.get(categoryKey).id;
      category.sites.forEach((site, index) => {
        const [key, name, url, descriptionZh, descriptionEn] = site;
        const suffix = String(index + 1).padStart(2, '0');
        insSite.run(
          `${categoryKey}-${key}`,
          category.name,
          categoryId,
          name,
          url,
          `/images/directory/${category.key}-${suffix}.webp`,
          descriptionZh,
          descriptionEn,
          (index + 1) * 10
        );
      });
    });

    setSetting('directory_tools_version', '1');
  });
}
initializeDirectoryTools();

// the assistant itself, pinned to the top of the AI tools category
function initializeDirectoryAssistant() {
  if (getSetting('directory_assistant_version') === '1') return;
  withTransaction(() => {
    const category = db.prepare("SELECT id, name FROM nav_categories WHERE seed_key = 'directory-ai'").get();
    if (category) {
      db.prepare(
        `INSERT OR IGNORE INTO nav_sites
          (seed_key, category, category_id, target, name, url, icon, description_zh, description_en, sort, enabled)
         VALUES ('directory-ai-trae', ?, ?, 'blank', 'TRAE', 'https://www.trae.cn/',
                 '/images/directory/ai-00-trae.png', 'AI 开发助手（当前对话的 AI）',
                 'AI development assistant (the AI in this conversation)', 1, 1)`
      ).run(category.name, category.id);
    }
    setSetting('directory_assistant_version', '1');
  });
}
initializeDirectoryAssistant();

// rename the directory entry for existing installs (only when it still holds the old default)
if (getSetting('nav_sites_label_version') !== '1') {
  db.prepare(
    "UPDATE nav_items SET label_zh = '实用工具', label_en = 'Tools' WHERE seed_key = 'header-nav-sites' AND label_zh = '网址导航'"
  ).run();
  setSetting('nav_sites_label_version', '1');
}

// quick command cards ("一键搭建")
function initializeQuickCommands() {
  if (getSetting('quick_commands_version') === '1') return;

  withTransaction(() => {
    db.prepare(
      "INSERT OR IGNORE INTO nav_items (seed_key, placement, kind, label_zh, label_en, url, sort) VALUES ('header-commands', 'header', 'link', '一键搭建', 'Commands', '/commands', 46)"
    ).run();

    const defaults = [
      ['wordpress', '一键安装 WordPress', '🚀', 'bash <(curl -sL kejilion.sh)\nwp'],
      ['fd', '一键反向代理', '🔄', 'bash <(curl -sL kejilion.sh)\nfd'],
      ['dd', 'DD 系统重装', '💿', 'bash <(curl -sL kejilion.sh)\ndd'],
      ['ssl', 'SSL 证书申请', '🔒', 'bash <(curl -sL kejilion.sh)\nssl'],
      ['docker', 'Docker 快速安装', '🐳', 'bash <(curl -sL kejilion.sh)\ndocker install'],
      ['update', '系统更新', '⚡', 'bash <(curl -sL kejilion.sh)\nupdate'],
      ['bbr3', 'BBRv3 加速', '🚄', 'bash <(curl -sL kejilion.sh)\nbbr3'],
      ['kernel', '系统内核调优', '⚙️', 'bash <(curl -sL kejilion.sh)\nnhyh'],
      ['recycle', '系统回收站', '🗑️', 'bash <(curl -sL kejilion.sh)\nhsz'],
      ['loadbalance', '一键部署负载均衡', '⚖️', 'bash <(curl -sL kejilion.sh)\nloadbalance'],
      ['frps', 'FRP 服务端管理', '💻', 'bash <(curl -sL kejilion.sh)\nfrps'],
      ['frpc', 'FRP 客户端管理', '🖥️', 'bash <(curl -sL kejilion.sh)\nfrpc']
    ];
    const ins = db.prepare(
      'INSERT OR IGNORE INTO quick_commands (seed_key, title, icon, command, sort) VALUES (?, ?, ?, ?, ?)'
    );
    defaults.forEach((item, index) => ins.run(item[0], item[1], item[2], item[3], (index + 1) * 10));

    setSetting('quick_commands_version', '1');
  });
}

initializeQuickCommands();

// default content for the dedicated /blog page (quick cards + left feature menu)
function initializeBlogContent() {
  if (getSetting('blog_content_version') === '1') return;
  withTransaction(() => {
    const cardIns = db.prepare(
      'INSERT OR IGNORE INTO blog_cards (seed_key, icon, label_zh, label_en, url, color, sort) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const videoUrl = getSetting('social_youtube', '') || '/nav';
    const cards = [
      ['linux',  '🐧', '常用命令 Linux',  'Linux Commands',  '/nav',   'amber',   10],
      ['docker', '🐳', '常用命令 Docker', 'Docker Commands', '/nav',   'blue',    20],
      ['video',  '▶️', '视频教程',        'Video Tutorials', videoUrl, 'emerald', 30],
      ['vps',    '🛒', 'VPS购买',         'Buy VPS',         '/vps',   'slate',   40]
    ];
    cards.forEach((c) => cardIns.run(c[0], c[1], c[2], c[3], c[4], c[5], c[6]));

    const menuIns = db.prepare(
      'INSERT OR IGNORE INTO blog_menu (seed_key, icon, label_zh, label_en, url, sort) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const menu = [
      ['vps',     '🖥️', 'VPS精选', 'VPS Picks', '/vps',      10],
      ['tools',   '🧰', '实用工具', 'Tools',     '/nav',      20],
      ['ipcheck', '🌐', 'IP检测',  'IP Check',  '/ip-check', 30],
      ['about',   '👤', '关于',    'About',     '/about',    40]
    ];
    menu.forEach((m) => menuIns.run(m[0], m[1], m[2], m[3], m[4], m[5]));

    setSetting('blog_content_version', '1');
  });
}
initializeBlogContent();

// residential proxy providers (rendered with the same layout as /vps)
function initializeProxyProviders() {
  if (getSetting('proxy_providers_version') === '1') return;
  withTransaction(() => {
    const ins = db.prepare(
      `INSERT OR IGNORE INTO vps_providers
        (seed_key, slug, kind, name_zh, name_en, short, url, description_zh, description_en,
         icon, sort, enabled)
       VALUES (?, ?, 'proxy', ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const rows = [
      ['iproyal', 'iproyal', 'IPRoyal', 'IPRoyal', 'IPR', 'https://iproyal.cn/?r=bage',
        '住宅代理 · 全球多地区可选，按流量计费', 'Residential proxies with global coverage, pay-as-you-go',
        '/images/providers/iproyal.png', 10],
      ['zooproxy', 'zooproxy', 'ZOOPROXY', 'ZOOPROXY', 'ZOO', 'https://invite.zooproxy.com/share/cwvhdvdfw',
        '住宅代理 · 高性价比动态 IP 资源', 'Affordable rotating residential proxy network',
        '/images/providers/zooproxy.png', 20],
      ['webshare', 'webshare', 'WEBSHARE', 'WEBSHARE', 'WS', 'https://www.webshare.io/?referral_code=lpf65o4xpxyl',
        '住宅代理 · 大规模 IP 池，支持 API 提取', 'Large residential IP pool with API access',
        '/images/providers/webshare.png', 30]
    ];
    rows.forEach((r) => ins.run(...r));
    setSetting('proxy_providers_version', '1');
  });
}
initializeProxyProviders();

// sidebar groups for the VPS picks page
function initializeProviderGroups() {
  if (getSetting('vps_groups_version') === '1') return;
  withTransaction(() => {
    const ins = db.prepare(
      'INSERT OR IGNORE INTO vps_provider_groups (seed_key, name_zh, name_en, sort) VALUES (?, ?, ?, ?)'
    );
    ins.run('triple-network', '三网优化', 'Triple-Network Optimized', 10);
    ins.run('dual-isp', '双ISP IP', 'Dual-ISP IP', 20);
    ins.run('rare-region', '稀缺地区', 'Rare Regions', 30);
    setSetting('vps_groups_version', '1');
  });
}
initializeProviderGroups();

// header nav entry "住宅代理IP" right after "VPS精选"
if (getSetting('header_proxy_nav_v1') !== '1') {
  withTransaction(() => {
    const vpsNav = db.prepare("SELECT sort FROM nav_items WHERE seed_key = 'header-vps'").get();
    const sort = vpsNav ? Math.round(vpsNav.sort) + 5 : 35;
    db.prepare(
      `INSERT OR IGNORE INTO nav_items
        (seed_key, parent_id, placement, kind, label_zh, label_en, url, icon, target_blank, enabled, sort)
       VALUES ('header-proxy', NULL, 'header', 'link', '住宅代理IP', 'Residential Proxy', '/proxy', '', 0, 1, ?)`
    ).run(sort);
    setSetting('header_proxy_nav_v1', '1');
  });
}


// the one-click setup cards now live inside the tools page, so drop the standalone nav entry
if (getSetting('commands_nav_removed') !== '1') {
  db.prepare("DELETE FROM nav_items WHERE seed_key = 'header-commands'").run();
  setSetting('commands_nav_removed', '1');
}

// the header "博客" entry now points at the dedicated /blog page instead of the homepage anchor
if (getSetting('header_blog_route_v1') !== '1') {
  db.prepare("UPDATE nav_items SET url = '/blog' WHERE seed_key = 'header-blog' AND url = '/#posts'").run();
  setSetting('header_blog_route_v1', '1');
}

module.exports = {
  db,
  withTransaction,
  getSetting,
  setSetting,
  getAllSettings,
  DATA_DIR,
  UPLOAD_DIR,
  seeded
};
