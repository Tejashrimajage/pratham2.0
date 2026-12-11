import React from 'react';
import { useTheme } from '@mui/material/styles';

const GREY = '#E6E6E6';
const STROKE_WIDTH = 20;

interface AttendanceRingProps {
  // Present %, or null when the day has no attendance (grey ring).
  percentage: number | null;
  // White disc behind the ring, as on the summary bar.
  background?: boolean;
}

// SCP's attendance ring (PS-7619) as plain SVG: green arc = present %, red track = absent %.
const AttendanceRing: React.FC<AttendanceRingProps> = ({ percentage, background = false }) => {
  const theme = useTheme<any>();
  const isMarked = percentage !== null;
  // react-circular-progressbar's backgroundPadding of 8 shrinks the ring inside the disc.
  const radius = 50 - STROKE_WIDTH / 2 - (background ? 8 : 0);
  const circumference = 2 * Math.PI * radius;
  const value = isMarked ? percentage : 100;

  return (
    <svg viewBox="0 0 100 100" width="100%" aria-hidden style={{ display: 'block' }}>
      {background && <circle cx="50" cy="50" r="50" fill={theme.palette.warning['A400']} />}
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke={isMarked ? theme.palette.error.main : GREY}
        strokeWidth={STROKE_WIDTH}
      />
      {/* Flat ends so 0% shows no green dot and 100% leaves no red gap. */}
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke={isMarked ? theme.palette.success.main : GREY}
        strokeWidth={STROKE_WIDTH}
        strokeLinecap="butt"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value / 100)}
        transform="rotate(-90 50 50)"
      />
    </svg>
  );
};

export default AttendanceRing;
