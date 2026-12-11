import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Divider, FormControl, InputLabel, MenuItem, Select, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import { useTranslation } from 'next-i18next';
import { addDays, differenceInCalendarDays, format, isSameDay, startOfDay, subDays } from 'date-fns';
import { getTrainerCenters, TrainerCenter } from '../../services/myTeachingCenter/TrainerCentersService';
import { getTrainerTaxonomy } from '../../services/myTeachingCenter/TrainerTaxonomyService';
import { getMyTeachingCenterBatches } from '../../services/myTeachingCenter/BatchListService';
import { MyTeachingCenterBatch } from '../../utils/Interfaces';
import MarkBatchAttendanceModal from './MarkBatchAttendanceModal';
import AttendanceRing from './AttendanceRing';
import ResetBatchAttendanceModal from './ResetBatchAttendanceModal';
import BatchAttendanceOverview from './BatchAttendanceOverview';
import {
  AttendanceMark,
  BatchAttendanceByDate,
  getBatchAttendanceByDate,
  toAttendanceDate,
  isAttendanceOpen,
  isAttendanceResetOpen,
} from '../../services/trainerDashboard/BatchAttendanceService';

// The strip shows at most 30 days.
const DAYS_LIMIT = 30;
const DAY_BOX_WIDTH = '53.6px';

