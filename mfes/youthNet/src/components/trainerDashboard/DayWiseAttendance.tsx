import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Divider, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import { format, isSameDay } from 'date-fns';
import MarkBatchAttendanceModal from './MarkBatchAttendanceModal';
import AttendanceRing from './AttendanceRing';
import ResetBatchAttendanceModal from './ResetBatchAttendanceModal';
import BatchAttendanceOverview from './BatchAttendanceOverview';
import BatchSelectors from './BatchSelectors';
import useTrainerBatchAttendance from './useTrainerBatchAttendance';
import { toAttendanceDate } from '../../services/trainerDashboard/BatchAttendanceService';

const DAY_BOX_WIDTH = '53.6px';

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
  const router = useRouter();
  const {
    centers,
    centerId,
    setCenterId,
    centerBatches,
    batchId,
    setBatchId,
    days,
    selectedDate,
    setSelectedDate,
    getDayPercentage,
    savedMarks,
    markedValues,
    isMarked,
    presentCount,
    isInRange: isInStrip,
    canMark,
    canReset,
    isClosed,
    reloadKey,
    reload,
  } = useTrainerBatchAttendance();
  const [markOpen, setMarkOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);

  // Month label opens the full Day-Wise Attendance page for this batch and day.
  const openAttendancePage = () => {
    router.push({
      pathname: '/trainer-attendance-history',
      query: { centerId, batchId, date: toAttendanceDate(isInStrip ? selectedDate : days[days.length - 1]) },
    });
  };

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
          <BatchSelectors
            centers={centers}
            centerId={centerId}
            onCenterChange={setCenterId}
            batches={centerBatches}
            batchId={batchId}
            onBatchChange={setBatchId}
          />
        </Box>

        <Box
          role="button"
          tabIndex={0}
          onClick={batchId ? openAttendancePage : undefined}
          onKeyDown={(e) => {
            if (batchId && (e.key === 'Enter' || e.key === ' ')) openAttendancePage();
          }}
          sx={{
            order: { xs: 2, md: 4 },
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            color: theme.palette.secondary.main,
            cursor: batchId ? 'pointer' : 'default',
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
            {isClosed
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
      <BatchAttendanceOverview centerId={centerId} batchId={batchId} reloadKey={reloadKey} />

      <MarkBatchAttendanceModal
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        batchId={batchId}
        selectedDate={selectedDate}
        savedMarks={savedMarks || {}}
        onSaved={reload}
      />

      <ResetBatchAttendanceModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        batchId={batchId}
        selectedDate={selectedDate}
        userIds={Object.keys(savedMarks || {})}
        onReset={reload}
      />
    </Box>
  );
};

export default DayWiseAttendance;
