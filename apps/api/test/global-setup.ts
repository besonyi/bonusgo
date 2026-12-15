import { migrateDatabase } from '../src/db/migrate-run';

export default async function setup() {
  const url =
    process.env.TEST_DATABASE_URL ?? 'postgres://bonusgo:bonusgo@127.0.0.1:5432/bonusgo_test';
  await migrateDatabase(url);
}
