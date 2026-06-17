const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const path = require('fs');

const config = require('./config');
const db = require('./database');
const authRoutes = require('./routes/authRoutes');
const { router: videoRoutes, transcodingQueue } = require('./routes/videoRoutes');
const danmuRoutes = require('./routes/danmuRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const streamRoutes = require('./routes/streamRoutes');
const { verifyToken } = require('./auth');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

app.set('io', io);

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

app.use('/api/auth', authRoutes);
app.use('/api/videos', videoRoutes);
app.use('/api/videos/:video_id/danmu', danmuRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api', streamRoutes);

app.use((err, req, res, next) => {
  console.error('服务器错误:', err);
  res.status(err.status || 500).json({ error: err.message || '服务器内部错误' });
});

io.on('connection', (socket) => {
  const token = socket.handshake.auth.token || socket.handshake.query.token;
  let user = null;

  if (token) {
    const decoded = verifyToken(token, 'auth');
    if (decoded) {
      user = { id: decoded.id, username: decoded.username };
      socket.join(`user:${user.id}`);
    }
  }

  socket.on('join_video', (videoId) => {
    socket.join(`video:${videoId}`);
    socket.currentVideo = videoId;
  });

  socket.on('leave_video', (videoId) => {
    socket.leave(`video:${videoId}`);
    if (socket.currentVideo === videoId) {
      socket.currentVideo = null;
    }
  });

  socket.on('disconnect', () => {
  });
});

transcodingQueue.on('global:progress', (jobId, progress) => {
  const job = db.prepare('SELECT * FROM transcoding_jobs WHERE video_id = ?').get(jobId);
  if (job) {
    db.prepare('UPDATE transcoding_jobs SET progress = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE video_id = ?')
      .run(Math.round(progress), 'processing', jobId);

    const video = db.prepare('SELECT user_id FROM videos WHERE id = ?').get(jobId);
    if (video) {
      io.to(`user:${video.user_id}`).emit('transcode_progress', {
        video_id: jobId,
        progress: Math.round(progress),
        status: 'processing'
      });
    }
  }
});

transcodingQueue.on('global:completed', (jobId, result) => {
  const job = db.prepare('SELECT * FROM transcoding_jobs WHERE video_id = ?').get(jobId);
  if (job) {
    db.prepare(`
      UPDATE transcoding_jobs 
      SET status = 'completed', progress = 100, message = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE video_id = ?
    `).run(result ? result.message : null, jobId);

    if (result) {
      db.prepare('UPDATE videos SET status = ?, duration = ?, thumbnail = ?, hls_path = ? WHERE id = ?')
        .run('ready', result.duration || 0, result.thumbnail || null, result.hlsPath || null, jobId);
    }

    const video = db.prepare('SELECT user_id FROM videos WHERE id = ?').get(jobId);
    if (video) {
      io.to(`user:${video.user_id}`).emit('transcode_complete', {
        video_id: jobId,
        status: 'ready',
        progress: 100
      });
    }
  }
});

transcodingQueue.on('global:failed', (jobId, err) => {
  const job = db.prepare('SELECT * FROM transcoding_jobs WHERE video_id = ?').get(jobId);
  if (job) {
    db.prepare(`
      UPDATE transcoding_jobs 
      SET status = 'failed', message = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE video_id = ?
    `).run(err ? String(err).slice(0, 500) : '转码失败', jobId);

    db.prepare("UPDATE videos SET status = 'failed' WHERE id = ?").run(jobId);

    const video = db.prepare('SELECT user_id FROM videos WHERE id = ?').get(jobId);
    if (video) {
      io.to(`user:${video.user_id}`).emit('transcode_error', {
        video_id: jobId,
        status: 'failed',
        error: err ? String(err) : '转码失败'
      });
    }
  }
});

const PORT = config.PORT;
server.listen(PORT, () => {
  console.log(`VOD后端服务已启动: http://localhost:${PORT}`);
  console.log(`WebSocket服务已就绪`);
});

module.exports = { app, server, io };
