import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';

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
        height: '100%',
        '@media (max-width: 600px)': { minHeight: '7.4rem' },
      }}
    >
      <Box>
        <Typography sx={{ fontSize: '11px', fontWeight: 600, color: theme.palette.warning['400'] }}>
          {label}
        </Typography>
        <Box
          sx={{
            mt: '4px',
            color: theme.palette.warning['300'],
            fontSize: '16px',
            fontWeight: 500,
            wordBreak: 'break-word',
          }}
        >
          {value}
        </Box>
      </Box>
    </Box>
  );
};

export default OverviewCard;
