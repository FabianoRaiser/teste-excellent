import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Product, ProductImage, OrderItem, OrderStatus } from '../entities';
import { StorageService } from '../storage/storage.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductDto } from './dto/query-product.dto';
import { paginate, PaginatedResult } from '../common/dto/paginated-result.dto';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_IMAGES_PER_PRODUCT,
  MIME_EXTENSION_MAP,
} from './products.constants';

export type ProductImageDto = ProductImage & { url: string };
export type ProductWithImages = Product & { images: ProductImageDto[] };

type UploadedFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
};

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(ProductImage)
    private readonly productImagesRepository: Repository<ProductImage>,
    @InjectRepository(OrderItem)
    private readonly orderItemsRepository: Repository<OrderItem>,
    private readonly storage: StorageService,
  ) {}

  private withImageUrls(product: Product): ProductWithImages {
    const images = (product.images ?? []).map((image) => ({
      ...image,
      url: this.storage.getPublicUrl(image.objectKey),
    }));
    return { ...product, images };
  }

  private validateFiles(files: UploadedFile[]): void {
    for (const file of files) {
      if (
        !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype)
      ) {
        throw new BadRequestException(
          `Unsupported image type: ${file.mimetype}. Allowed: ${ALLOWED_IMAGE_MIME_TYPES.join(', ')}`,
        );
      }
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        throw new BadRequestException(
          `Image "${file.originalname}" exceeds the maximum size of 10MB`,
        );
      }
    }
  }

  async create(
    dto: CreateProductDto,
    files: UploadedFile[] = [],
  ): Promise<ProductWithImages> {
    this.validateFiles(files);

    const product = await this.productsRepository.save(
      this.productsRepository.create({
        description: dto.description,
        salePrice: String(dto.salePrice),
        stock: dto.stock,
      }),
    );

    if (files.length === 0) {
      return { ...product, images: [] };
    }

    const uploadedKeys: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        const ext = MIME_EXTENSION_MAP[file.mimetype] ?? 'bin';
        const key = `${product.id}/${randomUUID()}.${ext}`;
        await this.storage.uploadObject(key, file.buffer, file.mimetype);
        uploadedKeys.push(key);
        await this.productImagesRepository.save(
          this.productImagesRepository.create({
            productId: product.id,
            objectKey: key,
            sortOrder: index,
          }),
        );
      }
    } catch {
      await this.storage.deleteObjects(uploadedKeys);
      product.deletedAt = new Date();
      await this.productsRepository.save(product);
      throw new BadGatewayException(
        'Failed to upload product images to storage. The product was not created.',
      );
    }

    return this.findOne(product.id);
  }

  async findAll(
    query: QueryProductDto,
  ): Promise<PaginatedResult<ProductWithImages>> {
    const { page, pageSize, search } = query;
    const qb = this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect(
        'product.images',
        'image',
        'image.deletedAt IS NULL',
      )
      .where('product.deletedAt IS NULL')
      .orderBy('product.createdAt', 'DESC')
      .addOrderBy('image.sortOrder', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    if (search) {
      qb.andWhere('product.description ILIKE :search', {
        search: `%${search}%`,
      });
    }

    const [products, total] = await qb.getManyAndCount();
    return paginate(
      products.map((product) => this.withImageUrls(product)),
      total,
      page,
      pageSize,
    );
  }

  async findOne(id: string): Promise<ProductWithImages> {
    const product = await this.productsRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect(
        'product.images',
        'image',
        'image.deletedAt IS NULL',
      )
      .where('product.id = :id', { id })
      .andWhere('product.deletedAt IS NULL')
      .orderBy('image.sortOrder', 'ASC')
      .getOne();

    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return this.withImageUrls(product);
  }

  async update(id: string, dto: UpdateProductDto): Promise<ProductWithImages> {
    const product = await this.findOne(id);

    if (dto.description !== undefined) product.description = dto.description;
    if (dto.salePrice !== undefined) product.salePrice = String(dto.salePrice);
    if (dto.stock !== undefined) product.stock = dto.stock;

    await this.productsRepository.save(product);
    return this.findOne(id);
  }

  async addImages(
    productId: string,
    files: UploadedFile[] = [],
  ): Promise<ProductWithImages> {
    if (files.length === 0) {
      throw new BadRequestException('At least one image file is required');
    }
    this.validateFiles(files);

    const product = await this.findOne(productId);
    const currentCount = product.images.length;
    if (currentCount + files.length > MAX_IMAGES_PER_PRODUCT) {
      throw new BadRequestException(
        `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images`,
      );
    }

    const uploadedKeys: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        const ext = MIME_EXTENSION_MAP[file.mimetype] ?? 'bin';
        const key = `${product.id}/${randomUUID()}.${ext}`;
        await this.storage.uploadObject(key, file.buffer, file.mimetype);
        uploadedKeys.push(key);
        await this.productImagesRepository.save(
          this.productImagesRepository.create({
            productId: product.id,
            objectKey: key,
            sortOrder: currentCount + index,
          }),
        );
      }
    } catch {
      await this.storage.deleteObjects(uploadedKeys);
      throw new BadGatewayException(
        'Failed to upload product images to storage',
      );
    }

    return this.findOne(productId);
  }

  async removeImage(productId: string, imageId: string): Promise<void> {
    await this.findOne(productId);

    const image = await this.productImagesRepository.findOne({
      where: {
        id: imageId,
        productId,
        deletedAt: IsNull(),
      },
    });
    if (!image) {
      throw new NotFoundException('Product image not found');
    }

    await this.storage.deleteObject(image.objectKey);
    image.deletedAt = new Date();
    await this.productImagesRepository.save(image);
  }

  async remove(id: string): Promise<void> {
    const product = await this.findOne(id);

    const openOrderItem = await this.orderItemsRepository
      .createQueryBuilder('item')
      .innerJoin('item.order', 'order')
      .where('item.productId = :id', { id })
      .andWhere('order.status = :status', { status: OrderStatus.OPEN })
      .andWhere('order.deletedAt IS NULL')
      .getOne();

    if (openOrderItem) {
      throw new ConflictException(
        'Product cannot be deleted while it is part of an open order',
      );
    }

    const keys = product.images.map((image) => image.objectKey);
    await this.storage.deleteObjects(keys);

    const now = new Date();
    for (const image of product.images) {
      image.deletedAt = now;
      await this.productImagesRepository.save(image);
    }

    await this.productsRepository.update(id, { deletedAt: now });
  }
}
