import React from 'react';

interface AvatarLightboxProps {
  url: string;
  onClose: () => void;
}

export const AvatarLightbox: React.FC<AvatarLightboxProps> = ({ url, onClose }) => (
  <div
    onClick={onClose}
    style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      background: 'rgba(0, 0, 0, 0.85)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      cursor: 'zoom-out',
      padding: '20px',
      boxSizing: 'border-box'
    }}
    className="animate-fade-in"
  >
    <div style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
      <img
        src={url}
        alt="使用者大頭貼大圖"
        style={{
          maxWidth: '100%',
          maxHeight: '80vh',
          borderRadius: '50%',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          border: '4px solid rgba(255,255,255,0.2)',
          objectFit: 'cover',
          width: '320px',
          height: '320px'
        }}
      />
      <button
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        style={{
          position: 'absolute',
          top: '-40px',
          right: '50%',
          transform: 'translateX(50%)',
          background: 'rgba(255,255,255,0.1)',
          border: '1px solid rgba(255,255,255,0.2)',
          color: 'white',
          padding: '6px 16px',
          borderRadius: '20px',
          fontSize: '12px',
          cursor: 'pointer',
          transition: 'all 0.2s',
          backdropFilter: 'blur(4px)'
        }}
      >
        關閉預覽
      </button>
    </div>
  </div>
);
