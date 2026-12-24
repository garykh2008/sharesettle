import type { Expense, Member, SettlementRecord, SplitEvent } from './types';

// 本機變更與雲端最新狀態互相矛盾、無法自動合併時拋出，message 可直接顯示給使用者
export class EventConflictError extends Error {}

// 不受物件 key 順序影響的比較 (Postgres jsonb 會重新排序 key)，並將 undefined / null 視為相同
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b || (a == null && b == null)) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return false;
  return [...new Set([...Object.keys(objA), ...Object.keys(objB)])].every((k) => deepEqual(objA[k], objB[k]));
}

interface ListDiff<T> {
  added: T[];
  changed: Map<string, T>;
  removed: Set<string>;
}

function diffById<T extends { id: string }>(base: T[], mine: T[]): ListDiff<T> {
  const baseById = new Map(base.map((x) => [x.id, x]));
  const mineIds = new Set(mine.map((x) => x.id));
  return {
    added: mine.filter((x) => !baseById.has(x.id)),
    changed: new Map(
      mine.filter((x) => baseById.has(x.id) && !deepEqual(baseById.get(x.id), x)).map((x) => [x.id, x])
    ),
    removed: new Set(base.filter((x) => !mineIds.has(x.id)).map((x) => x.id)),
  };
}

function mergeExpenses(diff: ListDiff<Expense>, latest: Expense[]): Expense[] {
  const latestIds = new Set(latest.map((x) => x.id));
  return [
    ...diff.added.filter((x) => !latestIds.has(x.id)),
    // 我修改過、但已被他人刪除的帳目：保留我的版本，避免帳目無聲消失
    ...[...diff.changed.values()].filter((x) => !latestIds.has(x.id)),
    ...latest.filter((x) => !diff.removed.has(x.id)).map((x) => diff.changed.get(x.id) ?? x),
  ];
}

function mergeMembers(base: Member[], diff: ListDiff<Member>, latest: Member[]): Member[] {
  const latestIds = new Set(latest.map((x) => x.id));
  const baseById = new Map(base.map((x) => [x.id, x]));
  return [
    ...latest
      .filter((x) => !diff.removed.has(x.id))
      .map((x) => {
        const mine = diff.changed.get(x.id);
        const before = baseById.get(x.id);
        if (!mine || !before) return x;
        // 逐欄位合併，例如我接受邀請的同時，別的裝置更新了收款方式
        const changedFields = Object.fromEntries(
          Object.entries(mine).filter(([k, v]) => !deepEqual(v, before[k as keyof Member]))
        );
        return { ...x, ...changedFields };
      }),
    ...diff.added.filter((x) => !latestIds.has(x.id)),
  ];
}

const settlementKey = (s: SettlementRecord) => `${s.fromId}>${s.toId}>${s.amount}`;
const sameTransfers = (a: SettlementRecord[], b: SettlementRecord[]) =>
  deepEqual(a.map(settlementKey).sort(), b.map(settlementKey).sort());

function mergeSettlements(
  base: SplitEvent,
  mine: SplitEvent,
  latest: SplitEvent
): Pick<SplitEvent, 'settlements' | 'status'> {
  const baseList = base.settlements || [];
  const mineList = mine.settlements || [];
  const latestList = latest.settlements || [];

  if (deepEqual(baseList, mineList)) {
    return { settlements: latest.settlements, status: latest.status };
  }

  // 標記付款：只套用我標記的那幾筆，保留其他人同時標記的付款
  if (baseList.length > 0 && sameTransfers(baseList, mineList)) {
    if (!sameTransfers(baseList, latestList)) {
      throw new EventConflictError('結算內容剛被其他成員變更，請確認最新的轉帳方案後再操作。');
    }
    const basePaid = new Map(baseList.map((s) => [settlementKey(s), s.paid]));
    const minePaid = new Map(mineList.map((s) => [settlementKey(s), s.paid]));
    const settlements = latestList.map((s) => {
      const key = settlementKey(s);
      return basePaid.get(key) === minePaid.get(key) ? s : { ...s, paid: minePaid.get(key)! };
    });
    return { settlements, status: settlements.every((s) => s.paid) ? 'settled' : 'active' };
  }

  // 開始 / 取消 / 重啟結算：雲端結算狀態必須與我看到的一致
  if (!deepEqual(baseList, latestList)) {
    throw new EventConflictError('結算狀態剛被其他成員變更，請確認後再操作。');
  }
  // 開始結算：轉帳方案是依我看到的帳目計算，帳目若已改變就不能沿用
  if (baseList.length === 0) {
    const inputs = (e: SplitEvent) => [
      e.expenses, e.members.map((m) => m.id), e.exchangeRates, e.settlementCurrency,
    ];
    if (!deepEqual(inputs(base), inputs(latest))) {
      throw new EventConflictError('有成員剛更新了帳目，請確認最新內容後再開始結算。');
    }
  }
  return { settlements: mine.settlements, status: mine.status };
}

// 三方合併：將「base → mine」的變更套用到雲端最新狀態 latest，避免覆蓋其他成員同時做的變更
export function mergeEvent(base: SplitEvent, mine: SplitEvent, latest: SplitEvent): SplitEvent {
  const expenseDiff = diffById(base.expenses, mine.expenses);
  const memberDiff = diffById(base.members, mine.members);

  const wasLocked = (base.settlements || []).length > 0;
  const isLocked = (latest.settlements || []).length > 0;
  const touchesAccounts =
    expenseDiff.added.length + expenseDiff.changed.size + expenseDiff.removed.size +
    memberDiff.added.length + memberDiff.removed.size > 0;
  if (!wasLocked && isLocked && touchesAccounts) {
    throw new EventConflictError('活動剛開始結算，帳目已鎖定，這次變更沒有存入。');
  }

  const merged: SplitEvent = { ...latest };
  const scalarFields = [
    'title', 'description', 'defaultCurrency', 'usdToTwdRate',
    'supportedCurrencies', 'settlementCurrency', 'exchangeRates',
  ] as const;
  for (const field of scalarFields) {
    if (!deepEqual(base[field], mine[field])) Object.assign(merged, { [field]: mine[field] });
  }

  merged.expenses = mergeExpenses(expenseDiff, latest.expenses);
  merged.members = mergeMembers(base.members, memberDiff, latest.members);
  Object.assign(merged, mergeSettlements(base, mine, latest));

  // 任一方移除的成員，不可仍被合併後的帳目引用
  const memberIds = new Set(merged.members.map((m) => m.id));
  const removedIds = [...base.members, ...mine.members].map((m) => m.id).filter((id) => !memberIds.has(id));
  const orphaned = merged.expenses.some(
    (e) =>
      removedIds.includes(e.paidById) ||
      e.splits.some((s) => s.amount > 0 && removedIds.includes(s.memberId))
  );
  if (orphaned) {
    throw new EventConflictError('成員名單與帳目剛被其他人同時變更，請確認最新內容後再試一次。');
  }

  return merged;
}
