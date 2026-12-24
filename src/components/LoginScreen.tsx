import React, { useState } from 'react';
import { Mail, User, ShieldCheck, Lock, HelpCircle } from 'lucide-react';
import { supabase } from '../supabase';
import { HelpModal } from './HelpModal';

interface LoginScreenProps {
  onBackToJoin?: () => void; // 由加入連結進入時，可返回免註冊加入
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onBackToJoin }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // 處理 Supabase 真實認證 (登入或註冊)
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError('請輸入有效的電子信箱格式！');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError('密碼長度必須至少為 6 個字元！');
      setLoading(false);
      return;
    }

    try {
      if (mode === 'signup') {
        if (!name.trim()) {
          setError('請填寫您的稱呼/姓名！');
          setLoading(false);
          return;
        }
        // 註冊，並加上 dynamic emailRedirectTo 指向當前網頁 Host URL (無論是 localhost 或是區域網路 IP)
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              name: name.trim(),
            },
            emailRedirectTo: window.location.origin,
          },
        });        if (signUpError) throw signUpError;

        if (data.user) {
          setError('註冊成功！正在為您自動登入並進入系統...');
        }
      } else {
        // 登入
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (signInError) throw signInError;

        if (data.session) {
          // 登入成功，這會被 App.tsx 中的 onAuthStateChange 捕捉
        }
      }
    } catch (err: any) {
      setError(err.message || '認證程序發生錯誤，請稍後再試。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="animate-fade-in" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 'calc(100vh - 100px)' }}>
      <div className="card-glass" style={{ padding: '32px 24px', textAlign: 'center' }}>
        <div style={{ display: 'inline-flex', padding: '16px', borderRadius: '50%', background: 'rgba(var(--primary-rgb), 0.15)', marginBottom: '20px', border: '1px solid rgba(var(--primary-rgb), 0.2)' }}>
          <ShieldCheck size={40} className="title-gradient" style={{ stroke: 'url(#indigo-emerald-grad)' }} />
        </div>

        <h1 style={{ fontSize: '28px', marginBottom: '8px' }}>
          <span className="title-gradient">ShareSettle</span>
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '24px' }}>
          極簡、流暢的多人分帳與債務優化系統
        </p>

        {onBackToJoin && (
          <button type="button" className="btn btn-secondary" onClick={onBackToJoin} style={{ width: '100%', marginBottom: '16px' }}>
            不想註冊？免註冊加入活動
          </button>
        )}

        {/* 登入 / 註冊切換分頁 */}
        <div style={{ display: 'flex', background: 'rgba(var(--overlay-rgb), 0.03)', borderRadius: '8px', padding: '4px', marginBottom: '24px', border: '1px solid rgba(var(--overlay-rgb), 0.05)' }}>
          <button
            onClick={() => { setMode('login'); setError(''); }}
            style={{ flex: 1, padding: '8px', border: 'none', background: mode === 'login' ? 'var(--color-primary)' : 'transparent', color: mode === 'login' ? 'white' : 'var(--text-secondary)', borderRadius: '6px', fontSize: '14px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s' }}
          >
            登入
          </button>
          <button
            onClick={() => { setMode('signup'); setError(''); }}
            style={{ flex: 1, padding: '8px', border: 'none', background: mode === 'signup' ? 'var(--color-primary)' : 'transparent', color: mode === 'signup' ? 'white' : 'var(--text-secondary)', borderRadius: '6px', fontSize: '14px', fontWeight: '600', cursor: 'pointer', transition: 'all 0.2s' }}
          >
            註冊帳號
          </button>
        </div>

        {error && (
          <div className="alert-banner alert-banner-warning" style={{ textAlign: 'left', marginBottom: '16px' }}>
            <span>{error}</span>
          </div>
        )}

        {/* 真實 Supabase 登入 / 註冊表單 */}
        <form onSubmit={handleAuthSubmit} style={{ textAlign: 'left' }}>
          {mode === 'signup' && (
            <div className="form-group">
              <label className="form-label">
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <User size={16} /> 您的稱呼/姓名
                </span>
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="例如：王小明"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label">
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Mail size={16} /> 電子信箱
              </span>
            </label>
            <input
              type="email"
              className="input-field"
              placeholder="example@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group" style={{ marginBottom: '24px' }}>
            <label className="form-label">
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Lock size={16} /> 密碼 (至少 6 個字元)
              </span>
            </label>
            <input
              type="password"
              className="input-field"
              placeholder="請輸入密碼"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: '100%', padding: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            {loading ? '處理中...' : mode === 'login' ? '登入系統' : '註冊帳號'}
          </button>
        </form>
      </div>

      <div style={{ marginTop: '20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
        <button
          onClick={() => setShowHelp(true)}
          style={{ background: 'none', border: 'none', color: 'var(--color-primary-light)', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '500', outline: 'none' }}
        >
          <HelpCircle size={15} /> ❓ 新手使用說明與功能引導
        </button>
        <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>🔒 系統已啟用 Supabase 雲端安全身分驗證，保障您的資安隱私</span>
      </div>

      <HelpModal isOpen={showHelp} onClose={() => setShowHelp(false)} />
    </div>
  );
};
