-- CreateEnum
CREATE TYPE "PrintBatchStatus" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

-- DropForeignKey
ALTER TABLE "print_files" DROP CONSTRAINT "print_files_order_item_id_fkey";

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "zones" JSONB;

-- DropTable
DROP TABLE "print_files";

-- DropEnum
DROP TYPE "PrintFileKind";

-- DropEnum
DROP TYPE "PrintFileStatus";

-- CreateTable
CREATE TABLE "print_batches" (
    "id" SERIAL NOT NULL,
    "status" "PrintBatchStatus" NOT NULL DEFAULT 'PENDING',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "step" TEXT,
    "error" TEXT,
    "settings" JSONB NOT NULL,
    "sheets" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "print_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "print_batch_orders" (
    "batch_id" INTEGER NOT NULL,
    "order_id" INTEGER NOT NULL,

    CONSTRAINT "print_batch_orders_pkey" PRIMARY KEY ("batch_id","order_id")
);

-- CreateTable
CREATE TABLE "print_pieces" (
    "id" SERIAL NOT NULL,
    "batch_id" INTEGER NOT NULL,
    "order_item_id" INTEGER NOT NULL,
    "zone" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "layer_ids" TEXT[],
    "copies" INTEGER NOT NULL,
    "x_cm" DOUBLE PRECISION NOT NULL,
    "y_cm" DOUBLE PRECISION NOT NULL,
    "width_cm" DOUBLE PRECISION NOT NULL,
    "height_cm" DOUBLE PRECISION NOT NULL,
    "width_px" INTEGER NOT NULL,
    "height_px" INTEGER NOT NULL,
    "source_dpi" INTEGER NOT NULL,
    "upscale" INTEGER NOT NULL,
    "file" TEXT NOT NULL,

    CONSTRAINT "print_pieces_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "print_batches_status_idx" ON "print_batches"("status");

-- CreateIndex
CREATE INDEX "print_batch_orders_order_id_idx" ON "print_batch_orders"("order_id");

-- CreateIndex
CREATE INDEX "print_pieces_batch_id_idx" ON "print_pieces"("batch_id");

-- AddForeignKey
ALTER TABLE "print_batch_orders" ADD CONSTRAINT "print_batch_orders_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "print_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_batch_orders" ADD CONSTRAINT "print_batch_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_pieces" ADD CONSTRAINT "print_pieces_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "print_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print_pieces" ADD CONSTRAINT "print_pieces_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

