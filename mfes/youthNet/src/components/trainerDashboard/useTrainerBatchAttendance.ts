import { useEffect, useMemo, useState } from 'react';
import { addDays, differenceInCalendarDays, isSameDay, startOfDay, subDays } from 'date-fns';
import { getTrainerCenters, TrainerCenter } from '../../services/myTeachingCenter/TrainerCentersService';
import { getTrainerTaxonomy } from '../../services/myTeachingCenter/TrainerTaxonomyService';
import { getMyTeachingCenterBatches } from '../../services/myTeachingCenter/BatchListService';
import { MyTeachingCenterBatch } from '../../utils/Interfaces';
import {
  AttendanceMark,
  BatchAttendanceByDate,
  getBatchAttendanceByDate,
  isAttendanceOpen,
  isAttendanceResetOpen,
  toAttendanceDate,
} from '../../services/trainerDashboard/BatchAttendanceService';

// Fallback window when the batch has no start date.
const FALLBACK_DAYS = 30;

// Batch dates: yyyy-MM-dd, dd-MM-yyyy / dd/MM/yyyy, or a full ISO timestamp; read as local dates.
export const parseBatchDate = (raw?: any): Date | null => {
  const value = String(raw?.value ?? raw ?? '').trim();
  if (!value) return null;
  if (value.includes('T')) {
    const date = new Date(value);
    return isNaN(date.getTime()) ? null : startOfDay(date);
  }
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) return new Date(+match[1], +match[2] - 1, +match[3]);
  match = /^(\d{2})[-/](\d{2})[-/](\d{4})/.exec(value);
  return match ? new Date(+match[3], +match[2] - 1, +match[1]) : null;
};

// Every day from batch start to batch end. No end date: up to today.
// No start date: the last 30 days up to the end date (or today).
export const getBatchDays = (batch?: MyTeachingCenterBatch): Date[] => {
  const today = startOfDay(new Date());
  const start = parseBatchDate(batch?.startDate);
  const end = parseBatchDate(batch?.endDate);
  const last = end || (start && start > today ? start : today);
  const first = start || subDays(last, FALLBACK_DAYS - 1);
  const count = Math.max(differenceInCalendarDays(last, first) + 1, 1);
  return Array.from({ length: count }, (_, i) => addDays(first, i));
};

export interface TrainerBatchAttendanceInitial {
  centerId?: string;
  batchId?: string;
  date?: Date;
}

// Last selected batch, kept across page reloads.
const SELECTED_BATCH_KEY = 'trainerSelectedBatchId';

