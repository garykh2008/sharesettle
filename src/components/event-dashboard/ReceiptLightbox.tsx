import React from 'react';

interface ReceiptLightboxProps {
  url: string;
  onClose: () => void;
}

export const ReceiptLightbox: React.FC<ReceiptLightboxProps> = ({ url, onClose }) => (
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
    <div style={{ position: 'relative', maxWidth: '100%', maxHeight: '100%' }}>
      <img
        src={url}
        alt="收據憑證大圖"
        style={{
          maxWidth: '100%',
          maxHeight: '90vh',
          borderRadius: '8px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          border: '1px solid rgba(255,255,255,0.1)',
          objectFit: 'contain'
        }}
      />
      <button
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        style={{
          position: 'absolute',
          top: '-40px',
          right: '0',
          background: 'rgba(255,255,255,0.1)',
          border: '1px solid rgba(255,255,255,0.2)',
          color: 'white',
          padding: '6px 12px',
          borderRadius: '6px',
          fontSize: '13px',
          cursor: 'pointer',
          transition: 'all 0.2s'
        }}
      >
        關閉
      </button>
    </div>
  </div>
);
