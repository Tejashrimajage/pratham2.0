import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Grid, IconButton, InputBase, Menu, MenuItem, Paper, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import KeyboardBackspaceOutlinedIcon from '@mui/icons-material/KeyboardBackspaceOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import ArrowDropDownSharpIcon from '@mui/icons-material/ArrowDropDownSharp';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import Header from '../components/Header';
import withRole from '../components/withRole';
import { TENANT_DATA } from '../utils/app.config';
import { getLoggedInUserRole } from '../utils/helper';
import { YOUTHNET_USER_ROLE } from '../components/youthNet/tempConfigs';
import BatchSelectors from '../components/trainerDashboard/BatchSelectors';
import OverviewCard from '../components/trainerDashboard/OverviewCard';
import AttendanceRangeSelect from '../components/trainerDashboard/AttendanceRangeSelect';
import useTrainerBatchAttendance, { parseBatchDate } from '../components/trainerDashboard/useTrainerBatchAttendance';
import {
  AttendanceRangeOption,
  avgAttendanceColor,
  countByUser,
  countMarkedDays,
  getAttendanceRange,
  getBatchPercent,
  isLowAttendance,
  presentPercent,
} from '../components/trainerDashboard/attendanceRange';
import {
  BatchAttendanceByDate,
  getBatchAttendanceByDate,
} from '../services/trainerDashboard/BatchAttendanceService';
import {
  getBatchLearners,
  getLearnerDisplayName,
  getLearnerStatus,
} from '../services/myTeachingCenter/LearnerListService';

const LEARNER_LIMIT = 300;

type SortOption = 'A_TO_Z' | 'Z_TO_A' | 'HIGH_TO_LOW' | 'LOW_TO_HIGH';

interface TrainerAttendanceOverviewProps {
  initialCenterId?: string;
  initialBatchId?: string;
}