// Center/batch selection, the batch's valid days, the selected day and saved attendance,
// shared by the trainer dashboard and the Day-Wise Attendance page.
const useTrainerBatchAttendance = (initial: TrainerBatchAttendanceInitial = {}) => {
  const [selectedDate, setSelectedDate] = useState(initial.date || new Date());
  const [centers, setCenters] = useState<TrainerCenter[]>([]);
  const [batches, setBatches] = useState<MyTeachingCenterBatch[] | null>(null);
  const [centerId, setCenterId] = useState(initial.centerId || '');
  const [batchId, setBatchId] = useState(initial.batchId || '');
  // Saved marks for the selected batch over its valid days; null while loading.
  const [attendanceByDate, setAttendanceByDate] = useState<BatchAttendanceByDate | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const userId = localStorage.getItem('userId');
    if (!userId) return;
    // A batch from the link wins; otherwise reopen the last selected one.
    const wantedBatchId = initial.batchId || localStorage.getItem(SELECTED_BATCH_KEY) || '';
    if (wantedBatchId) setBatchId(wantedBatchId);
    Promise.all([getTrainerCenters(userId), getTrainerTaxonomy(userId)])
      .then(async ([trainerCenters, taxonomy]) => {
        setCenters(trainerCenters);
        setCenterId((current) =>
          trainerCenters.some((center) => center.id === current) ? current : trainerCenters[0]?.id || ''
        );
        const list = await getMyTeachingCenterBatches(taxonomy.domains, taxonomy.skills);
        // Open on that batch's center.
        const linkedBatch = wantedBatchId && list.find((batch) => batch.cohortId === wantedBatchId);
        if (linkedBatch && linkedBatch.centerId) setCenterId(linkedBatch.centerId);
        setBatches(list);
      })
      .catch((error) => {
        console.error('Error loading trainer centers/batches:', error);
        setBatches([]);
      });
  }, []);

  const centerBatches = useMemo(
    () => (batches || []).filter((batch) => !centerId || batch.centerId === centerId),
    [batches, centerId]
  );
  const selectedBatch = centerBatches.find((batch) => batch.cohortId === batchId);

  // Keep a valid batch selected once batches are loaded.
  useEffect(() => {
    if (batches === null) return;
    if (!centerBatches.some((batch) => batch.cohortId === batchId)) {
      setBatchId(centerBatches[0]?.cohortId || '');
    }
  }, [centerBatches]);

  useEffect(() => {
    if (batches !== null && batchId) localStorage.setItem(SELECTED_BATCH_KEY, batchId);
  }, [batches, batchId]);

  const days = useMemo(
    () => getBatchDays(selectedBatch),
    [selectedBatch?.cohortId, selectedBatch?.startDate, selectedBatch?.endDate]
  );

  // A day outside the batch's days falls back to today (selected only if the batch has it).
  useEffect(() => {
    if (batches === null || (batchId && !selectedBatch)) return;
    if (days.some((day) => isSameDay(day, selectedDate))) return;
    setSelectedDate(new Date());
  }, [days]);

  useEffect(() => {
    if (!batchId) {
      setAttendanceByDate({});
      return;
    }
    let cancelled = false;
    setAttendanceByDate(null);
    getBatchAttendanceByDate(batchId, days[0], days[days.length - 1])
      .then((byDate) => {
        if (!cancelled) setAttendanceByDate(byDate);
      })
      .catch((error) => {
        console.error('Error fetching batch attendance:', error);
        if (!cancelled) setAttendanceByDate({});
      });
    return () => {
      cancelled = true;
    };
  }, [batchId, days, reloadKey]);

  // present % for a day, or null when nothing is marked.
  const getDayPercentage = (day: Date): number | null => {
    const marks = Object.values(attendanceByDate?.[toAttendanceDate(day)] || {});
    if (!marks.length) return null;
    return (marks.filter((mark) => mark === 'present').length / marks.length) * 100;
  };

  const savedMarks: Record<string, AttendanceMark> | null = attendanceByDate
    ? attendanceByDate[toAttendanceDate(selectedDate)] || {}
    : null;
  const markedValues = Object.values(savedMarks || {});
  const isMarked = markedValues.length > 0;
  const presentCount = markedValues.filter((mark) => mark === 'present').length;
  // Nothing to mark or reset when the selected day is outside the batch's days.
  const isInRange = days.some((day) => isSameDay(day, selectedDate));
  const canMark = isInRange && isAttendanceOpen(selectedDate);
  const canReset = isInRange && isMarked && isAttendanceResetOpen(selectedDate);
  const isFuture = startOfDay(selectedDate) > startOfDay(new Date());
  // Past day, inside the batch, no longer open for marking.
  const isClosed = isInRange && savedMarks !== null && !canMark && !isFuture;

  return {
    centers,
    centerId,
    setCenterId,
    centerBatches,
    batchId,
    setBatchId,
    selectedBatch,
    days,
    selectedDate,
    setSelectedDate,
    attendanceByDate,
    getDayPercentage,
    savedMarks,
    markedValues,
    isMarked,
    presentCount,
    isInRange,
    canMark,
    canReset,
    isFuture,
    isClosed,
    reloadKey,
    reload: () => setReloadKey((key) => key + 1),
  };
};

export default useTrainerBatchAttendance;
