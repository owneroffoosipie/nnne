import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { chatIdentityFromRequest, toChatParticipant } from '../lib/chatAuth.js';
import {
  assertParticipantCanChat,
  createMessage,
  getParticipantThread,
  getOrCreateThread,
  getThreadById,
  listMessages,
  markThreadRead,
  countUnreadForIdentity,
} from '../lib/chat.js';
import { getImageUploadQuota, recordImageUpload } from '../lib/chatImages.js';
import { notifyAdminsNewChatMessage } from '../lib/chatPush.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../../uploads');
fs.mkdirSync(path.join(UPLOADS_DIR, 'chat'), { recursive: true });

export const chatImageUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(UPLOADS_DIR, 'chat')),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image files allowed'));
    cb(null, true);
  },
});

const router = Router();

function requireParticipant(req, res, next) {
  const identity = chatIdentityFromRequest(req);
  const participant = toChatParticipant(identity, req.headers['x-chat-portal'] || 'user');
  if (!participant) {
    return res.status(401).json({ error: 'Please log in to use chat' });
  }
  req.chatIdentity = participant;
  next();
}

async function emitChatMessage(req, threadId, message) {
  const io = req.app.get('io');
  const fullThread = await getThreadById(threadId);
  if (io) {
    io.to(`chat:thread:${threadId}`).emit('chat:message', { thread: fullThread, message });
    io.to('chat:admin').emit('chat:thread_update', { thread: fullThread, message });
    io.to('chat:admin').emit('chat:unread', {
      total: await countUnreadForIdentity({ role: 'admin', id: 0 }),
    });
  }
  notifyAdminsNewChatMessage({ thread: fullThread, message }).catch(() => {});
  return fullThread;
}

router.get('/thread', requireParticipant, async (req, res) => {
  try {
    const thread = await getParticipantThread(req.chatIdentity);
    res.json({ thread });
  } catch (err) {
    console.error('[chat/thread]', err);
    if (err?.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({ error: 'Run migration 066: node backend/scripts/run-migration-066.js' });
    }
    const status = /banned/i.test(err.message) ? 403 : 500;
    res.status(status).json({ error: err.message || 'Failed to load chat' });
  }
});

router.get('/image-quota', requireParticipant, async (req, res) => {
  try {
    const participantType = req.chatIdentity.role === 'distributor' ? 'distributor' : 'user';
    await assertParticipantCanChat(participantType, req.chatIdentity.id);
    const quota = await getImageUploadQuota(participantType, req.chatIdentity.id);
    res.json({ quota });
  } catch (err) {
    const status = /banned/i.test(err.message) ? 403 : 500;
    res.status(status).json({ error: err.message || 'Failed to get quota' });
  }
});

router.get('/messages', requireParticipant, async (req, res) => {
  try {
    const participantType = req.chatIdentity.role === 'distributor' ? 'distributor' : 'user';
    await assertParticipantCanChat(participantType, req.chatIdentity.id);
    const thread = await getOrCreateThread(participantType, req.chatIdentity.id);
    const messages = await listMessages(thread.id, {
      limit: req.query.limit,
      beforeId: req.query.before,
      search: req.query.search,
    });
    res.json({ threadId: thread.id, messages });
  } catch (err) {
    console.error('[chat/messages GET]', err);
    const status = /banned/i.test(err.message) ? 403 : 500;
    res.status(status).json({ error: err.message || 'Failed to load messages' });
  }
});

router.post('/upload', requireParticipant, (req, res) => {
  chatImageUpload.single('image')(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    if (!req.file) return res.status(400).json({ error: 'No image file provided' });

    try {
      const participantType = req.chatIdentity.role === 'distributor' ? 'distributor' : 'user';
      await assertParticipantCanChat(participantType, req.chatIdentity.id);

      const quota = await getImageUploadQuota(participantType, req.chatIdentity.id);
      if (quota.remaining <= 0) {
        fs.unlink(req.file.path, () => {});
        return res.status(429).json({
          error: `Daily image limit reached (${quota.dailyLimit}/day). Try again tomorrow or ask admin for more.`,
          quota,
        });
      }

      const attachmentUrl = `/uploads/chat/${req.file.filename}`;
      const thread = await getOrCreateThread(participantType, req.chatIdentity.id);
      const caption = String(req.body?.caption || req.body?.body || '').trim();

      const message = await createMessage({
        threadId: thread.id,
        senderRole: req.chatIdentity.role,
        senderId: req.chatIdentity.id,
        body: caption || '',
        attachmentUrl,
        attachmentType: 'image',
      });

      await recordImageUpload(participantType, req.chatIdentity.id);
      const fullThread = await emitChatMessage(req, thread.id, message);
      const newQuota = await getImageUploadQuota(participantType, req.chatIdentity.id);

      res.status(201).json({ message, thread: fullThread, quota: newQuota });
    } catch (uploadErr) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      console.error('[chat/upload]', uploadErr);
      const status = /banned/i.test(uploadErr.message) ? 403 : 500;
      res.status(status).json({ error: uploadErr.message || 'Upload failed' });
    }
  });
});

router.post('/messages', requireParticipant, async (req, res) => {
  try {
    const participantType = req.chatIdentity.role === 'distributor' ? 'distributor' : 'user';
    await assertParticipantCanChat(participantType, req.chatIdentity.id);
    const thread = await getOrCreateThread(participantType, req.chatIdentity.id);
    const message = await createMessage({
      threadId: thread.id,
      senderRole: req.chatIdentity.role,
      senderId: req.chatIdentity.id,
      body: req.body?.body,
      attachmentUrl: req.body?.attachmentUrl,
      attachmentType: req.body?.attachmentType,
    });

    const fullThread = await emitChatMessage(req, thread.id, message);
    res.status(201).json({ message, thread: fullThread });
  } catch (err) {
    console.error('[chat/messages POST]', err);
    let status = 500;
    if (/empty|too long/i.test(err.message)) status = 400;
    if (/banned/i.test(err.message)) status = 403;
    res.status(status).json({ error: err.message || 'Failed to send message' });
  }
});

router.patch('/read', requireParticipant, async (req, res) => {
  try {
    const participantType = req.chatIdentity.role === 'distributor' ? 'distributor' : 'user';
    const thread = await getOrCreateThread(participantType, req.chatIdentity.id);
    await markThreadRead(thread.id, req.chatIdentity.role);

    const io = req.app.get('io');
    if (io) {
      io.to('chat:admin').emit('chat:read', { threadId: thread.id, readerRole: req.chatIdentity.role });
    }

    res.json({ ok: true, unread: await countUnreadForIdentity(req.chatIdentity) });
  } catch (err) {
    console.error('[chat/read]', err);
    res.status(500).json({ error: err.message || 'Failed to mark read' });
  }
});

router.get('/unread', requireParticipant, async (req, res) => {
  try {
    const unread = await countUnreadForIdentity(req.chatIdentity);
    res.json({ unread });
  } catch (err) {
    console.error('[chat/unread]', err);
    res.status(500).json({ error: err.message || 'Failed to count unread' });
  }
});

export { getThreadById };
export default router;
