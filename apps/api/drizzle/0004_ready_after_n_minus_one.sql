-- Ruling 10: the Nth visit is the reward, so a card with target N is ready after N - 1 stamps.
-- Cards in progress that already hold N - 1 stamps (or more) become ready, so nothing earned is lost.
UPDATE "cards" SET "status" = 'ready' WHERE "status" = 'active' AND "stamps" >= "target" - 1;
