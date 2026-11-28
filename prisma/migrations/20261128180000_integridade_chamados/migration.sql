-- Integridade dos chamados (fase 1 do Roadmap)
-- 1. Todo chamado precisa de fila e categoria (antes eram opcionais).
--    Antes de aplicar, conferido que nenhum chamado do banco estava sem fila ou categoria.
-- 2. Comentários e histórico deixam de ser apagados junto com o chamado (onDelete: Restrict),
--    porque chamados nunca são excluídos (decisão D09 da modelagem).
-- 3. Fila e categoria com chamados não podem mais ser apagadas (RESTRICT em vez de SET NULL).

-- DropForeignKey
ALTER TABLE "chamados" DROP CONSTRAINT "chamados_fila_id_fkey";

-- DropForeignKey
ALTER TABLE "chamados" DROP CONSTRAINT "chamados_categoria_id_fkey";

-- DropForeignKey
ALTER TABLE "comentarios" DROP CONSTRAINT "comentarios_chamado_id_fkey";

-- DropForeignKey
ALTER TABLE "historicos" DROP CONSTRAINT "historicos_chamado_id_fkey";

-- AlterTable
ALTER TABLE "chamados" ALTER COLUMN "fila_id" SET NOT NULL,
ALTER COLUMN "categoria_id" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_fila_id_fkey" FOREIGN KEY ("fila_id") REFERENCES "filas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comentarios" ADD CONSTRAINT "comentarios_chamado_id_fkey" FOREIGN KEY ("chamado_id") REFERENCES "chamados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historicos" ADD CONSTRAINT "historicos_chamado_id_fkey" FOREIGN KEY ("chamado_id") REFERENCES "chamados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

