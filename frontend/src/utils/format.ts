import dayjs from 'dayjs';

export function formatCurrency(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return dayjs(value).format('DD/MM/YYYY HH:mm');
}

export function formatCnpj(value: string): string {
  const digits = value.replace(/\W/g, '').toUpperCase();
  if (digits.length !== 14) return value;
  return digits.replace(
    /^(.{2})(.{3})(.{3})(.{4})(.{2})$/,
    '$1.$2.$3/$4-$5',
  );
}

export function normalizeCnpjInput(value: string): string {
  return value.replace(/[^\dA-Za-z]/g, '').toUpperCase().slice(0, 14);
}
