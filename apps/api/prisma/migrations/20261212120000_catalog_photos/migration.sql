-- AlterTable
ALTER TABLE "designs" ADD COLUMN     "description" TEXT,
ADD COLUMN     "slug" TEXT,
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "design_photos" (
    "id" SERIAL NOT NULL,
    "design_id" INTEGER NOT NULL,
    "file" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "design_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "design_photos_design_id_idx" ON "design_photos"("design_id");

-- CreateIndex
CREATE UNIQUE INDEX "designs_slug_key" ON "designs"("slug");

-- AddForeignKey
ALTER TABLE "design_photos" ADD CONSTRAINT "design_photos_design_id_fkey" FOREIGN KEY ("design_id") REFERENCES "designs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

