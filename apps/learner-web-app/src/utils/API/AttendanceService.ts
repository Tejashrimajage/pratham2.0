import { post } from '@shared-lib';
import { API_ENDPOINTS } from './EndUrls';

export type AttendanceMark = 'present' | 'absent';

const PAGE_LIMIT = 300;
// Safety stop for paging; 20 pages of 300 is far beyond one batch.
const MAX_PAGES = 20;

/** Local date as `YYYY-MM-DD` (not toISOString, which shifts to UTC). */
export const toDateKey = (date: Date): string => {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

/**
 * One learner's attendance in one batch between two `YYYY-MM-DD` dates (inclusive),
 * as date -> mark. Fetches every page; other statuses and out-of-range dates are dropped.
 */
export const getLearnerBatchAttendance = async ({
  cohortId,
  userId,
  fromDate,
  toDate,
}: {
  cohortId: string;
  userId: string;
  fromDate: string;
  toDate: string;
}): Promise<Record<string, AttendanceMark>> => {
  const byDate: Record<string, AttendanceMark> = {};
  let received = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await post(API_ENDPOINTS.attendanceList, {
      limit: PAGE_LIMIT,
      page,
      filters: {
        context: 'cohort',
        contextId: cohortId,
        scope: 'Learner',
        userId,
        fromDate,
        toDate,
      },
    });
    const data = response?.data?.data ?? response?.data?.result ?? {};
    const rows: any[] = Array.isArray(data?.attendanceList) ? data.attendanceList : [];
    const total = Number(data?.totalCount ?? data?.count ?? 0);
    const before = Object.keys(byDate).length;
    rows.forEach((row) => {
      const day = String(row?.attendanceDate ?? '').slice(0, 10);
      if (day < fromDate || day > toDate) return;
      if (row?.attendance === 'present' || row?.attendance === 'absent') {
        byDate[day] = row.attendance;
      }
    });
    received += rows.length;
    // Stop when the count is reached, a page is short, or a page adds nothing new.
    if (!rows.length || rows.length < PAGE_LIMIT || received >= total) break;
    if (Object.keys(byDate).length === before) break;
  }
  return byDate;
};

/** Present % over marked days only, rounded to 2 decimals; 0 with no marks. */
export const getAttendancePercent = (byDate: Record<string, AttendanceMark>): number => {
  const marks = Object.values(byDate);
  const present = marks.filter((mark) => mark === 'present').length;
  const total = marks.length;
  return total ? Math.round((present / total) * 10000) / 100 : 0;
};
