import { requestWithMethod } from "./request"

export type NotificationCategory = 'companies' | 'team' | 'billing' | 'security'
export type NotificationFilter = 'all' | 'unread' | 'archived'
export type PlatformNotification = {
  id: string
  category: NotificationCategory
  title: string
  body: string
  href: string | null
  createdAt: number
  readAt: number | null
  archivedAt: number | null
}
export type NotificationPreferences = { companies: boolean; team: boolean; billing: boolean; security: true }
export type NotificationList = {
  notifications: PlatformNotification[]
  total: number
  unread: number
  page: number
  pages: number
  limit: number
  filter: NotificationFilter
  category: NotificationCategory | 'all'
}

/** Personal inbox for authenticated Superadmins, scoped server-side to the session. */
export const notificationClient = {
  count: () => requestWithMethod<{unread:number}>('/api/admin/notifications/count'),
  list: (filter:NotificationFilter='all',category:NotificationCategory|'all'='all',page=1) =>
    requestWithMethod<NotificationList>('/api/admin/notifications?filter='+encodeURIComponent(filter)+
      '&category='+encodeURIComponent(category)+'&page='+encodeURIComponent(String(page))+'&limit=20'),
  preferences: () => requestWithMethod<{preferences:NotificationPreferences}>('/api/admin/notifications/preferences'),
  savePreferences: (settings: Pick<NotificationPreferences, 'companies'|'team'|'billing'>) =>
    requestWithMethod<{preferences:NotificationPreferences}>('/api/admin/notifications/preferences','PATCH',settings),
  update: (id:string, action:'read'|'archive'|'restore') =>
    requestWithMethod<{updated:boolean;unread:number}>('/api/admin/notifications/'+encodeURIComponent(id),'PATCH',{action}),
  bulk: (action:'read_all'|'archive_read') =>
    requestWithMethod<{updated:number;unread:number}>('/api/admin/notifications/bulk','POST',{action}),
}
