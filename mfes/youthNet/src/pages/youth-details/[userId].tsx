import React, { useEffect, useMemo, useState } from 'react';
import { Box, Grid, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import KeyboardBackspaceOutlinedIcon from '@mui/icons-material/KeyboardBackspaceOutlined';
import EastIcon from '@mui/icons-material/East';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import Header from '../../components/Header';
import withRole from '../../components/withRole';
import { TENANT_DATA } from '../../utils/app.config';
import { getLoggedInUserRole } from '../../utils/helper';
import { YOUTHNET_USER_ROLE } from '../../components/youthNet/tempConfigs';
import { MyTeachingCenterBatch } from '../../utils/Interfaces';
import { getBatchById } from '../../services/myTeachingCenter/BatchListService';
import {
  getBatchLearners,
  getLearnerDetails,
  getLearnerProfile,
  getLearnerStatus,
  getOjtAddress,
} from '../../services/myTeachingCenter/LearnerListService';
import { LEARNER_STATUS_LABEL_KEYS } from '../../services/myTeachingCenter/myTeachingCenter.config';
import {
  BatchAttendanceByDate,
  getBatchAttendanceByDate,
} from '../../services/trainerDashboard/BatchAttendanceService';
import OverviewCard from '../../components/trainerDashboard/OverviewCard';
import AttendanceRangeSelect from '../../components/trainerDashboard/AttendanceRangeSelect';
import { parseBatchDate } from '../../components/trainerDashboard/useTrainerBatchAttendance';
import {
  AttendanceRangeOption,
  countByUser,
  countMarkedDays,
  getAttendanceRange,
  presentPercent,
} from '../../components/trainerDashboard/attendanceRange';

const LEARNER_LIMIT = 300;

// One youth's page, like SCP's learner page: attendance overview in the batch, then all details.
const YouthDetailsPage = () => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const router = useRouter();
  const userId = typeof router.query.userId === 'string' ? router.query.userId : '';
  const batchId = typeof router.query.batchId === 'string' ? router.query.batchId : '';

  const [batch, setBatch] = useState<MyTeachingCenterBatch | null>(null);
  const [row, setRow] = useState<any>(null);
  const [details, setDetails] = useState<any>(null);
  const [range, setRange] = useState<AttendanceRangeOption>('LAST_7_DAYS');
  const [byDate, setByDate] = useState<BatchAttendanceByDate | null>(null);

  useEffect(() => {
    if (getLoggedInUserRole() !== YOUTHNET_USER_ROLE.INSTRUCTOR) {
      router.replace('/');
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    getLearnerDetails([userId]).then((result) => setDetails(result[userId] || {}));
    if (!batchId) return;
    getBatchById(batchId).then(setBatch).catch(() => setBatch(null));
    getBatchLearners({ batchCohortId: batchId, limit: LEARNER_LIMIT, offset: 0 })
      .then(({ userDetails }) => setRow(userDetails.find((learner: any) => learner.userId === userId) || {}))
      .catch(() => setRow({}));
  }, [userId, batchId]);

  const batchStart = parseBatchDate(batch?.startDate);
  const { fromDate, toDate } = useMemo(
    () => getAttendanceRange(range, batchStart),
    [range, batchStart?.getTime()]
  );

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

  const count = byDate ? countByUser(byDate)[userId] : undefined;
  const percent = presentPercent(count);

  const profile = getLearnerProfile(row || {}, details || undefined);
  const status = row ? getLearnerStatus(row) : null;
  const fullName = [profile.firstName, profile.middleName, profile.lastName]
    .filter((part) => part && part !== '-')
    .join(' ');
  const familyMember = profile.familyMember
    ? `${profile.familyMember.name} (${t(`MY_TEACHING_CENTER.${profile.familyMember.relationKey}`)})`
    : '-';

  const items: [string, string][] = [
    ['ENROLMENT_NO', profile.enrollmentId],
    ['FIRST_NAME', profile.firstName],
    ['MIDDLE_NAME', profile.middleName],
    ['LAST_NAME', profile.lastName],
    ['FAMILY_MEMBER_DETAILS', familyMember],
    ['DATE_OF_BIRTH', profile.dob],
    ['GENDER', profile.gender],
    ['EDUCATIONAL_QUALIFICATION', profile.education],
    ['MOBILE_NO', profile.mobile],
    ['EMAIL', profile.email],
    ['LOCATION', profile.location],
    ['LEARNER_STATUS', status ? t(LEARNER_STATUS_LABEL_KEYS[status]) : '-'],
    ['OJT_ADDRESS', (row && getOjtAddress(row)) || '-'],
  ];

  const loading = details === null || (!!batchId && row === null);

  return (
    <Box sx={{ minHeight: '100vh', backgroundColor: theme.palette.warning['A400'] }}>
      <Header />

      {/* Back and name */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '1.5rem 1.2rem 1rem' }}>
        <KeyboardBackspaceOutlinedIcon
          cursor="pointer"
          onClick={() => router.back()}
          sx={{ color: theme.palette.warning['A200'] }}
        />
        <Typography sx={{ fontSize: '22px', lineHeight: '28px', color: theme.palette.warning['A200'] }}>
          {loading ? t('COMMON.LOADING') : fullName || '-'}
        </Typography>
      </Box>

      {/* Attendance overview in the batch */}
      {batchId && (
        <Box sx={{ padding: '22px 18px', background: 'linear-gradient(rgb(255, 253, 247) 0%, rgb(248, 239, 218) 100%)' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
            <Typography sx={{ color: theme.palette.warning['300'], fontWeight: 500, fontSize: '14px' }}>
              {t('ATTENDANCE.ATTENDANCE_OVERVIEW')}
            </Typography>
            <Box
              role="link"
              onClick={() =>
                router.push({
                  pathname: '/trainer-attendance-history',
                  query: { batchId, ...(batch?.centerId ? { centerId: batch.centerId } : {}) },
                })
              }
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                color: theme.palette.secondary.main,
                fontSize: '14px',
                fontWeight: 500,
              }}
            >
              {t('PROFILE.VIEW_DAY_WISE')}
              <EastIcon fontSize="inherit" />
            </Box>
          </Box>

          <Box sx={{ mt: '10px' }}>
            <AttendanceRangeSelect value={range} onChange={setRange} />
          </Box>

          {range === 'LAST_7_DAYS' && (
            <Typography sx={{ mt: 2, color: theme.palette.warning['400'], fontSize: '0.75rem', fontWeight: 500 }}>
              {t('ATTENDANCE.ATTENDANCE_MARKED_OUT_OF_DAYS', { count: byDate ? countMarkedDays(byDate) : 0 })}
            </Typography>
          )}

          <Grid container spacing={2} sx={{ mt: 0 }}>
            <Grid item xs={6}>
              <OverviewCard
                label={`${t('COMMON.ATTENDANCE')} (%)`}
                value={byDate === null ? '-' : `${Math.round(percent || 0)}%`}
              />
            </Grid>
            <Grid item xs={6}>
              <OverviewCard
                label={t('COMMON.CLASS_MISSED')}
                value={byDate === null ? '-' : count?.absent || 0}
              />
            </Grid>
          </Grid>
        </Box>
      )}

      {/* Youth details */}
      <Box sx={{ p: '15px', background: 'linear-gradient(180deg, #FFFDF6 0%, #F8EFDA 100%)' }}>
        <Typography sx={{ fontWeight: 500, fontSize: '16px', lineHeight: '28px', color: theme.palette.warning['A200'] }}>
          {t('MY_TEACHING_CENTER.YOUTH_DETAILS')}
        </Typography>
        <Box
          sx={{
            mt: 2,
            p: '15px',
            border: '2px solid #FFECB3',
            borderRadius: '12px',
            bgcolor: theme.palette.warning['A400'],
          }}
        >
          <Grid container spacing={4}>
            {items.map(([labelKey, value]) => (
              <Grid item xs={12} sm={6} md={4} key={labelKey}>
                <Typography sx={{ fontSize: '12px', color: theme.palette.warning['400'] }}>
                  {t(`MY_TEACHING_CENTER.${labelKey}`)}
                </Typography>
                <Typography
                  sx={{ fontSize: '16px', color: theme.palette.warning['A200'], wordBreak: 'break-word' }}
                >
                  {loading ? '-' : value}
                </Typography>
              </Grid>
            ))}
          </Grid>
        </Box>
      </Box>
    </Box>
  );
};

export async function getStaticPaths() {
  return { paths: [], fallback: 'blocking' };
}

export async function getStaticProps({ locale }: any) {
  return {
    props: {
      ...(await serverSideTranslations(locale, ['common'])),
    },
  };
}

export default withRole(TENANT_DATA.YOUTHNET)(YouthDetailsPage);
