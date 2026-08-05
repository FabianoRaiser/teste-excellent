export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface User {
  id: string;
  email: string;
}

export interface AuthResult {
  accessToken: string;
  user: User;
}

export interface Client {
  id: string;
  legalName: string;
  cnpj: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductImage {
  id: string;
  productId: string;
  objectKey: string;
  sortOrder: number;
  url: string;
  createdAt: string;
}

export interface Product {
  id: string;
  description: string;
  salePrice: string;
  stock: number;
  images?: ProductImage[];
  createdAt: string;
  updatedAt: string;
}

export type OrderStatus = 'OPEN' | 'CLOSED';

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  product?: Product;
}

export interface Order {
  id: string;
  clientId: string;
  status: OrderStatus;
  totalAmount: string;
  closedAt: string | null;
  items: OrderItem[];
  client?: Client;
  createdAt: string;
  updatedAt: string;
}

export interface CreateClientPayload {
  legalName: string;
  cnpj: string;
  email: string;
}

export interface UpdateClientPayload {
  legalName?: string;
  cnpj?: string;
  email?: string;
}

export interface CreateOrderItemPayload {
  productId: string;
  quantity: number;
}

export interface CreateOrderPayload {
  clientId: string;
  items: CreateOrderItemPayload[];
}

export interface UpdateOrderPayload {
  clientId?: string;
  items?: CreateOrderItemPayload[];
}
