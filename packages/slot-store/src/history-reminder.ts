/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Exact migration of Android CNHistoryReminderPolicy.java.
 * Advises players to prune large gacha history records before save shard capacity degrades.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export function reminderLevel(count: number): 0 | 1 | 2 | 3 {
  if (count >= 1500) return 3;
  if (count >= 1000) return 2;
  if (count >= 800) return 1;
  return 0;
}

export function isReminderDue(
  count: number,
  lastCount: number,
  lastWhenMs: number,
  nowMs: number = Date.now()
): boolean {
  const stage = reminderLevel(count);
  if (stage === 0) return false;
  if (
    stage > reminderLevel(lastCount) ||
    lastCount > count ||
    count - lastCount >= 200 ||
    lastWhenMs <= 0 ||
    nowMs < lastWhenMs
  ) {
    return true;
  }
  return nowMs - lastWhenMs >= (stage === 3 ? 1 : 7) * DAY_MS;
}

export interface HistoryReminderAdvice {
  readonly count: number;
  readonly level: 0 | 1 | 2 | 3;
  readonly due: boolean;
  readonly message: string | null;
}

export function evaluateHistoryReminder(
  count: number,
  lastCount: number,
  lastWhenMs: number,
  nowMs: number = Date.now()
): HistoryReminderAdvice {
  const level = reminderLevel(count);
  const due = isReminderDue(count, lastCount, lastWhenMs, nowMs);
  let message: string | null = null;
  if (due) {
    if (level === 3) {
      message = `当前槽位抽卡历史已达 ${count} 条（偏大），建议立即清理历史详情以避免存档分片接近上限。`;
    } else if (level === 2) {
      message = `当前槽位抽卡历史已达 ${count} 条，建议适时清理历史详情以保持存档轻快。`;
    } else if (level === 1) {
      message = `当前槽位抽卡历史已达 ${count} 条，可按需在启动器中清理历史详情（不影响角色与记忆）。`;
    }
  }
  return { count, level, due, message };
}
