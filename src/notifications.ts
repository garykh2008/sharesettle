import type { Currency, Expense, Member, SettlementRecord, SplitEvent } from './types';
import type { EventRow } from './api/events';
import { getCurrencySymbol } from './utils';

export interface EventNotification {
  title: string;
  body: string;
  // 完整的 Toast 顯示文字 (部分通知類型的 Toast 不含 body，故獨立保留原始格式)
  toastMsg: string;
}

// 比對即時推送前後的活動資料，找出所有值得通知使用者的變更
// (新增/修改/刪除記帳、結算流程狀態變化、付款確認)
export function diffEventForNotifications(
  oldEvent: SplitEvent,
  newRaw: EventRow,
  currentUserId: string | undefined
): EventNotification[] {
  const notifications: EventNotification[] = [];

  const newExpenses = (newRaw.expenses || []) as Expense[];
  const oldExpenses = oldEvent.expenses || [];
  const newSettlements = (newRaw.settlements || []) as SettlementRecord[];
  const oldSettlements = (oldEvent.settlements || []) as SettlementRecord[];
  const newStatus = newRaw.status;
  const oldStatus = oldEvent.status;
  const newMembers = (newRaw.members || []) as Member[];

  // 1. 新增記帳比對
  if (newExpenses.length > oldExpenses.length) {
    const addedExpense = newExpenses.find(
      (newExp) => !oldExpenses.some((oldExp) => oldExp.id === newExp.id)
    );

    if (addedExpense && addedExpense.paidById !== currentUserId) {
      const payerName = newMembers.find((m) => m.id === addedExpense.paidById)?.name || '其他成員';
      const title = `活動「${newRaw.title}」有新記帳`;
      const body = `${payerName} 新增了「${addedExpense.title}」消費，金額：${getCurrencySymbol(addedExpense.currency as Currency)}${addedExpense.amount.toFixed(2)}`;
      notifications.push({ title, body, toastMsg: `🔔 ${title}：${body}` });
    }
  }

  // 2. 修改記帳比對
  if (newExpenses.length === oldExpenses.length) {
    const modifiedExpense = newExpenses.find((newExp) => {
      const oldExp = oldExpenses.find((o) => o.id === newExp.id);
      if (!oldExp) return false;
      return (
        newExp.title !== oldExp.title ||
        newExp.amount !== oldExp.amount ||
        newExp.currency !== oldExp.currency ||
        JSON.stringify(newExp.splits) !== JSON.stringify(oldExp.splits)
      );
    });

    if (modifiedExpense && modifiedExpense.paidById !== currentUserId) {
      const payerName = newMembers.find((m) => m.id === modifiedExpense.paidById)?.name || '其他成員';
      const title = `活動「${newRaw.title}」有帳目修改`;
      const body = `「${modifiedExpense.title}」已被更新。付款人：${payerName}，金額：${getCurrencySymbol(modifiedExpense.currency as Currency)}${modifiedExpense.amount.toFixed(2)}`;
      notifications.push({ title, body, toastMsg: `🔔 ${title}：${body}` });
    }
  }

  // 3. 刪除記帳比對
  if (newExpenses.length < oldExpenses.length) {
    const deletedExpense = oldExpenses.find(
      (oldExp) => !newExpenses.some((newExp) => newExp.id === oldExp.id)
    );

    if (deletedExpense) {
      const title = `活動「${newRaw.title}」有帳目刪除`;
      const body = `「${deletedExpense.title}」已被刪除，原金額：${getCurrencySymbol(deletedExpense.currency as Currency)}${deletedExpense.amount.toFixed(2)}`;
      notifications.push({ title, body, toastMsg: `🔔 ${title}：${body}` });
    }
  }

  // 4. 結算流程狀態與對象比對
  let statusTitle = '';
  let statusBody = '';

  // 4A. 開始結算 (鎖定帳目)
  if (oldSettlements.length === 0 && newSettlements.length > 0) {
    statusTitle = `活動「${newRaw.title}」已開始結算！`;
    statusBody = `帳目已被鎖定，系統已規劃最少轉帳方案，請前往查看。`;
  }
  // 4B. 取消結算 (解鎖帳目)
  else if (oldSettlements.length > 0 && newSettlements.length === 0 && newStatus !== 'settled') {
    statusTitle = `活動「${newRaw.title}」已取消結算並解鎖`;
    statusBody = `帳目已重新開放編輯，您可以繼續記帳。`;
  }
  // 4C. 完全結清 (歸檔)
  else if (newStatus === 'settled' && oldStatus !== 'settled') {
    statusTitle = `活動「${newRaw.title}」已完全結清！`;
    statusBody = `所有成員皆已完成匯款收付款，活動已正式歸檔。`;
  }
  // 4D. 重啟活動 (解除歸檔)
  else if ((newStatus === 'active' || !newStatus) && oldStatus === 'settled') {
    statusTitle = `活動「${newRaw.title}」已重啟解鎖`;
    statusBody = `活動已重新開啟，您可以調整帳目或重新結算。`;
  }

  if (statusTitle && statusBody) {
    notifications.push({ title: statusTitle, body: statusBody, toastMsg: `🔔 ${statusTitle}` });
  }

  // 5. 確認付款比對
  const newlyPaid = newSettlements.find((newSet) => {
    const oldSet = oldSettlements.find(
      (o) => o.fromId === newSet.fromId && o.toId === newSet.toId
    );
    return oldSet && !oldSet.paid && newSet.paid;
  });

  if (newlyPaid) {
    const fromName = oldEvent.members.find((m) => m.id === newlyPaid.fromId)?.name || '有人';
    const toName = oldEvent.members.find((m) => m.id === newlyPaid.toId)?.name || '有人';
    const title = `活動「${newRaw.title}」有付款確認`;
    const body = `${fromName} 已確認向 ${toName} 支付了 ${getCurrencySymbol((oldEvent.settlementCurrency || oldEvent.defaultCurrency || 'TWD') as Currency)}${newlyPaid.amount.toFixed(2)}`;
    notifications.push({ title, body, toastMsg: `🔔 ${title}：${body}` });
  }

  return notifications;
}
