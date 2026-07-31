-- SaleItem satış anı snapshot alanları (geçmiş gün sonu / cari detay)
ALTER TABLE "SaleItem" ADD COLUMN "categoryName" TEXT;
ALTER TABLE "SaleItem" ADD COLUMN "imageFileName" TEXT;
