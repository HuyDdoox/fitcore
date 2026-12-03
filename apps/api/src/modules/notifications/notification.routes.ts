import { Router, type Request, type Response } from 'express';
import { NotificationType } from '@gympilot/shared';
import { prisma } from '../../prisma/client.js';
import { isDatabaseReachable } from '../auth/auth.service.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  content: string;
  dedupeKey: string | null;
  isRead: boolean;
  sentAt: Date;
}

export const notificationStore: NotificationRecord[] = [];
const dedupeKeySet = new Set<string>();

export class NotificationService {
  createWithDedupe(input: {
    userId: string;
    type: NotificationType;
    title: string;
    content: string;
    dedupeKey?: string | null;
  }): { record: NotificationRecord | null; deduplicated: boolean } {
    if (input.dedupeKey && dedupeKeySet.has(input.dedupeKey)) {
      return { record: null, deduplicated: true };
    }

    const record: NotificationRecord = {
      id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: input.userId,
      type: input.type,
      title: input.title,
      content: input.content,
      dedupeKey: input.dedupeKey ?? null,
      isRead: false,
      sentAt: new Date(),
    };
    notificationStore.unshift(record);
    if (input.dedupeKey) {
      dedupeKeySet.add(input.dedupeKey);
    }

    // Best-effort persist to Supabase when DB is live
    if (process.env.NODE_ENV !== 'test' && process.env.DATABASE_URL) {
      void prisma.notification
        .create({
          data: {
            userId: input.userId,
            type: input.type,
            title: input.title,
            content: input.content,
            dedupeKey: input.dedupeKey ?? null,
          },
        })
        .catch(() => {
          // Ignore duplicate dedupeKey constraint errors
        });
    }

    return { record, deduplicated: false };
  }

  async listForUser(userId: string): Promise<NotificationRecord[]> {
    if (await isDatabaseReachable()) {
      const rows = await prisma.notification.findMany({
        where: { userId },
        orderBy: { sentAt: 'desc' },
        take: 50,
      });
      return rows.map((n) => ({
        id: n.id,
        userId: n.userId,
        type: n.type as NotificationType,
        title: n.title,
        content: n.content,
        dedupeKey: n.dedupeKey,
        isRead: n.isRead,
        sentAt: n.sentAt,
      }));
    }
    return notificationStore.filter((n) => n.userId === userId);
  }

  async markRead(id: string, userId: string): Promise<NotificationRecord | 'NOT_FOUND' | 'FORBIDDEN'> {
    if (await isDatabaseReachable()) {
      const item = await prisma.notification.findUnique({ where: { id } });
      if (!item) return 'NOT_FOUND';
      if (item.userId !== userId) return 'FORBIDDEN';
      const updated = await prisma.notification.update({
        where: { id },
        data: { isRead: true },
      });
      return {
        id: updated.id,
        userId: updated.userId,
        type: updated.type as NotificationType,
        title: updated.title,
        content: updated.content,
        dedupeKey: updated.dedupeKey,
        isRead: updated.isRead,
        sentAt: updated.sentAt,
      };
    }

    const item = notificationStore.find((n) => n.id === id);
    if (!item) return 'NOT_FOUND';
    if (item.userId !== userId) return 'FORBIDDEN';
    item.isRead = true;
    return item;
  }

  async markAllRead(userId: string): Promise<{ updatedCount: number }> {
    if (await isDatabaseReachable()) {
      const result = await prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });
      return { updatedCount: result.count };
    }
    let updatedCount = 0;
    for (const n of notificationStore) {
      if (n.userId === userId && !n.isRead) {
        n.isRead = true;
        updatedCount += 1;
      }
    }
    return { updatedCount };
  }
}

export const notificationService = new NotificationService();
export const notificationRoutes: Router = Router();

notificationRoutes.use(authMiddleware);

notificationRoutes.get('/', async (req: Request, res: Response) => {
  const data = await notificationService.listForUser(req.user!.id);
  res.status(200).json({ success: true, data });
});

notificationRoutes.patch('/read-all', async (req: Request, res: Response) => {
  const data = await notificationService.markAllRead(req.user!.id);
  res.status(200).json({ success: true, data });
});

notificationRoutes.patch('/:id/read', async (req: Request, res: Response) => {
  const result = await notificationService.markRead(req.params.id, req.user!.id);
  if (result === 'NOT_FOUND') {
    res.status(404).json({ success: false, message: 'Không tìm thấy thông báo.', code: 'NOT_FOUND' });
    return;
  }
  if (result === 'FORBIDDEN') {
    res.status(403).json({ success: false, message: 'Không có quyền sửa thông báo của người khác.', code: 'FORBIDDEN' });
    return;
  }
  res.status(200).json({ success: true, data: result });
});
