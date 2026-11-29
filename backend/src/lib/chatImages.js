import { query } from '../db/index.js';

export const DEFAULT_DAILY_IMAGE_LIMIT = 5;

function todayDateStr() {
  return new Date().toISOString().slice(0, 10);
}

export async function getImageUploadQuota(participantType, participantId, dateStr = todayDateStr()) {
  const type = participantType === 'distributor' ? 'distributor' : 'user';
  const pid = Number(participantId);

  const [overrideRows, usageRows] = await Promise.all([
    query(
      `SELECT daily_limit AS dailyLimit FROM chat_image_limit_overrides
       WHERE participant_type = ? AND participant_id = ? AND override_date = ? LIMIT 1`,
      [type, pid, dateStr]
    ),
    query(
      `SELECT upload_count AS uploadCount FROM chat_image_daily_usage
       WHERE participant_type = ? AND participant_id = ? AND usage_date = ? LIMIT 1`,
      [type, pid, dateStr]
    ),
  ]);

  const dailyLimit = Number(overrideRows?.[0]?.dailyLimit) || DEFAULT_DAILY_IMAGE_LIMIT;
  const used = Number(usageRows?.[0]?.uploadCount) || 0;
  return {
    dailyLimit,
    used,
    remaining: Math.max(0, dailyLimit - used),
    date: dateStr,
  };
}

export async function recordImageUpload(participantType, participantId, dateStr = todayDateStr()) {
  const type = participantType === 'distributor' ? 'distributor' : 'user';
  const pid = Number(participantId);
  await query(
    `INSERT INTO chat_image_daily_usage (participant_type, participant_id, usage_date, upload_count)
     VALUES (?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE upload_count = upload_count + 1`,
    [type, pid, dateStr]
  );
}

export async function setImageLimitOverride({
  participantType,
  participantId,
  dailyLimit,
  setBy,
  dateStr = todayDateStr(),
}) {
  const type = participantType === 'distributor' ? 'distributor' : 'user';
  const limit = Math.min(100, Math.max(0, Number(dailyLimit) || 0));
  await query(
    `INSERT INTO chat_image_limit_overrides (participant_type, participant_id, override_date, daily_limit, set_by)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE daily_limit = VALUES(daily_limit), set_by = VALUES(set_by)`,
    [type, Number(participantId), dateStr, limit, Number(setBy)]
  );
  return getImageUploadQuota(type, participantId, dateStr);
}
