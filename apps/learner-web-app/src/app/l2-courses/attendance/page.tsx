'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Box, Skeleton, Typography } from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@shared-lib';
import {
  OverallAttendanceCard,
  VtAssessmentShell,
} from '@learner/components/VtAssessment';
import { useLearnerBatchAttendance } from '@learner/utils/hooks/useLearnerBatchAttendance';
import { toDateKey } from '@learner/utils/API/AttendanceService';
import type { VtBatch } from '@learner/utils/helpers/vtBatchHelper';

const COLORS = {
  present: '#1A8825',
  absent: '#BA1A1A',
};

// Outlined tick for present, outlined cross for absent.
const MarkIcon: React.FC<{ mark: 'present' | 'absent'; size?: number }> = ({
  mark,
  size = 22,
}) =>
  mark === 'present' ? (
    <CheckCircleOutlineIcon sx={{ fontSize: size, color: COLORS.present }} />
  ) : (
    <HighlightOffIcon sx={{ fontSize: size, color: COLORS.absent }} />
  );

const monthStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1);

const NavButton: React.FC<{ label: string; onClick: () => void }> = ({
  label,
  onClick,
}) => (
  <Box
    component="button"
    type="button"
    onClick={onClick}
    sx={{
      width: 44,
      height: 44,
      border: 'none',
      background: 'transparent',
      cursor: 'pointer',
      fontSize: '16px',
      color: '#1F1B13',
      borderRadius: '4px',
      '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.05)' },
    }}
  >
    {label}
  </Box>
);

const parseKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

// Learner's full attendance for the batch: overall %, day counts and a month calendar.
const LearnerAttendancePage: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <VtAssessmentShell
      title={t('LEARNER_APP.ATTENDANCE.MY_ATTENDANCE')}
      onBack={() => router.push('/l2-courses')}
    >
      {({ batch }) => <AttendanceBody batch={batch} />}
    </VtAssessmentShell>
  );
};

