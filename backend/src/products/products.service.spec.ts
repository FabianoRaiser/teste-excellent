/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-explicit-any */
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let productsRepository: {
    save: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let productImagesRepository: { save: jest.Mock; create: jest.Mock };
  let orderItemsRepository: { createQueryBuilder: jest.Mock };
  let storage: {
    uploadObject: jest.Mock;
    deleteObjects: jest.Mock;
    getPublicUrl: jest.Mock;
  };

  const qbChain = (result: unknown = null) => ({
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(result),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
  });

  beforeEach(() => {
    productsRepository = {
      save: jest.fn(async (data) => ({ id: 'prod-1', images: [], ...data })),
      create: jest.fn((data) => data),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    productImagesRepository = {
      save: jest.fn(),
      create: jest.fn((data) => data),
    };
    orderItemsRepository = { createQueryBuilder: jest.fn() };
    storage = {
      uploadObject: jest.fn(),
      deleteObjects: jest.fn(),
      getPublicUrl: jest.fn((key: string) => `/images/${key}`),
    };
    service = new ProductsService(
      productsRepository as any,
      productImagesRepository as any,
      orderItemsRepository as any,
      storage as any,
    );
  });

  it('rejects unsupported mime types', async () => {
    await expect(
      service.create(
        { description: 'P', salePrice: 10, stock: 1 },
        [
          {
            buffer: Buffer.from('x'),
            mimetype: 'application/pdf',
            size: 10,
            originalname: 'a.pdf',
          },
        ],
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('soft-deletes product and cleans storage when MinIO upload fails', async () => {
    storage.uploadObject.mockRejectedValue(new Error('minio down'));

    await expect(
      service.create(
        { description: 'P', salePrice: 10, stock: 1 },
        [
          {
            buffer: Buffer.from('x'),
            mimetype: 'image/png',
            size: 10,
            originalname: 'a.png',
          },
        ],
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);

    expect(storage.deleteObjects).toHaveBeenCalled();
    expect(productsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ deletedAt: expect.any(Date) }),
    );
  });

  it('blocks deletion when product is in an open order', async () => {
    productsRepository.createQueryBuilder.mockReturnValue(
      qbChain({
        id: 'prod-1',
        description: 'P',
        salePrice: '10',
        stock: 1,
        images: [],
      }),
    );
    const itemQb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({ id: 'item-1' }),
    };
    orderItemsRepository.createQueryBuilder.mockReturnValue(itemQb);

    await expect(service.remove('prod-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
