import React, { useEffect, useMemo, useState } from 'react';
import { Box, Grid, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import { format, startOfDay, subDays } from 'date-fns';
import {
  getBatchLearners,
  getLearnerDisplayName,
} from '../../services/myTeachingCenter/LearnerListService';
import { getBatchAttendanceByDate } from '../../services/trainerDashboard/BatchAttendanceService';

// Same rule as SCP: below 32% present (with at least one absence) is low attendance.
const LOW_ATTENDANCE_LIMIT = 32;
const LEARNER_LIMIT = 300;

interface OverviewCardProps {
  label: string;
  value: React.ReactNode;
}

// Same look as SCP's OverviewCard.
const OverviewCard: React.FC<OverviewCardProps> = ({ label, value }) => {
  const theme = useTheme<any>();
  return (
    <Box
      sx={{
        borderRadius: '1rem',
        bgcolor: theme.palette.warning['A400'],
        p: 2,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        minHeight: '6.2rem',
        '@media (max-width: 600px)': { minHeight: '7.4rem' },
      }}
    >
      <Box>
        <Typography sx={{ fontSize: '11px', fontWeight: 600, color: theme.palette.warning['400'] }}>
          {label}
        </Typography>
        <Box sx={{ mt: '4px', color: theme.palette.warning['300'], fontSize: '16px', fontWeight: 500, wordBreak: 'break-word' }}>
          {value}
        </Box>
      </Box>
    </Box>
  );
};

interface BatchAttendanceOverviewProps {
  batchId: string;
  reloadKey: number;
}

// Overview of the selected batch for the last 7 days ending yesterday, as on the SCP dashboard.
const BatchAttendanceOverview: React.FC<BatchAttendanceOverviewProps> = ({ batchId, reloadKey }) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const [centerPercent, setCenterPercent] = useState<string | null>(null);
  const [lowLearners, setLowLearners] = useState<string[]>([]);

  const { fromDate, toDate } = useMemo(() => {
    const yesterday = subDays(startOfDay(new Date()), 1);
    return { fromDate: subDays(yesterday, 6), toDate: yesterday };
  }, []);

  const dateRange =
    format(fromDate, 'MMMM') === format(toDate, 'MMMM')
      ? `(${format(fromDate, 'd')}-${format(toDate, 'd')} ${format(toDate, 'MMMM')})`
      : `(${format(fromDate, 'd MMMM')}-${format(toDate, 'd MMMM')})`;

  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    setCenterPercent(null);
    setLowLearners([]);
    Promise.all([
      getBatchAttendanceByDate(batchId, fromDate, toDate),
      getBatchLearners({ batchCohortId: batchId, limit: LEARNER_LIMIT, offset: 0 }),
    ])
      .then(([byDate, { userDetails }]) => {
        if (cancelled) return;
        const perUser: Record<string, { present: number; absent: number }> = {};
        Object.values(byDate).forEach((marks) =>
          Object.entries(marks).forEach(([userId, mark]) => {
            perUser[userId] ??= { present: 0, absent: 0 };
            perUser[userId][mark === 'present' ? 'present' : 'absent'] += 1;
          })
        );
        const counts = Object.values(perUser);
        const present = counts.reduce((sum, c) => sum + c.present, 0);
        const total = counts.reduce((sum, c) => sum + c.present + c.absent, 0);
        setCenterPercent(total ? ((present / total) * 100).toFixed(2) : '');

        const names: Record<string, string> = {};
        userDetails.forEach((learner: any) => {
          names[learner.userId] = getLearnerDisplayName(learner);
        });
        setLowLearners(
          Object.entries(perUser)
            .filter(([userId, c]) => names[userId] && c.absent > 0 && (c.present / (c.present + c.absent)) * 100 < LOW_ATTENDANCE_LIMIT)
            .map(([userId]) => names[userId])
        );
      })
      .catch((error) => {
        console.error('Error loading attendance overview:', error);
        if (!cancelled) setCenterPercent('');
      });
    return () => {
      cancelled = true;
    };
  }, [batchId, reloadKey, fromDate, toDate]);

  if (!batchId) return null;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '1rem', pt: '1rem' }}>
      <Box>
        <Typography sx={{ color: theme.palette.warning['300'], fontSize: '14px', fontWeight: 500 }}>
          {t('DASHBOARD.OVERVIEW')}
        </Typography>
        <Typography sx={{ color: theme.palette.warning['400'], fontSize: '12px', fontWeight: 500 }}>
          {t('DASHBOARD.LAST_SEVEN_DAYS_RANGE', { date_range: dateRange })}
        </Typography>
      </Box>
      <Grid container spacing={2}>
        <Grid item xs={4}>
          <OverviewCard
            label={t('ATTENDANCE.CENTER_ATTENDANCE')}
            value={
              centerPercent === null
                ? '-'
                : centerPercent
                ? `${centerPercent} %`
                : t('ATTENDANCE.NO_ATTENDANCE')
            }
          />
        </Grid>
        <Grid item xs={8}>
          <OverviewCard
            label={t('ATTENDANCE.LOW_ATTENDANCE_STUDENTS')}
            value={
              lowLearners.length ? (
                <>
                  {lowLearners.slice(0, 2).join(', ')}
                  {lowLearners.length > 2 && (
                    <Box component="span" sx={{ fontSize: '12px', fontWeight: 400, ml: '3px' }}>
                      {`${t('COMMON.AND')} ${lowLearners.length - 2} ${t('COMMON.MORE')}`}
                    </Box>
                  )}
                </>
              ) : (
                t('ATTENDANCE.NO_LEARNER_WITH_LOW_ATTENDANCE')
              )
            }
          />
        </Grid>
      </Grid>
    </Box>
  );
};

export default BatchAttendanceOverview;
