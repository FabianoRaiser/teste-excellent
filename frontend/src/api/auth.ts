import type { AuthResult } from '../types';
import { api, setAccessToken } from './client';

export async function login(email: string, password: string): Promise<AuthResult> {
  const { data } = await api.post<AuthResult>('/auth/login', { email, password });
  setAccessToken(data.accessToken);
  return data;
}

export async function register(
  email: string,
  password: string,
): Promise<AuthResult> {
  const { data } = await api.post<AuthResult>('/auth/register', {
    email,
    password,
  });
  setAccessToken(data.accessToken);
  return data;
}
