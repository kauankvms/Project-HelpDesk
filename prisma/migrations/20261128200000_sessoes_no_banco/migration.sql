-- Sessões de login no banco (último item da fase 1 do Roadmap)
-- Tabela usada pelo connect-pg-simple (store do express-session). Com ela, reiniciar o
-- servidor não desloga ninguém. Estrutura equivalente a node_modules/connect-pg-simple/table.sql.

-- CreateTable
CREATE TABLE "session" (
    "sid" VARCHAR NOT NULL,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);

-- CreateIndex
CREATE INDEX "IDX_session_expire" ON "session"("expire");

