import { create } from 'zustand';
import type { Notification } from '../types';
import { notificationService } from '../services/notificationService';
import { invitationService } from '../services/invitationService';
import { getAuthToken } from '../api/axiosClient';
import { findMatchingInviteNotificationIds } from '../utils/invitationStatus';

interface NotificationState {
  notifications: Notification[];
  filteredNotifications: Notification[];
  unreadCount: number;
  pendingInvitationsCount: number;
  isLoading: boolean;

  fetchNotifications: (group?: string, unread?: boolean) => Promise<void>;
  fetchUnreadCount: () => Promise<void>;
  fetchPendingInvitationsCount: () => Promise<void>;
  setPendingInvitationsCount: (count: number) => void;
  markAsRead: (id: string) => Promise<void>;
  markInvitationNotificationsAsRead: (invitationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  addNotification: (notification: Notification) => void;
}

/**
 * Chuẩn hóa 1 thông báo từ API.
 * Backend cũ gửi trạng thái đã đọc dưới khóa "read" (Jackson đổi tên getter isRead()),
 * khiến `n.isRead` luôn undefined -> mọi thông báo bị coi là chưa đọc mãi.
 * Chấp nhận cả "isRead" lẫn "read" để chạy đúng với mọi phiên bản backend.
 */
export function normalizeNotification(raw: any): Notification {
  return {
    ...raw,
    id: String(raw?.id ?? ''),
    isRead: Boolean(raw?.isRead ?? raw?.read ?? false),
    createdAt: raw?.createdAt ?? '',
  };
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  filteredNotifications: [],
  unreadCount: 0,
  pendingInvitationsCount: 0,
  isLoading: false,

  fetchNotifications: async (group?: string, unread?: boolean) => {
    if (!getAuthToken()) {
      set({ notifications: [], filteredNotifications: [], unreadCount: 0, isLoading: false });
      return;
    }
    set({ isLoading: true });
    try {
      const res = await notificationService.getNotifications({ group, unread, page: 1, size: 50 });
      const items = res?.data?.content || (res?.data as any) || [];
      const list = (Array.isArray(items) ? items : []).map(normalizeNotification);
      if (group || unread) {
        set({
          filteredNotifications: list,
          isLoading: false,
        });
      } else {
        set({
          notifications: list,
          filteredNotifications: list,
          isLoading: false,
        });
        await get().fetchUnreadCount();
      }
    } catch {
      set({ isLoading: false });
    }
  },

  fetchUnreadCount: async () => {
    if (!getAuthToken()) {
      set({ unreadCount: 0 });
      return;
    }
    try {
      const res = await notificationService.getUnreadCount();
      const count = res?.data?.count ?? 0;
      set({ unreadCount: count });
    } catch {
      // silent catch for polling
    }
  },

  fetchPendingInvitationsCount: async () => {
    if (!getAuthToken()) {
      set({ pendingInvitationsCount: 0 });
      return;
    }
    try {
      const res = await invitationService.getMyInvitations();
      const list = Array.isArray(res?.data) ? res.data : [];
      const pendingCount = list.filter(
        (inv: any) => String(inv?.status || 'PENDING').toUpperCase() === 'PENDING',
      ).length;
      set({ pendingInvitationsCount: pendingCount });
    } catch {
      // silent catch for polling
    }
  },

  setPendingInvitationsCount: (count: number) => {
    set({ pendingInvitationsCount: Math.max(0, count) });
  },

  markInvitationNotificationsAsRead: async (invitationId: string) => {
    const matchingIds = findMatchingInviteNotificationIds(get().notifications, invitationId);
    for (const id of matchingIds) {
      await get().markAsRead(id);
    }
    await get().fetchUnreadCount();
  },

  markAsRead: async (id: string) => {
    const existing = get().notifications.find((n) => n.id === id)
      || get().filteredNotifications.find((n) => n.id === id);
    if (existing?.isRead) {
      return;
    }
    set((state) => {
      const target = state.notifications.find((n) => n.id === id)
        || state.filteredNotifications.find((n) => n.id === id);
      const shouldDecrement = target ? !target.isRead : true;
      const updated = state.notifications.map((n) =>
        n.id === id ? { ...n, isRead: true } : n,
      );
      const updatedFiltered = state.filteredNotifications.map((n) =>
        n.id === id ? { ...n, isRead: true } : n,
      );
      return {
        notifications: updated,
        filteredNotifications: updatedFiltered,
        unreadCount: shouldDecrement ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
      };
    });
    try {
      await notificationService.markAsRead(id);
    } catch {
      // ignore
    }
  },

  markAllAsRead: async () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
      filteredNotifications: state.filteredNotifications.map((n) => ({ ...n, isRead: true })),
      unreadCount: 0,
    }));
    try {
      await notificationService.markAllAsRead();
    } catch {
      // ignore
    }
  },

  addNotification: (notification: Notification) =>
    set((state) => {
      const updated = [notification, ...state.notifications];
      return {
        notifications: updated,
        filteredNotifications: [notification, ...state.filteredNotifications],
        unreadCount: state.unreadCount + (notification.isRead ? 0 : 1),
      };
    }),
}));
