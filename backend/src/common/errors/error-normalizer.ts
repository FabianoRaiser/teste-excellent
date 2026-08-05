import { HttpException, HttpStatus } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

export interface NormalizedError {
  statusCode: number;
  message: string;
  errors?: unknown;
}

/**
 * Normalizes exceptions into user-facing Portuguese API responses.
 * Hides raw ORM/driver messages (Prisma, TypeORM, PostgreSQL, etc.).
 */
export class ErrorNormalizer {
  private static readonly MESSAGE_MAP: Record<string, string> = {
    'Email already registered': 'Este e-mail já está cadastrado',
    'Invalid credentials': 'Credenciais inválidas',
    'Client not found': 'Cliente não encontrado',
    'Product not found': 'Produto não encontrado',
    'Order not found': 'Pedido não encontrado',
    'Product image not found': 'Imagem do produto não encontrada',
    'CNPJ not found': 'CNPJ não encontrado',
    'Invalid CNPJ check digits': 'Dígitos verificadores do CNPJ inválidos',
    'A client with this CNPJ already exists':
      'Já existe um cliente com este CNPJ',
    'Only open orders can be edited':
      'Somente pedidos abertos podem ser editados',
    'Order is already closed': 'O pedido já está fechado',
    'Order cannot be completed: insufficient stock':
      'Pedido não pode ser concluído: estoque insuficiente',
    'Product cannot be deleted while it is part of an open order':
      'Produto não pode ser excluído enquanto estiver em um pedido aberto',
    'Failed to reach CNPJ lookup service':
      'Falha ao consultar o serviço de CNPJ',
    'Failed to upload product images to storage. The product was not created.':
      'Falha ao enviar as imagens. O produto não foi criado',
    'Failed to upload product images to storage':
      'Falha ao enviar as imagens do produto',
    'At least one image file is required':
      'É necessário enviar ao menos uma imagem',
    'Validation failed': 'Falha na validação dos dados',
    'Internal server error': 'Erro interno do servidor',
    Unauthorized: 'Não autorizado',
    Forbidden: 'Acesso negado',
    'Not Found': 'Recurso não encontrado',
    'Bad Request': 'Requisição inválida',
  };

  normalize(exception: unknown): NormalizedError {
    if (exception instanceof HttpException) {
      return this.fromHttpException(exception);
    }

    if (exception instanceof QueryFailedError) {
      return this.fromDatabaseError(exception as QueryFailedError<Error>);
    }

    if (exception instanceof Error) {
      return this.fromGenericError(exception);
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Ocorreu um erro inesperado. Tente novamente.',
    };
  }

  private fromHttpException(exception: HttpException): NormalizedError {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();

    if (typeof response === 'string') {
      return {
        statusCode,
        message: this.translate(response),
      };
    }

    const body = response as Record<string, unknown>;
    let message = exception.message;
    let errors: unknown;

    if (Array.isArray(body.message)) {
      message = 'Falha na validação dos dados';
      errors = (body.message as string[]).map((item) => this.translate(item));
    } else if (typeof body.message === 'string') {
      message = this.translate(body.message);
    }

    if (body.errors !== undefined) {
      errors = body.errors;
    }

    return { statusCode, message, ...(errors !== undefined ? { errors } : {}) };
  }

  private fromDatabaseError(exception: QueryFailedError): NormalizedError {
    const driverError = exception.driverError as
      { code?: string; message?: string } | undefined;
    const code = driverError?.code;
    const raw =
      `${exception.message} ${driverError?.message ?? ''}`.toLowerCase();

    if (
      code === '42704' ||
      raw.includes('orderstatus') ||
      raw.includes('does not exist')
    ) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message:
          'Erro de configuração do banco de dados ao criar o pedido. Contate o suporte.',
      };
    }

    if (code === '23505' || raw.includes('duplicate')) {
      return {
        statusCode: HttpStatus.CONFLICT,
        message: 'Já existe um registro com esses dados',
      };
    }

    if (code === '23503') {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Referência inválida: registro relacionado não encontrado',
      };
    }

    if (code === '23502' || raw.includes('not-null constraint')) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message:
          'Não foi possível salvar o pedido. Verifique os itens e tente novamente.',
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Não foi possível concluir a operação no banco de dados',
    };
  }

  private fromGenericError(exception: Error): NormalizedError {
    const raw = exception.message;

    if (
      /prisma/i.test(raw) ||
      /typeorm/i.test(raw) ||
      /queryfailederror/i.test(raw) ||
      /orderstatus/i.test(raw) ||
      /does not exist/i.test(raw)
    ) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Não foi possível concluir a operação. Tente novamente.',
      };
    }

    const translated = this.translate(raw);
    if (translated !== raw) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: translated,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Ocorreu um erro inesperado. Tente novamente.',
    };
  }

  private translate(message: string): string {
    const exact = ErrorNormalizer.MESSAGE_MAP[message];
    if (exact) return exact;

    for (const [key, value] of Object.entries(ErrorNormalizer.MESSAGE_MAP)) {
      if (message.includes(key)) {
        return value;
      }
    }

    if (/Product .+ not found/i.test(message)) {
      return 'Produto não encontrado';
    }

    if (/Duplicate product .+ in order items/i.test(message)) {
      return 'Há produtos duplicados nos itens do pedido';
    }

    if (/Unsupported image type/i.test(message)) {
      return 'Tipo de imagem não suportado. Use PNG, JPEG ou BMP';
    }

    if (/exceeds the maximum size/i.test(message)) {
      return 'A imagem excede o tamanho máximo de 10 MB';
    }

    if (/A product can have at most/i.test(message)) {
      return 'O produto atingiu o limite máximo de imagens';
    }

    return message;
  }
}
