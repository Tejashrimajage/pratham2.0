import { useTheme } from '@mui/material/styles';
import {
  avgLearnerAttendanceLimit,
  lowLearnerAttendanceLimit,
} from '../../app.config';

const useDeterminePathColor = () => {
  const theme = useTheme();

  const determinePathColor = (presentPercentage) => {
    if (presentPercentage == 0) return theme.palette.error.main;
    if (presentPercentage < lowLearnerAttendanceLimit)
      return theme.palette.error.main;
    if (presentPercentage <= avgLearnerAttendanceLimit)
      return theme.palette.action.activeChannel;
    return theme.palette.success.main;
  };

  return determinePathColor;
};

// Two-colour attendance ring: green arc = present %, red trail = absent %.
export const useAttendanceRingStyles = () => {
  const theme = useTheme();
  return (extra = {}) => ({
    pathColor: theme.palette.success.main,
    trailColor: theme.palette.error.main,
    // butt caps so 0% shows no green dot and 100% has no red gap
    strokeLinecap: 'butt',
    ...extra,
  });
};

export default useDeterminePathColor;
