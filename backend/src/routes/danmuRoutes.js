const express = require('express');
const db = require('../database');
const { authMiddleware } = require('../auth');

const router = express.Router({ mergeParams: true });

router.get('/', (req, res) => {
  const { video_id } = req.params;
  const { since = 0 } = req.query;

  const danmuList = db.prepare(`
    SELECT d.*, u.username
    FROM danmu d
    LEFT JOIN users u ON d.user_id = u.id
    WHERE d.video_id = ? AND d.time >= ?
    ORDER BY d.time ASC
  `).all(video_id, parseFloat(since));

  res.json({ danmu: danmuList });
});

router.post('/', authMiddleware, (req, res) => {
  const { video_id } = req.params;
  const { time, text, color = '#FFFFFF', font_size = 'medium' } = req.body;

  if (time === undefined || !text) {
    return res.status(400).json({ error: '弹幕时间和内容必填' });
  }

  const textTrim = String(text).trim().slice(0, 100);
  if (!textTrim) {
    return res.status(400).json({ error: '弹幕内容不能为空' });
  }

  const allowedSizes = ['small', 'medium', 'large'];
  const safeFontSize = allowedSizes.includes(font_size) ? font_size : 'medium';

  const result = db.prepare(`
    INSERT INTO danmu (user_id, video_id, time, text, color, font_size)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, video_id, parseFloat(time), textTrim, color, safeFontSize);

  const io = req.app.get('io');
  if (io) {
    io.to(`video:${video_id}`).emit('new_danmu', {
      id: result.lastInsertRowid,
      user_id: req.user.id,
      username: req.user.username,
      video_id,
      time: parseFloat(time),
      text: textTrim,
      color,
      font_size: safeFontSize,
      created_at: new Date().toISOString()
    });
  }

  res.json({ success: true, id: result.lastInsertRowid });
});

module.exports = router;
