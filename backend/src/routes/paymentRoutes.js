const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const { authMiddleware } = require('../auth');

const router = express.Router();

router.post('/create', authMiddleware, (req, res) => {
  const { video_id } = req.body;
  if (!video_id) {
    return res.status(400).json({ error: '缺少视频ID' });
  }

  const video = db.prepare('SELECT * FROM videos WHERE id = ?').get(video_id);
  if (!video) {
    return res.status(404).json({ error: '视频不存在' });
  }
  if (!video.is_paid) {
    return res.status(400).json({ error: '该视频无需付费' });
  }
  if (video.user_id === req.user.id) {
    return res.status(400).json({ error: '您是该视频的上传者，无需购买' });
  }

  const existingPayment = db.prepare(`
    SELECT id, status FROM payments WHERE user_id = ? AND video_id = ? ORDER BY id DESC LIMIT 1
  `).get(req.user.id, video_id);

  if (existingPayment && existingPayment.status === 'completed') {
    return res.status(400).json({ error: '您已购买过该视频' });
  }

  const transactionId = `PAY_${Date.now()}_${uuidv4().slice(0, 8)}`;
  const result = db.prepare(`
    INSERT INTO payments (user_id, video_id, amount, status, transaction_id)
    VALUES (?, ?, ?, 'pending', ?)
  `).run(req.user.id, video_id, video.price, transactionId);

  res.json({
    payment_id: result.lastInsertRowid,
    transaction_id: transactionId,
    video_id,
    amount: video.price,
    status: 'pending'
  });
});

router.post('/mock-execute/:paymentId', authMiddleware, (req, res) => {
  const paymentId = parseInt(req.params.paymentId);
  const payment = db.prepare('SELECT * FROM payments WHERE id = ? AND user_id = ?').get(paymentId, req.user.id);

  if (!payment) {
    return res.status(404).json({ error: '订单不存在' });
  }
  if (payment.status === 'completed') {
    return res.status(400).json({ error: '订单已完成' });
  }
  if (payment.status === 'failed' || payment.status === 'cancelled') {
    return res.status(400).json({ error: '订单已失效' });
  }

  db.prepare(`
    UPDATE payments SET status = 'completed', transaction_id = COALESCE(transaction_id, ?) WHERE id = ?
  `).run(`MOCK_${Date.now()}`, paymentId);

  res.json({
    success: true,
    payment_id: paymentId,
    status: 'completed',
    message: '模拟支付成功'
  });
});

router.get('/my', authMiddleware, (req, res) => {
  const payments = db.prepare(`
    SELECT p.*, v.title as video_title, v.thumbnail as video_thumbnail
    FROM payments p
    LEFT JOIN videos v ON p.video_id = v.id
    WHERE p.user_id = ?
    ORDER BY p.created_at DESC
  `).all(req.user.id);

  res.json({ payments });
});

router.get('/check/:videoId', authMiddleware, (req, res) => {
  const { videoId } = req.params;
  const video = db.prepare('SELECT user_id, is_paid FROM videos WHERE id = ?').get(videoId);

  if (!video) {
    return res.status(404).json({ error: '视频不存在' });
  }

  let has_access = false;
  if (video.user_id === req.user.id) {
    has_access = true;
  } else if (video.is_paid) {
    const payment = db.prepare(`
      SELECT id FROM payments WHERE user_id = ? AND video_id = ? AND status = 'completed'
    `).get(req.user.id, videoId);
    has_access = !!payment;
  } else {
    has_access = true;
  }

  res.json({ has_access, is_paid: !!video.is_paid });
});

module.exports = router;
