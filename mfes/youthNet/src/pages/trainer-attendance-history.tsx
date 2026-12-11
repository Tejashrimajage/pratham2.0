import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  IconButton,
  InputBase,
  Menu,
  MenuItem,
  Paper,
  Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import KeyboardBackspaceOutlinedIcon from '@mui/icons-material/KeyboardBackspaceOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import ArrowDropDownSharpIcon from '@mui/icons-material/ArrowDropDownSharp';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CancelIcon from '@mui/icons-material/Cancel';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { format, startOfMonth } from 'date-fns';
import Header from '../components/Header';
import withRole from '../components/withRole';
import { TENANT_DATA } from '../utils/app.config';
import { getLoggedInUserRole } from '../utils/helper';
import { YOUTHNET_USER_ROLE } from '../components/youthNet/tempConfigs';
import BatchSelectors from '../components/trainerDashboard/BatchSelectors';
import BatchMonthCalendar from '../components/trainerDashboard/BatchMonthCalendar';
import MarkBatchAttendanceModal from '../components/trainerDashboard/MarkBatchAttendanceModal';
import useTrainerBatchAttendance from '../components/trainerDashboard/useTrainerBatchAttendance';
import { parseBatchDate } from '../components/trainerDashboard/useTrainerBatchAttendance';
import {
  getBatchLearners,
  getLearnerDisplayName,
  getLearnerStatus,
} from '../services/myTeachingCenter/LearnerListService';

const LEARNER_LIMIT = 300;

type SortOption = 'A_TO_Z' | 'Z_TO_A' | 'PRESENT' | 'ABSENT';

interface TrainerAttendanceHistoryProps {
  initialCenterId?: string;
  initialBatchId?: string;
  initialDate?: Date;
}

