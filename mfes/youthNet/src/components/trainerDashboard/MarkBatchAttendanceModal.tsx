import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Fade, Modal, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CancelIcon from '@mui/icons-material/Cancel';
import HighlightOffIcon from '@mui/icons-material/HighlightOff';
import { useTranslation } from 'next-i18next';
import { format } from 'date-fns';
import Loader from '@shared-lib-v2/DynamicForm/components/Loader';
import { showToastMessage } from '@shared-lib-v2/DynamicForm/components/Toastify';
import { modalStyles } from '../../styles/modalStyles';
import {
  getBatchLearners,
  getLearnerDisplayName,
  getLearnerStatus,
} from '../../services/myTeachingCenter/LearnerListService';
import {
  AttendanceMark,
  isAttendanceOpen,
  markBatchAttendance,
} from '../../services/trainerDashboard/BatchAttendanceService';

type Mark = AttendanceMark;

interface MarkBatchAttendanceModalProps {
  open: boolean;
  onClose: () => void;
  batchId: string;
  selectedDate: Date;
  // Marks already saved for this batch and day (prefilled; switches the modal to Modify).
  savedMarks: Record<string, Mark>;
  onSaved: () => void;
}

// Whole batch in one call; batches are small.
const LEARNER_LIMIT = 300;

