import { deleteApi, post } from '@shared-lib';
import { format, startOfDay, subDays } from 'date-fns';
import API_ENDPOINTS from '../../utils/API/APIEndpoints';
import { Role } from '../../utils/app.constant';

export type AttendanceMark = 'present' | 'absent';

// Trainer can mark today and the previous 7 calendar days; older dates are closed.
export const ATTENDANCE_OPEN_DAYS = 7;

export const isAttendanceOpen = (date: Date): boolean => {
  const day = startOfDay(date);
  const today = startOfDay(new Date());
  return day <= today && day >= subDays(today, ATTENDANCE_OPEN_DAYS);
};

// Reset is allowed for a longer window than marking, same as SCP (15 days).
export const ATTENDANCE_RESET_DAYS = 15;

export const isAttendanceResetOpen = (date: Date): boolean => {
  const day = startOfDay(date);
  const today = startOfDay(new Date());
  return day <= today && day >= subDays(today, ATTENDANCE_RESET_DAYS);
};

export const toAttendanceDate = (date: Date) => format(date, 'yyyy-MM-dd');

// Without a limit the backend returns only 20 rows; this covers a batch over the 30-day strip.
const ATTENDANCE_LIST_LIMIT = 10000;

export type BatchAttendanceByDate = Record<string, Record<string, AttendanceMark>>;

// yyyy-MM-dd -> (userId -> saved mark) for one batch over a date range, in one call.
export const getBatchAttendanceByDate = async (
  batchId: string,
  fromDate: Date,
  toDate: Date
): Promise<BatchAttendanceByDate> => {
  const response = await post(API_ENDPOINTS.attendanceList, {
    limit: ATTENDANCE_LIST_LIMIT,
    page: 0,
    filters: {
      fromDate: toAttendanceDate(fromDate),
      toDate: toAttendanceDate(toDate),
      contextId: batchId,
      scope: Role.STUDENT,
      context: 'cohort',
    },
  });
  const rows: any[] = response?.data?.data?.attendanceList || [];
  const byDate: BatchAttendanceByDate = {};
  rows.forEach((row) => {
    if (row?.userId && row?.attendanceDate && (row.attendance === 'present' || row.attendance === 'absent')) {
      const day = String(row.attendanceDate).slice(0, 10);
      (byDate[day] ??= {})[row.userId] = row.attendance;
    }
  });
  return byDate;
};

export const markBatchAttendance = async (
  batchId: string,
  date: Date,
  userAttendance: { userId: string; attendance: AttendanceMark }[]
): Promise<any> => {
  const response = await post(API_ENDPOINTS.attendanceBulk, {
    attendanceDate: toAttendanceDate(date),
    context: 'cohort',
    contextId: batchId,
    userAttendance,
  });
  return response?.data;
};

// Clears the saved attendance of these youth for one day in the batch.
export const resetBatchAttendance = async (
  batchId: string,
  date: Date,
  userIds: string[]
): Promise<any> => {
  const dateStr = toAttendanceDate(date);
  const response = await deleteApi(API_ENDPOINTS.attendanceBulkDelete, {
    attendanceRecords: userIds.map((userId) => ({
      userId,
      contextIds: [batchId],
      date: dateStr,
    })),
  });
  return response?.data;
};
