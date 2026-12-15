-- Ruling: the welcome bonus may be at most stampsRequired − 2 (and LIMITS.welcomeBonusMax), so a new card is never
-- ready on arrival. Programmes saved before that rule can hold more; lower them to the limit, never below 0.
UPDATE "stamp_programs" SET "welcome_bonus" = GREATEST(0, "stamps_required" - 2), "updated_at" = now() WHERE "welcome_bonus" > "stamps_required" - 2;
