import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DataGrid,
  type GridColDef,
  type GridPaginationModel,
} from '@mui/x-data-grid';
import { ptBR } from '@mui/x-data-grid/locales';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import SearchIcon from '@mui/icons-material/Search';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import {
  createClient,
  deleteClient,
  fetchClients,
  lookupCnpj,
  updateClient,
} from '../api/clients';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { actionCellSx } from '../components/dataGridStyles';
import type { Client } from '../types';
import { getErrorMessage } from '../utils/errors';
import { formatCnpj, formatDate, normalizeCnpjInput } from '../utils/format';

interface ClientFormState {
  legalName: string;
  cnpj: string;
  email: string;
}

const emptyForm: ClientFormState = {
  legalName: '',
  cnpj: '',
  email: '',
};

function extractLegalNameFromLookup(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  if (typeof record.razao_social === 'string') return record.razao_social;
  const establishment = record.estabelecimento;
  if (establishment && typeof establishment === 'object') {
    const est = establishment as Record<string, unknown>;
    if (typeof est.nome_fantasia === 'string') return est.nome_fantasia;
  }
  return null;
}

function extractEmailFromLookup(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const establishment = record.estabelecimento;
  if (establishment && typeof establishment === 'object') {
    const est = establishment as Record<string, unknown>;
    if (typeof est.email === 'string' && est.email.trim()) return est.email;
  }
  return null;
}

export function ClientsPage() {
  const queryClient = useQueryClient();
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [form, setForm] = useState<ClientFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['clients', paginationModel.page, paginationModel.pageSize, search],
    queryFn: () =>
      fetchClients({
        page: paginationModel.page + 1,
        pageSize: paginationModel.pageSize,
        search: search || undefined,
      }),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingClient) {
        return updateClient(editingClient.id, form);
      }
      return createClient(form);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setDialogOpen(false);
      setEditingClient(null);
      setForm(emptyForm);
      setFormError(null);
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteClient(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setDeleteTarget(null);
    },
  });

  const lookupMutation = useMutation({
    mutationFn: () => lookupCnpj(form.cnpj),
    onSuccess: (result) => {
      const legalName = extractLegalNameFromLookup(result);
      const email = extractEmailFromLookup(result);
      setForm((current) => ({
        ...current,
        legalName: legalName ?? current.legalName,
        email: email ?? current.email,
      }));
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const columns = useMemo<GridColDef<Client>[]>(
    () => [
      { field: 'legalName', headerName: 'Razão social', flex: 1, minWidth: 200 },
      {
        field: 'cnpj',
        headerName: 'CNPJ',
        width: 180,
        valueFormatter: (value) => formatCnpj(String(value)),
      },
      { field: 'email', headerName: 'E-mail', flex: 1, minWidth: 200 },
      {
        field: 'createdAt',
        headerName: 'Criado em',
        width: 160,
        valueFormatter: (value) => formatDate(String(value)),
      },
      {
        field: 'actions',
        headerName: 'Ações',
        width: 110,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={0.5} sx={actionCellSx}>
            <Tooltip title="Editar">
              <IconButton size="small" onClick={() => openEditDialog(row)}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Excluir">
              <IconButton size="small" color="error" onClick={() => setDeleteTarget(row)}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
      },
    ],
    [],
  );

  const openCreateDialog = () => {
    setEditingClient(null);
    setForm(emptyForm);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (client: Client) => {
    setEditingClient(client);
    setForm({
      legalName: client.legalName,
      cnpj: client.cnpj,
      email: client.email,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSearch = () => {
    setSearch(searchInput.trim());
    setPaginationModel((current) => ({ ...current, page: 0 }));
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        sx={{ justifyContent: 'space-between' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h5">Clientes</Typography>
          <Typography variant="body2" color="text.secondary">
            Gerencie clientes PJ com consulta de CNPJ
          </Typography>
        </Box>
        <Button startIcon={<AddIcon />} onClick={openCreateDialog}>
          Novo cliente
        </Button>
      </Stack>

      {error && <Alert severity="error">{getErrorMessage(error)}</Alert>}

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField
            size="small"
            label="Buscar"
            placeholder="Razão social, CNPJ ou e-mail"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            sx={{ minWidth: 280 }}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton size="small" onClick={handleSearch}>
                      <SearchIcon />
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
        </Stack>

        <DataGrid
          rows={data?.data ?? []}
          columns={columns}
          loading={isLoading || isFetching}
          rowCount={data?.total ?? 0}
          paginationMode="server"
          paginationModel={paginationModel}
          onPaginationModelChange={setPaginationModel}
          pageSizeOptions={[10, 25, 50]}
          disableRowSelectionOnClick
          autoHeight
          sx={{
            '& .MuiDataGrid-cell': {
              display: 'flex',
              alignItems: 'center',
            },
            '& .MuiDataGrid-columnHeader': {
              display: 'flex',
              alignItems: 'center',
            },
          }}
          localeText={ptBR.components.MuiDataGrid.defaultProps.localeText}
          getRowId={(row) => row.id}
        />
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingClient ? 'Editar cliente' : 'Novo cliente'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              sx={{ alignItems: { xs: 'stretch', sm: 'flex-end' } }}
            >
              <TextField
                label="CNPJ"
                value={formatCnpj(form.cnpj)}
                onChange={(e) =>
                  setForm((current) => ({
                    ...current,
                    cnpj: normalizeCnpjInput(e.target.value),
                  }))
                }
                required
                fullWidth
                sx={{ flex: 1, minWidth: 0 }}
              />
              <Button
                variant="outlined"
                startIcon={<TravelExploreIcon />}
                onClick={() => lookupMutation.mutate()}
                loading={lookupMutation.isPending}
                disabled={form.cnpj.length < 14}
                sx={{
                  flexShrink: 0,
                  height: 56,
                  px: 2.5,
                  whiteSpace: 'nowrap',
                }}
              >
                Consultar CNPJ
              </Button>
            </Stack>
            <TextField
              label="Razão social"
              value={form.legalName}
              onChange={(e) => setForm((current) => ({ ...current, legalName: e.target.value }))}
              required
              fullWidth
            />
            <TextField
              label="E-mail"
              type="email"
              value={form.email}
              onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
              required
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" color="inherit" onClick={() => setDialogOpen(false)}>
            Cancelar
          </Button>
          <Button
            onClick={() => saveMutation.mutate()}
            loading={saveMutation.isPending}
            disabled={!form.legalName || !form.cnpj || !form.email}
          >
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir cliente"
        description={`Deseja excluir o cliente "${deleteTarget?.legalName}"? Esta ação anonimiza os dados.`}
        confirmLabel="Excluir"
        loading={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </Stack>
  );
}
