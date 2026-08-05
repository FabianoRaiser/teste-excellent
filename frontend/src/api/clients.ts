import type {
  Client,
  CreateClientPayload,
  PaginatedResult,
  UpdateClientPayload,
} from '../types';
import { api } from './client';

export interface ClientsQuery {
  page?: number;
  pageSize?: number;
  search?: string;
}

export async function fetchClients(
  query: ClientsQuery = {},
): Promise<PaginatedResult<Client>> {
  const { data } = await api.get<PaginatedResult<Client>>('/clients', {
    params: query,
  });
  return data;
}

export async function fetchClient(id: string): Promise<Client> {
  const { data } = await api.get<Client>(`/clients/${id}`);
  return data;
}

export async function createClient(payload: CreateClientPayload): Promise<Client> {
  const { data } = await api.post<Client>('/clients', payload);
  return data;
}

export async function updateClient(
  id: string,
  payload: UpdateClientPayload,
): Promise<Client> {
  const { data } = await api.patch<Client>(`/clients/${id}`, payload);
  return data;
}

export async function deleteClient(id: string): Promise<void> {
  await api.delete(`/clients/${id}`);
}

export async function lookupCnpj(cnpj: string): Promise<unknown> {
  const { data } = await api.get(`/clients/cnpj/${encodeURIComponent(cnpj)}`);
  return data;
}
