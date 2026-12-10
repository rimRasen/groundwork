/**
 * Connection strings for the test database. Defaults match docker-compose.yml, so
 * `pnpm test` works without a .env file. Tests never touch the development database.
 */
export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgres://groundwork_app:groundwork_app@localhost:5433/groundwork_test";

export const testDatabaseOwnerUrl =
  process.env.TEST_DATABASE_OWNER_URL ??
  "postgres://groundwork:groundwork@localhost:5433/groundwork_test";
