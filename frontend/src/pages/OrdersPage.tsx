import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DataGrid,
  type GridColDef,
  type GridPaginationModel,
  type GridRowParams,
} from '@mui/x-data-grid';
import { ptBR } from '@mui/x-data-grid/locales';
import AddIcon from '@mui/icons-material/Add';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import RemoveCircleOutlineOutlinedIcon from '@mui/icons-material/RemoveCircleOutlineOutlined';
import {
  closeOrder,
  createOrder,
  deleteOrder,
  fetchOrders,
  updateOrder,
} from '../api/orders';
import { fetchClients } from '../api/clients';
import { fetchProducts } from '../api/products';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { actionCellSx, dataGridSx } from '../components/dataGridStyles';
import type { Client, Order, OrderStatus, Product } from '../types';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatDate } from '../utils/format';

interface OrderItemRow {
  productId: string;
  quantity: number;
}

const statusLabels: Record<OrderStatus, string> = {
  OPEN: 'Aberto',
  CLOSED: 'Fechado',
};

const statusColors: Record<OrderStatus, 'success' | 'default'> = {
  OPEN: 'success',
  CLOSED: 'default',
};

export function OrdersPage() {
  const queryClient = useQueryClient();
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [clientFilter, setClientFilter] = useState<Client | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [items, setItems] = useState<OrderItemRow[]>([{ productId: '', quantity: 1 }]);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [closeTarget, setCloseTarget] = useState<Order | null>(null);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);

  const filters = {
    status: statusFilter || undefined,
    clientId: clientFilter?.id,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  };

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: [
      'orders',
      paginationModel.page,
      paginationModel.pageSize,
      filters.status,
      filters.clientId,
      filters.dateFrom,
      filters.dateTo,
    ],
    queryFn: () =>
      fetchOrders({
        page: paginationModel.page + 1,
        pageSize: paginationModel.pageSize,
        ...filters,
      }),
  });

  const { data: clientsData } = useQuery({
    queryKey: ['clients-options'],
    queryFn: () => fetchClients({ page: 1, pageSize: 100 }),
  });

  const { data: productsData } = useQuery({
    queryKey: ['products-options'],
    queryFn: () => fetchProducts({ page: 1, pageSize: 100 }),
  });

  const clients = useMemo(() => clientsData?.data ?? [], [clientsData?.data]);
  const products = useMemo(() => productsData?.data ?? [], [productsData?.data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedClient) {
        throw new Error('Selecione um cliente');
      }
      const validItems = items.filter((item) => item.productId && item.quantity > 0);
      if (validItems.length === 0) {
        throw new Error('Adicione ao menos um item ao pedido');
      }
      const payload = {
        clientId: selectedClient.id,
        items: validItems,
      };
      if (editingOrder) {
        return updateOrder(editingOrder.id, payload);
      }
      return createOrder(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-options'] });
      closeDialog();
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-options'] });
      setDeleteTarget(null);
    },
  });

  const closeMutation = useMutation({
    mutationFn: (id: string) => closeOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      setCloseTarget(null);
    },
  });

  const openEditDialog = useCallback(
    (order: Order) => {
      setEditingOrder(order);
      setSelectedClient(order.client ?? clients.find((c) => c.id === order.clientId) ?? null);
      setItems(
        order.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      );
      setFormError(null);
      setDialogOpen(true);
    },
    [clients],
  );

  const columns = useMemo<GridColDef<Order>[]>(
    () => [
      {
        field: 'client',
        headerName: 'Cliente',
        flex: 1,
        minWidth: 180,
        valueGetter: (_value, row) => row.client?.legalName ?? '—',
      },
      {
        field: 'status',
        headerName: 'Status',
        width: 120,
        renderCell: ({ value }) => (
          <Chip
            size="small"
            label={statusLabels[value as OrderStatus]}
            color={statusColors[value as OrderStatus]}
          />
        ),
      },
      {
        field: 'totalAmount',
        headerName: 'Total',
        width: 130,
        valueFormatter: (value) => formatCurrency(String(value)),
      },
      {
        field: 'items',
        headerName: 'Itens',
        width: 80,
        sortable: false,
        valueGetter: (_value, row) => row.items?.length ?? 0,
      },
      {
        field: 'createdAt',
        headerName: 'Criado em',
        width: 160,
        valueFormatter: (value) => formatDate(String(value)),
      },
      {
        field: 'closedAt',
        headerName: 'Fechado em',
        width: 160,
        valueFormatter: (value) => formatDate(value ? String(value) : null),
      },
      {
        field: 'actions',
        headerName: 'Ações',
        width: 150,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={0.5} sx={actionCellSx}>
            {row.status === 'OPEN' && (
              <>
                <Tooltip title="Editar">
                  <IconButton
                    size="small"
                    onClick={(event) => {
                      event.stopPropagation();
                      openEditDialog(row);
                    }}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Fechar pedido">
                  <IconButton
                    size="small"
                    color="secondary"
                    onClick={(event) => {
                      event.stopPropagation();
                      setCloseTarget(row);
                    }}
                  >
                    <CheckCircleIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </>
            )}
            <Tooltip title="Excluir">
              <IconButton
                size="small"
                color="error"
                onClick={(event) => {
                  event.stopPropagation();
                  setDeleteTarget(row);
                }}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
      },
    ],
    [openEditDialog],
  );

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingOrder(null);
    setSelectedClient(null);
    setItems([{ productId: '', quantity: 1 }]);
    setFormError(null);
  };

  const openCreateDialog = () => {
    setEditingOrder(null);
    setSelectedClient(null);
    setItems([{ productId: '', quantity: 1 }]);
    setFormError(null);
    setDialogOpen(true);
  };

  const updateItem = (index: number, patch: Partial<OrderItemRow>) => {
    setItems((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  };

  const addItem = () => {
    setItems((current) => [...current, { productId: '', quantity: 1 }]);
  };

  const removeItem = (index: number) => {
    setItems((current) => current.filter((_, i) => i !== index));
  };

  const getProduct = (productId: string): Product | undefined =>
    products.find((product) => product.id === productId);

  const applyFilters = () => {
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
          <Typography variant="h5">Pedidos</Typography>
          <Typography variant="body2" color="text.secondary">
            Gerencie pedidos abertos e fechados
          </Typography>
        </Box>
        <Button startIcon={<AddIcon />} onClick={openCreateDialog}>
          Novo pedido
        </Button>
      </Stack>

      {error && <Alert severity="error">{getErrorMessage(error)}</Alert>}

      <Paper sx={{ p: 2 }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          sx={{ mb: 2, alignItems: 'flex-start' }}
        >
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel>Status</InputLabel>
            <Select
              label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as OrderStatus | '')}
            >
              <MenuItem value="">Todos</MenuItem>
              <MenuItem value="OPEN">Aberto</MenuItem>
              <MenuItem value="CLOSED">Fechado</MenuItem>
            </Select>
          </FormControl>

          <Autocomplete
            size="small"
            options={clients}
            value={clientFilter}
            onChange={(_event, value) => setClientFilter(value)}
            getOptionLabel={(option) => option.legalName}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Cliente" />}
            sx={{ minWidth: 240 }}
          />

          <TextField
            size="small"
            label="Data inicial"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            size="small"
            label="Data final"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />

          <Button variant="outlined" onClick={applyFilters}>
            Filtrar
          </Button>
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
          sx={dataGridSx}
          localeText={ptBR.components.MuiDataGrid.defaultProps.localeText}
          getRowId={(row) => row.id}
          onRowClick={(params: GridRowParams<Order>) => setDetailOrder(params.row)}
        />
      </Paper>

      <Dialog
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrder(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Detalhes do pedido</DialogTitle>
        <DialogContent>
          {detailOrder && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} useFlexGap>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Cliente
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {detailOrder.client?.legalName ?? '—'}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Status
                  </Typography>
                  <Box sx={{ mt: 0.5 }}>
                    <Chip
                      size="small"
                      label={statusLabels[detailOrder.status]}
                      color={statusColors[detailOrder.status]}
                    />
                  </Box>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Total
                  </Typography>
                  <Typography variant="body1" sx={{ fontWeight: 600 }}>
                    {formatCurrency(detailOrder.totalAmount)}
                  </Typography>
                </Box>
              </Stack>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Criado em
                  </Typography>
                  <Typography variant="body2">
                    {formatDate(detailOrder.createdAt)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Fechado em
                  </Typography>
                  <Typography variant="body2">
                    {formatDate(detailOrder.closedAt)}
                  </Typography>
                </Box>
              </Stack>

              <Divider />

              <Typography variant="subtitle2">
                Itens ({detailOrder.items?.length ?? 0})
              </Typography>

              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Produto</TableCell>
                    <TableCell align="right">Qtd.</TableCell>
                    <TableCell align="right">Preço unit.</TableCell>
                    <TableCell align="right">Subtotal</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(detailOrder.items ?? []).map((item) => {
                    const subtotal =
                      Number(item.unitPrice) * item.quantity;
                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          {item.product?.description ?? item.productId}
                        </TableCell>
                        <TableCell align="right">{item.quantity}</TableCell>
                        <TableCell align="right">
                          {formatCurrency(item.unitPrice)}
                        </TableCell>
                        <TableCell align="right">
                          {formatCurrency(subtotal.toFixed(2))}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          {detailOrder?.status === 'OPEN' && (
            <Button
              variant="outlined"
              onClick={() => {
                if (!detailOrder) return;
                openEditDialog(detailOrder);
                setDetailOrder(null);
              }}
            >
              Editar
            </Button>
          )}
          <Button onClick={() => setDetailOrder(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={dialogOpen} onClose={closeDialog} maxWidth="md" fullWidth>
        <DialogTitle>{editingOrder ? 'Editar pedido' : 'Novo pedido'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <Autocomplete
              options={clients}
              value={selectedClient}
              onChange={(_event, value) => setSelectedClient(value)}
              getOptionLabel={(option) => option.legalName}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              renderInput={(params) => (
                <TextField {...params} label="Cliente" required />
              )}
            />

            <Typography variant="subtitle2">Itens do pedido</Typography>

            {items.map((item, index) => {
              const product = getProduct(item.productId);
              return (
                <Stack
                  key={`item-${index}`}
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  sx={{ alignItems: { sm: 'center' } }}
                >
                  <Autocomplete
                    options={products}
                    value={product ?? null}
                    onChange={(_event, value) =>
                      updateItem(index, { productId: value?.id ?? '' })
                    }
                    getOptionLabel={(option) =>
                      `${option.description} — ${formatCurrency(option.salePrice)} (estoque: ${option.stock})`
                    }
                    isOptionEqualToValue={(option, value) => option.id === value.id}
                    renderInput={(params) => (
                      <TextField {...params} label="Produto" required />
                    )}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    label="Quantidade"
                    type="number"
                    slotProps={{ htmlInput: { min: 1, step: 1 } }}
                    value={item.quantity}
                    onChange={(e) =>
                      updateItem(index, { quantity: Number(e.target.value) || 1 })
                    }
                    sx={{ width: 120 }}
                  />
                  <IconButton
                    color="error"
                    onClick={() => removeItem(index)}
                    disabled={items.length === 1}
                  >
                    <RemoveCircleOutlineOutlinedIcon />
                  </IconButton>
                </Stack>
              );
            })}

            <Button variant="outlined" startIcon={<AddIcon />} onClick={addItem}>
              Adicionar item
            </Button>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" color="inherit" onClick={closeDialog}>
            Cancelar
          </Button>
          <Button
            onClick={() => saveMutation.mutate()}
            loading={saveMutation.isPending}
            disabled={!selectedClient}
          >
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir pedido"
        description="Deseja excluir este pedido? O estoque será devolvido se o pedido estiver aberto."
        confirmLabel="Excluir"
        loading={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(closeTarget)}
        title="Fechar pedido"
        description={`Deseja fechar o pedido de "${closeTarget?.client?.legalName ?? 'cliente'}"? Após fechado, não poderá ser editado.`}
        confirmLabel="Fechar"
        loading={closeMutation.isPending}
        onClose={() => setCloseTarget(null)}
        onConfirm={() => closeTarget && closeMutation.mutate(closeTarget.id)}
      />
    </Stack>
  );
}
