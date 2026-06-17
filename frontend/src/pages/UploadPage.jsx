import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';

export default function UploadPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const socketRef = useRef(null);

  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState('');

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');

  const [videoId, setVideoId] = useState(null);
  const [transcodeStatus, setTranscodeStatus] = useState('');
  const [transcodeProgress, setTranscodeProgress] = useState(0);
  const [transcodeError, setTranscodeError] = useState('');

  useEffect(() => {
    if (token) {
      socketRef.current = io('http://localhost:3001', {
        auth: { token }
      });

      socketRef.current.on('transcode_progress', (data) => {
        if (data.video_id === videoId) {
          setTranscodeProgress(data.progress);
          setTranscodeStatus('正在转码...');
        }
      });

      socketRef.current.on('transcode_complete', (data) => {
        if (data.video_id === videoId) {
          setTranscodeProgress(100);
          setTranscodeStatus('转码完成！');
          setTimeout(() => navigate(`/video/${videoId}`), 1500);
        }
      });

      socketRef.current.on('transcode_error', (data) => {
        if (data.video_id === videoId) {
          setTranscodeStatus('转码失败');
          setTranscodeError(data.error || '转码过程中出现错误');
        }
      });

      return () => {
        socketRef.current?.disconnect();
      };
    }
  }, [token, videoId, navigate]);

  const handleFile = (f) => {
    if (!f) return;
    const validTypes = ['video/mp4', 'video/avi', 'video/quicktime', 'video/x-matroska', 'video/x-flv', 'video/x-ms-wmv', 'video/webm'];
    const ext = f.name.split('.').pop()?.toLowerCase();
    const validExts = ['mp4', 'avi', 'mov', 'mkv', 'flv', 'wmv', 'webm', 'm4v'];
    if (!validTypes.includes(f.type) && !validExts.includes(ext)) {
      setError('不支持的视频格式');
      return;
    }
    if (f.size > 2 * 1024 * 1024 * 1024) {
      setError('视频大小不能超过2GB');
      return;
    }
    setFile(f);
    setError('');
    if (!title) {
      setTitle(f.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    handleFile(f);
  };

  const handleUpload = async () => {
    if (!file) {
      setError('请先选择视频文件');
      return;
    }
    if (!title.trim()) {
      setError('请输入视频标题');
      return;
    }
    if (isPaid && (!price || parseFloat(price) <= 0)) {
      setError('请设置有效的价格');
      return;
    }

    setError('');
    setUploading(true);
    setUploadProgress(0);
    setTranscodeProgress(0);
    setTranscodeStatus('');
    setTranscodeError('');

    const formData = new FormData();
    formData.append('video', file);
    formData.append('title', title.trim());
    formData.append('description', description);
    formData.append('is_paid', isPaid ? '1' : '0');
    formData.append('price', isPaid ? price : '0');

    try {
      const res = await api.post('/videos/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
          }
        }
      });

      setVideoId(res.data.video_id);
      setTranscodeStatus('转码任务已加入队列...');
      setTranscodeProgress(0);
      checkTranscodeStatus(res.data.video_id);

    } catch (err) {
      setError(err.response?.data?.error || '上传失败');
      setUploading(false);
    }
  };

  const checkTranscodeStatus = async (id) => {
    let checks = 0;
    const maxChecks = 60;
    const interval = setInterval(async () => {
      checks++;
      try {
        const res = await api.get(`/videos/${id}/transcode-status`);
        const { status, progress } = res.data;
        setTranscodeProgress(progress || 0);
        if (status === 'queued') {
          setTranscodeStatus('排队中...');
        } else if (status === 'processing') {
          setTranscodeStatus('正在转码...');
        } else if (status === 'completed') {
          setTranscodeStatus('转码完成！');
          clearInterval(interval);
          setTimeout(() => navigate(`/video/${id}`), 1500);
        } else if (status === 'failed') {
          setTranscodeStatus('转码失败');
          setTranscodeError(res.data.message || '转码失败');
          clearInterval(interval);
        }
      } catch {
      }
      if (checks >= maxChecks) clearInterval(interval);
    }, 2000);
  };

  const formatSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  };

  return (
    <div className="card">
      <div className="page-header" style={{ marginBottom: 16 }}>
        <h1 style={{ fontSize: '1.6rem' }}>📤 上传视频</h1>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div
        className={`upload-zone ${dragging ? 'dragover' : ''}`}
        onClick={() => !uploading && fileInputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        style={uploading ? { cursor: 'not-allowed', opacity: 0.6 } : {}}
      >
        <input
          type="file"
          ref={fileInputRef}
          accept=".mp4,.avi,.mov,.mkv,.flv,.wmv,.webm,.m4v,video/*"
          style={{ display: 'none' }}
          disabled={uploading}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <div className="upload-zone-icon">📁</div>
        {file ? (
          <>
            <div className="upload-zone-text">📄 {file.name}</div>
            <div className="upload-zone-hint">{formatSize(file.size)} · 点击更换文件</div>
          </>
        ) : (
          <>
            <div className="upload-zone-text">点击或拖拽视频文件到此处上传</div>
            <div className="upload-zone-hint">支持 MP4 / AVI / MOV / MKV / FLV / WMV / WebM，最大 2GB</div>
          </>
        )}
      </div>

      <div style={{ marginTop: 24 }}>
        <div className="form-group">
          <label>视频标题 *</label>
          <input
            type="text"
            className="form-control"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="请输入视频标题"
            disabled={uploading}
          />
        </div>
        <div className="form-group">
          <label>视频描述</label>
          <textarea
            className="form-control"
            rows={3}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="选填，简单介绍一下这个视频"
            disabled={uploading}
          />
        </div>

        <div style={{ display: 'flex', gap: 24, alignItems: 'center', padding: '16px 0', borderTop: '1px solid #e2e8f0' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: uploading ? 'not-allowed' : 'pointer', fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={isPaid}
              onChange={e => setIsPaid(e.target.checked)}
              disabled={uploading}
              style={{ width: 18, height: 18, cursor: uploading ? 'not-allowed' : 'pointer' }}
            />
            付费观看
          </label>
          {isPaid && (
            <div style={{ flex: 1, maxWidth: 200 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-control"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  placeholder="价格（元）"
                  disabled={uploading}
                />
              </div>
            </div>
          )}
        </div>

        <button
          className="btn btn-primary btn-large btn-block"
          onClick={handleUpload}
          disabled={!file || uploading}
          style={{ marginTop: 16 }}
        >
          {uploading ? <span className="loading-spinner"></span> : null}
          {uploading ? (uploadProgress < 100 ? `上传中 ${uploadProgress}%` : '上传完成，等待转码...') : '开始上传'}
        </button>
      </div>

      {(uploading || videoId) && (
        <div className="upload-progress-section">
          <h4 style={{ color: '#4a5568', marginBottom: 12 }}>📊 进度详情</h4>

          <div className="upload-progress-row">
            <div style={{ width: 80, color: '#718096', fontSize: '0.9rem' }}>文件上传</div>
            <div style={{ flex: 1 }}>
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${uploadProgress}%` }}></div>
              </div>
            </div>
            <div style={{ width: 60, textAlign: 'right', fontSize: '0.85rem', color: '#4a5568' }}>{uploadProgress}%</div>
          </div>

          {videoId && (
            <div className="upload-progress-row">
              <div style={{ width: 80, color: '#718096', fontSize: '0.9rem' }}>视频转码</div>
              <div style={{ flex: 1 }}>
                <div className="progress-bar">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${transcodeProgress}%`,
                      background: transcodeError ? 'linear-gradient(90deg, #e53e3e, #c53030)' : undefined
                    }}
                  ></div>
                </div>
              </div>
              <div style={{ width: 60, textAlign: 'right', fontSize: '0.85rem', color: '#4a5568' }}>{transcodeProgress}%</div>
            </div>
          )}

          {(transcodeStatus || transcodeError) && (
            <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 6, background: transcodeError ? '#fed7d7' : '#ebf4ff', color: transcodeError ? '#c53030' : '#2c5282', fontSize: '0.9rem' }}>
              {transcodeError ? `❌ ${transcodeError}` : `⏳ ${transcodeStatus}`}
            </div>
          )}

          {transcodeStatus === '转码完成！' && (
            <div className="alert alert-success" style={{ marginTop: 16 }}>
              🎉 视频处理完成！即将跳转到播放页面...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
