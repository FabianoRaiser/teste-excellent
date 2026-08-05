import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { Client } from '../entities';
import { ClientsService } from './clients.service';

const VALID_CNPJ = '11222333000181';
const OTHER_VALID_CNPJ = '33445566000186';

type ClientsRepositoryMock = {
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  createQueryBuilder: jest.Mock;
};

describe('ClientsService', () => {
  let service: ClientsService;
  let clientsRepository: ClientsRepositoryMock;

  beforeEach(() => {
    clientsRepository = {
      findOne: jest.fn(),
      create: jest.fn((data: Partial<Client>) => data),
      save: jest.fn((data: Partial<Client>) =>
        Promise.resolve({ id: '1', ...data } as Client),
      ),
      createQueryBuilder: jest.fn(),
    };
    service = new ClientsService(
      clientsRepository as unknown as Repository<Client>,
    );
  });

  describe('create', () => {
    it('rejects an invalid CNPJ checksum', async () => {
      await expect(
        service.create({
          legalName: 'Acme',
          cnpj: '11222333000199',
          email: 'a@acme.com',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when an active client already has the CNPJ', async () => {
      clientsRepository.findOne.mockResolvedValue({ id: 'existing' });

      await expect(
        service.create({
          legalName: 'Acme',
          cnpj: VALID_CNPJ,
          email: 'a@acme.com',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('normalizes the CNPJ and creates the client', async () => {
      clientsRepository.findOne.mockResolvedValue(null);

      await service.create({
        legalName: 'Acme',
        cnpj: '11.222.333/0001-81',
        email: 'a@acme.com',
      });

      expect(clientsRepository.create).toHaveBeenCalledWith({
        legalName: 'Acme',
        cnpj: VALID_CNPJ,
        email: 'a@acme.com',
      });
      expect(clientsRepository.save).toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when the client does not exist', async () => {
      clientsRepository.findOne.mockResolvedValue(null);
      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('soft deletes and anonymizes PII fields', async () => {
      clientsRepository.findOne.mockResolvedValue({
        id: '1',
        cnpj: VALID_CNPJ,
        legalName: 'Acme',
        email: 'a@acme.com',
      });

      await service.remove('1');

      expect(clientsRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          deletedAt: expect.any(Date) as Date,
          legalName: expect.stringContaining('1') as string,
          email: expect.stringContaining('anonymized') as string,
          cnpj: expect.stringContaining('ANONYMIZED') as string,
        }),
      );
    });
  });

  describe('update', () => {
    it('rejects an invalid CNPJ checksum on update', async () => {
      clientsRepository.findOne.mockResolvedValueOnce({ id: '1' });

      await expect(
        service.update('1', { cnpj: '11222333000199' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when another active client already uses the new CNPJ', async () => {
      clientsRepository.findOne
        .mockResolvedValueOnce({ id: '1', legalName: 'A', email: 'a@a.com' })
        .mockResolvedValueOnce({ id: '2' });

      await expect(
        service.update('1', { cnpj: OTHER_VALID_CNPJ }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
