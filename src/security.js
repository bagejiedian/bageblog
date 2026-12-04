const rateLimit = require('express-rate-limit');
const fs = require('fs');

// Throttle login attempts per IP to slow brute-force (bcrypt also slows each attempt).
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many login attempts. Please try again later.'
});

// Limit account creation to reduce spam.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many registrations. Please try again later.'
});

// Map trusted image mimetypes -> safe extension (rejects svg/html disguised as images).
const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp'
};

// Validate raster images by magic bytes (mimetype can be spoofed).
function isValidImageBuffer(buf) {
  if (!buf || buf.length < 12) return false;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // GIF: 47 49 46 38
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true;
  // WebP: "RIFF" .... "WEBP"
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true;
  return false;
}

function isValidImageFile(filePath) {
  try {
    return isValidImageBuffer(fs.readFileSync(filePath));
  } catch {
    return false;
  }
}

module.exports = { loginLimiter, registerLimiter, EXT_BY_MIME, isValidImageBuffer, isValidImageFile };
