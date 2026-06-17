import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';
import VideoPlayer from '../components/VideoPlayer';
import DanmuLayer from '../components/DanmuLayer';

function formatDate(d) {
  if (!d) return '';
  const date = new Date(d);
  return date.toLocaleString('zh-CN');
}

export default function VideoDetailPage() {
  const { id } = useParams();
  const { user, token, loading: authLoading } = useAuth();
  const playerRef = useRef(null);
  const danmuLayerRef = useRef(null);
  const socketRef = useRef(null);
  const lastProgressSaveRef = useRef(0);

  const [loading, setLoading] = useState(true);
  const [video, setVideo] = useState(null);
  const [error, setError] = useState(null);

  const [playToken, setPlayToken] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [savedProgress, setSavedProgress] = useState(0);
  const [hasResumed, setHasResumed] = useState(false);
  const [playerLoaded, setPlayerLoaded] = useState(false);
  const [needResumeConfirm, setNeedResumeConfirm] = useState(false);

  const [danmuList, setDanmuList] = useState([]);
  const [danmuOn, setDanmuOn] = useState(true);
  const [danmuSize, setDanmuSize] = useState('medium');
  const [danmuText, setDanmuText] = useState('');
  const [danmuColor, setDanmuColor] = useState('#FFFFFF');
  const [sendingDanmu, setSendingDanmu] = useState(false);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('alipay');
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [paymentInfo, setPaymentInfo] = useState(null);
  const [executingPayment, setExecutingPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  useEffect(() => {
    if (token && id) {
      socketRef.current = io('http://localhost:3001', { auth: { token } });
      socketRef.current.emit('join_video', id);

      socketRef.current.on('new_danmu', (d) => {
        setDanmuList(prev => [...prev, d]);
        if (danmuLayerRef.current && Math.abs(d.time - currentTime) < 0.5) {
          danmuLayerRef.current.addDanmu(d);
        }
      });

      return () => {
        socketRef.current?.emit('leave_video', id);
        socketRef.current?.disconnect();
      };
    }
  }, [token, id, currentTime]);

  useEffect(() => {
    loadVideo();
    return () => {};
  }, [id]);

  const loadVideo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/videos/${id}`);
      setVideo(res.data.video);

      if (res.data.video.play_token) {
        setPlayToken(res.data.video.play_token);
      }

      if (user && res.data.video.status === 'ready') {
        loadProgress();
        loadDanmu();
      }
    } catch (err) {
      setError(err.response?.data?.error || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  const loadProgress = async () => {
    try {
      const res = await api.get(`/videos/${id}/progress`);
      const p = res.data.progress || 0;
      setSavedProgress(p);
      if (p > 10) {
        setNeedResumeConfirm(true);
      }
    } catch {}
  };

  const loadDanmu = async () => {
    try {
      const res = await api.get(`/videos/${id}/danmu`);
      setDanmuList(res.data.danmu || []);
    } catch {}
  };

  const handleResumePlay = () => {
    setNeedResumeConfirm(false);
    setHasResumed(true);
    requestAnimationFrame(() => {
      const v = playerRef.current?.getVideo();
      if (v && savedProgress > 0) {
        v.currentTime = savedProgress;
        lastProgressSaveRef.current = savedProgress;
      }
      playerRef.current?.play();
    });
  };

  const handlePlayNormally = () => {
    setNeedResumeConfirm(false);
    setHasResumed(true);
    lastProgressSaveRef.current = 0;
    playerRef.current?.play();
  };

  const handleTimeUpdate = async (t) => {
    setCurrentTime(t);
    if (t > 0 && (t - lastProgressSaveRef.current > 5 || t < lastProgressSaveRef.current)) {
      lastProgressSaveRef.current = t;
      try {
        await api.post(`/videos/${id}/progress`, { progress: t });
      } catch {}
    }
  };

  const handleDurationChange = (d) => setDuration(d);
  const handlePlayerLoaded = () => setPlayerLoaded(true);
  const handlePausedChange = (p) => setPlaying(!p);

  const sendDanmu = async () => {
    const text = danmuText.trim();
    if (!text) return;
    if (!user) {
      alert('请先登录后发送弹幕');
      return;
    }

    setSendingDanmu(true);
    try {
      const t = playerRef.current?.getCurrentTime() || 0;
      const res = await api.post(`/videos/${id}/danmu`, {
        time: t,
        text,
        color: danmuColor,
        font_size: danmuSize
      });

      const newDanmu = {
        id: res.data.id,
        user_id: user.id,
        username: user.username,
        video_id: id,
        time: t,
        text,
        color: danmuColor,
        font_size: danmuSize,
        created_at: new Date().toISOString()
      };
      setDanmuList(prev => [...prev, newDanmu]);
      if (danmuLayerRef.current) {
        danmuLayerRef.current.addDanmu(newDanmu);
      }
      setDanmuText('');
    } catch (err) {
      alert(err.response?.data?.error || '发送失败');
    } finally {
      setSendingDanmu(false);
    }
  };

  const openPaymentModal = () => {
    if (!user) {
      alert('请先登录');
      return;
    }
    setShowPaymentModal(true);
    setPaymentInfo(null);
    setPaymentSuccess(false);
  };

  const createPayment = async () => {
    setCreatingPayment(true);
    try {
      const res = await api.post('/payments/create', { video_id: id });
      setPaymentInfo(res.data);
    } catch (err) {
      alert(err.response?.data?.error || '创建订单失败');
    } finally {
      setCreatingPayment(false);
    }
  };

  const executePayment = async () => {
    if (!paymentInfo) return;
    setExecutingPayment(true);
    try {
      await api.post(`/payments/mock-execute/${paymentInfo.payment_id}`);
      setPaymentSuccess(true);
      setTimeout(async () => {
        try {
          const tokenRes = await api.get(`/play/token/${id}`);
          setPlayToken(tokenRes.data.token);
          setVideo(prev => ({ ...prev, has_purchased: true }));
          setShowPaymentModal(false);
          setPaymentInfo(null);
          setPaymentSuccess(false);
        } catch {}
      }, 1500);
    } catch (err) {
      alert(err.response?.data?.error || '支付失败');
    } finally {
      setExecutingPayment(false);
    }
  };

  const refreshPlayToken = async () => {
    try {
      const res = await api.get(`/play/token/${id}`);
      setPlayToken(res.data.token);
      return true;
    } catch (err) {
      alert(err.response?.data?.error || '获取播放令牌失败');
      return false;
    }
  };

  if (authLoading || loading) {
    return <div className="page-loading"><span className="loading-spinner loading-spinner-dark"></span>加载中...</div>;
  }

  if (error) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 48 }}>
        <h2 style={{ color: '#c53030', marginBottom: 16 }}>❌ 出错了</h2>
        <p style={{ color: '#4a5568', marginBottom: 24 }}>{error}</p>
        <Link to="/" className="btn btn-primary">返回首页</Link>
      </div>
    );
  }

  if (!video) {
    return <div className="card" style={{ textAlign: 'center', padding: 48 }}>视频不存在</div>;
  }

  if (video.status !== 'ready') {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 64 }}>
        <div style={{ fontSize: '4rem', marginBottom: 16 }}>⏳</div>
        <h2 style={{ color: '#4a5568', marginBottom: 8 }}>视频处理中</h2>
        <p style={{ color: '#718096', marginBottom: 24 }}>视频正在转码处理中，请稍后再来观看</p>
        <Link to="/" className="btn btn-secondary">返回首页</Link>
      </div>
    );
  }

  const canWatch = video.has_purchased || !video.is_paid;

  return (
    <div className="video-detail-layout" style={{ gridTemplateColumns: canWatch ? '1fr 320px' : '1fr' }}>
      <div>
        <div style={{ position: 'relative' }}>
          {(canWatch && playToken) ? (
            <div style={{ position: 'relative' }}>
              <VideoPlayer
                ref={playerRef}
                videoId={id}
                playToken={playToken}
                onTimeUpdate={handleTimeUpdate}
                onDurationChange={handleDurationChange}
                onLoaded={handlePlayerLoaded}
                onPausedChange={handlePausedChange}
              />
              <DanmuLayer
                ref={danmuLayerRef}
                danmuList={danmuList}
                currentTime={currentTime}
                playing={playing}
                danmuOn={danmuOn}
                fontSize={danmuSize}
                playerRef={playerRef}
              />

              {needResumeConfirm && playerLoaded && (
                <div style={{
                  position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)',
                  background: 'rgba(0,0,0,0.85)', color: 'white', padding: '12px 20px',
                  borderRadius: 8, zIndex: 30, display: 'flex', alignItems: 'center', gap: 12
                }}>
                  <span>上次看到 {formatDuration(savedProgress)}，是否继续观看？</span>
                  <button className="btn btn-primary" style={{ padding: '6px 14px', fontSize: '0.85rem' }} onClick={handleResumePlay}>继续播放</button>
                  <button className="btn btn-secondary" style={{ padding: '6px 14px', fontSize: '0.85rem' }} onClick={handlePlayNormally}>从头开始</button>
                </div>
              )}
            </div>
          ) : (
            <div style={{ position: 'relative', aspectRatio: '16/9', background: '#000', borderRadius: 12, overflow: 'hidden' }}>
              {video.thumbnail ? (
                <img src={`/api/thumbnail/${id}`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.5 }} />
              ) : null}
              <div style={{
                position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 16, background: 'rgba(0,0,0,0.6)'
              }}>
                <div style={{ fontSize: '3rem' }}>🔒</div>
                <div style={{ color: 'white', fontSize: '1.2rem', fontWeight: 600 }}>
                  {user ? `此视频为付费内容，需要支付 ¥${video.price.toFixed(2)} 观看` : '请登录后观看视频'}
                </div>
                {user ? (
                  <button className="btn btn-success btn-large" onClick={openPaymentModal}>
                    💳 立即购买 ¥{video.price.toFixed(2)}
                  </button>
                ) : (
                  <Link to="/login" className="btn btn-primary btn-large">请登录</Link>
                )}
              </div>
            </div>
          )}
        </div>

        {(canWatch && playToken) && (
          <>
            <div className="danmu-settings-row" style={{ marginTop: 16 }}>
              <label className="toggle-switch">
                <input type="checkbox" checked={danmuOn} onChange={e => setDanmuOn(e.target.checked)} />
                <span className="toggle-slider"></span>
              </label>
              <span style={{ color: '#4a5568', fontWeight: 500 }}>弹幕</span>
              <div style={{ width: 1, height: 24, background: '#e2e8f0', margin: '0 8px' }}></div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                <span style={{ color: '#4a5568', fontWeight: 500 }}>字号</span>
                <select
                  className="form-control"
                  style={{ width: 100, padding: '6px 10px' }}
                  value={danmuSize}
                  onChange={e => setDanmuSize(e.target.value)}
                >
                  <option value="small">小</option>
                  <option value="medium">中</option>
                  <option value="large">大</option>
                </select>
              </label>
            </div>

            <div className="danmu-input-bar">
              <input
                type="text"
                placeholder="发个友善的弹幕见证当下..."
                value={danmuText}
                onChange={e => setDanmuText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') sendDanmu(); }}
                maxLength={100}
              />
              <input
                type="color"
                className="danmu-color-picker"
                value={danmuColor}
                onChange={e => setDanmuColor(e.target.value)}
                title="弹幕颜色"
              />
              <button
                className="btn btn-primary"
                onClick={sendDanmu}
                disabled={sendingDanmu || !danmuText.trim()}
              >
                {sendingDanmu ? <span className="loading-spinner"></span> : '发送'}
              </button>
            </div>
          </>
        )}

        <div className="card video-info-card">
          <h2>{video.title}</h2>
          <div className="video-uploader-info">
            <div style={{
              width: 44, height: 44, borderRadius: '50%',
              background: 'linear-gradient(135deg, #667eea, #764ba2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', fontWeight: 700, fontSize: '1.1rem'
            }}>
              {video.uploader_name?.charAt(0).toUpperCase()}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: '#2d3748' }}>{video.uploader_name}</div>
              <div style={{ fontSize: '0.85rem', color: '#718096' }}>上传于 {formatDate(video.created_at)}</div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              {video.is_paid && (
                <span style={{
                  background: '#fefcbf', color: '#744210',
                  padding: '6px 14px', borderRadius: 6, fontWeight: 600
                }}>
                  付费视频 ¥{video.price.toFixed(2)}
                </span>
              )}
              {video.is_paid && !video.has_purchased && user && (
                <button className="btn btn-success" onClick={openPaymentModal}>购买观看</button>
              )}
              {video.is_paid && video.has_purchased && (
                <span style={{
                  background: '#c6f6d5', color: '#22543d',
                  padding: '6px 14px', borderRadius: 6, fontWeight: 600
                }}>✓ 已购买</span>
              )}
            </div>
          </div>
          {video.description && (
            <div className="video-description">{video.description}</div>
          )}
          {!video.description && (
            <div className="video-description" style={{ color: '#a0aec0', fontStyle: 'italic' }}>上传者还没有添加描述...</div>
          )}

          {(canWatch && playToken) && (
            <div style={{ marginTop: 16, padding: '12px 16px', background: '#ebf8ff', borderRadius: 6, fontSize: '0.9rem', color: '#2c5282', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                🔐 播放鉴权Token已生效（有效期6小时）
              </div>
              <button
                className="btn btn-secondary"
                style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                onClick={refreshPlayToken}
              >
                刷新Token
              </button>
            </div>
          )}
        </div>
      </div>

      {canWatch && playToken && (
        <div>
          <div className="card">
            <h3 style={{ fontSize: '1.1rem', marginBottom: 16, color: '#2d3748' }}>💬 弹幕列表</h3>
            {danmuList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0', color: '#a0aec0' }}>
                暂无弹幕，快来发第一条吧！
              </div>
            ) : (
              <div style={{ maxHeight: 600, overflowY: 'auto' }}>
                {danmuList.slice(0, 200).map((d, i) => (
                  <div key={i} style={{
                    padding: '10px 0',
                    borderBottom: i < Math.min(danmuList.length, 200) - 1 ? '1px solid #f0f0f0' : 'none',
                    fontSize: '0.85rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ color: '#718096', fontWeight: 500 }}>{d.username}</span>
                      <span style={{ color: '#a0aec0' }}>{formatDuration(d.time)}</span>
                    </div>
                    <div style={{
                      color: d.color || '#333',
                      fontWeight: 500,
                      padding: '4px 0'
                    }}>
                      {d.text}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showPaymentModal && (
        <div className="payment-modal-overlay" onClick={e => { if (e.target === e.currentTarget) setShowPaymentModal(false); }}>
          <div className="payment-modal">
            <h3>💳 购买视频</h3>
            <p style={{ color: '#718096', marginTop: 8 }}>{video.title}</p>

            <div className="payment-price">¥{video.price.toFixed(2)}</div>

            {!paymentInfo ? (
              <>
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontWeight: 500, color: '#4a5568', marginBottom: 10 }}>选择支付方式</div>
                  <div className="payment-methods">
                    <div
                      className={`payment-method ${paymentMethod === 'alipay' ? 'selected' : ''}`}
                      onClick={() => setPaymentMethod('alipay')}
                    >
                      <div style={{ fontSize: '1.5rem' }}>🟦</div>
                      <div>支付宝</div>
                    </div>
                    <div
                      className={`payment-method ${paymentMethod === 'wechat' ? 'selected' : ''}`}
                      onClick={() => setPaymentMethod('wechat')}
                    >
                      <div style={{ fontSize: '1.5rem' }}>🟩</div>
                      <div>微信支付</div>
                    </div>
                  </div>
                </div>
                <button
                  className="btn btn-success btn-large btn-block"
                  onClick={createPayment}
                  disabled={creatingPayment}
                >
                  {creatingPayment ? <span className="loading-spinner"></span> : `确认支付 ¥${video.price.toFixed(2)}`}
                </button>
              </>
            ) : paymentSuccess ? (
              <div style={{ textAlign: 'center', padding: '24px 0' }}>
                <div style={{ fontSize: '3rem', marginBottom: 16 }}>✅</div>
                <h3 style={{ color: '#22543d' }}>支付成功！</h3>
                <p style={{ color: '#4a5568', marginTop: 8 }}>正在为您准备视频...</p>
              </div>
            ) : (
              <>
                <div style={{
                  background: '#f7fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: 16,
                  marginBottom: 20
                }}>
                  <div style={{ fontSize: '0.85rem', color: '#718096', marginBottom: 8 }}>订单号</div>
                  <div style={{ fontFamily: 'monospace', color: '#2d3748', wordBreak: 'break-all' }}>
                    {paymentInfo.transaction_id}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#718096', marginTop: 12, marginBottom: 8 }}>支付金额</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ed8936' }}>¥{paymentInfo.amount.toFixed(2)}</div>
                </div>

                <div style={{ textAlign: 'center', marginBottom: 16, fontSize: '0.85rem', color: '#718096' }}>
                  （以下为模拟支付演示，点击即完成）
                </div>

                <button
                  className="btn btn-success btn-large btn-block"
                  onClick={executePayment}
                  disabled={executingPayment}
                >
                  {executingPayment ? <span className="loading-spinner"></span> : `完成支付（模拟）`}
                </button>
              </>
            )}

            {!creatingPayment && !paymentInfo && !paymentSuccess && (
              <button
                className="btn btn-secondary btn-block"
                style={{ marginTop: 12 }}
                onClick={() => setShowPaymentModal(false)}
              >
                取消
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
