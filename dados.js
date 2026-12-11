// Dados do app: tudo fica no localStorage deste navegador.
// Os valores em dinheiro são guardados em centavos (inteiros), para a soma não errar.
const CHAVE = 'organizaai';

function dadosVazios() {
  return { produtos: [], vendas: [] };
}

function carregarDados() {
  const texto = localStorage.getItem(CHAVE);
  if (!texto) return dadosVazios();
  try {
    const lido = JSON.parse(texto);
    if (Array.isArray(lido.produtos) && Array.isArray(lido.vendas)) return lido;
  } catch (erro) {
    console.error(erro);
  }
  // Conteúdo ilegível: guarda uma cópia antes de começar do zero.
  localStorage.setItem(CHAVE + '-corrompido', texto);
  return dadosVazios();
}

// Confere o conteúdo de um backup antes de substituir os dados.
function backupValido(backup) {
  const inteiro = (n, minimo) => Number.isSafeInteger(n) && n >= minimo;
  const texto = (t) => typeof t === 'string' && t.trim() !== '';
  const semRepetir = (lista) => new Set(lista).size === lista.length;

  if (!backup || !Array.isArray(backup.produtos) || !Array.isArray(backup.vendas)) return false;

  const produtosOk = backup.produtos.every((p) => p && inteiro(p.id, 1) && texto(p.nome)
    && inteiro(p.preco, 1) && inteiro(p.qtd, 0) && inteiro(p.min, 0));
  const vendasOk = backup.vendas.every((v) => v && inteiro(v.id, 1)
    && texto(v.data) && !Number.isNaN(Date.parse(v.data))
    && ['Pix', 'Dinheiro', 'Cartão'].includes(v.forma) && typeof v.cancelada === 'boolean'
    && Array.isArray(v.itens) && v.itens.length > 0
    && v.itens.every((i) => i && inteiro(i.produtoId, 1) && texto(i.nome)
      && inteiro(i.preco, 1) && inteiro(i.qtd, 1)));

  return produtosOk && vendasOk
    && semRepetir(backup.produtos.map((p) => p.id))
    && semRepetir(backup.produtos.map((p) => p.nome.trim().toLowerCase()))
    && semRepetir(backup.vendas.map((v) => v.id));
}

let dados = carregarDados();

function salvarDados() {
  localStorage.setItem(CHAVE, JSON.stringify(dados));
}

function appVazio() {
  return dados.produtos.length === 0 && dados.vendas.length === 0;
}

// Compara o dia no horário do aparelho.
function ehHoje(dataIso) {
  return new Date(dataIso).toDateString() === new Date().toDateString();
}

// 5 produtos e 3 vendas de hoje, iguais aos do protótipo.
// O estoque já considera essas vendas.
function dadosDeExemplo() {
  const produtos = [
    { id: 1, nome: 'Brigadeiro', preco: 350, qtd: 50, min: 10 },
    { id: 2, nome: 'Brownie', preco: 800, qtd: 8, min: 15 },
    { id: 3, nome: 'Bolo de pote', preco: 1200, qtd: 0, min: 10 },
    { id: 4, nome: 'Trufa', preco: 400, qtd: 32, min: 10 },
    { id: 5, nome: 'Cookie', preco: 500, qtd: 12, min: 15 },
  ];

  // Monta uma venda de hoje; "itens" é uma lista de [id do produto, quantidade].
  // Nome e preço são copiados, para o histórico não mudar se o produto mudar.
  function venda(id, hora, minuto, forma, itens) {
    const data = new Date();
    data.setHours(hora, minuto, 0, 0);
    return {
      id,
      data: data.toISOString(),
      forma,
      cancelada: false,
      itens: itens.map(([produtoId, qtd]) => {
        const produto = produtos.find((p) => p.id === produtoId);
        return { produtoId, nome: produto.nome, preco: produto.preco, qtd };
      }),
    };
  }

  // A mais recente vem primeiro.
  const vendas = [
    venda(3, 14, 32, 'Cartão', [[2, 2]]),
    venda(2, 11, 5, 'Pix', [[1, 4], [4, 1]]),
    venda(1, 9, 18, 'Dinheiro', [[5, 2]]),
  ];

  return { produtos, vendas };
}

function carregarExemplo() {
  if (!appVazio()) return;
  dados = dadosDeExemplo();
  salvarDados();
}
