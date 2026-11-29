-- CreateEnum
CREATE TYPE "TipoConfiguracao" AS ENUM ('INTEIRO', 'BOOLEANO', 'TEXTO');

-- CreateTable
CREATE TABLE "configuracoes" (
    "chave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "tipo" "TipoConfiguracao" NOT NULL DEFAULT 'INTEIRO',
    "descricao" TEXT NOT NULL,
    "atualizado_por_id" INTEGER,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "configuracoes_pkey" PRIMARY KEY ("chave")
);

-- AddForeignKey
ALTER TABLE "configuracoes" ADD CONSTRAINT "configuracoes_atualizado_por_id_fkey" FOREIGN KEY ("atualizado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
