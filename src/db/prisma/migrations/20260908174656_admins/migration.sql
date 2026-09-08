-- Admins appointed through the bot. The superadmin is not stored here: it comes
-- from the environment, so losing this table cannot lock everyone out.
CREATE TABLE "admins" (
    "id" TEXT NOT NULL,
    -- Telegram ids outgrew 32-bit integers, so this must be a bigint.
    "telegram_id" BIGINT NOT NULL,
    "name" TEXT,
    "added_by" BIGINT NOT NULL,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admins_telegram_id_key" ON "admins"("telegram_id");
