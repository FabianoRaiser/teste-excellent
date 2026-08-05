import type { PaginatedResult, Product } from '../types';
import { api } from './client';

export interface ProductsQuery {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface ProductFormValues {
  description: string;
  salePrice: number;
  stock: number;
}

export async function fetchProducts(
  query: ProductsQuery = {},
): Promise<PaginatedResult<Product>> {
  const { data } = await api.get<PaginatedResult<Product>>('/products', {
    params: query,
  });
  return data;
}

export async function fetchProduct(id: string): Promise<Product> {
  const { data } = await api.get<Product>(`/products/${id}`);
  return data;
}

export async function createProduct(
  values: ProductFormValues,
  images: File[],
): Promise<Product> {
  const formData = new FormData();
  formData.append('description', values.description);
  formData.append('salePrice', String(values.salePrice));
  formData.append('stock', String(values.stock));
  for (const file of images) {
    formData.append('images', file);
  }

  const { data } = await api.post<Product>('/products', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function updateProduct(
  id: string,
  values: Partial<ProductFormValues>,
): Promise<Product> {
  const { data } = await api.patch<Product>(`/products/${id}`, values);
  return data;
}

export async function addProductImages(
  id: string,
  images: File[],
): Promise<Product> {
  const formData = new FormData();
  for (const file of images) {
    formData.append('images', file);
  }
  const { data } = await api.post<Product>(`/products/${id}/images`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function deleteProductImage(
  productId: string,
  imageId: string,
): Promise<void> {
  await api.delete(`/products/${productId}/images/${imageId}`);
}

export async function deleteProduct(id: string): Promise<void> {
  await api.delete(`/products/${id}`);
}
