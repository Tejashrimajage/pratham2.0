import React from 'react';
import { Box, Divider, Modal, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import { modalStyles } from '../../styles/modalStyles';
import {
  getLearnerProfile,
  getLearnerStatus,
  getOjtAddress,
} from '../../services/myTeachingCenter/LearnerListService';
import { LEARNER_STATUS_LABEL_KEYS } from '../../services/myTeachingCenter/myTeachingCenter.config';

interface YouthDetailsModalProps {
  open: boolean;
  onClose: () => void;
  // cohortmember/list row and its user/read data
  row: any;
  details?: any;
}

// Read-only view of every detail the Learner List has for one youth.
const YouthDetailsModal: React.FC<YouthDetailsModalProps> = ({ open, onClose, row, details }) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  if (!row) return null;

  const profile = getLearnerProfile(row, details);
  const status = getLearnerStatus(row);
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
    ['OJT_ADDRESS', getOjtAddress(row) || '-'],
  ];

  return (
    <Modal open={open} onClose={onClose} aria-labelledby="youth-details-modal-title">
      <Box
        sx={{
          ...modalStyles(theme, '90%'),
          '@media (min-width: 600px)': { width: '560px' },
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Box display="flex" justifyContent="space-between" sx={{ padding: '18px 16px' }}>
          <Typography
            id="youth-details-modal-title"
            variant="h2"
            sx={{ color: theme.palette.warning['A200'], fontSize: '14px' }}
            component="h2"
          >
            {t('MY_TEACHING_CENTER.YOUTH_DETAILS')}
          </Typography>
          <CloseIcon
            sx={{ cursor: 'pointer', color: theme.palette.warning['A200'] }}
            onClick={onClose}
          />
        </Box>
        <Divider />
        <Box sx={{ padding: '8px 18px 18px', overflowY: 'auto' }}>
          {items.map(([labelKey, value]) => (
            <Box
              key={labelKey}
              sx={{
                display: 'flex',
                gap: 2,
                py: 1.25,
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Typography
                sx={{ flex: '0 0 45%', fontSize: '14px', color: theme.palette.warning['400'] }}
              >
                {t(`MY_TEACHING_CENTER.${labelKey}`)}
              </Typography>
              <Typography
                sx={{
                  flex: 1,
                  fontSize: '14px',
                  fontWeight: 500,
                  color: theme.palette.warning['300'],
                  wordBreak: 'break-word',
                }}
              >
                {value}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Modal>
  );
};

export default YouthDetailsModal;
