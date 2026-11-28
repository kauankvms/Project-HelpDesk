// =========================================================
// FUNÇÕES COMPARTILHADAS ENTRE AS TELAS (NAVEGADOR)
// =========================================================
// Carregado pelo layout antes dos scripts de cada página.

// Deixa o texto pronto para comparação: minúsculo, sem acentos e sem espaços nas pontas
function normalizarTexto(texto) {
  return texto
    ? texto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .trim()
    : "";
}

// Liga as abas da página: cada .btn-aba[data-aba="x"] mostra o .conteudo-aba#aba-x
function ativarAbas() {
  const botoesAbas = document.querySelectorAll(".btn-aba");
  const conteudosAbas = document.querySelectorAll(".conteudo-aba");

  botoesAbas.forEach((btn) => {
    btn.addEventListener("click", () => {
      botoesAbas.forEach((b) => b.classList.remove("ativo"));
      conteudosAbas.forEach((c) => c.classList.remove("ativo"));

      btn.classList.add("ativo");
      const conteudoAlvo = document.getElementById(`aba-${btn.dataset.aba}`);
      if (conteudoAlvo) {
        conteudoAlvo.classList.add("ativo");
      }
    });
  });
}
