import { sendPushToUserIds, isFcmConfigured } from './fcmService.js';

function messagePreview(message) {
  if (message?.attachmentUrl || message?.attachment_url || message?.attachmentType === 'image') {
    return '[Image]';
  }
  const body = String(message?.body || '').trim();
  return body ? body.slice(0, 120) : 'New message';
}

/** Push notify the chat participant when admin / sales / RM replies. */
export async function notifyChatParticipantPush({ thread, message }) {
  try {
    const senderRole = String(message?.senderRole || message?.sender_role || '').toLowerCase();
    if (senderRole !== 'admin') {
      return { skipped: true, reason: 'not_staff_reply' };
    }
    if (!thread?.participantId) {
      return { skipped: true, reason: 'no_participant' };
    }
    if (!(await isFcmConfigured())) {
      return { skipped: true, reason: 'fcm_not_configured' };
    }

    const participantType = thread.participantType || thread.participant_type || 'user';
    const url = participantType === 'distributor' ? '/distributor/chat' : '/dashboard/chat';
    const preview = messagePreview(message);

    return sendPushToUserIds([thread.participantId], {
      title: 'New support message',
      body: preview,
      data: { url, type: 'chat', threadId: String(thread.id || '') },
    });
  } catch (err) {
    console.error('[chatPush] participant', err.message);
    return { skipped: true, reason: 'error' };
  }
}

/** Push notify admins when a user or distributor sends a chat message. */
export async function notifyAdminsNewChatMessage({ thread, message }) {
  try {
    const senderRole = String(message?.senderRole || message?.sender_role || '').toLowerCase();
    if (senderRole === 'admin') {
      return { skipped: true, reason: 'staff_message' };
    }
    const { notifyAdmins } = await import('./adminPush.js');
    const preview = messagePreview(message);
    const threadId = thread?.id;
    return notifyAdmins({
      type: 'chat',
      permission: 'chat',
      title: 'New chat message',
      body: preview,
      url: threadId ? `/admin/chat?thread=${threadId}` : '/admin/chat',
      data: { threadId: String(threadId || '') },
    });
  } catch (err) {
    console.error('[chatPush] admin', err.message);
    return { skipped: true, reason: 'error' };
  }
}
