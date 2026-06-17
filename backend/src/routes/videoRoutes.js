const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const Queue = require('bull');
const config = require('../config');
const db = require('../database');
const { authMiddleware, optionalAuthMiddleware, generatePlayToken } = require('../auth');

const router = express.Router();

const transcodingQueue = new Queue(config.TRANSCODING_QUEUE, config.REDIS_URL);

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
ensureDir(config.UPLOAD_DIR);
ensureDir(config.HLS_OUTPUT_DIR);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}_${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = ['.mp4', '.avi', '.mov', '.mkv', '.flv', '.wmv', '.webm', '.m4v'];
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('不支持的视频格式'));
    }
  }
});

function getIo(req) {
  return req.app.get('io');
}

router.post('/upload', authMiddleware, upload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '未上传视频文件' });
    }

    const videoId = uuidv4();
    const { title, description, is_paid = 0, price = 0 } = req.body;

    db.prepare(`
      INSERT INTO videos (id, user_id, title, description, original_filename, original_path, status, is_paid, price)
      VALUES (?, ?, ?, ?, ?, ?, 'transcoding', ?, ?)
    `).run(videoId, req.user.id, title || path.basename(req.file.originalname), description || '',
           req.file.originalname, req.file.path, is_paid ? 1 : 0, parseFloat(price) || 0);

    db.prepare(`
      INSERT INTO transcoding_jobs (video_id, status, progress)
      VALUES (?, 'queued', 0)
    `).run(videoId);

    const hlsDir = path.join(config.HLS_OUTPUT_DIR, videoId);
    ensureDir(hlsDir);

    await transcodingQueue.add({
      videoId,
      inputPath: req.file.path,
      outputDir: hlsDir,
      resolutions: config.RESOLUTIONS
    }, {
      jobId: videoId,
      attempts: 3
    });

    res.json({
      video_id: videoId,
      message: '视频上传成功，正在排队转码',
      status: 'transcoding'
    });
  } catch (err) {
    console.error('上传错误:', err);
    res.status(500).json({ error: err.message || '上传失败' });
  }
});

router.get('/', optionalAuthMiddleware, (req, res) => {
  const { page = 1, page_size = 20, user_id } = req.query;
  const offset = (page - 1) * page_size;

  let whereClause = "WHERE status = 'ready'";
  const params = [];

  if (user_id) {
    whereClause += ' AND v.user_id = ?';
    params.push(parseInt(user_id));
  }

  const videos = db.prepare(`
    SELECT v.*, u.username as uploader_name
    FROM videos v
    LEFT JOIN users u ON v.user_id = u.id
    ${whereClause}
    ORDER BY v.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, parseInt(page_size), offset);

  const total = db.prepare(`SELECT COUNT(*) as count FROM videos v ${whereClause}`).get(...params).count;

  res.json({ videos, total, page: parseInt(page), page_size: parseInt(page_size) });
});

router.get('/my', authMiddleware, (req, res) => {
  const videos = db.prepare(`
    SELECT v.*, tj.status as transcode_status, tj.progress as transcode_progress
    FROM videos v
    LEFT JOIN transcoding_jobs tj ON v.id = tj.video_id
    WHERE v.user_id = ?
    ORDER BY v.created_at DESC
  `).all(req.user.id);

  res.json({ videos });
});

router.get('/:id', optionalAuthMiddleware, (req, res) => {
  const video = db.prepare(`
    SELECT v.*, u.username as uploader_name
    FROM videos v
    LEFT JOIN users u ON v.user_id = u.id
    WHERE v.id = ?
  `).get(req.params.id);

  if (!video) {
    return res.status(404).json({ error: '视频不存在' });
  }

  let has_purchased = false;
  let play_token = null;

  if (req.user) {
    if (video.user_id === req.user.id) {
      has_purchased = true;
    } else if (video.is_paid) {
      const payment = db.prepare(`
        SELECT id FROM payments WHERE user_id = ? AND video_id = ? AND status = 'completed'
      `).get(req.user.id, video.id);
      has_purchased = !!payment;
    } else {
      has_purchased = true;
    }

    if (has_purchased) {
      play_token = generatePlayToken(req.user.id, video.id);
    }
  } else if (!video.is_paid) {
    has_purchased = true;
  }

  video.has_purchased = has_purchased;
  video.play_token = play_token;

  res.json({ video });
});

router.get('/:id/progress', authMiddleware, (req, res) => {
  const progress = db.prepare(`
    SELECT progress FROM play_progress WHERE user_id = ? AND video_id = ?
  `).get(req.user.id, req.params.id);

  res.json({ progress: progress ? progress.progress : 0 });
});

router.post('/:id/progress', authMiddleware, (req, res) => {
  const { progress } = req.body;
  if (progress === undefined || progress < 0) {
    return res.status(400).json({ error: '无效的进度值' });
  }

  db.prepare(`
    INSERT INTO play_progress (user_id, video_id, progress, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, video_id) DO UPDATE SET
      progress = excluded.progress,
      updated_at = CURRENT_TIMESTAMP
  `).run(req.user.id, req.params.id, parseFloat(progress));

  res.json({ success: true });
});

router.get('/:id/transcode-status', (req, res) => {
  const job = db.prepare(`
    SELECT status, progress, message FROM transcoding_jobs WHERE video_id = ?
  `).get(req.params.id);

  if (!job) {
    return res.status(404).json({ error: '转码任务不存在' });
  }

  res.json(job);
});

module.exports = { router, transcodingQueue };
