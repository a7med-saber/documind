import 'dotenv/config';
import {
  PrismaClient,
  Plan,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Database seeding is disabled in production.');
  }

  const connectionString = process.env.DATABASE_URL;
  const email = process.env.SEED_USER_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_USER_PASSWORD;

  if (!connectionString) {
    throw new Error('DATABASE_URL is required to seed the database.');
  }
  if (!email || !password) {
    throw new Error('SEED_USER_EMAIL and SEED_USER_PASSWORD are required.');
  }
  if (password.length < 8) {
    throw new Error('SEED_USER_PASSWORD must be at least 8 characters long.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.upsert({
      where: { email },
      update: { isVerified: true },
      create: {
        firstName: 'Demo',
        lastName: 'User',
        email,
        password: passwordHash,
        role: UserRole.USER,
        isVerified: true,
      },
    });

    await Promise.all([
      prisma.collection.upsert({
        where: {
          userId_name: {
            userId: user.id,
            name: 'My Documents',
          },
        },
        update: {},
        create: {
          userId: user.id,
          name: 'My Documents',
        },
      }),
      prisma.subscription.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          plan: Plan.FREE,
          status: SubscriptionStatus.ACTIVE,
        },
      }),
    ]);

    console.info(`Seeded development account ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error('Database seeding failed.', error);
  process.exitCode = 1;
});
