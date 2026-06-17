const path = require('path');
const fs = require('fs');
const Queue = require('bull');
const ffmpeg = require('fluent-ffmpeg');

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const TRANSCODING_QUEUE = 'video-transcoding';
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

const transcodingQueue = new Queue(TRANSCODING_QUEUE, REDIS_URL);

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function generateThumbnail(inputPath, outputDir, videoId) {
  return new Promise((resolve, reject) => {
    const thumbPath = path.join(outputDir, 'thumbnail.jpg');
    ffmpeg(inputPath)
      .on('end', () => resolve(thumbPath))
      .on('error', (err) => {
        console.warn('生成缩略图失败:', err.message);
        resolve(null);
      })
      .screenshots({
        timestamps: ['1'],
        filename: 'thumbnail.jpg',
        folder: outputDir,
        size: '640x360'
      });
  });
}

function getVideoDuration(inputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(inputPath, (err, metadata) => {
      if (err) return reject(err);
      const duration = metadata.format.duration || 0;
      resolve(duration);
    });
  });
}

function transcodeSingleResolution(inputPath, outputDir, resolution, onProgress, progressWeight, baseProgress) {
  return new Promise((resolve, reject) => {
    const resDir = path.join(outputDir, resolution.name);
    ensureDir(resDir);
    const playlistPath = path.join(resDir, `${resolution.name}.m3u8`);

    const stream = ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .size(`${resolution.width}x${resolution.height}`)
      .videoBitrate(resolution.bitrate)
      .audioBitrate(resolution.audioBitrate)
      .format('hls')
      .outputOption([
        '-hls_time 4',
        '-hls_list_size 0',
        '-hls_segment_filename', path.join(resDir, 'segment%03d.ts'),
        '-profile:v main',
        '-pix_fmt yuv420p',
        '-preset fast'
      ])
      .output(playlistPath);

    stream.on('progress', (progress) => {
      if (progress.percent !== undefined) {
        const weightedProgress = baseProgress + (progress.percent / 100) * progressWeight;
        onProgress(Math.min(weightedProgress, 99));
      }
    });

    stream.on('end', () => resolve({
      name: resolution.name,
      width: resolution.width,
      height: resolution.height,
      bitrate: resolution.bitrate,
      playlist: playlistPath
    }));

    stream.on('error', reject);
    stream.run();
  });
}

function generateMasterPlaylist(resolutions, outputDir) {
  const masterPath = path.join(outputDir, 'master.m3u8');
  let content = '#EXTM3U\n#EXT-X-VERSION:4\n';

  const sortedResolutions = [...resolutions].sort((a, b) => b.height - a.height);
  
  for (const res of sortedResolutions) {
    const bandwidth = parseInt(res.bitrate) * 1024;
    content += `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${res.width}x${res.height}\n`;
    content += `${res.name}/${res.name}.m3u8\n`;
  }

  fs.writeFileSync(masterPath, content);
  return masterPath;
}

transcodingQueue.process(async (job) => {
  const { videoId, inputPath, outputDir, resolutions } = job.data;
  console.log(`[Worker] 开始转码任务: videoId=${videoId}`);
  console.log(`[Worker] 输入文件: ${inputPath}`);
  console.log(`[Worker] 输出目录: ${outputDir}`);

  ensureDir(outputDir);

  try {
    const duration = await getVideoDuration(inputPath);
    console.log(`[Worker] 视频时长: ${duration.toFixed(2)}秒`);

    const thumbnail = await generateThumbnail(inputPath, outputDir, videoId);
    console.log(`[Worker] 缩略图生成: ${thumbnail ? '成功' : '跳过'}`);

    job.progress(5);
    const perResWeight = 90 / resolutions.length;
    let currentProgress = 5;
    const transcodedResolutions = [];

    for (let i = 0; i < resolutions.length; i++) {
      const res = resolutions[i];
      console.log(`[Worker] 开始转码 ${res.name} (${res.width}x${res.height})`);
      
      const result = await transcodeSingleResolution(
        inputPath,
        outputDir,
        res,
        (progress) => job.progress(progress),
        perResWeight,
        currentProgress
      );
      
      transcodedResolutions.push({ ...res, ...result });
      currentProgress += perResWeight;
      job.progress(Math.min(currentProgress, 95));
      console.log(`[Worker] 完成 ${res.name}`);
    }

    const masterPath = generateMasterPlaylist(transcodedResolutions, outputDir);
    console.log(`[Worker] Master播放列表生成: ${masterPath}`);

    job.progress(100);
    console.log(`[Worker] 转码完成: ${videoId}`);

    return {
      videoId,
      duration,
      thumbnail,
      hlsPath: outputDir,
      resolutions: transcodedResolutions.map(r => ({
        name: r.name,
        width: r.width,
        height: r.height
      })),
      message: '转码成功'
    };

  } catch (err) {
    console.error(`[Worker] 转码失败 ${videoId}:`, err);
    throw err;
  }
});

transcodingQueue.on('completed', (job, result) => {
  console.log(`[Worker] 任务完成: ${job.id}`);
});

transcodingQueue.on('failed', (job, err) => {
  console.error(`[Worker] 任务失败: ${job.id}`, err.message);
});

transcodingQueue.on('stalled', (job) => {
  console.warn(`[Worker] 任务停滞: ${job.id}`);
});

console.log('[Worker] 转码Worker已启动，等待任务...');
console.log(`[Worker] Redis: ${REDIS_URL}`);
console.log(`[Worker] 队列: ${TRANSCODING_QUEUE}`);
