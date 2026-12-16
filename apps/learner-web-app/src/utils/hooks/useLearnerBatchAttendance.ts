'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AttendanceMark,
  getAttendancePercent,
  getLearnerBatchAttendance,
  toDateKey,
} from '@learner/utils/API/AttendanceService';
import {
  extractBatchEndDate,
  extractBatchStartDate,
  VtBatch,
} from '@learner/utils/helpers/vtBatchHelper';

/**
 * The learner's attendance over the whole batch: batch start to the earlier of
 * batch end and today. Reloads whenever the window regains focus.
 */
export const useLearnerBatchAttendance = (batch: VtBatch | null) => {
  const [byDate, setByDate] = useState<Record<string, AttendanceMark> | null>(null);

  const cohortId = batch?.cohortId ?? '';
  const fromDate = extractBatchStartDate(batch);
  const endDate = extractBatchEndDate(batch);

  const load = useCallback(() => {
    const userId = localStorage.getItem('userId');
    const today = toDateKey(new Date());
    const toDate = endDate && endDate < today ? endDate : today;
    // Not started yet (or no dates / ids): 0.00% without calling the API.
    if (!cohortId || !userId || !fromDate || today < fromDate) {
      setByDate({});
      return;
    }
    getLearnerBatchAttendance({ cohortId, userId, fromDate, toDate })
      .then(setByDate)
      .catch((error) => {
        console.error('Failed to load learner attendance:', error);
        setByDate((current) => current ?? {});
      });
  }, [cohortId, fromDate, endDate]);

  useEffect(() => {
    load();
    // Fires when the learner comes back to this tab or window.
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  return {
    byDate,
    loading: byDate === null,
    percent: byDate ? getAttendancePercent(byDate) : 0,
    fromDate,
    endDate,
  };
};
