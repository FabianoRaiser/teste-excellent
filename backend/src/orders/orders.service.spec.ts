import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { Client, Order, OrderItem, OrderStatus, Product } from '../entities';
import { OrdersService } from './orders.service';

type QueryBuilderMock = {
  leftJoinAndSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  getMany: jest.Mock;
  getOne: jest.Mock;
  getOneOrFail: jest.Mock;
};

type EntityManagerMock = {
  findOne: jest.Mock;
  createQueryBuilder: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  decrement: jest.Mock;
  increment: jest.Mock;
  delete: jest.Mock;
};

describe('OrdersService', () => {
  let service: OrdersService;
  let manager: EntityManagerMock;
  let dataSource: { transaction: jest.Mock };
  let ordersRepository: {
    findOne: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  const qbChain = (): QueryBuilderMock => {
    const qb: QueryBuilderMock = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
      getOne: jest.fn(),
      getOneOrFail: jest.fn(),
    };
    return qb;
  };

  beforeEach(() => {
    manager = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      create: jest.fn(
        (_entity: unknown, data: Record<string, unknown>) => data,
      ),
      save: jest.fn((data: Record<string, unknown>) =>
        Promise.resolve({ id: 'order-1', ...data }),
      ),
      decrement: jest.fn(),
      increment: jest.fn(),
      delete: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn((cb: (m: EntityManagerMock) => unknown) =>
        Promise.resolve(cb(manager)),
      ),
    };
    ordersRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    service = new OrdersService(
      dataSource as unknown as DataSource,
      ordersRepository as unknown as Repository<Order>,
      {} as Repository<OrderItem>,
      {} as Repository<Product>,
      {} as Repository<Client>,
    );
  });

  describe('create', () => {
    const dto = {
      clientId: 'client-1',
      items: [{ productId: 'prod-1', quantity: 3 }],
    };

    it('throws NotFoundException when the client does not exist', async () => {
      manager.findOne.mockResolvedValue(null);
      await expect(service.create(dto)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('throws 409 when stock is insufficient', async () => {
      manager.findOne.mockResolvedValue({ id: 'client-1' });
      const qb = qbChain();
      qb.getMany.mockResolvedValue([
        {
          id: 'prod-1',
          description: 'Widget',
          stock: 1,
          salePrice: '10.00',
        },
      ]);
      manager.createQueryBuilder.mockReturnValue(qb);

      await expect(service.create(dto)).rejects.toMatchObject({
        status: 409,
        response: {
          message: 'Order cannot be completed: insufficient stock',
        },
      });
    });

    it('creates the order and decrements stock', async () => {
      manager.findOne.mockResolvedValue({ id: 'client-1' });
      const productsQb = qbChain();
      productsQb.getMany.mockResolvedValue([
        {
          id: 'prod-1',
          description: 'Widget',
          stock: 10,
          salePrice: '10.00',
        },
      ]);
      const resultQb = qbChain();
      resultQb.getOneOrFail.mockResolvedValue({ id: 'order-1' });
      manager.createQueryBuilder
        .mockReturnValueOnce(productsQb)
        .mockReturnValueOnce(resultQb);

      await service.create(dto);

      expect(manager.decrement).toHaveBeenCalledWith(
        expect.anything(),
        { id: 'prod-1' },
        'stock',
        3,
      );
    });
  });

  describe('close', () => {
    it('throws ConflictException if already closed', async () => {
      ordersRepository.findOne.mockResolvedValue({
        id: '1',
        status: OrderStatus.CLOSED,
      });
      await expect(service.close('1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('closes an open order', async () => {
      ordersRepository.findOne.mockResolvedValue({
        id: '1',
        status: OrderStatus.OPEN,
      });
      ordersRepository.save.mockResolvedValue({});
      const qb = qbChain();
      qb.getOne.mockResolvedValue({ id: '1', status: OrderStatus.CLOSED });
      ordersRepository.createQueryBuilder.mockReturnValue({
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: qb.getOne,
      });

      await service.close('1');

      expect(ordersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: OrderStatus.CLOSED,
          closedAt: expect.any(Date) as Date,
        }),
      );
    });
  });

  describe('remove', () => {
    it('restores stock and soft-deletes', async () => {
      const qb = qbChain();
      qb.getOne.mockResolvedValue({
        id: '1',
        items: [
          { productId: 'p1', quantity: 2 },
          { productId: 'p2', quantity: 4 },
        ],
      });
      manager.createQueryBuilder.mockReturnValue(qb);

      await service.remove('1');

      expect(manager.increment).toHaveBeenCalledWith(
        expect.anything(),
        { id: 'p1' },
        'stock',
        2,
      );
      expect(manager.increment).toHaveBeenCalledWith(
        expect.anything(),
        { id: 'p2' },
        'stock',
        4,
      );
      expect(manager.save).toHaveBeenCalledWith(
        expect.objectContaining({ deletedAt: expect.any(Date) as Date }),
      );
    });

    it('throws NotFoundException when missing', async () => {
      const qb = qbChain();
      qb.getOne.mockResolvedValue(null);
      manager.createQueryBuilder.mockReturnValue(qb);
      await expect(service.remove('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
