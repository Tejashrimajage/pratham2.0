'use client';

import React from 'react';
import Image from 'next/image';
import { Box, Skeleton, Typography } from '@mui/material';
import EastIcon from '@mui/icons-material/East';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@shared-lib';
import turtle from '../../../public/images/turtle.gif';
import rabbit from '../../../public/images/rabbit.gif';
import horse from '../../../public/images/horse.gif';
import happy from '../../../public/images/happy.gif';

// Inclusive upper bounds, as in the requirement.
const BANDS = [
  { max: 35, image: turtle, messageKey: 'LEARNER_APP.ATTENDANCE.MESSAGE_LOW' },
  { max: 65, image: rabbit, messageKey: 'LEARNER_APP.ATTENDANCE.MESSAGE_AVERAGE' },
  { max: 99, image: horse, messageKey: 'LEARNER_APP.ATTENDANCE.MESSAGE_GOOD' },
  { max: Infinity, image: happy, messageKey: 'LEARNER_APP.ATTENDANCE.MESSAGE_EXCELLENT' },
];

interface OverallAttendanceCardProps {
  percent: number;
  loading?: boolean;
  // Hidden on the full attendance screen itself.
  showLink?: boolean;
}

const OverallAttendanceCard: React.FC<OverallAttendanceCardProps> = ({
  percent,
  loading = false,
  showLink = true,
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const band = BANDS.find((item) => percent <= item.max) ?? BANDS[BANDS.length - 1];

  if (loading) {
    return <Skeleton variant="rounded" height={140} sx={{ borderRadius: '24px', maxWidth: 520 }} />;
  }

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        p: { xs: 2, md: 3 },
        maxWidth: 520,
        borderRadius: '24px',
        bgcolor: '#F8F3EC',
        border: '1px solid #EFE6DA',
      }}
    >
      <Image
        src={band.image}
        alt=""
        width={96}
        height={96}
        unoptimized
        style={{ flexShrink: 0, objectFit: 'contain' }}
      />
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: '22px', fontWeight: 600, color: '#1E1B16' }}>
          {`${percent.toFixed(2)}%`}
        </Typography>
        <Typography sx={{ fontSize: '16px', color: '#4D4639' }}>
          {t('LEARNER_APP.ATTENDANCE.OVERALL_ATTENDANCE')}
        </Typography>
        <Typography sx={{ mt: 0.5, fontSize: '15px', fontWeight: 500, color: '#1A8825' }}>
          {t(band.messageKey)}
        </Typography>
        {showLink && (
          <Box
            role="link"
            tabIndex={0}
            onClick={() => router.push('/l2-courses/attendance')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') router.push('/l2-courses/attendance');
            }}
            sx={{
              mt: 1.5,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 1,
              cursor: 'pointer',
              color: '#0D599E',
              fontSize: '16px',
              fontWeight: 500,
            }}
          >
            {t('LEARNER_APP.ATTENDANCE.SEE_MY_FULL_ATTENDANCE')}
            <EastIcon fontSize="small" />
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default OverallAttendanceCard;
