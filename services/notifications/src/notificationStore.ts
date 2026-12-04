export interface Notification {
  notificationId: string;
  accountId: string;
  kind: 'bill-ready' | 'payment-received';
}

export interface QueuedNotification extends Notification {
  queuedAt: string;
}

export class NotificationStore {
  private readonly notifications = new Map<string, QueuedNotification>();

  add(notification: Notification, queuedAt: Date): boolean {
    if (this.notifications.has(notification.notificationId)) {
      return false;
    }
    this.notifications.set(notification.notificationId, { ...notification, queuedAt: queuedAt.toISOString() });
    return true;
  }

  allNewestFirst(): QueuedNotification[] {
    return [...this.notifications.values()].reverse().map((notification) => ({ ...notification }));
  }
}