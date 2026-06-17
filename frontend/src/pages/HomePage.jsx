import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function VideoCard({ video }) {
  const thumbSrc = video.thumbnail
    ? `/api/thumbnail/${video.id}`
    : null;

  return (
    <div className="video-card">
      <Link to={`/video/${video.id}`} style={{ textDecoration: 'none' }}>
        <div className="video-thumbnail">
          {thumbSrc ? (
            <img src={thumbSrc} alt={video.title} />
          ) : (
            <div className="placeholder">🎞️</div>
          )}
          {video.is_paid ? (
            <span className="video-paid-tag">¥{video.price.toFixed(2)}</span>
          ) : null}
        </div>
        <div className="video-info">
          <div className="video-title">{video.title}</div>
          <div className="video-meta">
            <span>{video.uploader_name}</span>
            <span>{formatDuration(video.duration)}</span>
          </div>
        </div>
      </Link>
    </div>
  );
}

export default function HomePage() {
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/videos')
      .then(res => setVideos(res.data.videos || []))
      .catch(err => setError(err.response?.data?.error || '加载失败'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="page-loading"><span className="loading-spinner loading-spinner-dark"></span>加载视频列表...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <h1>推荐视频</h1>
        <Link to="/upload" className="btn btn-primary">📤 上传视频</Link>
      </div>
      
      {error && <div className="alert alert-danger">{error}</div>}
      
      {!loading && videos.length === 0 ? (
        <div className="empty-state card">
          <h3>暂无视频</h3>
          <p>成为第一个上传视频的人吧！</p>
        </div>
      ) : (
        <div className="video-grid">
          {videos.map(v => <VideoCard key={v.id} video={v} />)}
        </div>
      )}
    </div>
  );
}
