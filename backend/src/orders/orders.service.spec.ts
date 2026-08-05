/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { ConflictException, NotFoundException } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { OrderStatus } from '../entities';

describe('OrdersService', () => {
  let service: OrdersService;
  let manager: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    decrement: jest.Mock;
    increment: jest.Mock;
    delete: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let ordersRepository: {
    findOne: jest.Mock;
    save: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  const qbChain = () => {
    const qb: any = {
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
      create: jest.fn((_entity, data) => data),
      save: jest.fn(async (data) => ({ id: 'order-1', ...data })),
      decrement: jest.fn(),
      increment: jest.fn(),
      delete: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => unknown) =>
        cb(manager),
      ),
    };
    ordersRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    service = new OrdersService(
      dataSource as any,
      ordersRepository as any,
      {} as any,
      {} as any,
      {} as any,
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
        response: expect.objectContaining({
          message: 'Order cannot be completed: insufficient stock',
        }),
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
          closedAt: expect.any(Date),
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
        expect.objectContaining({ deletedAt: expect.any(Date) }),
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
