import React, { useEffect, useState } from 'react';
import type { Currency, SplitEvent } from '../../types';

interface EventSettingsPanelProps {
  event: SplitEvent;
  onSave: (updatedEvent: SplitEvent) => void;
  onCancel: () => void;
  notify: (msg: string, durationMs?: number) => void;
}

const getDashboardDefaultRate = (c: Currency, target: Currency): number => {
  if (c === target) return 1.0;
  if (c === 'USD' && target === 'TWD') return 32.5;
  if (c === 'TWD' && target === 'USD') return 0.031;
  if (c === 'JPY' && target === 'TWD') return 0.22;
  if (c === 'TWD' && target === 'JPY') return 4.54;
  if (c === 'USD' && target === 'JPY') return 158.5;
  if (c === 'JPY' && target === 'USD') return 0.0063;
  return 1.0;
};

export const EventSettingsPanel: React.FC<EventSettingsPanelProps> = ({ event, onSave, onCancel, notify }) => {
  const [eventTitle, setEventTitle] = useState(event.title);
  const [eventDesc, setEventDesc] = useState(event.description || '');
  const [eventSupportedCurrencies, setEventSupportedCurrencies] = useState<Currency[]>(event.supportedCurrencies || ['TWD']);
  const [eventSettlementCurrency, setEventSettlementCurrency] = useState<Currency>(event.settlementCurrency || event.defaultCurrency || 'TWD');
  const [eventExchangeRates, setEventExchangeRates] = useState<{ [key in Currency]?: number }>(
    event.exchangeRates || { TWD: 1, USD: event.usdToTwdRate || 32.5, JPY: 1 }
  );

  // 當外部活動資料更新時，同步表單欄位
  useEffect(() => {
    setEventTitle(event.title);
    setEventDesc(event.description || '');
    setEventSupportedCurrencies(event.supportedCurrencies || ['TWD']);
    setEventSettlementCurrency(event.settlementCurrency || event.defaultCurrency || 'TWD');
    setEventExchangeRates(event.exchangeRates || { TWD: 1, USD: event.usdToTwdRate || 32.5, JPY: 1 });
  }, [event]);

  const handleDashboardSettlementCurrencyChange = (newTarget: Currency) => {
    setEventSettlementCurrency(newTarget);
    setEventExchangeRates((prev) => {
      const updated = { ...prev };
      (['TWD', 'USD', 'JPY'] as Currency[]).forEach((c) => {
        updated[c] = getDashboardDefaultRate(c, newTarget);
      });
      return updated;
    });
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (eventSupportedCurrencies.length === 0) {
      alert("請至少選取一個支援的交易幣別！");
      return;
    }

    const actualSupported = eventSupportedCurrencies.includes(eventSettlementCurrency)
      ? eventSupportedCurrencies
      : [...eventSupportedCurrencies, eventSettlementCurrency];

    onSave({
      ...event,
      title: eventTitle.trim(),
      description: eventDesc.trim() || undefined,
      defaultCurrency: eventSettlementCurrency === 'JPY' ? 'TWD' : eventSettlementCurrency as 'USD' | 'TWD',
      usdToTwdRate: eventExchangeRates['USD'] || 32.5,
      supportedCurrencies: actualSupported,
      settlementCurrency: eventSettlementCurrency,
      exchangeRates: eventExchangeRates,
    });
    notify('活動設定已更新！', 2000);
  };

  return (
    <div className="card-glass animate-slide-up" style={{ padding: '16px', marginBottom: '16px', border: '1px solid var(--color-primary)' }}>
      <h3 style={{ fontSize: '15px', marginBottom: '12px' }}>編輯活動設定</h3>
      <form onSubmit={handleSaveSettings}>
        <div className="form-group">
          <label className="form-label" style={{ fontSize: '12px' }}>活動名稱</label>
          <input
            type="text"
            className="input-field"
            value={eventTitle}
            onChange={(e) => setEventTitle(e.target.value)}
            style={{ padding: '8px 12px', fontSize: '14px' }}
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label" style={{ fontSize: '12px' }}>活動說明</label>
          <input
            type="text"
            className="input-field"
            value={eventDesc}
            onChange={(e) => setEventDesc(e.target.value)}
            style={{ padding: '8px 12px', fontSize: '14px' }}
          />
        </div>
        {/* 交易幣別與結算配置 */}
        <div className="form-group">
          <label className="form-label" style={{ fontSize: '12px' }}>支援交易幣別 (複選)</label>
          <div style={{ display: 'flex', gap: '20px', background: 'rgba(var(--overlay-rgb), 0.02)', padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', marginBottom: '16px' }}>
            {(['TWD', 'USD', 'JPY'] as Currency[]).map((c) => {
              const isChecked = eventSupportedCurrencies.includes(c);
              return (
                <label key={c} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setEventSupportedCurrencies([...eventSupportedCurrencies, c]);
                      } else {
                        if (eventSupportedCurrencies.length > 1 && c !== eventSettlementCurrency) {
                          setEventSupportedCurrencies(eventSupportedCurrencies.filter((curr) => curr !== c));
                        }
                      }
                    }}
                    style={{ width: '15px', height: '15px', cursor: 'pointer' }}
                  />
                  <span>{c}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '20px' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontSize: '12px' }}>結算本位幣別</label>
            <select
              className="input-field select-field"
              value={eventSettlementCurrency}
              onChange={(e) => handleDashboardSettlementCurrencyChange(e.target.value as Currency)}
              style={{ padding: '8px 12px', fontSize: '14px' }}
            >
              {eventSupportedCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c === 'TWD' ? '新台幣 (TWD)' : c === 'USD' ? '美金 (USD)' : '日圓 (JPY)'}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontSize: '12px' }}>匯率設定</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {eventSupportedCurrencies
                .filter((c) => c !== eventSettlementCurrency)
                .map((c) => (
                  <div key={c} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>1 {c} = </span>
                    <input
                      type="number"
                      className="input-field"
                      value={eventExchangeRates[c] || ''}
                      step="0.0001"
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setEventExchangeRates((prev) => ({ ...prev, [c]: val }));
                      }}
                      style={{ width: '80px', padding: '4px 8px', height: '30px', fontSize: '13px' }}
                      required
                    />
                    <span style={{ whiteSpace: 'nowrap' }}>{eventSettlementCurrency}</span>
                  </div>
                ))}
              {eventSupportedCurrencies.filter((c) => c !== eventSettlementCurrency).length === 0 && (
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', paddingTop: '6px' }}>
                  無須匯率轉換 (單一幣別活動)
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onCancel} style={{ padding: '6px 12px', fontSize: '13px' }}>
            取消
          </button>
          <button type="submit" className="btn btn-primary" style={{ padding: '6px 16px', fontSize: '13px' }}>
            儲存設定
          </button>
        </div>
      </form>
    </div>
  );
};
