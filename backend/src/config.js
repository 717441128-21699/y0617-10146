const path = require('path');

module.exports = {
  PORT: process.env.PORT || 3001,
  REDIS_URL: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  JWT_SECRET: process.env.JWT_SECRET || 'vod-platform-secret-key-2024',
  UPLOAD_DIR: path.join(__dirname, '..', '..', 'uploads'),
  HLS_OUTPUT_DIR: path.join(__dirname, '..', '..', 'hls-output'),
  DB_PATH: path.join(__dirname, '..', 'data', 'vod.db'),
  
  TRANSCODING_QUEUE: 'video-transcoding',
  
  RESOLUTIONS: [
    { name: '1080p', width: 1920, height: 1080, bitrate: '5000k', audioBitrate: '192k' },
    { name: '720p', width: 1280, height: 720, bitrate: '2800k', audioBitrate: '128k' },
    { name: '480p', width: 854, height: 480, bitrate: '1400k', audioBitrate: '96k' },
    { name: '360p', width: 640, height: 360, bitrate: '800k', audioBitrate: '64k' }
  ],
  
  AUTH_TOKEN_EXPIRES_IN: '1h',
  PLAY_TOKEN_EXPIRES_IN: '6h'
};
