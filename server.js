const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');

const { i18nMiddleware } = require('./src/i18n');
const { authMiddleware } = require('./src/auth');
const { seeded } = require('./src/db');
const frontRoutes = require('./src/routes/front');
const authRoutes = require('./src/routes/auth');
const adminRoutes = require('./src/routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// auth: parse signed session cookie -> req.user (must run before i18n, which exposes currentUser)
app.use(authMiddleware);

// i18n + shared locals (settings, categories, currentUser, t, pick)
app.use(i18nMiddleware);

// auth routes (register / login / logout)
app.use('/', authRoutes);

// front-end routes
app.use('/', frontRoutes);

// admin backend (mounted after i18n so admin templates share t/settings/currentUser)
app.use('/admin', adminRoutes);

// 404
app.use((req, res) => {
  res.status(404).render('404');
});

// error handler (never leak internals in production)
app.use((err, req, res, next) => {
  console.error(err);
  const msg = process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;
  res.status(500).send('Something went wrong: ' + msg);
});

app.listen(PORT, () => {
  console.log(`八哥节点 / Bage Node 已启动: http://localhost:${PORT}`);
  console.log(`后台入口: http://localhost:${PORT}/admin`);
  // only print default credentials on first-run seed, and never in production
  if (seeded && process.env.NODE_ENV !== 'production') {
    const pwd = process.env.ADMIN_PASSWORD || 'bageblog123';
    console.log(`首次启动已创建默认管理员: admin / ${pwd} （请尽快登录后台修改密码）`);
  }
});

module.exports = app;
