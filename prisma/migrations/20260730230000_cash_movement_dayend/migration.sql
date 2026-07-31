-- Kasa hareketlerini gün sonu dönemine bağla (fiziksel silme yok)
ALTER TABLE "CashMovement" ADD COLUMN "dayEndClosureId" TEXT;

CREATE INDEX "CashMovement_dayEndClosureId_idx" ON "CashMovement"("dayEndClosureId");
CREATE INDEX "CashMovement_dayEndClosureId_createdAt_idx" ON "CashMovement"("dayEndClosureId", "createdAt");

-- SQLite: nullable FK (aynı hareket iki gün sonuna bağlanamaz — uygulama katmanında da korunur)
-- Prisma relation: CashMovement.dayEndClosureId → DayEndClosure.id
