import { useEffect, useState } from 'react';
import { getAuthToken, getCurrentUser } from '@/services/authApi';
import { AUTH_SESSION_EVENT, CLASSROOM_EVENT, getSelectedClassroom } from '@/services/apiConfig';

/** Keep private notices tied to the current account and classroom, not to the page mount. */
export function useClassroomAnnouncements<T>(fetchAnnouncements: (room: string) => Promise<T[]>) {
  const [announcements, setAnnouncements] = useState<T[]>([]);
  const [announcementStatus, setAnnouncementStatus] = useState('Sign in to view classroom announcements.');
  useEffect(() => {
    let active = true;
    let generation = 0;
    let session: { token: string; room: string } | null = null;
    let pending = false;
    async function refresh() {
      const user = getCurrentUser();
      const token = getAuthToken();
      const room = getSelectedClassroom(user?.classrooms || []);
      if (!token || !user || !['student', 'admin'].includes(user.role) || !room) {
        generation++;
        session = null;
        pending = false;
        setAnnouncements([]);
        setAnnouncementStatus(token && user && ['student', 'admin'].includes(user.role)
          ? 'Join a classroom to view announcements.' : 'Sign in to view classroom announcements.');
        return;
      }
      const changed = !session || session.token !== token || session.room !== room;
      if (changed) {
        session = { token, room };
        setAnnouncements([]);
        setAnnouncementStatus('Loading announcements…');
      } else if (pending) {
        return;
      }
      const request = ++generation;
      pending = true;
      const isCurrent = () => active && request === generation && getAuthToken() === token &&
        getSelectedClassroom(getCurrentUser()?.classrooms || []) === room;
      try {
        const data = await fetchAnnouncements(room);
        if (!isCurrent()) return;
        setAnnouncements(data);
        setAnnouncementStatus(data.length ? '' : 'No active teacher announcements.');
      } catch {
        if (!isCurrent()) return;
        setAnnouncements([]);
        setAnnouncementStatus('Announcements unavailable. Check your classroom sign-in or try again.');
      } finally {
        if (request === generation) pending = false;
      }
    }
    const events = [AUTH_SESSION_EVENT, CLASSROOM_EVENT, 'storage', 'focus', 'online'];
    for (const event of events) window.addEventListener(event, refresh);
    const timer = window.setInterval(refresh, 30000);
    void refresh();
    return () => {
      active = false;
      for (const event of events) window.removeEventListener(event, refresh);
      window.clearInterval(timer);
    };
  }, [fetchAnnouncements]);
  return { announcements, announcementStatus };
}
