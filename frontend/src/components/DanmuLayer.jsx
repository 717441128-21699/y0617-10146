import { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';

const FONT_SIZES = {
  small: 18,
  medium: 24,
  large: 34
};

const TRACK_HEIGHT = {
  small: 24,
  medium: 32,
  large: 44
};

const DanmuLayer = forwardRef(function DanmuLayer({
  danmuList,
  currentTime,
  playing,
  danmuOn,
  fontSize = 'medium',
  videoWidth,
  videoHeight,
  playerRef
}, ref) {
  const containerRef = useRef(null);
  const [displayed, setDisplayed] = useState([]);
  const displayedIdsRef = useRef(new Set());
  const tracksRef = useRef([]);
  const lastTimeRef = useRef(0);
  const seekGapRef = useRef(0);

  const size = FONT_SIZES[fontSize] || FONT_SIZES.medium;
  const trackH = TRACK_HEIGHT[fontSize] || TRACK_HEIGHT.medium;

  useImperativeHandle(ref, () => ({
    addDanmu: (d) => {
      if (!danmuOn) return;
      queueDisplayDanmu(d);
    },
    clear: () => {
      setDisplayed([]);
      displayedIdsRef.current.clear();
      tracksRef.current = [];
    }
  }));

  const queueDisplayDanmu = (d) => {
    const id = `${d.id || Math.random()}_${Date.now()}`;
    if (displayedIdsRef.current.has(id)) return;
    displayedIdsRef.current.add(id);

    const track = allocateTrack();
    const container = containerRef.current;
    const cw = container?.clientWidth || 800;

    const textWidth = estimateWidth(d.text, fontSize);
    const duration = 8;
    const startLeft = cw;
    const endLeft = -textWidth;
    const totalDistance = startLeft - endLeft;
    const pixelsPerSecond = totalDistance / duration;
    const arriveTime = (textWidth) / pixelsPerSecond;
    tracksRef.current[track] = currentTimeRef.current + arriveTime;

    const item = {
      uid: id,
      id: d.id,
      text: d.text,
      color: d.color || '#FFFFFF',
      font_size: d.font_size || fontSize,
      track,
      created_at: performance.now(),
      time: d.time,
      duration
    };

    setDisplayed(prev => [...prev, item]);
    setTimeout(() => {
      setDisplayed(prev => prev.filter(x => x.uid !== id));
    }, duration * 1000 + 200);
  };

  const currentTimeRef = useRef(0);
  useEffect(() => {
    const prev = currentTimeRef.current;
    seekGapRef.current = Math.abs(currentTime - prev);
    currentTimeRef.current = currentTime;

    if (seekGapRef.current > 2) {
      setDisplayed([]);
      displayedIdsRef.current.clear();
      tracksRef.current = [];
    }
  }, [currentTime]);

  const allocateTrack = () => {
    const now = currentTimeRef.current;
    const numTracks = Math.max(3, Math.floor((containerRef.current?.clientHeight || 400) / trackH) - 1);
    for (let i = 0; i < numTracks; i++) {
      if (!tracksRef.current[i] || tracksRef.current[i] <= now) {
        return i;
      }
    }
    let minIdx = 0;
    let minVal = Infinity;
    for (let i = 0; i < numTracks; i++) {
      const v = tracksRef.current[i] || 0;
      if (v < minVal) { minVal = v; minIdx = i; }
    }
    return minIdx;
  };

  useEffect(() => {
    if (!danmuOn || !playing) return;
    const validDanmu = danmuList.filter(d => {
      const diff = d.time - currentTime;
      return diff >= -0.1 && diff <= 0.3;
    });
    validDanmu.forEach(d => queueDisplayDanmu(d));
  }, [currentTime, danmuOn, playing, danmuList]);

  useEffect(() => {
    if (!danmuOn) {
      setDisplayed([]);
      displayedIdsRef.current.clear();
    }
  }, [danmuOn]);

  return (
    <div
      ref={containerRef}
      className="danmu-container"
      style={{ display: danmuOn ? 'block' : 'none' }}
    >
      {displayed.map(item => (
        <div
          key={item.uid}
          className={`danmu-item danmu-${item.font_size || fontSize}`}
          style={{
            color: item.color,
            top: item.track * trackH + 'px',
            left: '100%',
            animationDuration: `${item.duration}s`,
            fontSize: (item.font_size ? FONT_SIZES[item.font_size] : size) + 'px',
            lineHeight: trackH + 'px'
          }}
        >
          {item.text}
        </div>
      ))}
    </div>
  );
});

function estimateWidth(text, fontType) {
  const baseSize = FONT_SIZES[fontType] || FONT_SIZES.medium;
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    width += c > 127 ? baseSize : baseSize * 0.55;
  }
  return width + 8;
}

export default DanmuLayer;
