const jwt = require('jsonwebtoken');
const config = require('./config');
const db = require('./database');

function generateAuthToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, type: 'auth' },
    config.JWT_SECRET,
    { expiresIn: config.AUTH_TOKEN_EXPIRES_IN }
  );
}

function generatePlayToken(userId, videoId) {
  return jwt.sign(
    { id: userId, videoId, type: 'play' },
    config.JWT_SECRET,
    { expiresIn: config.PLAY_TOKEN_EXPIRES_IN }
  );
}

function verifyToken(token, expectedType = 'auth') {
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET);
    if (expectedType && decoded.type !== expectedType) {
      return null;
    }
    return decoded;
  } catch (err) {
    return null;
  }
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未提供认证令牌' });
  }

  const token = authHeader.slice(7);
  const decoded = verifyToken(token, 'auth');
  if (!decoded) {
    return res.status(401).json({ error: '认证令牌无效或已过期' });
  }

  const user = db.prepare('SELECT id, username, email, created_at FROM users WHERE id = ?').get(decoded.id);
  if (!user) {
    return res.status(401).json({ error: '用户不存在' });
  }

  req.user = user;
  next();
}

function optionalAuthMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const decoded = verifyToken(token, 'auth');
    if (decoded) {
      const user = db.prepare('SELECT id, username, email, created_at FROM users WHERE id = ?').get(decoded.id);
      if (user) {
        req.user = user;
      }
    }
  }
  next();
}

function playAuthMiddleware(req, res, next) {
  const { token } = req.query;
  if (!token) {
    return res.status(401).json({ error: '未提供播放令牌' });
  }

  const decoded = verifyToken(token, 'play');
  if (!decoded) {
    return res.status(401).json({ error: '播放令牌无效或已过期' });
  }

  req.playContext = decoded;
  next();
}

module.exports = {
  generateAuthToken,
  generatePlayToken,
  verifyToken,
  authMiddleware,
  optionalAuthMiddleware,
  playAuthMiddleware
};
