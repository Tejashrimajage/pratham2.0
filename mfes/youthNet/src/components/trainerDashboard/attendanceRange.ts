import { endOfMonth, format, startOfDay, startOfMonth, subDays, subMonths } from 'date-fns';
import { TFunction } from 'next-i18next';
import { BatchAttendanceByDate } from '../../services/trainerDashboard/BatchAttendanceService';

// Same range choices as SCP's date range dropdown (without custom range).
export type AttendanceRangeOption = 'LAST_7_DAYS' | 'AS_OF_TODAY' | 'LAST_MONTH' | 'LAST_SIX_MONTHS';

export const ATTENDANCE_RANGE_OPTIONS: AttendanceRangeOption[] = [
  'LAST_7_DAYS',
  'AS_OF_TODAY',
  'LAST_MONTH',
  'LAST_SIX_MONTHS',
];

// "As of today" covers the whole batch; without a start date, the last 12 months.
export const getAttendanceRange = (option: AttendanceRangeOption, batchStart?: Date | null) => {
  const today = startOfDay(new Date());
  const yesterday = subDays(today, 1);
  const lastMonthEnd = startOfDay(endOfMonth(subMonths(today, 1)));
  switch (option) {
    case 'AS_OF_TODAY':
      return { fromDate: batchStart || subMonths(today, 12), toDate: today };
    case 'LAST_MONTH':
      return { fromDate: startOfMonth(subMonths(today, 1)), toDate: lastMonthEnd };
    case 'LAST_SIX_MONTHS':
      return { fromDate: startOfMonth(subMonths(today, 6)), toDate: lastMonthEnd };
    default:
      return { fromDate: subDays(yesterday, 6), toDate: yesterday };
  }
};

// "(4-10 December)" style range text, as in SCP.
export const formatLastSevenDays = () => {
  const { fromDate, toDate } = getAttendanceRange('LAST_7_DAYS');
  return format(fromDate, 'MMMM') === format(toDate, 'MMMM')
    ? `(${format(fromDate, 'd')}-${format(toDate, 'd')} ${format(toDate, 'MMMM')})`
    : `(${format(fromDate, 'd MMMM')}-${format(toDate, 'd MMMM')})`;
};

export const getAttendanceRangeLabel = (t: TFunction, option: AttendanceRangeOption) => {
  switch (option) {
    case 'AS_OF_TODAY':
      return t('DASHBOARD.AS_OF_TODAY_DATE', { day_date: `(${format(new Date(), 'd MMMM')})` });
    case 'LAST_MONTH':
      return t('COMMON.LAST_MONTH');
    case 'LAST_SIX_MONTHS':
      return t('COMMON.LAST_SIX_MONTHS');
    default:
      return t('DASHBOARD.LAST_SEVEN_DAYS_RANGE', { date_range: formatLastSevenDays() });
  }
};

export interface UserAttendanceCount {
  present: number;
  absent: number;
}

// userId -> present/absent day counts over the loaded range.
export const countByUser = (byDate: BatchAttendanceByDate): Record<string, UserAttendanceCount> => {
  const perUser: Record<string, UserAttendanceCount> = {};
  Object.values(byDate).forEach((marks) =>
    Object.entries(marks).forEach(([userId, mark]) => {
      perUser[userId] ??= { present: 0, absent: 0 };
      perUser[userId][mark === 'present' ? 'present' : 'absent'] += 1;
    })
  );
  return perUser;
};

export const presentPercent = (count?: UserAttendanceCount): number | null => {
  const total = (count?.present || 0) + (count?.absent || 0);
  return total ? (count!.present / total) * 100 : null;
};

// Same rule as SCP: below 32% present (with at least one absence) is low attendance.
export const LOW_ATTENDANCE_LIMIT = 32;

export const isLowAttendance = (count?: UserAttendanceCount) =>
  !!count && count.absent > 0 && (presentPercent(count) ?? 100) < LOW_ATTENDANCE_LIMIT;

// Batch present % over all marks in the range; '' when nothing is marked.
export const getBatchPercent = (perUser: Record<string, UserAttendanceCount>): string => {
  const counts = Object.values(perUser);
  const present = counts.reduce((sum, c) => sum + c.present, 0);
  const total = counts.reduce((sum, c) => sum + c.present + c.absent, 0);
  return total ? ((present / total) * 100).toFixed(2) : '';
};

// Days in the range that have any attendance marked for the batch.
export const countMarkedDays = (byDate: BatchAttendanceByDate) =>
  Object.values(byDate).filter((marks) => Object.keys(marks).length > 0).length;

// Text colour for a youth's attendance %, same bands as SCP's attendance overview list.
export const avgAttendanceColor = (theme: any, percent: number) => {
  if (percent < LOW_ATTENDANCE_LIMIT) return theme.palette.error.main;
  if (percent <= 66) return theme.palette.action.activeChannel;
  return theme.palette.success.main;
};
