const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('../database');
const { playAuthMiddleware, optionalAuthMiddleware } = require('../auth');
const config = require('../config');
const { generatePlayToken } = require('../auth');

const router = express.Router();

router.get('/play/token/:videoId', optionalAuthMiddleware, (req, res) => {
  const { videoId } = req.params;
  const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(videoId);

  if (!video) {
    return res.status(404).json({ error: '视频不存在' });
  }

  if (!req.user) {
    if (video.is_paid) {
      return res.status(401).json({ error: '请先登录后购买观看' });
    }
    return res.status(401).json({ error: '请先登录' });
  }

  let hasAccess = false;
  if (video.user_id === req.user.id) {
    hasAccess = true;
  } else if (video.is_paid) {
    const payment = db.prepare(`
      SELECT id FROM payments WHERE user_id = ? AND video_id = ? AND status = 'completed'
    `).get(req.user.id, videoId);
    hasAccess = !!payment;
  } else {
    hasAccess = true;
  }

  if (!hasAccess) {
    return res.status(403).json({ error: '您还没有观看此视频的权限' });
  }

  const token = generatePlayToken(req.user.id, videoId);
  res.json({ token, expires_in: '6h' });
});

router.get('/hls/:videoId/master.m3u8', playAuthMiddleware, (req, res) => {
  const { videoId } = req.params;
  
  if (req.playContext.videoId !== videoId) {
    return res.status(403).json({ error: '令牌与视频不匹配' });
  }

  const video = db.prepare('SELECT status, id FROM videos WHERE id = ?').get(videoId);
  if (!video || video.status !== 'ready') {
    return res.status(404).json({ error: '视频尚未就绪' });
  }

  const filePath = path.join(config.HLS_OUTPUT_DIR, videoId, 'master.m3u8');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: '视频文件不存在' });
  }

  res.sendFile(filePath);
});

router.get('/hls/:videoId/:resolution/:file', playAuthMiddleware, (req, res) => {
  const { videoId, resolution, file } = req.params;

  if (req.playContext.videoId !== videoId) {
    return res.status(403).json({ error: '令牌与视频不匹配' });
  }

  const validResolutions = config.RESOLUTIONS.map(r => r.name);
  if (!validResolutions.includes(resolution)) {
    return res.status(400).json({ error: '无效的分辨率' });
  }

  if (!file.match(/^[\w-]+\.(m3u8|ts)$/)) {
    return res.status(400).json({ error: '无效的文件名' });
  }

  const filePath = path.join(config.HLS_OUTPUT_DIR, videoId, resolution, file);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: '文件不存在' });
  }

  res.sendFile(filePath);
});

router.get('/thumbnail/:videoId', (req, res) => {
  const { videoId } = req.params;
  const video = db.prepare('SELECT thumbnail FROM videos WHERE id = ?').get(videoId);
  
  if (!video || !video.thumbnail) {
    const defaultThumb = path.join(__dirname, '..', '..', 'public', 'no-thumbnail.png');
    if (fs.existsSync(defaultThumb)) {
      return res.sendFile(defaultThumb);
    }
    return res.status(404).json({ error: '封面不存在' });
  }

  res.sendFile(video.thumbnail);
});

module.exports = router;
