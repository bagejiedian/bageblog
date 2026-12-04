// Admin sidebar menu definition and ordering.
// The saved order lives in settings under `admin_menu_order` as a comma-separated key list.

const MENU = [
  { key: 'dashboard', href: '/admin', label: 'admin.dashboard' },
  { key: 'posts', href: '/admin/posts', label: 'admin.posts' },
  { key: 'categories', href: '/admin/categories', label: 'admin.categoriesTitle' },
  { key: 'blog', href: '/admin/blog', label: 'admin.blogNav' },
  { key: 'navigation', href: '/admin/navigation', label: 'admin.navigation' },
  { key: 'ip-tools', href: '/admin/ip-tools', label: 'admin.ipTools' },
  { key: 'nav-categories', href: '/admin/nav-categories', label: 'admin.navSites' },
  { key: 'comments', href: '/admin/comments', label: 'admin.comments' },
  { key: 'provider-reviews', href: '/admin/provider-reviews', label: 'admin.providerReviews' },
  { key: 'users', href: '/admin/users', label: 'admin.users' },
  { key: 'vps', href: '/admin/vps', label: 'admin.vps' },
  { key: 'proxy', href: '/admin/vps?kind=proxy', label: 'admin.kindProxy' },
  { key: 'pages', href: '/admin/settings#home', label: 'admin.pages' },
  { key: 'announcement', href: '/admin/announcement', label: 'admin.announcement' },
  { key: 'settings', href: '/admin/settings', label: 'admin.settings' }
];

function getAdminMenu(saved) {
  const order = String(saved || '').split(',').map((key) => key.trim()).filter(Boolean);
  const remaining = new Map(MENU.map((item) => [item.key, item]));
  const result = [];

  for (const key of order) {
    const item = remaining.get(key);
    if (item) {
      result.push(item);
      remaining.delete(key);
    }
  }
  for (const item of MENU) {
    if (remaining.has(item.key)) result.push(item);
  }
  return result;
}

module.exports = { MENU, getAdminMenu };