// Batch dates: yyyy-MM-dd, dd-MM-yyyy / dd/MM/yyyy, or a full ISO timestamp; read as local dates.
const parseBatchDate = (raw?: any): Date | null => {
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

// Days from batch start to batch end, at most 30: the first 30 days of the batch,
// sliding forward once today passes them. No dates: the last 30 days.
const getStripDays = (batch?: MyTeachingCenterBatch): Date[] => {
  const today = startOfDay(new Date());
  const start = parseBatchDate(batch?.startDate);
  const end = parseBatchDate(batch?.endDate);
  let last = start && addDays(start, DAYS_LIMIT - 1) > today ? addDays(start, DAYS_LIMIT - 1) : today;
  if (end && end < last) last = end;
  let first = subDays(last, DAYS_LIMIT - 1);
  if (start && start > first) first = start;
  const count = Math.max(differenceInCalendarDays(last, first) + 1, 1);
  return Array.from({ length: count }, (_, i) => addDays(first, i));
};

const selectSx = {
  flex: { xs: 1, md: 'none' },
  minWidth: 0,
  width: { md: '190px' },
  '& .MuiOutlinedInput-root': { backgroundColor: '#FFFFFF' },
  '& .MuiSelect-select': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
};

const summaryButtonSx = (theme: any, minWidth: string) => ({
  minWidth,
  height: '2.5rem',
  padding: theme.spacing(1),
  fontWeight: 500,
  '&.Mui-disabled': { backgroundColor: theme.palette.primary.main, opacity: 0.5 },
});

// Day-Wise Attendance section of the Trainer dashboard: pick a batch and day, then mark attendance.
const DayWiseAttendance: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [centers, setCenters] = useState<TrainerCenter[]>([]);
  const [batches, setBatches] = useState<MyTeachingCenterBatch[]>([]);
  const [centerId, setCenterId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [markOpen, setMarkOpen] = useState(false);
  // Saved marks for the selected batch over the whole strip; null while loading.
  const [attendanceByDate, setAttendanceByDate] = useState<BatchAttendanceByDate | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [resetOpen, setResetOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const userId = localStorage.getItem('userId');
    if (!userId) return;
    Promise.all([getTrainerCenters(userId), getTrainerTaxonomy(userId)])
      .then(async ([trainerCenters, taxonomy]) => {
        setCenters(trainerCenters);
        setCenterId(trainerCenters[0]?.id || '');
        setBatches(await getMyTeachingCenterBatches(taxonomy.domains, taxonomy.skills));
      })
      .catch((error) => console.error('Error loading trainer centers/batches:', error));
  }, []);

  const centerBatches = useMemo(
    () => batches.filter((batch) => !centerId || batch.centerId === centerId),
    [batches, centerId]
  );

  const selectedBatch = centerBatches.find((batch) => batch.cohortId === batchId);
  const days = useMemo(
    () => getStripDays(selectedBatch),
    [selectedBatch?.cohortId, selectedBatch?.startDate, selectedBatch?.endDate]
  );

  // A day picked outside the new strip falls back to today (highlighted only if the strip has it).
  useEffect(() => {
    if (days.some((day) => isSameDay(day, selectedDate))) return;
    setSelectedDate(new Date());
  }, [days]);

  // Keep a valid batch selected when the center or batch list changes.
  useEffect(() => {
    if (!centerBatches.some((batch) => batch.cohortId === batchId)) {
      setBatchId(centerBatches[0]?.cohortId || '');
    }
  }, [centerBatches]);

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
  // Nothing to mark or reset when the selected day is outside the batch's strip.
  const isInStrip = days.some((day) => isSameDay(day, selectedDate));
  const canMark = isInStrip && isAttendanceOpen(selectedDate);
  const canReset = isInStrip && isMarked && isAttendanceResetOpen(selectedDate);

  // Scroll the selected day into view when the strip changes.
  useEffect(() => {
    const container = scrollRef.current;
    const selectedBox = selectedRef.current;
    if (!container || !selectedBox) return;
    container.scrollTo({
      left: selectedBox.offsetLeft - container.offsetWidth / 2 + selectedBox.offsetWidth / 2,
    });
  }, [days]);

  return (
    <Box
      sx={{
        background: 'linear-gradient(rgb(255, 253, 247) 0%, rgb(248, 239, 218) 100%)',
        padding: '1.5rem 1.2rem 1rem',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          // Narrow: title + month on one row, Center/Batch side by side below. Wide: all in one row.
          columnGap: 2,
          rowGap: 2.5,
        }}
      >
        <Typography
          variant="h2"
          sx={{
            flex: 1,
            order: 1,
            fontSize: '14px',
            fontWeight: 500,
            color: theme.palette.warning['300'],
          }}
        >
          {t('DASHBOARD.DAY_WISE_ATTENDANCE')}
        </Typography>

        <Box
          sx={{
            order: 3,
            display: 'flex',
            gap: 2,
            width: { xs: '100%', md: 'auto' },
          }}
        >
          <FormControl sx={selectSx} disabled={centers.length <= 1}>
            <InputLabel id="trainer-dashboard-center">{t('COMMON.CENTER')}</InputLabel>
            <Select
              labelId="trainer-dashboard-center"
              label={t('COMMON.CENTER')}
              value={centerId}
              onChange={(e) => setCenterId(e.target.value)}
            >
              {centers.map((center) => (
                <MenuItem key={center.id} value={center.id}>
                  {center.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl sx={selectSx} disabled={centerBatches.length === 0}>
            <InputLabel id="trainer-dashboard-batch">{t('DASHBOARD.BATCH')}</InputLabel>
            <Select
              labelId="trainer-dashboard-batch"
              label={t('DASHBOARD.BATCH')}
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
            >
              {centerBatches.map((batch) => (
                <MenuItem key={batch.cohortId} value={batch.cohortId}>
                  {batch.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        <Box
          sx={{
            order: { xs: 2, md: 4 },
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            color: theme.palette.secondary.main,
          }}
        >
          <Typography sx={{ fontSize: '14px', fontWeight: 500 }}>
            {format(isInStrip ? selectedDate : days[days.length - 1], 'MMMM')}
          </Typography>
          <CalendarMonthOutlinedIcon sx={{ fontSize: '18px' }} />
        </Box>
      </Box>

      <Box ref={scrollRef} sx={{ mt: 1.5, overflowX: 'auto', position: 'relative' }}>
        <Box sx={{ width: 'max-content', pb: 1 }}>
          {/* weekday row */}
          <Box sx={{ display: 'flex', gap: '0.5rem', py: '0.75em' }}>
            {days.map((day) => (
              <Typography
                key={`label-${day.toISOString()}`}
                sx={{
                  width: DAY_BOX_WIDTH,
                  flexShrink: 0,
                  textAlign: 'center',
                  fontSize: '11px',
                  fontWeight: 500,
                  color: isSameDay(day, new Date()) ? '#1e1b16' : '#7c766f',
                }}
              >
                {isSameDay(day, new Date()) ? t('DASHBOARD.TODAY') : format(day, 'EEEEE')}
              </Typography>
            ))}
          </Box>

          {/* day boxes */}
          <Box sx={{ display: 'flex', gap: '0.5rem' }}>
            {days.map((day) => {
              const isSelected = isSameDay(day, selectedDate);
              return (
                <Box
                  key={day.toISOString()}
                  ref={isSelected ? selectedRef : undefined}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={format(day, 'EEEE d MMMM yyyy')}
                  onClick={() => setSelectedDate(day)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedDate(day);
                  }}
                  sx={{
                    width: DAY_BOX_WIDTH,
                    flexShrink: 0,
                    boxSizing: 'border-box',
                    height: '4rem',
                    padding: '10px',
                    border: '1px solid',
                    borderColor: theme.palette.warning['A100'],
                    borderRadius: '4px',
                    cursor: 'pointer',
                    transition: '0.25s ease-out',
                    backgroundColor: isSelected ? theme.palette.primary.main : 'transparent',
                    '&:hover': {
                      backgroundColor: isSelected
                        ? theme.palette.primary.main
                        : theme.palette.action.hover,
                    },
                  }}
                >
                  <Typography
                    sx={{
                      textAlign: 'center',
                      fontSize: '14px',
                      lineHeight: 1,
                      color: theme.palette.warning['300'],
                    }}
                  >
                    {format(day, 'd')}
                  </Typography>
                  {/* Grey "event scheduled" ring until marked (L2 has no sessions), then green present / red absent. */}
                  <Box sx={{ width: '25px', mx: 'auto', mt: '3px' }}>
                    <AttendanceRing percentage={getDayPercentage(day)} />
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>

      {/* Attendance summary bar, as on the teacher dashboard. */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 2,
          padding: '1rem',
          borderRadius: '1rem',
          bgcolor: '#4A4640',
          margin: '15px 0',
        }}
      >
        {isMarked ? (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Box sx={{ width: '24px', flexShrink: 0 }}>
              <AttendanceRing percentage={(presentCount / markedValues.length) * 100} background />
            </Box>
            <Box>
              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#F4F4F4' }}>
                {t('DASHBOARD.PERCENT_ATTENDANCE', {
                  percent_students: ((presentCount / markedValues.length) * 100).toFixed(2),
                })}
              </Typography>
              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#F4F4F4' }}>
                {t('DASHBOARD.PRESENT_STUDENTS', {
                  present_students: presentCount,
                  total_students: markedValues.length,
                })}
              </Typography>
            </Box>
          </Box>
        ) : (
          <Typography sx={{ color: theme.palette.warning['A400'], fontSize: '0.8rem' }}>
            {isInStrip && savedMarks !== null && !canMark && startOfDay(selectedDate) < startOfDay(new Date())
              ? t('DASHBOARD.ATTENDANCE_CLOSED')
              : t('DASHBOARD.NOT_MARKED')}
          </Typography>
        )}
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="contained"
            color="primary"
            disabled={!batchId || !canReset}
            onClick={() => setResetOpen(true)}
            sx={summaryButtonSx(theme, '84px')}
          >
            {t('MANAGER_OVERVIEW.RESET')}
          </Button>
          <Button
            variant="contained"
            color="primary"
            disabled={!batchId || savedMarks === null || !canMark}
            onClick={() => setMarkOpen(true)}
            sx={summaryButtonSx(theme, '100px')}
          >
            {isMarked ? t('COMMON.MODIFY') : t('COMMON.MARK')}
          </Button>
        </Box>
      </Box>

      {batchId && <Divider sx={{ borderBottomWidth: '0.1rem', mt: '1rem' }} />}
      <BatchAttendanceOverview batchId={batchId} reloadKey={reloadKey} />

      <MarkBatchAttendanceModal
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        batchId={batchId}
        selectedDate={selectedDate}
        savedMarks={savedMarks || {}}
        onSaved={() => setReloadKey((key) => key + 1)}
      />

      <ResetBatchAttendanceModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        batchId={batchId}
        selectedDate={selectedDate}
        userIds={Object.keys(savedMarks || {})}
        onReset={() => setReloadKey((key) => key + 1)}
      />
    </Box>
  );
};

export default DayWiseAttendance;
