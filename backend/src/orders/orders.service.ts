import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import {
  Client,
  Order,
  OrderItem,
  OrderStatus,
  Product,
} from '../entities';
import { CreateOrderDto, CreateOrderItemDto } from './dto/create-order.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import { QueryOrderDto } from './dto/query-order.dto';
import { paginate, PaginatedResult } from '../common/dto/paginated-result.dto';

export type OrderWithRelations = Order & {
  client: Client;
  items: (OrderItem & { product: Product })[];
};

interface StockShortage {
  productId: string;
  description: string;
  requested: number;
  available: number;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemsRepository: Repository<OrderItem>,
    @InjectRepository(Product)
    private readonly productsRepository: Repository<Product>,
    @InjectRepository(Client)
    private readonly clientsRepository: Repository<Client>,
  ) {}

  private relationsQuery() {
    return this.ordersRepository
      .createQueryBuilder('order')
      .leftJoinAndSelect('order.client', 'client')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('items.product', 'product');
  }

  async create(dto: CreateOrderDto): Promise<OrderWithRelations> {
    return this.dataSource.transaction(async (manager) => {
      const client = await manager.findOne(Client, {
        where: { id: dto.clientId, deletedAt: IsNull() },
      });
      if (!client) {
        throw new NotFoundException('Client not found');
      }

      this.assertNoDuplicateProducts(dto.items);

      const productIds = dto.items.map((item) => item.productId);
      const products = await manager
        .createQueryBuilder(Product, 'product')
        .where('product.id IN (:...productIds)', { productIds })
        .andWhere('product.deletedAt IS NULL')
        .getMany();
      const productMap = new Map(products.map((p) => [p.id, p]));

      const shortages: StockShortage[] = [];
      for (const item of dto.items) {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new NotFoundException(`Product ${item.productId} not found`);
        }
        if (product.stock < item.quantity) {
          shortages.push({
            productId: product.id,
            description: product.description,
            requested: item.quantity,
            available: product.stock,
          });
        }
      }
      this.assertNoShortages(shortages);

      let totalAmount = 0;
      const itemsData = dto.items.map((item) => {
        const product = productMap.get(item.productId)!;
        const unitPrice = Number(product.salePrice);
        totalAmount += unitPrice * item.quantity;
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: unitPrice.toFixed(2),
        };
      });

      const order = manager.create(Order, {
        clientId: dto.clientId,
        totalAmount: totalAmount.toFixed(2),
        status: OrderStatus.OPEN,
      });
      const savedOrder = await manager.save(order);

      for (const item of itemsData) {
        await manager.save(
          manager.create(OrderItem, {
            orderId: savedOrder.id,
            ...item,
          }),
        );
      }

      for (const item of dto.items) {
        await manager.decrement(
          Product,
          { id: item.productId },
          'stock',
          item.quantity,
        );
      }

      const result = await manager
        .createQueryBuilder(Order, 'order')
        .leftJoinAndSelect('order.client', 'client')
        .leftJoinAndSelect('order.items', 'items')
        .leftJoinAndSelect('items.product', 'product')
        .where('order.id = :id', { id: savedOrder.id })
        .getOneOrFail();

      return result as OrderWithRelations;
    });
  }

  async findAll(
    query: QueryOrderDto,
  ): Promise<PaginatedResult<OrderWithRelations>> {
    const { page, pageSize, status, clientId, dateFrom, dateTo } = query;

    const qb = this.relationsQuery()
      .where('order.deletedAt IS NULL')
      .orderBy('order.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    if (status) qb.andWhere('order.status = :status', { status });
    if (clientId) qb.andWhere('order.clientId = :clientId', { clientId });
    if (dateFrom) {
      qb.andWhere('order.createdAt >= :dateFrom', {
        dateFrom: new Date(dateFrom),
      });
    }
    if (dateTo) {
      qb.andWhere('order.createdAt <= :dateTo', { dateTo: new Date(dateTo) });
    }

    const [data, total] = await qb.getManyAndCount();
    return paginate(data as OrderWithRelations[], total, page, pageSize);
  }

  async findOne(id: string): Promise<OrderWithRelations> {
    const order = await this.relationsQuery()
      .where('order.id = :id', { id })
      .andWhere('order.deletedAt IS NULL')
      .getOne();
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order as OrderWithRelations;
  }

  async update(id: string, dto: UpdateOrderDto): Promise<OrderWithRelations> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager
        .createQueryBuilder(Order, 'order')
        .leftJoinAndSelect('order.items', 'items')
        .where('order.id = :id', { id })
        .andWhere('order.deletedAt IS NULL')
        .getOne();

      if (!order) {
        throw new NotFoundException('Order not found');
      }
      if (order.status !== OrderStatus.OPEN) {
        throw new ConflictException('Only open orders can be edited');
      }

      if (dto.clientId && dto.clientId !== order.clientId) {
        const client = await manager.findOne(Client, {
          where: { id: dto.clientId, deletedAt: IsNull() },
        });
        if (!client) {
          throw new NotFoundException('Client not found');
        }
        order.clientId = dto.clientId;
      }

      if (dto.items) {
        this.assertNoDuplicateProducts(dto.items);

        const existingByProduct = new Map(
          (order.items ?? []).map((item) => [item.productId, item]),
        );
        const newProductIds = dto.items.map((item) => item.productId);
        const productIdsToFetch = Array.from(
          new Set([...newProductIds, ...existingByProduct.keys()]),
        );
        const products = await manager
          .createQueryBuilder(Product, 'product')
          .where('product.id IN (:...productIdsToFetch)', { productIdsToFetch })
          .andWhere('product.deletedAt IS NULL')
          .getMany();
        const productMap = new Map(products.map((p) => [p.id, p]));

        const shortages: StockShortage[] = [];
        const stockDeltas = new Map<string, number>();

        for (const item of dto.items) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new NotFoundException(`Product ${item.productId} not found`);
          }
          const previousQuantity =
            existingByProduct.get(item.productId)?.quantity ?? 0;
          const diff = item.quantity - previousQuantity;
          stockDeltas.set(item.productId, diff);
          if (diff > 0 && product.stock < diff) {
            shortages.push({
              productId: product.id,
              description: product.description,
              requested: diff,
              available: product.stock,
            });
          }
        }

        for (const [productId, existingItem] of existingByProduct) {
          if (!newProductIds.includes(productId)) {
            stockDeltas.set(productId, -existingItem.quantity);
          }
        }

        this.assertNoShortages(shortages);

        for (const [productId, delta] of stockDeltas) {
          if (delta === 0) continue;
          if (delta > 0) {
            await manager.decrement(Product, { id: productId }, 'stock', delta);
          } else {
            await manager.increment(
              Product,
              { id: productId },
              'stock',
              Math.abs(delta),
            );
          }
        }

        await manager.delete(OrderItem, { orderId: id });

        let totalAmount = 0;
        for (const item of dto.items) {
          const product = productMap.get(item.productId)!;
          const unitPrice = Number(product.salePrice);
          totalAmount += unitPrice * item.quantity;
          await manager.save(
            manager.create(OrderItem, {
              orderId: id,
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: unitPrice.toFixed(2),
            }),
          );
        }
        order.totalAmount = totalAmount.toFixed(2);
        // Avoid cascading stale in-memory items after delete/recreate.
        order.items = [];
      }

      await manager.update(
        Order,
        { id },
        {
          clientId: order.clientId,
          totalAmount: order.totalAmount,
        },
      );

      const result = await manager
        .createQueryBuilder(Order, 'order')
        .leftJoinAndSelect('order.client', 'client')
        .leftJoinAndSelect('order.items', 'items')
        .leftJoinAndSelect('items.product', 'product')
        .where('order.id = :id', { id })
        .getOneOrFail();

      return result as OrderWithRelations;
    });
  }

  async close(id: string): Promise<OrderWithRelations> {
    const order = await this.ordersRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    if (order.status !== OrderStatus.OPEN) {
      throw new ConflictException('Order is already closed');
    }

    order.status = OrderStatus.CLOSED;
    order.closedAt = new Date();
    await this.ordersRepository.save(order);

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const order = await manager
        .createQueryBuilder(Order, 'order')
        .leftJoinAndSelect('order.items', 'items')
        .where('order.id = :id', { id })
        .andWhere('order.deletedAt IS NULL')
        .getOne();

      if (!order) {
        throw new NotFoundException('Order not found');
      }

      for (const item of order.items ?? []) {
        await manager.increment(
          Product,
          { id: item.productId },
          'stock',
          item.quantity,
        );
      }

      order.deletedAt = new Date();
      await manager.save(order);
    });
  }

  private assertNoDuplicateProducts(items: CreateOrderItemDto[]): void {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.productId)) {
        throw new BadRequestException(
          `Duplicate product ${item.productId} in order items`,
        );
      }
      seen.add(item.productId);
    }
  }

  private assertNoShortages(shortages: StockShortage[]): void {
    if (shortages.length > 0) {
      throw new ConflictException({
        statusCode: 409,
        message: 'Order cannot be completed: insufficient stock',
        errors: shortages,
      });
    }
  }
}
