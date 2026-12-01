-- CreateEnum
CREATE TYPE "TipoInterface" AS ENUM ('PADRAO', 'SIMPLIFICADA');

-- Novos campos do perfil
ALTER TABLE "perfis" ADD COLUMN     "ativo" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "interface" "TipoInterface" NOT NULL DEFAULT 'SIMPLIFICADA',
ADD COLUMN     "sistema" BOOLEAN NOT NULL DEFAULT false;

-- Converte o nome de enum para texto, sem perder os valores
ALTER TABLE "perfis" ALTER COLUMN "nome" DROP DEFAULT;
ALTER TABLE "perfis" ALTER COLUMN "nome" TYPE TEXT USING "nome"::TEXT;

-- Agora nenhuma coluna usa o enum
DROP TYPE "TipoPerfil";

-- Preenche os campos novos dos perfis que já existem
UPDATE "perfis" SET "sistema" = true WHERE "nome" IN ('ADMIN', 'TECNICO', 'SOLICITANTE');
UPDATE "perfis" SET "interface" = 'PADRAO' WHERE "nome" IN ('ADMIN', 'TECNICO');

-- CreateTable
CREATE TABLE "permissoes" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "modulo" TEXT NOT NULL,
    "descricao" TEXT,

    CONSTRAINT "permissoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "perfis_permissoes" (
    "perfil_id" INTEGER NOT NULL,
    "permissao_id" INTEGER NOT NULL,
    "concedido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "perfis_permissoes_pkey" PRIMARY KEY ("perfil_id","permissao_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "permissoes_codigo_key" ON "permissoes"("codigo");

-- AddForeignKey
ALTER TABLE "perfis_permissoes" ADD CONSTRAINT "perfis_permissoes_perfil_id_fkey" FOREIGN KEY ("perfil_id") REFERENCES "perfis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "perfis_permissoes" ADD CONSTRAINT "perfis_permissoes_permissao_id_fkey" FOREIGN KEY ("permissao_id") REFERENCES "permissoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