const AttendanceBody: React.FC<{ batch: VtBatch | null }> = ({ batch }) => {
  const { t } = useTranslation();
  const { byDate, loading, percent, fromDate, endDate } =
    useLearnerBatchAttendance(batch);

  const todayKey = toDateKey(new Date());
  // Batch days: start to end (or to today when there is no end date).
  const batchEndKey = endDate || todayKey;

  // Opens on the batch's latest month so far; any month can be browsed.
  const openKey =
    fromDate && todayKey < fromDate
      ? fromDate
      : batchEndKey < todayKey
      ? batchEndKey
      : todayKey;
  const [month, setMonth] = useState(() => monthStart(parseKey(openKey)));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  useEffect(() => {
    setMonth(monthStart(parseKey(openKey)));
  }, [openKey]);
  const shiftMonth = (delta: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));

  const marks = Object.values(byDate ?? {});
  const presentDays = marks.filter((mark) => mark === 'present').length;
  const absentDays = marks.length - presentDays;

  const weekdays = useMemo(() => {
    const format = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
    // 4 Jan 1970 was a Sunday.
    return Array.from({ length: 7 }, (_, i) =>
      format.format(new Date(1970, 0, 4 + i))
    );
  }, []);

  const legend = [
    { mark: 'present' as const, label: t('LEARNER_APP.ATTENDANCE.PRESENT') },
    { mark: 'absent' as const, label: t('LEARNER_APP.ATTENDANCE.ABSENT') },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {/* Overall card, then the day counts beside it */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          alignItems: { md: 'center' },
          gap: 2,
        }}
      >
        <Box sx={{ flex: { md: '0 1 520px' } }}>
          <OverallAttendanceCard
            percent={percent}
            loading={loading}
            showLink={false}
          />
        </Box>
        <Box sx={{ display: 'flex', gap: 2, flex: { md: '0 0 auto' } }}>
          {[
            {
              label: t('LEARNER_APP.ATTENDANCE.DAYS_PRESENT'),
              value: presentDays,
              color: COLORS.present,
            },
            {
              label: t('LEARNER_APP.ATTENDANCE.DAYS_ABSENT'),
              value: absentDays,
              color: COLORS.absent,
            },
          ].map((item) => (
            <Box
              key={item.label}
              sx={{
                flex: { xs: 1, md: '0 0 180px' },
                p: 2,
                borderRadius: '16px',
                border: '1px solid #EFE6DA',
                bgcolor: '#fff',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
              }}
            >
              <Typography sx={{ fontSize: '13px', color: '#4D4639' }}>
                {item.label}
              </Typography>
              <Typography
                sx={{ fontSize: '22px', fontWeight: 600, color: item.color }}
              >
                {loading ? '-' : item.value}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* Month calendar, full width */}
      <Box
        sx={{
          width: '100%',
          p: { xs: 2, md: 3 },
          borderRadius: '16px',
          background:
            'linear-gradient(rgb(255, 253, 247) 0%, rgb(248, 239, 218) 100%)',
        }}
      >
        {/* Same width as the SCP day-wise calendar, centred */}
        <Box sx={{ maxWidth: '900px', mx: 'auto' }}>
          {loading ? (
            <Skeleton variant="rounded" height={260} />
          ) : (
            <MonthGrid
              month={month}
              onShift={shiftMonth}
              weekdays={weekdays}
              fromDate={fromDate}
              lastKey={batchEndKey}
              todayKey={todayKey}
              selectedKey={selectedKey}
              onSelect={setSelectedKey}
              byDate={byDate}
            />
          )}

          {/* Legend */}
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 2,
              mt: 2,
            }}
          >
            {legend.map((item) => (
              <Box
                key={item.label}
                sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <MarkIcon mark={item.mark} size={18} />
                <Typography sx={{ fontSize: '13px', color: '#4D4639' }}>
                  {item.label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

// One month of the calendar; days outside the batch are faded.
const MonthGrid: React.FC<{
  month: Date;
  onShift: (delta: number) => void;
  weekdays: string[];
  fromDate: string | null;
  lastKey: string;
  todayKey: string;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  byDate: Record<string, 'present' | 'absent'> | null;
}> = ({
  month,
  onShift,
  weekdays,
  fromDate,
  lastKey,
  todayKey,
  selectedKey,
  onSelect,
  byDate,
}) => {
  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0
  ).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: month.getDay() }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)
    ),
  ];
  return (
    <Box>
      {/* « ‹ month › » like the SCP calendar */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          mb: 3,
        }}
      >
        <Box sx={{ display: 'flex', gap: 1 }}>
          <NavButton label="«" onClick={() => onShift(-12)} />
          <NavButton label="‹" onClick={() => onShift(-1)} />
        </Box>
        <Typography sx={{ fontSize: '16px', color: '#1F1B13' }}>
          {month.toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric',
          })}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <NavButton label="›" onClick={() => onShift(1)} />
          <NavButton label="»" onClick={() => onShift(12)} />
        </Box>
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: '8px',
        }}
      >
        {weekdays.map((day, index) => (
          <Typography
            key={`w-${index}`}
            sx={{
              textAlign: 'center',
              fontSize: '16px',
              color: '#1F1B13',
              mb: 1,
            }}
          >
            {day}
          </Typography>
        ))}
        {cells.map((date, index) => {
          if (!date) return <Box key={`b-${index}`} />;
          const key = toDateKey(date);
          const inBatch = !!fromDate && key >= fromDate && key <= lastKey;
          const mark = byDate?.[key];
          const isSelected = key === selectedKey;
          return (
            <Box
              key={key}
              role="button"
              onClick={() => onSelect(key)}
              sx={{
                cursor: 'pointer',
                bgcolor: isSelected ? '#FBBC13' : 'transparent',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '4px',
                height: '70px',
                pt: '8px',
                boxSizing: 'border-box',
                borderRadius: '5px',
                border:
                  key === todayKey ? '2px solid #1E1B16' : '1px solid #D0C5B4',
                opacity: inBatch || isSelected ? 1 : 0.4,
              }}
            >
              <Typography sx={{ fontSize: '16px', color: '#1F1B13' }}>
                {date.getDate()}
              </Typography>
              {inBatch && mark && <MarkIcon mark={mark} />}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

export default LearnerAttendancePage;
