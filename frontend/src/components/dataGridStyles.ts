import type { SxProps, Theme } from '@mui/material';

/** Centers cell content vertically in MUI DataGrid rows. */
export const dataGridSx: SxProps<Theme> = {
  '& .MuiDataGrid-cell': {
    display: 'flex',
    alignItems: 'center',
  },
  '& .MuiDataGrid-columnHeader': {
    display: 'flex',
    alignItems: 'center',
  },
  '& .MuiDataGrid-row': {
    cursor: 'pointer',
  },
};

export const actionCellSx: SxProps<Theme> = {
  display: 'flex',
  alignItems: 'center',
  height: '100%',
};
