import React from 'react';
import { FormControl, InputLabel, MenuItem, Select } from '@mui/material';
import { useTranslation } from 'next-i18next';
import { TrainerCenter } from '../../services/myTeachingCenter/TrainerCentersService';
import { MyTeachingCenterBatch } from '../../utils/Interfaces';

const selectSx = {
  flex: { xs: 1, md: 'none' },
  minWidth: 0,
  width: { md: '190px' },
  '& .MuiOutlinedInput-root': { backgroundColor: '#FFFFFF' },
  '& .MuiSelect-select': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
};

interface BatchSelectorsProps {
  centers: TrainerCenter[];
  centerId: string;
  onCenterChange: (id: string) => void;
  batches: MyTeachingCenterBatch[];
  batchId: string;
  onBatchChange: (id: string) => void;
}

// Center and Batch dropdowns of the trainer attendance screens.
const BatchSelectors: React.FC<BatchSelectorsProps> = ({
  centers,
  centerId,
  onCenterChange,
  batches,
  batchId,
  onBatchChange,
}) => {
  const { t } = useTranslation();
  return (
    <>
      <FormControl sx={selectSx} disabled={centers.length <= 1}>
        <InputLabel id="trainer-attendance-center">{t('COMMON.CENTER')}</InputLabel>
        <Select
          labelId="trainer-attendance-center"
          label={t('COMMON.CENTER')}
          value={centers.some((center) => center.id === centerId) ? centerId : ''}
          onChange={(e) => onCenterChange(e.target.value)}
        >
          {centers.map((center) => (
            <MenuItem key={center.id} value={center.id}>
              {center.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <FormControl sx={selectSx} disabled={batches.length === 0}>
        <InputLabel id="trainer-attendance-batch">{t('DASHBOARD.BATCH')}</InputLabel>
        <Select
          labelId="trainer-attendance-batch"
          label={t('DASHBOARD.BATCH')}
          value={batches.some((batch) => batch.cohortId === batchId) ? batchId : ''}
          onChange={(e) => onBatchChange(e.target.value)}
        >
          {batches.map((batch) => (
            <MenuItem key={batch.cohortId} value={batch.cohortId}>
              {batch.name}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    </>
  );
};

export default BatchSelectors;
