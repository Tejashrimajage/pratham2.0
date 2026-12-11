import React from 'react';
import { MenuItem, Select } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import {
  ATTENDANCE_RANGE_OPTIONS,
  AttendanceRangeOption,
  getAttendanceRangeLabel,
} from './attendanceRange';

interface AttendanceRangeSelectProps {
  value: AttendanceRangeOption;
  onChange: (value: AttendanceRangeOption) => void;
}

// Date range dropdown for attendance summaries (SCP's range choices, no custom range).
const AttendanceRangeSelect: React.FC<AttendanceRangeSelectProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  return (
    <Select
      fullWidth
      size="small"
      value={value}
      onChange={(e) => onChange(e.target.value as AttendanceRangeOption)}
      sx={{
        backgroundColor: '#fff',
        borderRadius: '8px',
        fontSize: '14px',
        color: theme.palette.warning['300'],
        '& .MuiOutlinedInput-notchedOutline': { borderColor: theme.palette.warning['A200'] },
      }}
    >
      {ATTENDANCE_RANGE_OPTIONS.map((option) => (
        <MenuItem key={option} value={option}>
          {getAttendanceRangeLabel(t, option)}
        </MenuItem>
      ))}
    </Select>
  );
};

export default AttendanceRangeSelect;
