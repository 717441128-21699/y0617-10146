import { BrowserRouter as Router, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import UploadPage from './pages/UploadPage';
import VideoDetailPage from './pages/VideoDetailPage';
import MyVideosPage from './pages/MyVideosPage';
import './styles/index.css';

function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">🎬 VOD 视频点播</Link>
      <div className="navbar-links">
        <Link to="/" className={location.pathname === '/' ? 'active' : ''}>首页</Link>
        {user && (
          <>
            <Link to="/upload" className={location.pathname === '/upload' ? 'active' : ''}>上传</Link>
            <Link to="/my-videos" className={location.pathname === '/my-videos' ? 'active' : ''}>我的视频</Link>
          </>
        )}
      </div>
      <div className="navbar-user">
        {user ? (
          <div className="user-info">
            <div className="user-avatar">{user.username.charAt(0).toUpperCase()}</div>
            <span>{user.username}</span>
            <button className="btn btn-outline" onClick={logout}>退出</button>
          </div>
        ) : (
          <>
            <Link to="/login" className="btn btn-outline">登录</Link>
            <Link to="/register" className="btn btn-primary">注册</Link>
          </>
        )}
      </div>
    </nav>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading"><span className="loading-spinner loading-spinner-dark"></span>加载中...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AppRoutes() {
  return (
    <>
      <Navbar />
      <main className="main-content">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/upload" element={<ProtectedRoute><UploadPage /></ProtectedRoute>} />
          <Route path="/my-videos" element={<ProtectedRoute><MyVideosPage /></ProtectedRoute>} />
          <Route path="/video/:id" element={<VideoDetailPage />} />
        </Routes>
      </main>
    </>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <div className="app-container">
          <AppRoutes />
        </div>
      </AuthProvider>
    </Router>
  );
}