// Attendance Overview for one batch, like SCP's attendance-overview page:
// batch summary for a date range, then each youth's attendance % and classes missed.
const TrainerAttendanceOverview: React.FC<TrainerAttendanceOverviewProps> = ({
  initialCenterId,
  initialBatchId,
}) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const router = useRouter();
  const { centers, centerId, setCenterId, centerBatches, batchId, setBatchId, selectedBatch } =
    useTrainerBatchAttendance({ centerId: initialCenterId, batchId: initialBatchId });

  const [range, setRange] = useState<AttendanceRangeOption>('LAST_7_DAYS');
  const [byDate, setByDate] = useState<BatchAttendanceByDate | null>(null);
  const [learners, setLearners] = useState<any[] | null>(null);
  const [searchWord, setSearchWord] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('A_TO_Z');
  const [sortAnchor, setSortAnchor] = useState<HTMLElement | null>(null);

  const batchStart = parseBatchDate(selectedBatch?.startDate);
  const { fromDate, toDate } = useMemo(
    () => getAttendanceRange(range, batchStart),
    [range, batchStart?.getTime()]
  );

  useEffect(() => {
    if (!batchId) {
      setByDate({});
      setLearners([]);
      return;
    }
    let cancelled = false;
    setLearners(null);
    getBatchLearners({
      batchCohortId: batchId,
      limit: LEARNER_LIMIT,
      offset: 0,
      status: ['in_training', 'dropout'],
    })
      .then(({ userDetails }) => {
        if (!cancelled) setLearners(userDetails);
      })
      .catch(() => {
        if (!cancelled) setLearners([]);
      });
    return () => {
      cancelled = true;
    };
  }, [batchId]);

  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    setByDate(null);
    getBatchAttendanceByDate(batchId, fromDate, toDate)
      .then((result) => {
        if (!cancelled) setByDate(result);
      })
      .catch(() => {
        if (!cancelled) setByDate({});
      });
    return () => {
      cancelled = true;
    };
  }, [batchId, fromDate, toDate]);

  const perUser = useMemo(() => (byDate ? countByUser(byDate) : {}), [byDate]);
  const batchPercent = byDate ? getBatchPercent(perUser) : null;
  const lowLearners = (learners || [])
    .filter((learner) => isLowAttendance(perUser[learner.userId]))
    .map((learner) => getLearnerDisplayName(learner));

  const displayLearners = useMemo(() => {
    const word = searchWord.trim().toLowerCase();
    const list = (learners || []).filter(
      (learner) => !word || getLearnerDisplayName(learner).toLowerCase().includes(word)
    );
    const byName = (a: any, b: any) => getLearnerDisplayName(a).localeCompare(getLearnerDisplayName(b));
    const percentOf = (learner: any) => presentPercent(perUser[learner.userId]) ?? -1;
    return [...list].sort((a, b) => {
      if (sortBy === 'Z_TO_A') return byName(b, a);
      if (sortBy === 'HIGH_TO_LOW') return percentOf(b) - percentOf(a) || byName(a, b);
      if (sortBy === 'LOW_TO_HIGH') return percentOf(a) - percentOf(b) || byName(a, b);
      return byName(a, b);
    });
  }, [learners, searchWord, sortBy, perUser]);

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'A_TO_Z', label: `${t('COMMON.NAMES')}: ${t('COMMON.A_TO_Z')}` },
    { value: 'Z_TO_A', label: `${t('COMMON.NAMES')}: ${t('COMMON.Z_TO_A')}` },
    { value: 'HIGH_TO_LOW', label: `${t('COMMON.ATTENDANCE')}: ${t('COMMON.HIGH_TO_LOW')}` },
    { value: 'LOW_TO_HIGH', label: `${t('COMMON.ATTENDANCE')}: ${t('COMMON.LOW_TO_HIGH')}` },
  ];

  const headerCell = { fontSize: '11px', fontWeight: 500, textAlign: 'center' as const };

  return (
    <Box sx={{ minHeight: '100vh', backgroundColor: theme.palette.warning['A400'] }}>
      <Header />

      {/* Back and title */}
      <Box sx={{ display: 'flex', alignItems: 'center', padding: '15px 20px 5px', color: theme.palette.warning['A200'] }}>
        <KeyboardBackspaceOutlinedIcon cursor="pointer" onClick={() => router.back()} />
        <Typography sx={{ fontSize: '22px', m: '1rem' }}>{t('ATTENDANCE.ATTENDANCE_OVERVIEW')}</Typography>
      </Box>

      {/* Batch, range and summary */}
      <Box sx={{ padding: '20px', background: 'linear-gradient(rgb(255, 253, 247) 0%, rgb(248, 239, 218) 100%)' }}>
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 2, alignItems: { md: 'center' } }}>
          <Box sx={{ display: 'flex', gap: 2, flex: 1 }}>
            <BatchSelectors
              centers={centers}
              centerId={centerId}
              onCenterChange={setCenterId}
              batches={centerBatches}
              batchId={batchId}
              onBatchChange={setBatchId}
            />
          </Box>
          <Box sx={{ flex: 1 }}>
            <AttendanceRangeSelect value={range} onChange={setRange} />
          </Box>
        </Box>

        {range === 'LAST_7_DAYS' && (
          <Typography sx={{ pt: '1rem', color: theme.palette.warning['400'], fontSize: '0.75rem', fontWeight: 500 }}>
            {t('ATTENDANCE.ATTENDANCE_MARKED_OUT_OF_DAYS', { count: byDate ? countMarkedDays(byDate) : 0 })}
          </Typography>
        )}

        <Grid container spacing={2} sx={{ pt: '1rem' }}>
          <Grid item xs={5}>
            <OverviewCard
              label={t('ATTENDANCE.CENTER_ATTENDANCE')}
              value={
                batchPercent === null ? '-' : batchPercent ? `${batchPercent} %` : t('ATTENDANCE.NO_ATTENDANCE')
              }
            />
          </Grid>
          <Grid item xs={7}>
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

      {/* Search and sort */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, padding: '1.5rem 1.2rem 1rem' }}>
        <Paper
          component="form"
          onSubmit={(e) => e.preventDefault()}
          sx={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            borderRadius: '100px',
            background: theme.palette.warning['A700'],
            boxShadow: 'none',
          }}
        >
          <InputBase
            value={searchWord}
            onChange={(e) => setSearchWord(e.target.value)}
            placeholder={`${t('COMMON.SEARCH_STUDENT')}..`}
            inputProps={{ 'aria-label': t('COMMON.SEARCH_STUDENT') }}
            sx={{ flex: 1, fontSize: '14px', color: theme.palette.warning['A200'], px: '10px', ml: 2 }}
          />
          {searchWord ? (
            <IconButton aria-label="clear" onClick={() => setSearchWord('')}>
              <ClearIcon sx={{ color: theme.palette.warning['A200'] }} />
            </IconButton>
          ) : (
            <IconButton aria-label="search" sx={{ p: '10px', color: theme.palette.warning['A200'] }}>
              <SearchIcon />
            </IconButton>
          )}
        </Paper>
        <Button
          variant="outlined"
          size="small"
          endIcon={<ArrowDropDownSharpIcon />}
          onClick={(e) => setSortAnchor(e.currentTarget)}
          sx={{ color: theme.palette.warning['A200'], borderRadius: '10px', fontSize: '14px', flexShrink: 0 }}
        >
          {t('COMMON.SORT_BY')}
        </Button>
        <Menu anchorEl={sortAnchor} open={Boolean(sortAnchor)} onClose={() => setSortAnchor(null)}>
          {sortOptions.map((option) => (
            <MenuItem
              key={option.value}
              selected={sortBy === option.value}
              onClick={() => {
                setSortBy(option.value);
                setSortAnchor(null);
              }}
            >
              {option.label}
            </MenuItem>
          ))}
        </Menu>
      </Box>

      {/* Youth list */}
      <Grid container alignItems="center" sx={{ bgcolor: '#E6E6E6', p: '5px', borderBottom: `1px solid ${theme.palette.warning['A100']}` }}>
        <Grid item xs={6}>
          <Typography sx={{ ...headerCell, textAlign: 'left', pl: '12px' }}>{t('COMMON.LEARNER_NAME')}</Typography>
        </Grid>
        <Grid item xs={3}>
          <Typography sx={headerCell}>{t('COMMON.ATTENDANCE')}</Typography>
        </Grid>
        <Grid item xs={3}>
          <Typography sx={headerCell}>{t('COMMON.CLASS_MISSED')}</Typography>
        </Grid>
      </Grid>

      {learners === null || byDate === null ? (
        <Typography sx={{ p: 3, textAlign: 'center', color: theme.palette.warning['400'] }}>
          {t('COMMON.LOADING')}
        </Typography>
      ) : displayLearners.length === 0 ? (
        <Typography sx={{ p: 3, textAlign: 'center', color: theme.palette.warning['400'] }}>
          {t('COMMON.NO_DATA_FOUND')}
        </Typography>
      ) : (
        <Box sx={{ pb: 4 }}>
          {displayLearners.map((learner) => {
            const count = perUser[learner.userId];
            const percent = Math.floor(presentPercent(count) || 0);
            const isDropout = getLearnerStatus(learner) === 'dropout';
            return (
              <Grid
                container
                key={learner.userId}
                alignItems="center"
                sx={{ p: 2, borderTop: `1px solid ${theme.palette.warning['A100']}` }}
              >
                <Grid item xs={6}>
                  <Typography
                    role="link"
                    onClick={() =>
                      router.push({ pathname: `/youth-details/${learner.userId}`, query: { batchId } })
                    }
                    sx={{ fontSize: '14px', color: theme.palette.secondary.main, cursor: 'pointer', wordBreak: 'break-word' }}
                  >
                    {getLearnerDisplayName(learner)}
                  </Typography>
                  {isDropout && (
                    <Box
                      component="span"
                      sx={{
                        display: 'inline-block',
                        mt: '4px',
                        fontSize: '12px',
                        fontWeight: 500,
                        color: theme.palette.warning['300'],
                        bgcolor: '#FFDAD6',
                        borderRadius: '8px',
                        px: 1,
                        py: '2px',
                      }}
                    >
                      {t('COMMON.DROPPED_OUT')}
                    </Box>
                  )}
                </Grid>
                <Grid item xs={3}>
                  <Typography
                    sx={{
                      fontSize: '1rem',
                      fontWeight: 'bold',
                      textAlign: 'center',
                      color: avgAttendanceColor(theme, percent),
                    }}
                  >
                    {percent}%
                  </Typography>
                </Grid>
                <Grid item xs={3}>
                  <Typography sx={{ fontSize: '1rem', fontWeight: 'bold', textAlign: 'center', color: theme.palette.text.primary }}>
                    {count?.absent || 0}
                  </Typography>
                </Grid>
              </Grid>
            );
          })}
        </Box>
      )}
    </Box>
  );
};

// Waits for the query (centerId, batchId) so the page opens on the dashboard's batch.
const TrainerAttendanceOverviewPage = () => {
  const router = useRouter();

  useEffect(() => {
    if (getLoggedInUserRole() !== YOUTHNET_USER_ROLE.INSTRUCTOR) {
      router.replace('/');
    }
  }, []);

  if (!router.isReady) return null;
  const { centerId, batchId } = router.query;
  return (
    <TrainerAttendanceOverview
      initialCenterId={typeof centerId === 'string' ? centerId : undefined}
      initialBatchId={typeof batchId === 'string' ? batchId : undefined}
    />
  );
};

export async function getStaticProps({ locale }: any) {
  return {
    props: {
      ...(await serverSideTranslations(locale, ['common'])),
    },
  };
}

export default withRole(TENANT_DATA.YOUTHNET)(TrainerAttendanceOverviewPage);