// Day-Wise Attendance page for trainers, like the teacher app's attendance history:
// month calendar (only the batch's days are active), day status, and the batch's youth list.
const TrainerAttendanceHistory: React.FC<TrainerAttendanceHistoryProps> = ({
  initialCenterId,
  initialBatchId,
  initialDate,
}) => {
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
    isInRange,
    canMark,
    isFuture,
    isClosed,
    reload,
  } = useTrainerBatchAttendance({ centerId: initialCenterId, batchId: initialBatchId, date: initialDate });

  const [month, setMonth] = useState(startOfMonth(initialDate || new Date()));
  const [learners, setLearners] = useState<any[] | null>(null);
  const [searchWord, setSearchWord] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('A_TO_Z');
  const [sortAnchor, setSortAnchor] = useState<HTMLElement | null>(null);
  const [markOpen, setMarkOpen] = useState(false);

  // Follow the selected day to its month (e.g. after a batch change).
  useEffect(() => {
    setMonth(startOfMonth(isInRange ? selectedDate : days[days.length - 1]));
  }, [selectedDate, days]);

  useEffect(() => {
    if (!batchId) {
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
      .catch((error) => {
        console.error('Error fetching batch learners:', error);
        if (!cancelled) setLearners([]);
      });
    return () => {
      cancelled = true;
    };
  }, [batchId]);

  const displayLearners = useMemo(() => {
    const word = searchWord.trim().toLowerCase();
    const list = (learners || []).filter(
      (learner) => !word || getLearnerDisplayName(learner).toLowerCase().includes(word)
    );
    const byName = (a: any, b: any) => getLearnerDisplayName(a).localeCompare(getLearnerDisplayName(b));
    const markRank = (learner: any, first: string) => (savedMarks?.[learner.userId] === first ? 0 : 1);
    return [...list].sort((a, b) => {
      if (sortBy === 'Z_TO_A') return byName(b, a);
      if (sortBy === 'PRESENT' || sortBy === 'ABSENT') {
        const first = sortBy === 'PRESENT' ? 'present' : 'absent';
        return markRank(a, first) - markRank(b, first) || byName(a, b);
      }
      return byName(a, b);
    });
  }, [learners, searchWord, sortBy, savedMarks]);

  const statusText = (() => {
    if (isMarked) {
      return t('DASHBOARD.PERCENT_ATTENDANCE', {
        percent_students: ((presentCount / markedValues.length) * 100).toFixed(2),
      });
    }
    if (isInRange && isFuture) return t('DASHBOARD.FUTURE_DATE_CANT_MARK');
    if (isClosed) return t('DASHBOARD.ATTENDANCE_CLOSED');
    return t('DASHBOARD.NOT_MARKED');
  })();

  const markDisabled = !batchId || savedMarks === null || !canMark;

  const sortOptions: { value: SortOption; label: string }[] = [
    { value: 'A_TO_Z', label: `${t('COMMON.NAMES')}: ${t('COMMON.A_TO_Z')}` },
    { value: 'Z_TO_A', label: `${t('COMMON.NAMES')}: ${t('COMMON.Z_TO_A')}` },
    { value: 'PRESENT', label: `${t('COMMON.ATTENDANCE')}: ${t('ATTENDANCE.PRESENT')}` },
    { value: 'ABSENT', label: `${t('COMMON.ATTENDANCE')}: ${t('ATTENDANCE.ABSENT')}` },
  ];

  const markCell = (label: string, filled: boolean, Filled: any, Outline: any, color: string, dimmed: boolean) => (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '48px' }}>
      {filled ? (
        <Filled sx={{ color: dimmed ? theme.palette.warning['400'] : color, fontSize: '22px' }} />
      ) : (
        <Outline sx={{ color: theme.palette.warning['400'], fontSize: '22px' }} />
      )}
      <Typography sx={{ fontSize: '11px', color: theme.palette.warning['400'] }}>{label}</Typography>
    </Box>
  );

  return (
    <Box sx={{ minHeight: '100vh', backgroundColor: theme.palette.warning['A400'] }}>
      <Header />

      {/* Title and Center/Batch */}
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 2,
          padding: '1.5rem 1.2rem 1rem',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '220px' }}>
          <KeyboardBackspaceOutlinedIcon
            cursor="pointer"
            onClick={() => router.back()}
            sx={{ color: theme.palette.warning['A200'] }}
          />
          <Typography sx={{ fontSize: '22px', color: theme.palette.warning['A200'], whiteSpace: 'nowrap' }}>
            {t('ATTENDANCE.DAY_WISE_ATTENDANCE')}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, width: { xs: '100%', md: 'auto' } }}>
          <BatchSelectors
            centers={centers}
            centerId={centerId}
            onCenterChange={setCenterId}
            batches={centerBatches}
            batchId={batchId}
            onBatchChange={setBatchId}
          />
        </Box>
      </Box>

      {/* Selected day and its status */}
      <Box
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 1.2rem',
          backgroundColor: theme.palette.warning['A400'],
          borderTop: '1px solid rgba(0, 0, 0, 0.15)',
          boxShadow: '0px 4px 8px 3px #00000026',
        }}
      >
        <Box>
          <Typography sx={{ fontSize: '14px', fontWeight: 500, color: theme.palette.warning['300'] }}>
            {format(selectedDate, 'd MMMM')}
          </Typography>
          <Typography
            sx={{
              fontSize: '12px',
              color: isMarked ? theme.palette.success.main : theme.palette.error.main,
            }}
          >
            {statusText}
            {isMarked &&
              ` ${t('DASHBOARD.PRESENT_STUDENTS', {
                present_students: presentCount,
                total_students: markedValues.length,
              })}`}
          </Typography>
        </Box>
        <Button
          variant="text"
          disabled={markDisabled}
          onClick={() => setMarkOpen(true)}
          endIcon={<EditOutlinedIcon sx={{ fontSize: '18px' }} />}
          sx={{ color: theme.palette.secondary.main, fontWeight: 500, fontSize: '14px', minWidth: 0 }}
        >
          {isMarked ? t('COMMON.MODIFY') : t('COMMON.MARK')}
        </Button>
      </Box>

      {/* Month calendar: only the batch's days are active */}
      <Box sx={{ background: 'linear-gradient(rgb(255, 253, 247) 0%, rgb(248, 239, 218) 100%)' }}>
        <BatchMonthCalendar
          month={month}
          onMonthChange={setMonth}
          validDays={batchId ? days : []}
          selectedDate={selectedDate}
          onSelect={setSelectedDate}
          getDayPercentage={getDayPercentage}
        />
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
            sx={{ flex: 1, fontSize: '14px', color: theme.palette.warning['A200'], px: '10px' }}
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

      {/* Youth list with the selected day's marks */}
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '8px 1.2rem',
          bgcolor: theme.palette.warning['A100'],
          color: theme.palette.warning['400'],
          fontSize: '11px',
          fontWeight: 600,
        }}
      >
        <Box>{t('COMMON.LEARNER_NAME')}</Box>
        <Box sx={{ display: 'flex' }}>
          <Box sx={{ width: '48px', textAlign: 'center' }}>{t('ATTENDANCE.PRESENT')}</Box>
          <Box sx={{ width: '48px', textAlign: 'center' }}>{t('ATTENDANCE.ABSENT')}</Box>
        </Box>
      </Box>

      {learners === null ? (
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
            const mark = savedMarks?.[learner.userId];
            const isDropout = getLearnerStatus(learner) === 'dropout';
            return (
              <Box
                key={learner.userId}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 2,
                  padding: '10px 1.2rem',
                  borderBottom: `1px solid ${theme.palette.warning['A100']}`,
                }}
              >
                <Typography
                  role="link"
                  onClick={() =>
                    router.push({ pathname: `/youth-details/${learner.userId}`, query: { batchId } })
                  }
                  sx={{
                    fontSize: '14px',
                    color: theme.palette.secondary.main,
                    cursor: 'pointer',
                    wordBreak: 'break-word',
                  }}
                >
                  {getLearnerDisplayName(learner)}
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
                  <Box sx={{ display: 'flex' }}>
                    {markCell(t('ATTENDANCE.PRESENT'), mark === 'present', CheckCircleIcon, CheckCircleOutlineIcon, theme.palette.success.main, isDropout)}
                    {markCell(t('ATTENDANCE.ABSENT'), mark === 'absent', CancelIcon, HighlightOffIcon, theme.palette.error.main, isDropout)}
                  </Box>
                  {isDropout && (
                    <Box
                      sx={{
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
                </Box>
              </Box>
            );
          })}
        </Box>
      )}

      <MarkBatchAttendanceModal
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        batchId={batchId}
        selectedDate={selectedDate}
        savedMarks={savedMarks || {}}
        onSaved={reload}
      />
    </Box>
  );
};

// Waits for the query (centerId, batchId, date) so the page opens on the dashboard's batch and day.
const TrainerAttendanceHistoryPage = () => {
  const router = useRouter();

  useEffect(() => {
    if (getLoggedInUserRole() !== YOUTHNET_USER_ROLE.INSTRUCTOR) {
      router.replace('/');
    }
  }, []);

  if (!router.isReady) return null;
  const { centerId, batchId, date } = router.query;
  return (
    <TrainerAttendanceHistory
      initialCenterId={typeof centerId === 'string' ? centerId : undefined}
      initialBatchId={typeof batchId === 'string' ? batchId : undefined}
      initialDate={typeof date === 'string' ? parseBatchDate(date) || undefined : undefined}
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

export default withRole(TENANT_DATA.YOUTHNET)(TrainerAttendanceHistoryPage);
