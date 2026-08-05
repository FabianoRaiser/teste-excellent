import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { DataSource, IsNull } from 'typeorm';
import {
  User,
  Client,
  Product,
  ProductImage,
  Order,
  OrderItem,
  OrderStatus,
} from '../entities';

async function main() {
  const dataSource = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    entities: [User, Client, Product, ProductImage, Order, OrderItem],
    synchronize: true,
  });

  await dataSource.initialize();
  console.log('Seeding database...');

  const users = dataSource.getRepository(User);
  const clients = dataSource.getRepository(Client);
  const products = dataSource.getRepository(Product);
  const orders = dataSource.getRepository(Order);
  const orderItems = dataSource.getRepository(OrderItem);

  const passwordHash = await bcrypt.hash('Demo@123', 10);
  let user = await users.findOne({
    where: { email: 'demo@excellent.local' },
  });
  if (!user) {
    user = await users.save(
      users.create({ email: 'demo@excellent.local', passwordHash }),
    );
  }
  console.log(`User ready: ${user.email}`);

  async function ensureClient(
    legalName: string,
    cnpj: string,
    email: string,
  ): Promise<Client> {
    let client = await clients.findOne({
      where: { cnpj, deletedAt: IsNull() },
    });
    if (!client) {
      client = await clients.save(clients.create({ legalName, cnpj, email }));
    }
    return client;
  }

  const client1 = await ensureClient(
    'Comercial Jade Ltda',
    '11222333000181',
    'contato@jadecomercial.com.br',
  );
  const client2 = await ensureClient(
    'Turquesa Distribuidora S.A.',
    '33445566000186',
    'contato@turquesadist.com.br',
  );
  console.log(`Clients ready: ${client1.legalName}, ${client2.legalName}`);

  const productsData = [
    {
      description: 'Notebook Excellent Pro 14"',
      salePrice: '4599.90',
      stock: 25,
    },
    { description: 'Mouse sem fio Excellent', salePrice: '89.90', stock: 150 },
    {
      description: 'Teclado mecânico Excellent RGB',
      salePrice: '349.50',
      stock: 60,
    },
  ];

  const seededProducts: Product[] = [];
  for (const data of productsData) {
    let product = await products.findOne({
      where: { description: data.description, deletedAt: IsNull() },
    });
    if (!product) {
      product = await products.save(products.create(data));
    }
    seededProducts.push(product);
  }
  console.log(
    `Products ready: ${seededProducts.map((p) => p.description).join(', ')}`,
  );

  const existingOrder = await orders.findOne({
    where: {
      clientId: client1.id,
      deletedAt: IsNull(),
      status: OrderStatus.OPEN,
    },
  });

  if (!existingOrder) {
    const items = [
      { product: seededProducts[0], quantity: 2 },
      { product: seededProducts[1], quantity: 5 },
    ];
    const totalAmount = items
      .reduce(
        (sum, item) => sum + Number(item.product.salePrice) * item.quantity,
        0,
      )
      .toFixed(2);

    const order = await orders.save(
      orders.create({
        clientId: client1.id,
        totalAmount,
        status: OrderStatus.OPEN,
      }),
    );

    for (const item of items) {
      await orderItems.save(
        orderItems.create({
          orderId: order.id,
          productId: item.product.id,
          quantity: item.quantity,
          unitPrice: item.product.salePrice,
        }),
      );
      await products.decrement({ id: item.product.id }, 'stock', item.quantity);
    }

    console.log(`Order created: ${order.id} (OPEN)`);
  } else {
    console.log('Open order already exists, skipping order seed');
  }

  console.log('Seed completed.');
  await dataSource.destroy();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
