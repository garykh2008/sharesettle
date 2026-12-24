import React, { useState } from 'react';
import { ClipboardList, Zap, DollarSign, Search, ChevronDown, ChevronUp, Edit2, Trash2 } from 'lucide-react';
import type { Currency, Expense, SplitEvent, UserSession } from '../../types';
import { round, getCurrencySymbol } from '../../utils';
import { ExpenseModal, type ExpenseFormMode } from '../ExpenseModal';

interface ExpensesTabProps {
  event: SplitEvent;
  currentUser: UserSession;
  onUpdateEvent: (updatedEvent: SplitEvent) => void;
  notify: (msg: string, durationMs?: number) => void;
  onPreviewAvatar: (url: string) => void;
  onPreviewReceipt: (url: string) => void;
}

export const ExpensesTab: React.FC<ExpensesTabProps> = ({
  event,
  currentUser,
  onUpdateEvent,
  notify,
  onPreviewAvatar,
  onPreviewReceipt,
}) => {
  const baseCurrency = event.settlementCurrency || event.defaultCurrency || 'TWD';
  const rates = event.exchangeRates || {
    USD: baseCurrency === 'TWD' ? (event.usdToTwdRate || 32.5) : 1,
    TWD: baseCurrency === 'USD' ? (1 / (event.usdToTwdRate || 32.5)) : 1,
    JPY: 1,
  };

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [newExpenseMode, setNewExpenseMode] = useState<ExpenseFormMode>('quick');
  const [expenseToEdit, setExpenseToEdit] = useState<Expense | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMemberId, setFilterMemberId] = useState('');
  const [expandedExpenses, setExpandedExpenses] = useState<{ [id: string]: boolean }>({});

  const openNewExpense = (mode: ExpenseFormMode) => {
    setExpenseToEdit(null);
    setNewExpenseMode(mode);
    setIsExpenseModalOpen(true);
  };

  // 取得成員名稱
  const getMemberName = (id: string) => {
    const m = event.members.find((mem) => mem.id === id);
    return m ? m.name : '未知成員';
  };

  // 判定當前模擬使用者在 event 中所對應的 Member 物件
  const activeEventMember = event.members.find(
    (m) => m.email.toLowerCase() === currentUser.email.toLowerCase()
  );

  // 取得篩選過後的記帳歷史項目
  const filteredExpenses = event.expenses.filter((exp) => {
    const matchesQuery =
      exp.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      getMemberName(exp.paidById).toLowerCase().includes(searchQuery.toLowerCase());

    const matchesMember = !filterMemberId ||
      exp.paidById === filterMemberId ||
      exp.splits.some((s) => s.memberId === filterMemberId);

    return matchesQuery && matchesMember;
  });

  const toggleExpandExpense = (id: string) => {
    setExpandedExpenses((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // 新增或更新交易
  const handleSaveExpense = (expenseData: Omit<Expense, 'id'> & { id?: string }) => {
    let updatedExpenses = [...event.expenses];

    if (expenseData.id) {
      // 編輯
      updatedExpenses = updatedExpenses.map((exp) =>
        exp.id === expenseData.id ? (expenseData as Expense) : exp
      );
      notify('帳目已修改！', 2000);
    } else {
      // 新增
      const newExpense: Expense = {
        ...expenseData,
        id: crypto.randomUUID(),
      };
      updatedExpenses = [newExpense, ...updatedExpenses];
      notify('帳目已新增！', 2000);
    }

    onUpdateEvent({
      ...event,
      expenses: updatedExpenses,
    });
    setExpenseToEdit(null);
  };

  // 刪除交易
  const handleDeleteExpense = (expenseId: string) => {
    if (window.confirm('確定要刪除此筆交易嗎？')) {
      onUpdateEvent({
        ...event,
        expenses: event.expenses.filter((e) => e.id !== expenseId),
      });
      notify('帳目已刪除！', 2000);
    }
  };

  return (
    <>
      <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '16px' }}>消費項目列表</h3>
          {(!event.settlements || event.settlements.length === 0) ? (
            <button
              className="btn btn-secondary"
              onClick={() => openNewExpense('detailed')}
              style={{ padding: '8px 14px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <ClipboardList size={14} /> 詳細記帳
            </button>
          ) : (
            event.status === 'settled' ? (
              <span className="badge badge-emerald" style={{ padding: '6px 10px', fontSize: '11px', textTransform: 'none' }}>
                已結清
              </span>
            ) : (
              <span className="badge badge-rose" style={{ padding: '6px 10px', fontSize: '11px', textTransform: 'none' }}>
                記帳鎖定中
              </span>
            )
          )}
        </div>
        {event.settlements && event.settlements.length > 0 && event.status !== 'settled' && (
          <div className="alert-banner alert-banner-warning animate-fade-in" style={{ fontSize: '13px', margin: '4px 0 4px 0' }}>
            <span>🔒 活動結算中，交易明細已暫時鎖定。如需修改帳目，請先至「結算分析」分頁取消結算。</span>
          </div>
        )}

        {event.expenses.length > 0 && (
          <div className="card-glass animate-fade-in" style={{ display: 'flex', gap: '10px', padding: '10px 14px', marginBottom: '10px', alignItems: 'center', flexWrap: 'wrap', background: 'rgba(var(--overlay-rgb), 0.02)', border: '1px solid rgba(var(--overlay-rgb), 0.05)' }}>
            {/* 搜尋輸入框 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '2 1 200px', background: 'rgba(var(--overlay-rgb), 0.04)', padding: '6px 10px', borderRadius: '6px', border: '1px solid rgba(var(--overlay-rgb), 0.05)' }}>
              <Search size={14} style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input-field"
                placeholder="搜尋項目名稱或付款人..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ border: 'none', background: 'none', padding: 0, fontSize: '13px', margin: 0, height: 'auto', width: '100%', outline: 'none', color: 'var(--text-primary)' }}
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '11px', cursor: 'pointer', padding: '0 4px', outline: 'none' }}>
                  ✕
                </button>
              )}
            </div>

            {/* 成員篩選下拉選單 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: '1 1 120px' }}>
              <select
                className="input-field select-field"
                value={filterMemberId}
                onChange={(e) => setFilterMemberId(e.target.value)}
                style={{ padding: '6px 10px', fontSize: '13px', height: '32px', margin: 0 }}
              >
                <option value="">所有分攤成員</option>
                {event.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} 參與的
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {event.expenses.length === 0 ? (
          <div className="card-glass" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)', marginTop: '10px' }}>
            <DollarSign size={40} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <p style={{ fontSize: '14px' }}>此活動目前沒有記帳項目。</p>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
              點右下角「快速記帳」，填金額和項目就能新增第一筆！
            </p>
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="card-glass animate-fade-in" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)', marginTop: '10px' }}>
            <p style={{ fontSize: '14px', fontWeight: '500' }}>🔍 找不到符合條件的記帳項目</p>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
              請嘗試修改您的關鍵字或選擇其他成員篩選。
            </p>
            <button
              className="btn btn-secondary"
              onClick={() => { setSearchQuery(''); setFilterMemberId(''); }}
              style={{ marginTop: '14px', padding: '6px 16px', fontSize: '12.5px' }}
            >
              清除所有條件
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
            {filteredExpenses.map((exp) => {
              const isExpanded = !!expandedExpenses[exp.id];
              const paidByName = getMemberName(exp.paidById);
              const expCurrencySym = getCurrencySymbol(exp.currency as Currency);

              // 判定當前模擬帳號在此筆款項中的分攤金額
              const mySplit = exp.splits.find((s) => s.memberId === activeEventMember?.id);
              const isPayer = exp.paidById === activeEventMember?.id;

              return (
                <div key={exp.id} className="card-glass" style={{ padding: '14px', marginBottom: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div onClick={() => toggleExpandExpense(exp.id)} style={{ cursor: 'pointer', flex: 1 }}>
                      <h4 style={{ fontSize: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {exp.title}
                        {/* 如果有包含比例小費標記 */}
                        {exp.splits.some((s) => s.baseAmount !== undefined && s.baseAmount > 0) && (
                          <span className="badge badge-warning" style={{ fontSize: '9px', padding: '1px 5px' }}>
                            小費
                          </span>
                        )}
                        {/* 如果交易附有收據憑證 */}
                        {(exp.receiptUrl || (exp.receiptUrls && exp.receiptUrls.length > 0)) && (
                          <span title="附有收據憑證" style={{ display: 'inline-flex', alignItems: 'center', fontSize: '13px', cursor: 'pointer' }}>
                            🧾
                          </span>
                        )}
                      </h4>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                        <div
                          onClick={(e) => {
                            const m = event.members.find(member => member.id === exp.paidById);
                            if (m?.avatarUrl) {
                              e.stopPropagation();
                              onPreviewAvatar(m.avatarUrl);
                            }
                          }}
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '50%',
                            background: 'var(--gradient-primary)', color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 'bold',
                            fontSize: '9px',
                            overflow: 'hidden',
                            border: '1px solid rgba(var(--overlay-rgb), 0.05)',
                            flexShrink: 0,
                            cursor: event.members.find(member => member.id === exp.paidById)?.avatarUrl ? 'pointer' : 'default'
                          }}
                          title={event.members.find(member => member.id === exp.paidById)?.avatarUrl ? "點擊檢視大頭貼" : undefined}
                        >
                          {(() => {
                            const m = event.members.find(member => member.id === exp.paidById);
                            return m?.avatarUrl ? (
                              <img src={m.avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              paidByName[0]?.toUpperCase()
                            );
                          })()}
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                          由 <strong>{paidByName}</strong> 支付 {expCurrencySym}{exp.amount.toFixed(2)} · {new Date(exp.date).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                      <div style={{ fontSize: '16px', fontWeight: 'bold' }}>
                        {expCurrencySym}{exp.amount.toFixed(2)}
                      </div>
                      {exp.currency !== baseCurrency && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          折合 {getCurrencySymbol(baseCurrency)}{(exp.amount * (rates[exp.currency] || 1)).toFixed(2)}
                        </div>
                      )}

                      {/* 針對當前使用者的個人化提示 */}
                      {activeEventMember && (
                        <span style={{ fontSize: '11px' }}>
                          {isPayer ? (
                            <span style={{ color: 'var(--color-secondary-light)' }}>您付了款</span>
                          ) : mySplit && mySplit.amount > 0 ? (
                            <span style={{ color: 'var(--color-warning)' }}>您需付 {expCurrencySym}{mySplit.amount.toFixed(2)}</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>無您分攤</span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 展開之分攤詳細清單 */}
                  {isExpanded ? (
                    <div className="animate-fade-in" style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid rgba(var(--overlay-rgb), 0.04)', fontSize: '13px' }}>

                      {/* 品項明細顯示 */}
                      {exp.items && exp.items.length > 0 && (
                        <div style={{ marginBottom: '12px', background: 'rgba(var(--overlay-rgb), 0.02)', padding: '10px', borderRadius: '8px', border: '1px solid rgba(var(--overlay-rgb), 0.03)' }}>
                          <div style={{ color: 'var(--text-secondary)', marginBottom: '6px', fontWeight: '600', fontSize: '12px' }}>品項細項明細：</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                            {exp.items.map((it) => (
                              <div key={it.id} style={{ display: 'flex', flexDirection: 'column', padding: '4px 0', borderBottom: '1px dashed rgba(var(--overlay-rgb), 0.05)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span style={{ fontWeight: '500' }}>{it.name}</span>
                                  <span style={{ fontWeight: 'bold' }}>{expCurrencySym}{it.amount.toFixed(2)}</span>
                                </div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '11px', marginTop: '2px' }}>
                                  {(() => {
                                    const validIds = it.memberIds.filter(mid => event.members.some(m => m.id === mid));
                                    if (validIds.length === 0) return <span style={{ color: 'var(--color-danger)', opacity: 0.7 }}>⚠️ 成員資料需重新編輯</span>;
                                    return `由 ${validIds.map(mid => getMemberName(mid)).join(', ')} 平分 (${validIds.length} 人，每人 ${expCurrencySym}${round(it.amount / validIds.length).toFixed(2)})`;
                                  })()}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div style={{ color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: '500' }}>
                        {exp.items && exp.items.length > 0 ? '成員應付總計 (含小費分攤)：' : '分攤明細：'}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {exp.splits.map((s) => {
                          if (s.amount <= 0) return null;
                          return (
                            <div key={s.memberId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <div
                                  onClick={() => {
                                    const m = event.members.find(member => member.id === s.memberId);
                                    if (m?.avatarUrl) onPreviewAvatar(m.avatarUrl);
                                  }}
                                  style={{
                                    width: '18px',
                                    height: '18px',
                                    borderRadius: '50%',
                                    background: 'var(--gradient-primary)', color: '#fff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 'bold',
                                    fontSize: '9px',
                                    overflow: 'hidden',
                                    border: '1px solid rgba(var(--overlay-rgb), 0.05)',
                                    flexShrink: 0,
                                    cursor: event.members.find(member => member.id === s.memberId)?.avatarUrl ? 'pointer' : 'default'
                                  }}
                                  title={event.members.find(member => member.id === s.memberId)?.avatarUrl ? "點擊檢視大頭貼" : undefined}
                                >
                                  {(() => {
                                    const m = event.members.find(member => member.id === s.memberId);
                                    return m?.avatarUrl ? (
                                      <img src={m.avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                      getMemberName(s.memberId)[0]?.toUpperCase()
                                    );
                                  })()}
                                </div>
                                <span>{getMemberName(s.memberId)}</span>
                              </div>
                              <span style={{ color: 'var(--text-primary)' }}>
                                {expCurrencySym}{s.amount.toFixed(2)}
                                {s.baseAmount !== undefined && s.baseAmount > 0 && (
                                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginLeft: '4px' }}>
                                    (底:{s.baseAmount} + 費:{s.tipAmount?.toFixed(2)})
                                  </span>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* 收據/憑證預覽 */}
                      {((exp.receiptUrls || []).filter(Boolean).length > 0 || exp.receiptUrl) && (
                        <div style={{ marginTop: '14px', padding: '10px', background: 'rgba(var(--overlay-rgb), 0.02)', borderRadius: '8px', border: '1px solid rgba(var(--overlay-rgb), 0.03)' }}>
                          <div style={{ color: 'var(--text-secondary)', marginBottom: '8px', fontWeight: '500' }}>收據/發票憑證：</div>
                          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            {((exp.receiptUrls || []).filter(Boolean).length > 0
                              ? (exp.receiptUrls || []).filter(Boolean)
                              : [exp.receiptUrl!]
                            ).map((url, idx) => (
                              <div
                                key={idx}
                                onClick={() => onPreviewReceipt(url)}
                                style={{
                                  position: 'relative',
                                  display: 'inline-block',
                                  cursor: 'pointer',
                                  borderRadius: '6px',
                                  overflow: 'hidden',
                                  border: '1px solid rgba(var(--overlay-rgb), 0.1)',
                                  lineHeight: 0
                                }}
                              >
                                <img
                                  src={url}
                                  alt={`收據憑證-${idx + 1}`}
                                  style={{ maxHeight: '120px', maxWidth: '100%', objectFit: 'contain' }}
                                />
                                <div style={{ position: 'absolute', bottom: '6px', right: '6px', background: 'rgba(0,0,0,0.6)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', color: 'white', lineHeight: 'normal' }}>
                                  🔍 點擊放大
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 編輯與刪除按鈕 (結算中鎖定) */}
                      {(!event.settlements || event.settlements.length === 0) ? (
                        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '14px', paddingTop: '10px', borderTop: '1px solid rgba(var(--overlay-rgb), 0.03)' }}>
                          <button
                            className="btn btn-secondary"
                            onClick={() => {
                              setExpenseToEdit(exp);
                              setIsExpenseModalOpen(true);
                            }}
                            style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Edit2 size={12} /> 編輯
                          </button>
                          <button
                            className="btn btn-danger"
                            onClick={() => handleDeleteExpense(exp.id)}
                            style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Trash2 size={12} /> 刪除
                          </button>
                        </div>
                      ) : (
                        <div style={{ textAlign: 'right', fontSize: '11px', color: 'var(--text-muted)', marginTop: '14px', paddingTop: '10px', borderTop: '1px solid rgba(var(--overlay-rgb), 0.03)' }}>
                          🔒 本筆交易已鎖定，解鎖後方可修改。
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* 展開收合指示 */}
                  <div
                    onClick={() => toggleExpandExpense(exp.id)}
                    style={{ display: 'flex', justifyContent: 'center', color: 'var(--text-muted)', cursor: 'pointer', marginTop: '6px', paddingTop: '4px' }}
                  >
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 底部浮動記帳按鈕 (僅在有成員且未鎖定時顯示) */}
      {event.members.length > 0 && (!event.settlements || event.settlements.length === 0) && (
        <button
          className="fab-btn"
          onClick={() => openNewExpense('quick')}
        >
          <Zap size={20} /> 快速記帳
        </button>
      )}

      {/* 記帳視窗 */}
      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setExpenseToEdit(null);
        }}
        onSave={handleSaveExpense}
        members={event.members}
        currentMemberId={activeEventMember?.id}
        expenseToEdit={expenseToEdit}
        initialMode={newExpenseMode}
        supportedCurrencies={event.supportedCurrencies}
        defaultCurrency={event.settlementCurrency || event.defaultCurrency || 'TWD'}
        eventId={event.id}
      />
    </>
  );
};
