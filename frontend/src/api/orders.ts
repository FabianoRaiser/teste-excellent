import type {
  CreateOrderPayload,
  Order,
  PaginatedResult,
  UpdateOrderPayload,
} from '../types';
import { api } from './client';

export interface OrdersQuery {
  page?: number;
  pageSize?: number;
  status?: 'OPEN' | 'CLOSED';
  clientId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function fetchOrders(
  query: OrdersQuery = {},
): Promise<PaginatedResult<Order>> {
  const { data } = await api.get<PaginatedResult<Order>>('/orders', {
    params: query,
  });
  return data;
}

export async function fetchOrder(id: string): Promise<Order> {
  const { data } = await api.get<Order>(`/orders/${id}`);
  return data;
}

export async function createOrder(payload: CreateOrderPayload): Promise<Order> {
  const { data } = await api.post<Order>('/orders', payload);
  return data;
}

export async function updateOrder(
  id: string,
  payload: UpdateOrderPayload,
): Promise<Order> {
  const { data } = await api.patch<Order>(`/orders/${id}`, payload);
  return data;
}

export async function closeOrder(id: string): Promise<Order> {
  const { data } = await api.patch<Order>(`/orders/${id}/close`);
  return data;
}

export async function deleteOrder(id: string): Promise<void> {
  await api.delete(`/orders/${id}`);
}
