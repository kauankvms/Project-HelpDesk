const prisma = require("./prisma");

// Por quanto tempo os valores lidos do banco valem antes de ler de novo
const TEMPO_CACHE_MS = 60 * 1000; //1 minuto (regra da nota "Configurações do Sistema")

let cache = null; // Map: chave -> valor já convertido (ex: "reabertura.janela_dias" -> 7)
let carregadoEm = 0; // Date.now() da última leitura

// O banco guarda tudo como texto; o "tipo" diz como transformar no valor de verdade
function converter(chave, valor, tipo) {
  if (tipo === "INTEIRO") {
    const numero = Number(valor);
    if (!Number.isInteger(numero)) {
      throw new Error(
        `Configuração "${chave}" deveria ser um número inteiro, mas é "${valor}".`,
      );
    }
    return numero;
  }
  if (tipo === "BOOLEANO") return valor === "true";
  return valor; //TEXTO
}

// Lê todas as configurações de uma vez e guarda no cache
async function carregarTodas() {
  const linhas = await prisma.configuracao.findMany();
  cache = new Map(
    linhas.map((l) => [l.chave, converter(l.chave, l.valor, l.tipo)]),
  );
  carregadoEm = Date.now();
}

// Devolve o valor de uma configuração, já no tipo certo
async function obterConfiguracao(chave) {
  const expirou = Date.now() - carregadoEm > TEMPO_CACHE_MS;
  if (!cache || expirou) await carregarTodas();

  if (!cache.has(chave)) {
    throw new Error(
      `Configuração "${chave}" não existe. Rode "npx prisma db seed".`,
    );
  }
  return cache.get(chave);
}

// Esvazia o cache: a próxima leitura vai ao banco.
// Será usada depois que o admin salvar uma alteração na tela.
function limparCacheConfiguracoes() {
  cache = null;
}

module.exports = { obterConfiguracao, limparCacheConfiguracoes };
