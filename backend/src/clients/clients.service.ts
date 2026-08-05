import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { Client } from '../entities';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { QueryClientDto } from './dto/query-client.dto';
import { paginate, PaginatedResult } from '../common/dto/paginated-result.dto';
import { normalizeCnpj, hasValidCnpjCheckDigits } from './cnpj.util';

@Injectable()
export class ClientsService {
  constructor(
    @InjectRepository(Client)
    private readonly clientsRepository: Repository<Client>,
  ) {}

  async create(dto: CreateClientDto): Promise<Client> {
    const cnpj = normalizeCnpj(dto.cnpj);
    if (!hasValidCnpjCheckDigits(cnpj)) {
      throw new BadRequestException('Invalid CNPJ check digits');
    }

    const existing = await this.clientsRepository.findOne({
      where: { cnpj, deletedAt: IsNull() },
    });
    if (existing) {
      throw new ConflictException('A client with this CNPJ already exists');
    }

    const client = this.clientsRepository.create({
      legalName: dto.legalName,
      cnpj,
      email: dto.email,
    });
    return this.clientsRepository.save(client);
  }

  async findAll(query: QueryClientDto): Promise<PaginatedResult<Client>> {
    const { page, pageSize, search } = query;
    const qb = this.clientsRepository
      .createQueryBuilder('client')
      .where('client.deletedAt IS NULL')
      .orderBy('client.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    if (search) {
      qb.andWhere(
        '(client.legalName ILIKE :search OR client.cnpj ILIKE :search OR client.email ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    const [data, total] = await qb.getManyAndCount();
    return paginate(data, total, page, pageSize);
  }

  async findOne(id: string): Promise<Client> {
    const client = await this.clientsRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });
    if (!client) {
      throw new NotFoundException('Client not found');
    }
    return client;
  }

  async update(id: string, dto: UpdateClientDto): Promise<Client> {
    const client = await this.findOne(id);

    if (dto.legalName !== undefined) client.legalName = dto.legalName;
    if (dto.email !== undefined) client.email = dto.email;

    if (dto.cnpj !== undefined) {
      const cnpj = normalizeCnpj(dto.cnpj);
      if (!hasValidCnpjCheckDigits(cnpj)) {
        throw new BadRequestException('Invalid CNPJ check digits');
      }
      const existing = await this.clientsRepository.findOne({
        where: { cnpj, deletedAt: IsNull(), id: Not(id) },
      });
      if (existing) {
        throw new ConflictException('A client with this CNPJ already exists');
      }
      client.cnpj = cnpj;
    }

    return this.clientsRepository.save(client);
  }

  async remove(id: string): Promise<void> {
    const client = await this.findOne(id);
    client.deletedAt = new Date();
    client.legalName = `Anonymized client ${id}`;
    client.email = `deleted+${id}@anonymized.local`;
    client.cnpj = `ANONYMIZED-${id}`;
    await this.clientsRepository.save(client);
  }

  async lookupCnpj(rawCnpj: string): Promise<unknown> {
    const cnpj = normalizeCnpj(rawCnpj);
    if (!hasValidCnpjCheckDigits(cnpj)) {
      throw new BadRequestException('Invalid CNPJ check digits');
    }

    const baseUrl = process.env.CNPJ_WS_BASE_URL ?? 'https://publica.cnpj.ws';
    const url = `${baseUrl.replace(/\/$/, '')}/cnpj/${cnpj}`;
    const headers: Record<string, string> = {};
    if (process.env.CNPJ_WS_TOKEN) {
      headers['Authorization'] = process.env.CNPJ_WS_TOKEN;
    }

    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch {
      throw new BadGatewayException('Failed to reach CNPJ lookup service');
    }

    if (response.status === 404) {
      throw new NotFoundException('CNPJ not found');
    }
    if (!response.ok) {
      throw new BadGatewayException('Failed to reach CNPJ lookup service');
    }

    return response.json();
  }
}
