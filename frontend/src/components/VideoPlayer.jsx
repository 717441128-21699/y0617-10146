import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import Hls from 'hls.js';

const RESOLUTION_OPTIONS = [
  { name: 'auto', label: '自动' },
  { name: '1080p', label: '1080P' },
  { name: '720p', label: '720P' },
  { name: '480p', label: '480P' },
  { name: '360p', label: '360P' }
];

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const VideoPlayer = forwardRef(function VideoPlayer({ videoId, playToken, onTimeUpdate, onDurationChange, onLoaded, paused, onPausedChange }, ref) {
  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const progressContainerRef = useRef(null);
  const controlsTimeoutRef = useRef(null);
  const lastSavedRef = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [resolution, setResolution] = useState('auto');
  const [showControls, setShowControls] = useState(true);
  const [draggingProgress, setDraggingProgress] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [resolutions, setResolutions] = useState([]);

  useImperativeHandle(ref, () => ({
    getVideo: () => videoRef.current,
    play: () => videoRef.current?.play(),
    pause: () => videoRef.current?.pause(),
    seek: (t) => { if (videoRef.current) videoRef.current.currentTime = t; },
    getCurrentTime: () => currentTime,
    getDuration: () => duration
  }));

  useEffect(() => {
    if (!videoId || !playToken) return;

    const video = videoRef.current;
    if (!video) return;

    const src = `/api/hls/${videoId}/master.m3u8?token=${encodeURIComponent(playToken)}`;

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    } else if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        onLoaded?.();
        const levels = hls.levels.map(l => {
          const h = l.height;
          let name = `${h}p`;
          if (h >= 1080) name = '1080p';
          else if (h >= 720) name = '720p';
          else if (h >= 480) name = '480p';
          else name = '360p';
          return { name, height: h };
        });
        const unique = Array.from(new Map(levels.map(l => [l.name, l])).values());
        setResolutions(unique);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        const level = hls.levels[data.level];
        if (level) {
          const h = level.height;
          let name = `${h}p`;
          if (h >= 1080) name = '1080p';
          else if (h >= 720) name = '720p';
          else if (h >= 480) name = '480p';
          else name = '360p';
          if (resolution === 'auto') {
          }
        }
      });
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [videoId, playToken]);

  useEffect(() => {
    if (hlsRef.current && resolution !== 'auto') {
      const resMap = { '1080p': 1080, '720p': 720, '480p': 480, '360p': 360 };
      const target = resMap[resolution];
      const idx = hlsRef.current.levels.findIndex(l => l.height === target);
      if (idx >= 0) {
        hlsRef.current.currentLevel = idx;
      }
    } else if (hlsRef.current && resolution === 'auto') {
      hlsRef.current.currentLevel = -1;
    }
  }, [resolution]);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    if (paused !== undefined && videoRef.current) {
      if (paused) videoRef.current.pause();
      else videoRef.current.play().catch(() => {});
    }
  }, [paused]);

  const handlePlay = () => {
    setPlaying(true);
    onPausedChange?.(false);
    showControlsTemporarily();
  };
  const handlePause = () => {
    setPlaying(false);
    onPausedChange?.(true);
    showControlsTemporarily();
  };
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const t = v.currentTime;
    setCurrentTime(t);

    if (v.buffered.length > 0) {
      setBuffered(v.buffered.end(v.buffered.length - 1));
    }

    if (t - lastSavedRef.current > 5 || t < lastSavedRef.current) {
      lastSavedRef.current = t;
      onTimeUpdate?.(t);
    }
  };

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    setDuration(v.duration);
    onDurationChange?.(v.duration);
  };

  const showControlsTemporarily = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (videoRef.current && !videoRef.current.paused) {
      controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  };

  const handleProgressClick = (e) => {
    if (!progressContainerRef.current || !duration) return;
    const rect = progressContainerRef.current.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const t = Math.max(0, Math.min(ratio, 1)) * duration;
    if (videoRef.current) {
      videoRef.current.currentTime = t;
      setCurrentTime(t);
    }
  };

  const handleProgressMouseDown = (e) => {
    setDraggingProgress(true);
    handleProgressClick(e);
    const onMove = (ev) => handleProgressClick(ev);
    const onUp = () => {
      setDraggingProgress(false);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const toggleFullscreen = () => {
    const el = document.querySelector('.player-wrapper');
    if (!document.fullscreenElement) {
      el?.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const formatTime = (t) => {
    if (!t || isNaN(t)) return '00:00';
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };

  const toggleMute = () => setMuted(m => !m);

  const availableResolutions = ['auto', ...resolutions.map(r => r.name)];

  return (
    <div
      className="player-wrapper"
      onMouseMove={showControlsTemporarily}
      onMouseLeave={() => { if (videoRef.current && !videoRef.current.paused) setShowControls(false); }}
      style={{ aspectRatio: '16 / 9' }}
    >
      <video
        ref={videoRef}
        style={{ width: '100%', height: '100%', display: 'block', background: '#000' }}
        onClick={togglePlay}
        onPlay={handlePlay}
        onPause={handlePause}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handlePause}
        crossOrigin="anonymous"
        playsInline
      />

      {!playing && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.4)',
            cursor: 'pointer',
            zIndex: 5
          }}
          onClick={togglePlay}
        >
          <div style={{
            width: 80, height: 80, borderRadius: '50%',
            background: 'rgba(255,255,255,0.9)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '2rem', color: '#667eea', boxShadow: '0 4px 20px rgba(0,0,0,0.3)'
          }}>▶</div>
        </div>
      )}

      <div
        style={{
          transition: 'opacity 0.3s',
          opacity: showControls ? 1 : 0,
          pointerEvents: showControls ? 'auto' : 'none'
        }}
      >
        <div className="player-controls-bar">
          <button className="player-control-btn" onClick={togglePlay} title={playing ? '暂停' : '播放'}>
            {playing ? '⏸' : '▶'}
          </button>

          <button className="player-control-btn" onClick={toggleMute} title={muted ? '取消静音' : '静音'}>
            {muted || volume === 0 ? '🔇' : volume < 0.5 ? '🔈' : '🔊'}
          </button>

          <div style={{ width: 80, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={e => { setVolume(parseFloat(e.target.value)); if (parseFloat(e.target.value) > 0) setMuted(false); }}
              style={{ width: '100%', accentColor: '#667eea' }}
            />
          </div>

          <div
            ref={progressContainerRef}
            className="player-progress-container"
            onMouseDown={handleProgressMouseDown}
          >
            <div className="player-progress-track">
              <div
                className="player-progress-buffered"
                style={{ width: duration ? `${(buffered / duration) * 100}%` : 0 }}
              />
              <div
                className="player-progress-played"
                style={{ width: duration ? `${(currentTime / duration) * 100}%` : 0 }}
              />
              <div
                className="player-progress-thumb"
                style={{ left: duration ? `${(currentTime / duration) * 100}%` : 0 }}
              />
            </div>
          </div>

          <div className="player-time">{formatTime(currentTime)} / {formatTime(duration)}</div>

          <select
            className="player-select"
            value={speed}
            onChange={e => setSpeed(parseFloat(e.target.value))}
            title="播放速度"
          >
            {SPEED_OPTIONS.map(s => (
              <option key={s} value={s}>{s === 1 ? '正常' : s + 'x'}</option>
            ))}
          </select>

          <select
            className="player-select"
            value={availableResolutions.includes(resolution) ? resolution : 'auto'}
            onChange={e => setResolution(e.target.value)}
            title="清晰度"
          >
            {RESOLUTION_OPTIONS
              .filter(r => r.name === 'auto' || availableResolutions.includes(r.name))
              .map(r => (
                <option key={r.name} value={r.name}>{r.label}</option>
              ))}
          </select>

          <button className="player-control-btn" onClick={toggleFullscreen} title={isFullscreen ? '退出全屏' : '全屏'}>
            {isFullscreen ? '⛶' : '⛶'}
          </button>
        </div>
      </div>
    </div>
  );
});

export default VideoPlayer;
