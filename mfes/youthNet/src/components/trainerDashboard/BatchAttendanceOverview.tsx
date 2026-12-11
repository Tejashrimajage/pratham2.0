import React, { useEffect, useMemo, useState } from 'react';
import { Box, Grid, Typography } from '@mui/material';
import EastIcon from '@mui/icons-material/East';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import {
  getBatchLearners,
  getLearnerDisplayName,
} from '../../services/myTeachingCenter/LearnerListService';
import { getBatchAttendanceByDate } from '../../services/trainerDashboard/BatchAttendanceService';
import OverviewCard from './OverviewCard';
import {
  countByUser,
  formatLastSevenDays,
  getAttendanceRange,
  getBatchPercent,
  isLowAttendance,
} from './attendanceRange';

const LEARNER_LIMIT = 300;

interface BatchAttendanceOverviewProps {
  centerId: string;
  batchId: string;
  reloadKey: number;
}

// Overview of the selected batch for the last 7 days ending yesterday, as on the SCP dashboard.
const BatchAttendanceOverview: React.FC<BatchAttendanceOverviewProps> = ({ centerId, batchId, reloadKey }) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const router = useRouter();
  const [centerPercent, setCenterPercent] = useState<string | null>(null);
  const [lowLearners, setLowLearners] = useState<string[]>([]);

  const { fromDate, toDate } = useMemo(() => getAttendanceRange('LAST_7_DAYS'), []);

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
        const perUser = countByUser(byDate);
        setCenterPercent(getBatchPercent(perUser));
        setLowLearners(
          userDetails
            .filter((learner: any) => isLowAttendance(perUser[learner.userId]))
            .map((learner: any) => getLearnerDisplayName(learner))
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
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
        <Box>
          <Typography sx={{ color: theme.palette.warning['300'], fontSize: '14px', fontWeight: 500 }}>
            {t('DASHBOARD.OVERVIEW')}
          </Typography>
          <Typography sx={{ color: theme.palette.warning['400'], fontSize: '12px', fontWeight: 500 }}>
            {t('DASHBOARD.LAST_SEVEN_DAYS_RANGE', { date_range: formatLastSevenDays() })}
          </Typography>
        </Box>
        <Box
          role="link"
          onClick={() =>
            router.push({ pathname: '/trainer-attendance-overview', query: { centerId, batchId } })
          }
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            cursor: 'pointer',
            color: theme.palette.secondary.main,
            fontSize: '14px',
            fontWeight: 500,
            whiteSpace: 'nowrap',
          }}
        >
          {t('DASHBOARD.MORE_DETAILS')}
          <EastIcon fontSize="inherit" />
        </Box>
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
