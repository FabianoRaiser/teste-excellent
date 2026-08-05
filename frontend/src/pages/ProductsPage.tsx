import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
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
  type GridRowParams,
} from '@mui/x-data-grid';
import { ptBR } from '@mui/x-data-grid/locales';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import SearchIcon from '@mui/icons-material/Search';
import {
  addProductImages,
  createProduct,
  deleteProduct,
  deleteProductImage,
  fetchProducts,
  updateProduct,
} from '../api/products';
import { getImageUrl } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { actionCellSx, dataGridSx } from '../components/dataGridStyles';
import type { Product, ProductImage } from '../types';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatDate } from '../utils/format';

interface ProductFormState {
  description: string;
  salePrice: string;
  stock: string;
}

const emptyForm: ProductFormState = {
  description: '',
  salePrice: '',
  stock: '0',
};

const MAX_IMAGES = 10;

export function ProductsPage() {
  const queryClient = useQueryClient();
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [imageToRemove, setImageToRemove] = useState<ProductImage | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['products', paginationModel.page, paginationModel.pageSize, search],
    queryFn: () =>
      fetchProducts({
        page: paginationModel.page + 1,
        pageSize: paginationModel.pageSize,
        search: search || undefined,
      }),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        description: form.description,
        salePrice: Number(form.salePrice),
        stock: Number(form.stock),
      };
      if (editingProduct) {
        const updated = await updateProduct(editingProduct.id, payload);
        if (imageFiles.length > 0) {
          return addProductImages(editingProduct.id, imageFiles);
        }
        return updated;
      }
      return createProduct(payload, imageFiles);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      closeDialog();
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProduct(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setDeleteTarget(null);
    },
  });

  const removeImageMutation = useMutation({
    mutationFn: ({
      productId,
      imageId,
    }: {
      productId: string;
      imageId: string;
    }) => deleteProductImage(productId, imageId),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditingProduct((current) =>
        current
          ? {
              ...current,
              images: (current.images ?? []).filter(
                (image) => image.id !== variables.imageId,
              ),
            }
          : current,
      );
      setImageToRemove(null);
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const openEditDialog = useCallback((product: Product) => {
    setEditingProduct(product);
    setForm({
      description: product.description,
      salePrice: product.salePrice,
      stock: String(product.stock),
    });
    setImageFiles([]);
    setImagePreviews((current) => {
      current.forEach((url) => URL.revokeObjectURL(url));
      return [];
    });
    setFormError(null);
    setDialogOpen(true);
  }, []);

  const columns = useMemo<GridColDef<Product>[]>(
    () => [
      {
        field: 'images',
        headerName: 'Imagem',
        width: 90,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => {
          const firstImage = row.images?.[0];
          if (!firstImage) {
            return (
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  bgcolor: 'grey.100',
                  borderRadius: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  color: 'text.secondary',
                }}
              >
                —
              </Box>
            );
          }
          return (
            <Box
              component="img"
              src={getImageUrl(firstImage.url || firstImage.objectKey)}
              alt={row.description}
              sx={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 1 }}
            />
          );
        },
      },
      { field: 'description', headerName: 'Descrição', flex: 1, minWidth: 220 },
      {
        field: 'salePrice',
        headerName: 'Preço',
        width: 130,
        valueFormatter: (value) => formatCurrency(String(value)),
      },
      { field: 'stock', headerName: 'Estoque', width: 100 },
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
    setEditingProduct(null);
    setForm(emptyForm);
    setImageFiles([]);
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    setImagePreviews([]);
    setFormError(null);
    setImageToRemove(null);
  };

  const openCreateDialog = () => {
    setEditingProduct(null);
    setForm(emptyForm);
    setImageFiles([]);
    setImagePreviews([]);
    setFormError(null);
    setDialogOpen(true);
  };

  const existingImages = editingProduct?.images ?? [];
  const totalImagesCount = existingImages.length + imageFiles.length;
  const canAddMoreImages = totalImagesCount < MAX_IMAGES;

  const handleImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_IMAGES - existingImages.length - imageFiles.length;
    if (remainingSlots <= 0) {
      setFormError(`Máximo de ${MAX_IMAGES} imagens por produto`);
      return;
    }

    const nextFiles = [...imageFiles, ...files].slice(
      0,
      imageFiles.length + remainingSlots,
    );
    imagePreviews.forEach((url) => URL.revokeObjectURL(url));
    setImageFiles(nextFiles);
    setImagePreviews(nextFiles.map((file) => URL.createObjectURL(file)));
    setFormError(null);
  };

  const removePendingImage = (index: number) => {
    setImageFiles((current) => current.filter((_, i) => i !== index));
    setImagePreviews((current) => {
      const removed = current[index];
      if (removed) URL.revokeObjectURL(removed);
      return current.filter((_, i) => i !== index);
    });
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
          <Typography variant="h5">Produtos</Typography>
          <Typography variant="body2" color="text.secondary">
            Cadastro de produtos com upload de imagens
          </Typography>
        </Box>
        <Button startIcon={<AddIcon />} onClick={openCreateDialog}>
          Novo produto
        </Button>
      </Stack>

      {error && <Alert severity="error">{getErrorMessage(error)}</Alert>}

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
          <TextField
            size="small"
            label="Buscar"
            placeholder="Descrição do produto"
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
          sx={dataGridSx}
          localeText={ptBR.components.MuiDataGrid.defaultProps.localeText}
          getRowId={(row) => row.id}
          onRowClick={(params: GridRowParams<Product>) => setDetailProduct(params.row)}
        />
      </Paper>

      <Drawer
        anchor="right"
        open={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
        slotProps={{
          paper: { sx: { width: { xs: '100%', sm: 420 } } },
        }}
      >
        {detailProduct && (
          <Box sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column' }}>
            <Stack
              direction="row"
              sx={{ justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}
            >
              <Box>
                <Typography variant="h6">Detalhes do produto</Typography>
                <Typography variant="body2" color="text.secondary">
                  Visualização rápida
                </Typography>
              </Box>
              <IconButton onClick={() => setDetailProduct(null)} aria-label="Fechar">
                <CloseIcon />
              </IconButton>
            </Stack>

            <Stack spacing={2} sx={{ flex: 1, overflow: 'auto' }}>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Descrição
                </Typography>
                <Typography variant="body1" sx={{ fontWeight: 600 }}>
                  {detailProduct.description}
                </Typography>
              </Box>

              <Stack direction="row" spacing={3}>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Preço de venda
                  </Typography>
                  <Typography variant="body1">
                    {formatCurrency(detailProduct.salePrice)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Estoque
                  </Typography>
                  <Typography variant="body1">{detailProduct.stock}</Typography>
                </Box>
              </Stack>

              <Box>
                <Typography variant="caption" color="text.secondary">
                  Criado em
                </Typography>
                <Typography variant="body1">
                  {formatDate(detailProduct.createdAt)}
                </Typography>
              </Box>

              <Divider />

              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                  Imagens ({detailProduct.images?.length ?? 0})
                </Typography>
                {(detailProduct.images?.length ?? 0) === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Nenhuma imagem cadastrada.
                  </Typography>
                ) : (
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                    {detailProduct.images?.map((image) => (
                      <Box
                        key={image.id}
                        component="img"
                        src={getImageUrl(image.url || image.objectKey)}
                        alt={detailProduct.description}
                        sx={{
                          width: 120,
                          height: 120,
                          objectFit: 'cover',
                          borderRadius: 1,
                          border: '1px solid',
                          borderColor: 'divider',
                        }}
                      />
                    ))}
                  </Stack>
                )}
              </Box>
            </Stack>

            <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
              <Button
                variant="outlined"
                fullWidth
                onClick={() => {
                  openEditDialog(detailProduct);
                  setDetailProduct(null);
                }}
              >
                Editar
              </Button>
              <Button variant="contained" fullWidth onClick={() => setDetailProduct(null)}>
                Fechar
              </Button>
            </Stack>
          </Box>
        )}
      </Drawer>

      <Dialog open={dialogOpen} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>{editingProduct ? 'Editar produto' : 'Novo produto'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField
              label="Descrição"
              value={form.description}
              onChange={(e) => setForm((current) => ({ ...current, description: e.target.value }))}
              required
              fullWidth
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Preço de venda"
                type="number"
                slotProps={{ htmlInput: { min: 0, step: 0.01 } }}
                value={form.salePrice}
                onChange={(e) => setForm((current) => ({ ...current, salePrice: e.target.value }))}
                required
                fullWidth
              />
              <TextField
                label="Estoque"
                type="number"
                slotProps={{ htmlInput: { min: 0, step: 1 } }}
                value={form.stock}
                onChange={(e) => setForm((current) => ({ ...current, stock: e.target.value }))}
                required
                fullWidth
              />
            </Stack>

            <Box>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                sx={{ mb: 1, alignItems: { sm: 'center' } }}
              >
                <Button
                  variant="outlined"
                  component="label"
                  startIcon={<PhotoCameraIcon />}
                  disabled={!canAddMoreImages}
                >
                  Adicionar imagens
                  <input
                    hidden
                    type="file"
                    accept="image/png,image/jpeg,image/bmp"
                    multiple
                    onChange={handleImageChange}
                  />
                </Button>
                <Typography variant="caption" color="text.secondary">
                  PNG, JPEG ou BMP — máx. 10 MB · {totalImagesCount}/{MAX_IMAGES}
                </Typography>
              </Stack>

              {(existingImages.length > 0 || imagePreviews.length > 0) && (
                <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }} useFlexGap>
                  {existingImages.map((image) => (
                    <Box
                      key={image.id}
                      sx={{
                        position: 'relative',
                        width: 88,
                        height: 88,
                        borderRadius: 1,
                        overflow: 'hidden',
                        border: '1px solid',
                        borderColor: 'divider',
                      }}
                    >
                      <Box
                        component="img"
                        src={getImageUrl(image.url || image.objectKey)}
                        alt={form.description}
                        sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <IconButton
                        size="small"
                        aria-label="Remover imagem"
                        onClick={() => setImageToRemove(image)}
                        sx={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          bgcolor: 'rgba(0,0,0,0.55)',
                          color: 'common.white',
                          '&:hover': { bgcolor: 'rgba(0,0,0,0.75)' },
                        }}
                      >
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  ))}

                  {imagePreviews.map((preview, index) => (
                    <Box
                      key={preview}
                      sx={{
                        position: 'relative',
                        width: 88,
                        height: 88,
                        borderRadius: 1,
                        overflow: 'hidden',
                        border: '1px dashed',
                        borderColor: 'primary.main',
                      }}
                    >
                      <Box
                        component="img"
                        src={preview}
                        alt={`Nova imagem ${index + 1}`}
                        sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <IconButton
                        size="small"
                        aria-label="Remover pré-visualização"
                        onClick={() => removePendingImage(index)}
                        sx={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          bgcolor: 'rgba(0,0,0,0.55)',
                          color: 'common.white',
                          '&:hover': { bgcolor: 'rgba(0,0,0,0.75)' },
                        }}
                      >
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  ))}
                </Stack>
              )}
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" color="inherit" onClick={closeDialog}>
            Cancelar
          </Button>
          <Button
            onClick={() => saveMutation.mutate()}
            loading={saveMutation.isPending}
            disabled={!form.description || form.salePrice === '' || form.stock === ''}
          >
            Salvar
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir produto"
        description={`Deseja excluir o produto "${deleteTarget?.description}"?`}
        confirmLabel="Excluir"
        loading={deleteMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(imageToRemove)}
        title="Remover imagem"
        description="Deseja remover esta imagem do produto?"
        confirmLabel="Remover"
        loading={removeImageMutation.isPending}
        onClose={() => setImageToRemove(null)}
        onConfirm={() => {
          if (!editingProduct || !imageToRemove) return;
          removeImageMutation.mutate({
            productId: editingProduct.id,
            imageId: imageToRemove.id,
          });
        }}
      />
    </Stack>
  );
}
