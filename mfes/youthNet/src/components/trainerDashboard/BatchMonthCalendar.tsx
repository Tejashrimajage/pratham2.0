import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import {
  addDays,
  addMonths,
  addYears,
  endOfMonth,
  format,
  isSameDay,
  startOfMonth,
  startOfWeek,
  subMonths,
  subYears,
} from 'date-fns';
import AttendanceRing from './AttendanceRing';

interface BatchMonthCalendarProps {
  month: Date;
  onMonthChange: (month: Date) => void;
  // The batch's valid days; every other day is shown disabled.
  validDays: Date[];
  selectedDate: Date;
  onSelect: (date: Date) => void;
  getDayPercentage: (day: Date) => number | null;
}

// Month view of the Day-Wise Attendance page, laid out like the teacher app's calendar.
const BatchMonthCalendar: React.FC<BatchMonthCalendarProps> = ({
  month,
  onMonthChange,
  validDays,
  selectedDate,
  onSelect,
  getDayPercentage,
}) => {
  const { i18n } = useTranslation();
  const theme = useTheme<any>();
  const isRTL = i18n?.dir?.() === 'rtl';

  const firstCell = startOfWeek(startOfMonth(month));
  const lastDay = endOfMonth(month);
  const cells: (Date | null)[] = [];
  for (let day = firstCell; day <= lastDay; day = addDays(day, 1)) {
    cells.push(day.getMonth() === month.getMonth() ? day : null);
  }
  const weekdays = Array.from({ length: 7 }, (_, i) => format(addDays(firstCell, i), 'EEEEE'));

  const navButton = (label: string, target: Date) => (
    <IconButton
      size="small"
      onClick={() => onMonthChange(startOfMonth(target))}
      sx={{ fontSize: '16px', color: theme.palette.warning['300'], minWidth: '44px', height: '44px', borderRadius: 0 }}
    >
      {label}
    </IconButton>
  );

  return (
    // Same sizes as the teacher app's calendar: 20px padding (140px sides on wide screens), 70px tiles, 8px gaps.
    <Box sx={{ padding: { xs: '20px', md: '20px 140px' } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '44px', mb: '1em', direction: 'ltr' }}>
        <Box>
          {navButton(isRTL ? '»' : '«', subYears(month, 1))}
          {navButton(isRTL ? '›' : '‹', subMonths(month, 1))}
        </Box>
        <Typography sx={{ fontSize: '16px', fontWeight: 400, color: theme.palette.warning['300'] }}>
          {format(month, 'MMMM yyyy')}
        </Typography>
        <Box>
          {navButton(isRTL ? '‹' : '›', addMonths(month, 1))}
          {navButton(isRTL ? '«' : '»', addYears(month, 1))}
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', columnGap: '8px', rowGap: '8px' }}>
        {weekdays.map((label, i) => (
          <Typography
            key={`weekday-${i}`}
            sx={{ textAlign: 'center', fontSize: '16px', fontWeight: 400, color: '#1f1b13', py: '0.5em' }}
          >
            {label}
          </Typography>
        ))}

        {cells.map((day, i) => {
          if (!day) return <Box key={`empty-${i}`} />;
          const isValid = validDays.some((validDay) => isSameDay(validDay, day));
          const isSelected = isValid && isSameDay(day, selectedDate);
          const isToday = isSameDay(day, new Date());
          return (
            <Box
              key={day.toISOString()}
              role="button"
              tabIndex={isValid ? 0 : -1}
              aria-disabled={!isValid}
              aria-pressed={isSelected}
              aria-label={format(day, 'EEEE d MMMM yyyy')}
              onClick={isValid ? () => onSelect(day) : undefined}
              onKeyDown={(e) => {
                if (isValid && (e.key === 'Enter' || e.key === ' ')) onSelect(day);
              }}
              sx={{
                height: '70px',
                boxSizing: 'border-box',
                pt: '10px',
                border: isToday ? '2px solid' : '1px solid',
                borderColor: isToday ? theme.palette.warning['300'] : '#d0c5b4',
                borderRadius: '5px',
                cursor: isValid ? 'pointer' : 'default',
                opacity: isValid ? 1 : 0.4,
                backgroundColor: isSelected ? '#fbbc13' : 'transparent',
                transition: '0.25s ease-out',
                '&:hover': isValid && !isSelected ? { backgroundColor: theme.palette.action.hover } : {},
              }}
            >
              <Typography sx={{ textAlign: 'center', fontSize: '16px', lineHeight: 1.2, color: '#1f1b13' }}>
                {format(day, 'd')}
              </Typography>
              {isValid && (
                <Box sx={{ width: '25px', mx: 'auto', mt: '8px' }}>
                  <AttendanceRing percentage={getDayPercentage(day)} />
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

export default BatchMonthCalendar;