// Batch version of the teacher app's "Mark Center Attendance" modal: in-training youth can be
// marked, dropouts are listed greyed out. Saves through attendance/bulkAttendance.
const MarkBatchAttendanceModal: React.FC<MarkBatchAttendanceModalProps> = ({
  open,
  onClose,
  batchId,
  selectedDate,
  savedMarks,
  onSaved,
}) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const [learners, setLearners] = useState<any[] | null>(null);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [saving, setSaving] = useState(false);
  const isModify = Object.keys(savedMarks).length > 0;
  const canMark = isAttendanceOpen(selectedDate);

  useEffect(() => {
    if (!open || !batchId) return;
    let cancelled = false;
    setLearners(null);
    setMarks({});
    getBatchLearners({
      batchCohortId: batchId,
      limit: LEARNER_LIMIT,
      offset: 0,
      status: ['in_training', 'dropout'],
    })
      .then(({ userDetails }) => {
        if (cancelled) return;
        setLearners(userDetails);
        setMarks({ ...savedMarks });
      })
      .catch((error) => {
        console.error('Error fetching batch learners:', error);
        if (!cancelled) setLearners([]);
      });
    return () => {
      cancelled = true;
    };
    // savedMarks is read once per open, not tracked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, batchId]);

  const active = useMemo(
    () => (learners || []).filter((l) => getLearnerStatus(l) === 'in_training'),
    [learners]
  );
  const dropouts = useMemo(
    () => (learners || []).filter((l) => getLearnerStatus(l) === 'dropout'),
    [learners]
  );

  const presentCount = active.filter((l) => marks[l.userId] === 'present').length;
  const absentCount = active.filter((l) => marks[l.userId] === 'absent').length;
  const allMarked = active.length > 0 && presentCount + absentCount === active.length;
  // "Mark All As" shows a value only when every youth has that same mark.
  const bulkMark: Mark | null =
    allMarked && presentCount === active.length
      ? 'present'
      : allMarked && absentCount === active.length
        ? 'absent'
        : null;

  const handleSave = async () => {
    if (!allMarked || saving || !canMark) return;
    setSaving(true);
    try {
      const result = await markBatchAttendance(
        batchId,
        selectedDate,
        active.map((l) => ({ userId: l.userId, attendance: marks[l.userId] }))
      );
      if (!result) throw new Error('Empty bulkAttendance response');
      showToastMessage(t('ATTENDANCE.ATTENDANCE_MARKED_SUCCESSFULLY'), 'success');
      onSaved();
      onClose();
    } catch (error) {
      console.error('Error marking batch attendance:', error);
      showToastMessage(t('COMMON.SOMETHING_WENT_WRONG'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const markAll = (mark: Mark) =>
    setMarks(Object.fromEntries(active.map((l) => [l.userId, mark])));
  const markOne = (userId: string, mark: Mark) =>
    setMarks((prev) => ({ ...prev, [userId]: mark }));

  const countSx = { fontSize: '10px', lineHeight: '16px', color: theme.palette.warning['A200'] };

  const markIcon = (
    kind: Mark,
    selected: boolean,
    disabled: boolean,
    onClick?: () => void
  ) => {
    const iconSx = {
      cursor: disabled ? 'default' : 'pointer',
      fill: selected
        ? kind === 'present'
          ? theme.palette.success.main
          : theme.palette.error.main
        : disabled
          ? theme.palette.warning['400']
          : theme.palette.warning['100'],
    };
    const Icon =
      kind === 'present'
        ? selected
          ? CheckCircleIcon
          : CheckCircleOutlineIcon
        : selected
          ? CancelIcon
          : HighlightOffIcon;
    const label = kind === 'present' ? t('ATTENDANCE.PRESENT') : t('ATTENDANCE.ABSENT');
    return (
      <Box
        role={disabled ? undefined : 'button'}
        tabIndex={disabled ? undefined : 0}
        aria-pressed={disabled ? undefined : selected}
        aria-label={label}
        onClick={disabled ? undefined : onClick}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) onClick?.();
        }}
        sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', p: 1 }}
      >
        <Icon sx={iconSx} />
        <Typography variant="h6" mt={1} sx={{ color: theme.palette.warning['400'] }}>
          {label}
        </Typography>
      </Box>
    );
  };

  const row = (
    key: string,
    name: React.ReactNode,
    userName: string | undefined,
    actions: React.ReactNode,
    options: { bulk?: boolean; disabled?: boolean } = {}
  ) => (
    <Box key={key} sx={{ padding: '0 10px' }}>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          minHeight: '56px',
          padding: '0 8px',
          borderRadius: options.bulk ? '8px' : 0,
          backgroundColor: options.bulk ? theme.palette.warning['800'] : 'transparent',
          borderBottom: options.bulk ? 'none' : '1px solid #D0C5B4',
        }}
      >
        <Box sx={{ width: '40%', minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: '14px',
              textTransform: options.bulk ? 'none' : 'capitalize',
              color: options.disabled ? theme.palette.warning['400'] : theme.palette.warning['300'],
            }}
          >
            {name}
          </Typography>
          {userName && (
            <Typography
              variant="h6"
              sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {userName.toUpperCase()}
            </Typography>
          )}
        </Box>
        <Box sx={{ display: 'flex', gap: '10px' }}>{actions}</Box>
      </Box>
    </Box>
  );

  return (
    <Modal open={open} onClose={onClose} closeAfterTransition aria-labelledby="mark-batch-attendance-title">
      <Fade in={open}>
        <Box
          sx={{
            ...modalStyles(theme),
            borderRadius: '1rem',
            padding: '15px 10px 0 10px',
          }}
        >
          <Box sx={{ maxHeight: '526px', overflowY: 'auto', width: '100%' }}>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                padding: '0 10px',
              }}
            >
              <Box>
                <Typography
                  id="mark-batch-attendance-title"
                  variant="h2"
                  component="h2"
                  sx={{ fontWeight: 500, fontSize: '16px', color: theme.palette.warning['A200'] }}
                >
                  {isModify ? t('COMMON.MODIFY_CENTER_ATTENDANCE') : t('COMMON.MARK_CENTER_ATTENDANCE')}
                </Typography>
                <Typography
                  sx={{ pb: '10px', fontSize: '14px', color: theme.palette.warning['A200'] }}
                >
                  {format(selectedDate, 'MMMM dd, yyyy')}
                </Typography>
              </Box>
              <CloseIcon
                role="button"
                aria-label={t('COMMON.CLOSE')}
                sx={{ cursor: 'pointer', color: theme.palette.warning['A200'] }}
                onClick={onClose}
              />
            </Box>
            <Box sx={{ height: '1px', background: '#D0C5B4' }} />

            {learners === null ? (
              <Box sx={{ py: 4 }}>
                <Loader showBackdrop={false} loadingText={t('COMMON.LOADING')} />
              </Box>
            ) : (
              <>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: '10px', px: 1 }}>
                  <Typography sx={countSx}>
                    {t('ATTENDANCE.ACTIVE_STUDENTS', { count: active.length })}
                  </Typography>
                  {dropouts.length > 0 && (
                    <Typography sx={countSx}>
                      {t('ATTENDANCE.DROPOUT_STUDENTS', { count: dropouts.length })}
                    </Typography>
                  )}
                  <Typography sx={countSx}>
                    {t('ATTENDANCE.PRESENT_STUDENTS', { count: presentCount })}
                  </Typography>
                  <Typography sx={countSx}>
                    {t('ATTENDANCE.ABSENT_STUDENTS', { count: absentCount })}
                  </Typography>
                </Box>

                {learners.length === 0 ? (
                  <Typography sx={{ textAlign: 'center', py: 4, color: theme.palette.warning['400'] }}>
                    {t('COMMON.NO_DATA_FOUND')}
                  </Typography>
                ) : (
                  <Box sx={{ mt: '10px', pb: '10px' }}>
                    {active.length > 0 &&
                      row(
                        'bulk',
                        t('COMMON.MARK_ALL_AS'),
                        undefined,
                        <>
                          {markIcon('present', bulkMark === 'present', !canMark, () => markAll('present'))}
                          {markIcon('absent', bulkMark === 'absent', !canMark, () => markAll('absent'))}
                        </>,
                        { bulk: true }
                      )}
                    {active.map((learner) =>
                      row(
                        learner.userId,
                        getLearnerDisplayName(learner),
                        learner.username || learner.userName,
                        <>
                          {markIcon('present', marks[learner.userId] === 'present', !canMark, () =>
                            markOne(learner.userId, 'present')
                          )}
                          {markIcon('absent', marks[learner.userId] === 'absent', !canMark, () =>
                            markOne(learner.userId, 'absent')
                          )}
                        </>
                      )
                    )}
                    {dropouts.map((learner) =>
                      row(
                        learner.userId,
                        getLearnerDisplayName(learner),
                        learner.username || learner.userName,
                        <>
                          {markIcon('present', false, true)}
                          {markIcon('absent', false, true)}
                        </>,
                        { disabled: true }
                      )
                    )}
                  </Box>
                )}
              </>
            )}
          </Box>

          <Box
            sx={{
              display: 'flex',
              gap: '20px',
              justifyContent: 'space-evenly',
              margin: '5px 8px 10px',
              background: '#fff',
            }}
          >
            <Button
              variant="outlined"
              disabled={presentCount + absentCount === 0 || !canMark}
              onClick={() => setMarks({})}
              sx={{ width: '128px', height: '40px' }}
            >
              {t('COMMON.CLEAR_ALL')}
            </Button>
            <Button
              variant="contained"
              color="primary"
              disabled={!allMarked || saving || !canMark}
              onClick={handleSave}
              sx={{ width: '128px', height: '40px' }}
            >
              {isModify ? t('COMMON.MODIFY') : t('COMMON.MARK')}
            </Button>
          </Box>
        </Box>
      </Fade>
    </Modal>
  );
};

export default MarkBatchAttendanceModal;
