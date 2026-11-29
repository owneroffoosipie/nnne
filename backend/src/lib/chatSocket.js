import { verifyChatJwt, toChatParticipant } from './chatAuth.js';
import {
  countUnreadForIdentity,
  createMessage,
  getOrCreateThread,
  getThreadById,
  markThreadRead,
} from './chat.js';

export function initChatSocket(io) {
  io.on('connection', (socket) => {
    socket.on('chat_register', async (payload, ack) => {
      try {
        const raw = verifyChatJwt(payload?.token);
        const portal = String(payload?.portal || 'user').toLowerCase();
        const identity = toChatParticipant(raw, portal);
        if (!identity) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Unauthorized' });
          return;
        }

        socket.data.chatIdentity = identity;

        if (identity.role === 'admin') {
          socket.join('chat:admin');
        } else if (identity.role === 'user') {
          socket.join(`chat:user:${identity.id}`);
          const thread = await getOrCreateThread('user', identity.id);
          socket.join(`chat:thread:${thread.id}`);
        } else if (identity.role === 'distributor') {
          socket.join(`chat:distributor:${identity.id}`);
          const thread = await getOrCreateThread('distributor', identity.id);
          socket.join(`chat:thread:${thread.id}`);
        }

        const unread = await countUnreadForIdentity(identity);
        if (typeof ack === 'function') ack({ ok: true, unread, role: identity.role });
      } catch (err) {
        console.error('[chat_register]', err);
        if (typeof ack === 'function') ack({ ok: false, error: err.message || 'Registration failed' });
      }
    });

    socket.on('chat_join_thread', async (payload, ack) => {
      try {
        const identity = socket.data.chatIdentity;
        if (!identity || identity.role !== 'admin') {
          if (typeof ack === 'function') ack({ ok: false, error: 'Admin only' });
          return;
        }
        const threadId = Number(payload?.threadId);
        if (!threadId) {
          if (typeof ack === 'function') ack({ ok: false, error: 'threadId required' });
          return;
        }
        const thread = await getThreadById(threadId);
        if (!thread) {
          if (typeof ack === 'function') ack({ ok: false, error: 'Thread not found' });
          return;
        }
        socket.join(`chat:thread:${threadId}`);
        if (typeof ack === 'function') ack({ ok: true });
      } catch (err) {
        console.error('[chat_join_thread]', err);
        if (typeof ack === 'function') ack({ ok: false, error: err.message || 'Join failed' });
      }
    });

    socket.on('chat_leave_thread', (payload) => {
      const threadId = Number(payload?.threadId);
      if (threadId) socket.leave(`chat:thread:${threadId}`);
    });
  });
}
