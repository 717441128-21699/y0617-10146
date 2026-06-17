import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';

function formatDate(d) {
  if (!d) return '';
  const date = new Date(d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function MyVideosPage() {
  const { token } = useAuth();
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let socket = null;
    if (token) {
      socket = io('http://localhost:3001', { auth: { token } });
      socket.on('transcode_progress', (data) => {
        setVideos(prev => prev.map(v =>
          v.id === data.video_id
            ? { ...v, transcode_progress: data.progress, transcode_status: 'processing' }
            : v
        ));
      });
      socket.on('transcode_complete', (data) => {
        setVideos(prev => prev.map(v =>
          v.id === data.video_id
            ? { ...v, transcode_progress: 100, transcode_status: 'completed', status: 'ready' }
            : v
        ));
      });
      socket.on('transcode_error', (data) => {
        setVideos(prev => prev.map(v =>
          v.id === data.video_id
            ? { ...v, transcode_status: 'failed' }
            : v
        ));
      });
    }

    loadVideos();
    return () => socket?.disconnect();
  }, [token]);

  const loadVideos = async () => {
    setLoading(true);
    try {
      const res = await api.get('/videos/my');
      setVideos(res.data.videos || []);
    } catch (err) {
      setError(err.response?.data?.error || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const statusLabel = (status) => {
    const map = {
      uploading: '上传中',
      transcoding: '转码中',
      queued: '排队中',
      processing: '转码中',
      ready: '已就绪',
      completed: '已就绪',
      failed: '失败'
    };
    return map[status] || status;
  };

  if (loading) {
    return <div className="page-loading"><span className="loading-spinner loading-spinner-dark"></span>加载中...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <h1>🎥 我的视频</h1>
        <Link to="/upload" className="btn btn-primary">📤 上传新视频</Link>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {videos.length === 0 ? (
        <div className="empty-state card">
          <h3>还没有上传视频</h3>
          <p>去上传您的第一个视频吧！</p>
          <div style={{ marginTop: 16 }}>
            <Link to="/upload" className="btn btn-primary btn-large">开始上传</Link>
          </div>
        </div>
      ) : (
        <div className="card">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>封面</th>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>标题</th>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>付费</th>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>状态</th>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>进度</th>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>创建时间</th>
                <th style={{ textAlign: 'left', padding: '12px 8px', color: '#4a5568', fontWeight: 600 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {videos.map(v => {
                const displayStatus = v.transcode_status || v.status;
                return (
                  <tr key={v.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '12px 8px' }}>
                      <div style={{ width: 100, aspectRatio: '16/9', background: '#e2e8f0', borderRadius: 6, overflow: 'hidden' }}>
                        {v.thumbnail ? (
                          <img src={`/api/thumbnail/${v.id}`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#a0aec0' }}>🎞️</div>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <div style={{ fontWeight: 500, color: '#2d3748', maxWidth: 260, lineHeight: 1.4 }}>{v.title}</div>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      {v.is_paid ? (
                        <span style={{ background: '#fefcbf', color: '#744210', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem', fontWeight: 600 }}>¥{v.price.toFixed(2)}</span>
                      ) : (
                        <span style={{ color: '#718096', fontSize: '0.85rem' }}>免费</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <span className={`status-badge status-${displayStatus}`}>{statusLabel(displayStatus)}</span>
                    </td>
                    <td style={{ padding: '12px 8px', minWidth: 160 }}>
                      {['uploading', 'transcoding', 'queued', 'processing'].includes(displayStatus) ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="progress-bar" style={{ width: 100, height: 8 }}>
                            <div className="progress-fill" style={{ width: `${v.transcode_progress || 0}%`, height: '100%' }}></div>
                          </div>
                          <span style={{ fontSize: '0.8rem', color: '#718096' }}>{v.transcode_progress || 0}%</span>
                        </div>
                      ) : (
                        <span style={{ color: '#a0aec0', fontSize: '0.85rem' }}>—</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 8px', color: '#718096', fontSize: '0.9rem' }}>{formatDate(v.created_at)}</td>
                    <td style={{ padding: '12px 8px' }}>
                      {v.status === 'ready' || displayStatus === 'completed' ? (
                        <Link to={`/video/${v.id}`} className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.85rem' }}>
                          查看
                        </Link>
                      ) : (
                        <span style={{ color: '#a0aec0', fontSize: '0.85rem' }}>处理中</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
