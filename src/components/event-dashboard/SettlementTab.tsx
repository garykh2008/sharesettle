import React from 'react';
import { Users, CheckCircle2, Download, Share2 } from 'lucide-react';
import type { Currency, SplitEvent, UserSession } from '../../types';
import { SettlementShare } from './SettlementShare';
import { calculateSettlements, convertCurrency, round, getCurrencySymbol } from '../../utils';

interface SettlementTabProps {
  event: SplitEvent;
  currentUser: UserSession;
  onUpdateEvent: (updatedEvent: SplitEvent) => void;
  notify: (msg: string, durationMs?: number) => void;
  onPreviewReceipt: (url: string) => void;
  onShare: () => void;
}

export const SettlementTab: React.FC<SettlementTabProps> = ({
  event,
  currentUser,
  onUpdateEvent,
  notify,
  onPreviewReceipt,
  onShare,
}) => {
  const baseCurrency = event.settlementCurrency || event.defaultCurrency || 'TWD';
  const rates = event.exchangeRates || {
    USD: baseCurrency === 'TWD' ? (event.usdToTwdRate || 32.5) : 1,
    TWD: baseCurrency === 'USD' ? (1 / (event.usdToTwdRate || 32.5)) : 1,
    JPY: 1,
  };

  // 計算結算
  const settlements = calculateSettlements(event);

  // 取得成員名稱
  const getMemberName = (id: string) => {
    const m = event.members.find((mem) => mem.id === id);
    return m ? m.name : '未知成員';
  };

  // 判定當前模擬使用者在 event 中所對應的 Member 物件
  const activeEventMember = event.members.find(
    (m) => m.email.toLowerCase() === currentUser.email.toLowerCase()
  );

  // 計算每個人在結算本位幣下的收支平衡
  const getMemberBalances = () => {
    const balances: { [id: string]: number } = {};
    event.members.forEach((m) => {
      balances[m.id] = 0;
    });

    event.expenses.forEach((exp) => {
      const expInDefault = convertCurrency(exp.amount, exp.currency as Currency, baseCurrency, rates);
      balances[exp.paidById] += expInDefault;

      exp.splits.forEach((s) => {
        const splitInDefault = convertCurrency(s.amount, exp.currency as Currency, baseCurrency, rates);
        balances[s.memberId] -= splitInDefault;
      });
    });

    return Object.keys(balances).map((id) => ({
      id,
      name: getMemberName(id),
      net: round(balances[id]),
    }));
  };

  const memberBalances = getMemberBalances();

  // 匯出帳目明細至 CSV (相容 Excel UTF-8 BOM 格式，避免中文與日元亂碼)
  const handleExportCSV = () => {
    if (event.expenses.length === 0) {
      alert("目前尚無記帳項目，無法匯出！");
      return;
    }

    // 建立 CSV 表頭
    const headers = ["日期", "消費項目", "付款人", "金額", "幣別", `折合結算本位幣 (${baseCurrency})`, "分攤成員與金額"];

    const rows = event.expenses.map((exp) => {
      const paidByName = getMemberName(exp.paidById);
      const convertedVal = (exp.amount * (rates[exp.currency as Currency] || 1)).toFixed(2);

      const splitDetails = exp.splits.map((s) => {
        const name = getMemberName(s.memberId);
        return `${name}: ${getCurrencySymbol(exp.currency as Currency)}${s.amount.toFixed(2)}`;
      }).join(" | ");

      return [
        new Date(exp.date).toLocaleDateString(),
        exp.title,
        paidByName,
        exp.amount.toFixed(2),
        exp.currency,
        convertedVal,
        splitDetails
      ];
    });

    // 結合表頭與資料行 (用逗號隔開，並將內容用引號包裹防 csv 跑版)
    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
      .join("\n");

    // 加入 UTF-8 BOM 避免 Excel 亂碼
    const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `ShareSettle_${event.title.replace(/[\/\\?%*:|"<>]/g, '_')}_帳目明細.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    notify('CSV 報表已成功下載！', 2000);
  };

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

      {/* 1. 成員收支總覽 (本位幣) */}
      <div className="card-glass" style={{ padding: '16px' }}>
        <h3 style={{ fontSize: '16px', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Users size={16} className="title-gradient" /> 成員收支狀態 ({event.settlementCurrency || event.defaultCurrency || 'TWD'})
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {memberBalances.map((mb) => {
            const isPositive = mb.net > 0;
            const isZero = Math.abs(mb.net) <= 0.005;
            const baseCurrency = event.settlementCurrency || event.defaultCurrency || 'TWD';

            return (
              <div key={mb.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid rgba(var(--overlay-rgb), 0.03)' }}>
                <span style={{ fontWeight: mb.id === activeEventMember?.id ? 'bold' : 'normal' }}>
                  {mb.name} {mb.id === activeEventMember?.id && <span style={{ fontSize: '10px', color: 'var(--color-primary-light)' }}>(您)</span>}
                </span>

                <span style={{
                  fontWeight: 'bold',
                  color: isZero ? 'var(--text-muted)' : (isPositive ? 'var(--color-secondary-light)' : 'var(--color-danger)')
                }}>
                  {isZero ? '已結清' : (isPositive ? `應收 +${getCurrencySymbol(baseCurrency)}${mb.net.toFixed(2)}` : `應付 ${getCurrencySymbol(baseCurrency)}${Math.abs(mb.net).toFixed(2)}`)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 結算追蹤與控制 */}
      {event.settlements && event.settlements.length > 0 ? (
        <div className="card-glass animate-slide-up" style={{ padding: '16px', border: event.status === 'settled' ? '1px solid var(--color-secondary)' : '1px solid var(--color-primary)' }}>
          {event.status === 'settled' ? (
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div style={{ fontSize: '32px', marginBottom: '8px' }}>🎉</div>
              <h3 style={{ fontSize: '18px', fontWeight: 'bold', color: 'var(--color-secondary-light)', marginBottom: '8px' }}>本活動已完全結清！</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                所有成員皆已完成收付款。若要恢復活動以進行修改，可隨時重啟。
              </p>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  onUpdateEvent({
                    ...event,
                    status: 'active',
                    settlements: []
                  });
                  notify('活動已重啟解鎖。', 2000);
                }}
                style={{ width: '100%', padding: '10px' }}
              >
                重啟活動 (解鎖)
              </button>
            </div>
          ) : (
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: 'var(--color-warning)', marginBottom: '6px' }}>
                ⏳ 結算進行中
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '14px' }}>
                帳目與成員清單已鎖定。待所有條目支付完成後，活動將自動封存為「已結清」。
              </p>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  onUpdateEvent({
                    ...event,
                    status: 'active',
                    settlements: []
                  });
                  notify('已取消結算，帳目已解鎖。', 2000);
                }}
                style={{ width: '100%', padding: '10px', fontSize: '13px' }}
              >
                取消結算 (解鎖)
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* 2. 建議收付款方案 / 結算進度追蹤 */}
      <div className="card-glass" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
          <h3 style={{ fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            <CheckCircle2 size={16} className="title-gradient" />
            {event.settlements && event.settlements.length > 0 ? '結算支付進度追蹤' : '建議收付款方案'}
          </h3>
          {event.expenses.length > 0 && (
            <button
              className="btn btn-secondary"
              onClick={handleExportCSV}
              style={{ padding: '4px 10px', fontSize: '11px', height: '24px', display: 'flex', alignItems: 'center', gap: '4px', margin: 0 }}
            >
              <Download size={11} /> 匯出 CSV 報表
            </button>
          )}
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '16px', marginTop: '4px' }}>
          {event.settlements && event.settlements.length > 0
            ? '付款人或收款人都可以確認；付款人為臨時成員時，任何成員皆可代為確認。'
            : '系統已自動計算並最佳化簡化轉帳路徑，以減少不必要的轉帳次數。'}
        </p>

        <SettlementShare event={event} notify={notify} />

        {/* 顯示結算進度 */}
        {event.settlements && event.settlements.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {event.settlements.map((tx, idx) => {
              const fromName = getMemberName(tx.fromId);
              const toName = getMemberName(tx.toId);
              const baseCurrency = event.settlementCurrency || event.defaultCurrency || 'TWD';
              const rates = event.exchangeRates || {
                USD: baseCurrency === 'TWD' ? (event.usdToTwdRate || 32.5) : 1,
                TWD: baseCurrency === 'USD' ? (1 / (event.usdToTwdRate || 32.5)) : 1,
                JPY: 1,
              };
              const currencySym = getCurrencySymbol(baseCurrency);

              const altCurrency = (event.supportedCurrencies || []).find(c => c !== baseCurrency) || (baseCurrency === 'TWD' ? 'USD' : 'TWD');
              const altAmount = convertCurrency(tx.amount, baseCurrency, altCurrency, rates);
              const altCurrencySym = getCurrencySymbol(altCurrency);

              const isPayer = tx.fromId === activeEventMember?.id;
              const isReceiver = tx.toId === activeEventMember?.id;
              // 臨時成員沒有帳號可登入，需由其他成員代為確認，否則活動無法結清
              const payer = event.members.find((m) => m.id === tx.fromId);
              const canConfirm = isPayer || isReceiver || !payer?.email;

              const receiver = event.members.find(m => m.id === tx.toId);
              const receiverMethods = receiver?.paymentMethods || [];

              return (
                <div
                  key={idx}
                  className="balance-item-box"
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderLeft: tx.paid ? '4px solid var(--color-secondary)' : '4px solid var(--color-primary)',
                    opacity: tx.paid ? 0.7 : 1,
                  }}
                >
                  <div style={{ flex: 1, marginRight: '16px' }}>
                    <div style={{ fontSize: '14px', textDecoration: tx.paid ? 'line-through' : 'none', color: tx.paid ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
                      <strong>{fromName}</strong> 應支付給 <strong>{toName}</strong>
                    </div>
                    <div style={{ fontSize: '18px', fontWeight: 'bold', margin: '4px 0', textDecoration: tx.paid ? 'line-through' : 'none' }} className={tx.paid ? '' : 'title-gradient'}>
                      {currencySym}{tx.amount.toFixed(2)}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      或換算為：{altCurrencySym}{altAmount.toFixed(2)} {altCurrency} (以匯率 {event.usdToTwdRate} 計算)
                    </div>

                    {/* 收款方式展示 */}
                    {!tx.paid && (
                      receiverMethods && receiverMethods.length > 0 ? (
                        <div style={{ marginTop: '8px', padding: '6px 10px', background: 'rgba(var(--overlay-rgb), 0.02)', borderRadius: '6px', fontSize: '11px', border: '1px dashed rgba(var(--overlay-rgb), 0.08)' }}>
                          <div style={{ fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '4px' }}>{toName} 的收款方式：</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            {receiverMethods.map((pm, pmIdx) => (
                              <div key={pmIdx} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                {pm.type === 'cash' && <span>💵 現金支付</span>}
                                {pm.type === 'transfer' && <span>🏦 銀行轉帳：代碼 {pm.bankCode} / 帳號 {pm.bankAccount}</span>}
                                {pm.type === 'linepay' && <span>💬 Line ID: {pm.lineId}</span>}
                                {pm.type === 'qrcode' && pm.qrCodeUrl && (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <span>📱 QR Code:</span>
                                    <img
                                      src={pm.qrCodeUrl}
                                      alt="QR Code"
                                      style={{ width: '32px', height: '32px', borderRadius: '4px', objectFit: 'cover', cursor: 'zoom-in', border: '1px solid rgba(var(--overlay-rgb), 0.2)' }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onPreviewReceipt(pm.qrCodeUrl!);
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                          ℹ️ {toName} 尚未設定收款方式
                        </div>
                      )
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {tx.paid ? (
                      <span className="badge badge-emerald" style={{ padding: '4px 8px' }}>
                        已支付
                      </span>
                    ) : (
                      <>
                        {canConfirm ? (
                          <button
                            className="btn btn-emerald"
                            onClick={() => {
                              const updatedRecords = event.settlements!.map((r, rIdx) =>
                                rIdx === idx ? { ...r, paid: true } : r
                              );
                              const allPaid = updatedRecords.every(r => r.paid);
                              onUpdateEvent({
                                ...event,
                                settlements: updatedRecords,
                                status: allPaid ? 'settled' : 'active'
                              });
                              notify(allPaid ? '🎉 所有成員已結清，本活動已結案！' : '已確認支付！', 2500);
                            }}
                            style={{ padding: '6px 12px', fontSize: '13px' }}
                          >
                            {isPayer ? '確認支付' : isReceiver ? '確認已收款' : '代為確認'}
                          </button>
                        ) : (
                          <span className="badge badge-warning" style={{ padding: '4px 8px' }}>
                            等待支付
                          </span>
                        )}
                        {isReceiver && (
                          <span className="badge badge-emerald" style={{ padding: '4px 8px' }}>
                            您將收到
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          // 尚未開啟結算模式，動態顯示即時建議
          <div>
            {settlements.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--color-secondary-light)', fontWeight: '500', fontSize: '14px' }}>
                🎉 目前帳目已完全結清，無需再轉帳！
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
                  {settlements.map((tx, idx) => {
                    const fromName = getMemberName(tx.fromId);
                    const toName = getMemberName(tx.toId);
                    const baseCurrency = event.settlementCurrency || event.defaultCurrency || 'TWD';
                    const rates = event.exchangeRates || {
                      USD: baseCurrency === 'TWD' ? (event.usdToTwdRate || 32.5) : 1,
                      TWD: baseCurrency === 'USD' ? (1 / (event.usdToTwdRate || 32.5)) : 1,
                      JPY: 1,
                    };
                    const currencySym = getCurrencySymbol(baseCurrency);

                    const altCurrency = (event.supportedCurrencies || []).find(c => c !== baseCurrency) || (baseCurrency === 'TWD' ? 'USD' : 'TWD');
                    const altAmount = convertCurrency(tx.amount, baseCurrency, altCurrency, rates);
                    const altCurrencySym = getCurrencySymbol(altCurrency);

                    const receiver = event.members.find(m => m.id === tx.toId);
                    const receiverMethods = receiver?.paymentMethods || [];

                    return (
                      <div
                        key={idx}
                        className="balance-item-box"
                        style={{
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 16px',
                          borderLeft: '4px solid var(--color-primary)',
                        }}
                      >
                        <div style={{ flex: 1, marginRight: '16px' }}>
                          <div style={{ fontSize: '14px' }}>
                            <strong>{fromName}</strong> 應支付給 <strong>{toName}</strong>
                          </div>
                          <div style={{ fontSize: '18px', fontWeight: 'bold', margin: '4px 0' }} className="title-gradient">
                            {currencySym}{tx.amount.toFixed(2)}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            或換算為：{altCurrencySym}{altAmount.toFixed(2)} {altCurrency} (以匯率 {event.usdToTwdRate} 計算)
                          </div>

                          {/* 收款方式展示 */}
                          {receiverMethods && receiverMethods.length > 0 ? (
                            <div style={{ marginTop: '8px', padding: '6px 10px', background: 'rgba(var(--overlay-rgb), 0.02)', borderRadius: '6px', fontSize: '11px', border: '1px dashed rgba(var(--overlay-rgb), 0.08)' }}>
                              <div style={{ fontWeight: '600', color: 'var(--text-secondary)', marginBottom: '4px' }}>{toName} 的收款方式：</div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                {receiverMethods.map((pm, pmIdx) => (
                                  <div key={pmIdx} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    {pm.type === 'cash' && <span>💵 現金支付</span>}
                                    {pm.type === 'transfer' && <span>🏦 轉帳：代碼 {pm.bankCode} / 帳號 {pm.bankAccount}</span>}
                                    {pm.type === 'linepay' && <span>💬 Line ID: {pm.lineId}</span>}
                                    {pm.type === 'qrcode' && pm.qrCodeUrl && (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <span>📱 QR Code:</span>
                                        <img
                                          src={pm.qrCodeUrl}
                                          alt="QR Code"
                                          style={{ width: '32px', height: '32px', borderRadius: '4px', objectFit: 'cover', cursor: 'zoom-in', border: '1px solid rgba(var(--overlay-rgb), 0.2)' }}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onPreviewReceipt(pm.qrCodeUrl!);
                                          }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                              ℹ️ {toName} 尚未設定收款方式
                            </div>
                          )}
                        </div>

                        {tx.fromId === activeEventMember?.id && (
                          <span className="badge badge-rose" style={{ padding: '4px 8px' }}>
                            您需轉帳
                          </span>
                        )}
                        {tx.toId === activeEventMember?.id && (
                          <span className="badge badge-emerald" style={{ padding: '4px 8px' }}>
                            您將收到
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const records = settlements.map(s => ({
                      fromId: s.fromId,
                      toId: s.toId,
                      amount: s.amount,
                      paid: false
                    }));
                    onUpdateEvent({
                      ...event,
                      status: 'active',
                      settlements: records
                    });
                    notify('結算已開始，帳目與成員已被鎖定。', 2000);
                  }}
                  style={{ width: '100%', padding: '12px', fontWeight: '600' }}
                >
                  開始結算 (鎖定帳目)
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. 分享與邀請提示 */}
      <div className="card-glass" style={{ padding: '16px', textAlign: 'center' }}>
        <h4 style={{ fontSize: '14px', marginBottom: '8px' }}>邀請朋友共同分帳</h4>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '12px' }}>
          將邀請連結發送給好友，對方點選連結後即可直接加入此雲端分帳帳本，共同進行即時同步記帳！
        </p>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-primary" onClick={onShare} style={{ flex: 1, padding: '8px 12px', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
            <Share2 size={13} /> 複製邀請連結
          </button>
        </div>
      </div>

    </div>
  );
};
