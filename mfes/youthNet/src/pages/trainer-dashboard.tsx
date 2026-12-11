import React, { useEffect } from 'react';
import { Box, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import { useRouter } from 'next/router';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import Header from '../components/Header';
import withRole from '../components/withRole';
import { TENANT_DATA } from '../utils/app.config';
import { getLoggedInUserRole } from '../utils/helper';
import { YOUTHNET_USER_ROLE } from '../components/youthNet/tempConfigs';
import DayWiseAttendance from '../components/trainerDashboard/DayWiseAttendance';

// Trainer's own dashboard; other roles use '/'.
const TrainerDashboardPage = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme<any>();

  useEffect(() => {
    if (getLoggedInUserRole() !== YOUTHNET_USER_ROLE.INSTRUCTOR) {
      router.replace('/');
    }
  }, []);

  return (
    <Box sx={{ minHeight: '100vh', backgroundColor: theme.palette.warning['A400'] }}>
      <Box>
        <Header />
      </Box>
      <Box>
        <Typography
          fontSize="22px"
          m="1.5rem 1.2rem 0.8rem"
          color={theme.palette.warning['300']}
        >
          {t('DASHBOARD.DASHBOARD')}
        </Typography>
      </Box>
      <Box pb="25px">
        <DayWiseAttendance />
      </Box>
    </Box>
  );
};

export async function getStaticProps({ locale }: any) {
  return {
    props: {
      ...(await serverSideTranslations(locale, ['common'])),
    },
  };
}

export default withRole(TENANT_DATA.YOUTHNET)(TrainerDashboardPage);
