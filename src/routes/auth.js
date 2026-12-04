const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();

const models = require('../models');
const { t } = require('../i18n');
const { setAuthCookie, clearAuthCookie, safeNext, requireAdmin } = require('../auth');
const { setFlash } = require('../utils');
const { loginLimiter, registerLimiter } = require('../security');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get('/register', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('register', { error: null, values: {} });
});

router.post('/register', registerLimiter, (req, res) => {
  const username = (req.body.username || '').trim();
  const email = (req.body.email || '').trim();
  const password = req.body.password || '';
  const confirmPassword = req.body.confirmPassword || '';
  const values = { username, email };
  const fail = (msg) => res.render('register', { error: msg, values });

  if (!username || !email || !password || !confirmPassword) return fail(t('auth.required', req.lang));
  if (!EMAIL_RE.test(email)) return fail(t('auth.invalidEmail', req.lang));
  if (password.length < 6) return fail(t('auth.passwordShort', req.lang));
  if (password !== confirmPassword) return fail(t('auth.passwordMismatch', req.lang));
  if (models.getUserByUsername(username)) return fail(t('auth.usernameTaken', req.lang));
  if (models.getUserByEmail(email)) return fail(t('auth.emailTaken', req.lang));

  const hash = bcrypt.hashSync(password, 10);
  models.createUser({ username, email, passwordHash: hash, role: 'user' });
  setFlash(res, t('auth.registerOk', req.lang));
  res.redirect('/login');
});

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('login', { error: null, next: req.query.next || '', isAdminPage: false });
});

router.post('/login', loginLimiter, (req, res) => {
  const identifier = (req.body.username || '').trim();
  const password = req.body.password || '';
  const nextRaw = req.body.next || '';
  const fail = () => res.render('login', { error: t('auth.loginFailed', req.lang), next: nextRaw, isAdminPage: false });

  if (!identifier || !password) return fail();
  const user = models.getUserByLogin(identifier);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) return fail();

  setAuthCookie(res, user.id);
  const target = nextRaw ? safeNext(nextRaw) : user.role === 'admin' ? '/admin' : '/';
  res.redirect(target);
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  // 退出后不再显示提示条，直接回首页
  res.redirect('/');
});

module.exports = router;
