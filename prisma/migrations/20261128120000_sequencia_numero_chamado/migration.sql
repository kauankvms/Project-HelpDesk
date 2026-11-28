-- Sequência que gera o número legível do chamado (INC-1001, INC-1002, ...).
-- Antes o número vinha de count() + 1: dois chamados criados ao mesmo tempo
-- recebiam o mesmo número. A sequence é atômica e nunca repete um valor.
CREATE SEQUENCE IF NOT EXISTS "chamado_numero_seq" START WITH 1001;

-- Continua a partir do maior número que já existe no banco
-- (o próximo nextval devolve exatamente o valor passado, por causa do "false").
SELECT setval(
  'chamado_numero_seq',
  GREATEST(
    1001,
    COALESCE(
      (
        SELECT MAX(CAST(SUBSTRING("numero" FROM 5) AS INTEGER))
        FROM "chamados"
        WHERE "numero" ~ '^INC-[0-9]+$'
      ),
      1000
    ) + 1
  ),
  false
);
