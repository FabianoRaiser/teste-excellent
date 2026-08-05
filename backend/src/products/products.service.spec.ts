import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { OrderItem, Product, ProductImage } from '../entities';
import { StorageService } from '../storage/storage.service';
import { ProductsService } from './products.service';

type ProductsRepositoryMock = {
  save: jest.Mock;
  create: jest.Mock;
  update: jest.Mock;
  createQueryBuilder: jest.Mock;
};

describe('ProductsService', () => {
  let service: ProductsService;
  let productsRepository: ProductsRepositoryMock;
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
    getManyAndCount: jest
      .fn()
      .mockResolvedValue([[], 0] as [unknown[], number]),
  });

  beforeEach(() => {
    productsRepository = {
      save: jest.fn((data: Partial<Product>) =>
        Promise.resolve({ id: 'prod-1', images: [], ...data } as Product),
      ),
      create: jest.fn((data: Partial<Product>) => data),
      update: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    productImagesRepository = {
      save: jest.fn(),
      create: jest.fn((data: Partial<ProductImage>) => data),
    };
    orderItemsRepository = { createQueryBuilder: jest.fn() };
    storage = {
      uploadObject: jest.fn(),
      deleteObjects: jest.fn(),
      getPublicUrl: jest.fn((key: string) => `/images/${key}`),
    };
    service = new ProductsService(
      productsRepository as unknown as Repository<Product>,
      productImagesRepository as unknown as Repository<ProductImage>,
      orderItemsRepository as unknown as Repository<OrderItem>,
      storage as unknown as StorageService,
    );
  });

  it('rejects unsupported mime types', async () => {
    await expect(
      service.create({ description: 'P', salePrice: 10, stock: 1 }, [
        {
          buffer: Buffer.from('x'),
          mimetype: 'application/pdf',
          size: 10,
          originalname: 'a.pdf',
        },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('soft-deletes product and cleans storage when MinIO upload fails', async () => {
    storage.uploadObject.mockRejectedValue(new Error('minio down'));

    await expect(
      service.create({ description: 'P', salePrice: 10, stock: 1 }, [
        {
          buffer: Buffer.from('x'),
          mimetype: 'image/png',
          size: 10,
          originalname: 'a.png',
        },
      ]),
    ).rejects.toBeInstanceOf(BadGatewayException);

    expect(storage.deleteObjects).toHaveBeenCalled();
    expect(productsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ deletedAt: expect.any(Date) as Date }),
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
