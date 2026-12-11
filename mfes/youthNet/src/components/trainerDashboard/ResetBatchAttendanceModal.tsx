import React, { useState } from 'react';
import { Box, Button, Modal, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import { showToastMessage } from '@shared-lib-v2/DynamicForm/components/Toastify';
import { modalStyles } from '../../styles/modalStyles';
import { resetBatchAttendance } from '../../services/trainerDashboard/BatchAttendanceService';

interface ResetBatchAttendanceModalProps {
  open: boolean;
  onClose: () => void;
  batchId: string;
  selectedDate: Date;
  userIds: string[];
  onReset: () => void;
}

// Confirmation popup for Reset, same as SCP's reset attendance modal.
const ResetBatchAttendanceModal: React.FC<ResetBatchAttendanceModalProps> = ({
  open,
  onClose,
  batchId,
  selectedDate,
  userIds,
  onReset,
}) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const [loading, setLoading] = useState(false);

  const handleReset = async () => {
    if (!batchId || !userIds.length) {
      onClose();
      return;
    }
    setLoading(true);
    try {
      await resetBatchAttendance(batchId, selectedDate, userIds);
      showToastMessage(t('ATTENDANCE.ATTENDANCE_RESET_SUCCESSFULLY'), 'success');
      onReset();
      onClose();
    } catch (error) {
      console.error('Error resetting attendance:', error);
      showToastMessage(t('COMMON.SOMETHING_WENT_WRONG'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={loading ? undefined : onClose}>
      <Box
        sx={{
          ...modalStyles(theme, '90%'),
          '@media (min-width: 600px)': { width: '450px' },
          p: 2.5,
          outline: 'none',
        }}
      >
        <Typography
          sx={{ fontWeight: 600, color: theme.palette.warning['A200'], mb: 1.5, fontSize: '1.125rem' }}
        >
          {t('COMMON.RESET_ATTENDANCE')}
        </Typography>
        <Typography sx={{ color: theme.palette.warning['300'], fontSize: '14px', mb: 2 }}>
          {t('COMMON.RESET_ATTENDANCE_CONFIRM_MESSAGE')}
        </Typography>
        <Box display="flex" justifyContent="flex-end" gap={1.5}>
          <Button variant="outlined" onClick={onClose} disabled={loading}>
            {t('COMMON.CANCEL')}
          </Button>
          <Button variant="contained" color="primary" disabled={loading} onClick={handleReset}>
            {t('COMMON.RESET_ATTENDANCE_BUTTON')}
          </Button>
        </Box>
      </Box>
    </Modal>
  );
};

export default ResetBatchAttendanceModal;
