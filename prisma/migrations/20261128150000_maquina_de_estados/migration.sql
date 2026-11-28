-- Máquina de estados do chamado (fase 1 do Roadmap)
-- Novo status final CANCELADO e as datas de cada etapa do ciclo de vida.

-- AlterEnum
ALTER TYPE "StatusChamado" ADD VALUE 'CANCELADO';

-- AlterTable
ALTER TABLE "chamados" ADD COLUMN     "cancelado_em" TIMESTAMP(3),
ADD COLUMN     "fechado_em" TIMESTAMP(3),
ADD COLUMN     "primeiro_atendimento_em" TIMESTAMP(3),
ADD COLUMN     "qtd_reaberturas" INTEGER NOT NULL DEFAULT 0;

-- Chamados que já estavam fechados antes desta migration não têm a data exata
-- de fechamento; a melhor aproximação é a data da última atualização.
UPDATE "chamados"
SET "fechado_em" = "atualizado_em"
WHERE "status" = 'FECHADO' AND "fechado_em" IS NULL;
