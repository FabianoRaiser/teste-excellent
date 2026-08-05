import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { ErrorNormalizer } from './error-normalizer';

describe('ErrorNormalizer', () => {
  const normalizer = new ErrorNormalizer();

  it('translates known HttpException messages to Portuguese', () => {
    const result = normalizer.normalize(
      new ConflictException('Order cannot be completed: insufficient stock'),
    );

    expect(result).toEqual({
      statusCode: 409,
      message: 'Pedido não pode ser concluído: estoque insuficiente',
    });
  });

  it('hides raw Prisma/database messages', () => {
    const result = normalizer.normalize(
      new Error(
        'Invalid prisma.order.create() invocation: Database error. Code: 42704. Message: type "public.OrderStatus" does not exist',
      ),
    );

    expect(result.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(result.message).toBe(
      'Não foi possível concluir a operação. Tente novamente.',
    );
    expect(result.message).not.toMatch(/prisma/i);
    expect(result.message).not.toMatch(/OrderStatus/);
  });

  it('maps QueryFailedError missing type to a friendly message', () => {
    const driverError = Object.assign(
      new Error('type "public.OrderStatus" does not exist'),
      {
        code: '42704',
      },
    );
    const error = new QueryFailedError('INSERT INTO orders', [], driverError);

    const result = normalizer.normalize(error);

    expect(result.statusCode).toBe(500);
    expect(result.message).toContain('banco de dados');
    expect(result.message).not.toMatch(/OrderStatus/);
  });

  it('translates validation arrays', () => {
    const exception = new HttpException(
      {
        message: ['salePrice must be a number', 'stock must be an integer'],
        error: 'Bad Request',
      },
      HttpStatus.BAD_REQUEST,
    );

    const result = normalizer.normalize(exception);

    expect(result.statusCode).toBe(400);
    expect(result.message).toBe('Falha na validação dos dados');
    expect(result.errors).toEqual([
      'salePrice must be a number',
      'stock must be an integer',
    ]);
  });
});
