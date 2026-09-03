-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "movies" (
    "id" TEXT NOT NULL,
    "code" CHAR(6) NOT NULL,
    "title" TEXT NOT NULL,
    "rating" TEXT,
    "description" TEXT,
    "file_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "movies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "movies_code_key" ON "movies"("code");

