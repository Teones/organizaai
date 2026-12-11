// Troca de abas: mostra a tela escolhida e esconde as outras.
const abas = document.querySelectorAll('.aba');

function abrirAba(nome) {
  abas.forEach((aba) => {
    const ativa = aba.dataset.aba === nome;
    aba.setAttribute('aria-pressed', ativa);
    document.getElementById('tela-' + aba.dataset.aba).hidden = !ativa;
  });
}

abas.forEach((aba) => aba.addEventListener('click', () => {
  document.getElementById('mensagem-venda').textContent = '';
  document.getElementById('aviso-caixa').textContent = '';
  confirmarVenda = null;
  limparBackup();
  desenharCaixa();
  abrirAba(aba.dataset.aba);
}));

// Recebe centavos e devolve no formato "R$ 1.250,50".
function real(centavos) {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ---------- Leitura do que foi digitado ----------

// Aceita "1.250,50", "1250,5", "1250.50" ou "8". Devolve centavos, ou NaN se inválido.
function lerPreco(texto) {
  let valor = texto.trim().replace(/^R\$\s*/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(valor) || /^\d+,\d{1,2}$/.test(valor)) {
    valor = valor.replace(/\./g, '').replace(',', '.');
  }
  if (!/^\d+(\.\d{1,2})?$/.test(valor)) return NaN;
  const centavos = Math.round(Number(valor) * 100);
  return Number.isSafeInteger(centavos) ? centavos : NaN;
}

// Só inteiros sem sinal; campo vazio vale 0.
function lerInteiro(texto) {
  const valor = texto.trim() || '0';
  return /^\d{1,9}$/.test(valor) ? Number(valor) : NaN;
}

// ---------- Lista de produtos ----------

function situacao(produto) {
  if (produto.qtd === 0) return ['Esgotado', 'esgotado'];
  if (produto.qtd <= produto.min) return ['Estoque baixo', 'baixo'];
  return ['Normal', 'normal'];
}

// Cria um elemento com texto (nunca interpreta o texto como HTML).
function elemento(tag, texto, classe) {
  const novo = document.createElement(tag);
  novo.textContent = texto;
  if (classe) novo.className = classe;
  return novo;
}

function linhaProduto(produto) {
  const linha = document.createElement('tr');

  linha.insertCell().append(
    elemento('strong', produto.nome),
    elemento('span', real(produto.preco) + ' · mín. ' + produto.min, 'detalhe'),
  );

  const [rotulo, classe] = situacao(produto);
  linha.insertCell().append(
    elemento('strong', produto.qtd + ' un.'),
    elemento('span', rotulo, 'situacao ' + classe),
  );

  const acoes = elemento('div', '', 'acoes');
  [['Entrada', 'entrada'], ['Perda', 'perda'], ['Editar', 'editar']].forEach(([texto, tipo]) => {
    const botao = elemento('button', texto, 'botao');
    botao.type = 'button';
    botao.addEventListener('click', () => abrirPainel(tipo, produto.id));
    acoes.append(botao);
  });
  linha.insertCell().append(acoes);

  return linha;
}

// Atualiza a tela com o que está salvo.
function desenhar() {
  const temProdutos = dados.produtos.length > 0;
  document.getElementById('sem-produtos').hidden = temProdutos;
  document.getElementById('com-produtos').hidden = !temProdutos;
  document.getElementById('carregar-exemplo').hidden = !appVazio();
  document.getElementById('lista-produtos').replaceChildren(...dados.produtos.map(linhaProduto));

  const repor = dados.produtos.filter((p) => p.qtd <= p.min).length;
  document.getElementById('aviso-estoque').textContent =
    repor === 0 ? '' : repor + (repor === 1 ? ' produto para repor' : ' produtos para repor');

  desenharVenda();
  desenharCaixa();
}

// ---------- Painel lateral: novo, editar, entrada e perda ----------

const $ = (id) => document.getElementById(id);

// Qual formulário está aberto e para qual produto.
let painel = { tipo: 'novo', id: null };
let confirmarExclusao = false;

function produtoDoPainel() {
  return dados.produtos.find((p) => p.id === painel.id);
}

function abrirPainel(tipo, id = null) {
  painel = { tipo, id };
  confirmarExclusao = false;
  const produto = produtoDoPainel();
  const movimento = tipo === 'entrada' || tipo === 'perda';

  $('form-painel').reset();
  $('erro').textContent = '';
  $('aviso').textContent = '';
  $('painel-titulo').textContent =
    { novo: 'Novo produto', editar: 'Editar produto', entrada: 'Entrada de estoque', perda: 'Registrar perda' }[tipo];
  $('salvar').textContent = { novo: 'Cadastrar', editar: 'Salvar', entrada: 'Confirmar', perda: 'Confirmar' }[tipo];
  $('campos-produto').hidden = movimento;
  $('campos-mov').hidden = !movimento;
  $('campo-qtd').hidden = tipo !== 'novo';
  $('voltar').hidden = tipo === 'novo';
  $('excluir').hidden = tipo !== 'editar';
  $('excluir').textContent = 'Excluir produto';

  if (tipo === 'editar') {
    $('nome').value = produto.nome;
    $('preco').value = (produto.preco / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    $('min').value = produto.min;
  }
  if (movimento) $('mov-info').textContent = produto.nome + ' · ' + produto.qtd + ' em estoque';
  if (tipo !== 'novo') $('painel').scrollIntoView({ block: 'nearest' });
}

// Grava, redesenha, volta ao formulário de novo produto e mostra a mensagem.
function concluir(mensagem) {
  salvarDados();
  desenhar();
  abrirPainel('novo');
  $('aviso').textContent = mensagem;
}

function falhar(mensagem) {
  $('aviso').textContent = '';
  $('erro').textContent = mensagem;
}

function salvarMovimento() {
  const produto = produtoDoPainel();
  const n = lerInteiro($('mov').value);
  if (!(n > 0)) return falhar('Digite um número inteiro maior que zero.');
  if (painel.tipo === 'perda' && n > produto.qtd) {
    return falhar('A perda é maior que o estoque (' + produto.qtd + ').');
  }
  const entrada = painel.tipo === 'entrada';
  produto.qtd += entrada ? n : -n;
  concluir((entrada ? 'Entrada' : 'Perda') + ' de ' + n + ' un. em ' + produto.nome + '.');
}

function salvarProduto() {
  const produto = produtoDoPainel(); // indefinido quando é um produto novo
  const nome = $('nome').value.trim();
  const preco = lerPreco($('preco').value);
  const min = lerInteiro($('min').value);
  const qtd = produto ? produto.qtd : lerInteiro($('qtd').value);
  const repetido = dados.produtos.some((p) => p !== produto && p.nome.toLowerCase() === nome.toLowerCase());

  if (!nome) return falhar('Informe o nome do produto.');
  if (repetido) return falhar('Já existe um produto com esse nome.');
  if (!(preco > 0)) return falhar('Preço inválido. Exemplo: 1.250,50');
  if (Number.isNaN(qtd) || Number.isNaN(min)) {
    return falhar('Quantidades devem ser números inteiros, sem negativos.');
  }

  if (produto) Object.assign(produto, { nome, preco, min });
  else dados.produtos.push({ id: Date.now(), nome, preco, qtd, min });
  concluir(nome + (produto ? ' atualizado.' : ' cadastrado.'));
}

$('form-painel').addEventListener('submit', (evento) => {
  evento.preventDefault();
  if (painel.tipo === 'entrada' || painel.tipo === 'perda') salvarMovimento();
  else salvarProduto();
});

// Ao corrigir o campo, a mensagem de erro some.
$('form-painel').addEventListener('input', () => { $('erro').textContent = ''; });

$('voltar').addEventListener('click', () => abrirPainel('novo'));

$('excluir').addEventListener('click', () => {
  if (!confirmarExclusao) {
    confirmarExclusao = true;
    $('excluir').textContent = 'Clique de novo para excluir';
    return;
  }
  const produto = produtoDoPainel();
  dados.produtos = dados.produtos.filter((p) => p !== produto);
  concluir(produto.nome + ' excluído.');
});

// ---------- Venda ----------

// Carrinho em andamento: { id do produto: quantidade }. Não é salvo.
let carrinho = {};
let formaPagamento = 'Pix';

// Quantidade no carrinho, nunca acima do estoque atual.
function noCarrinho(produto) {
  return Math.min(carrinho[produto.id] || 0, produto.qtd);
}

function mudarCarrinho(produto, quanto) {
  carrinho[produto.id] = Math.max(0, Math.min(produto.qtd, noCarrinho(produto) + quanto));
  $('mensagem-venda').textContent = '';
  desenharVenda();
}

function itensDoCarrinho() {
  return dados.produtos
    .filter((produto) => noCarrinho(produto) > 0)
    .map((produto) => ({ produto, qtd: noCarrinho(produto) }));
}

function cartaoVenda(produto) {
  const esgotado = produto.qtd === 0;
  const noLimite = noCarrinho(produto) >= produto.qtd;
  const botao = elemento('button', esgotado ? 'Esgotado' : noLimite ? 'Limite do estoque' : 'Adicionar', 'adicionar');
  botao.type = 'button';
  botao.disabled = noLimite;
  botao.addEventListener('click', () => mudarCarrinho(produto, 1));

  const cartao = elemento('div', '', 'cartao');
  cartao.append(
    elemento('strong', produto.nome),
    elemento('span', real(produto.preco) + ' · ' + produto.qtd + ' em estoque'),
    botao,
  );
  return cartao;
}

function linhaCarrinho({ produto, qtd }) {
  const menos = elemento('button', '−', 'botao');
  menos.type = 'button';
  menos.ariaLabel = 'Remover uma unidade de ' + produto.nome;
  menos.addEventListener('click', () => mudarCarrinho(produto, -1));

  const mais = elemento('button', '+', 'botao');
  mais.type = 'button';
  mais.ariaLabel = 'Adicionar uma unidade de ' + produto.nome;
  mais.disabled = qtd >= produto.qtd;
  mais.addEventListener('click', () => mudarCarrinho(produto, 1));

  const linha = elemento('div', '', 'item');
  linha.append(
    elemento('span', qtd + '× ' + produto.nome),
    elemento('strong', real(produto.preco * qtd)),
    menos,
    mais,
  );
  return linha;
}

function desenharVenda() {
  const itens = itensDoCarrinho();
  const total = real(itens.reduce((soma, i) => soma + i.produto.preco * i.qtd, 0));

  $('sem-venda').hidden = dados.produtos.length > 0;
  $('lista-venda').replaceChildren(...dados.produtos.map(cartaoVenda));
  $('itens-carrinho').replaceChildren(...itens.map(linhaCarrinho));
  $('carrinho-vazio').hidden = itens.length > 0;
  $('total-venda').textContent = total;
  $('finalizar').disabled = itens.length === 0;
  $('atalho').hidden = itens.length === 0;
  $('atalho').textContent = 'Ver venda · ' + total;
}

document.querySelectorAll('.forma').forEach((botao) => {
  botao.addEventListener('click', () => {
    formaPagamento = botao.dataset.forma;
    document.querySelectorAll('.forma').forEach((b) => b.setAttribute('aria-pressed', b === botao));
  });
});

$('finalizar').addEventListener('click', () => {
  const itens = itensDoCarrinho();
  if (itens.length === 0) return;

  // Nome e preço são copiados, para o histórico não mudar se o produto mudar.
  dados.vendas.unshift({
    id: Date.now(),
    data: new Date().toISOString(),
    forma: formaPagamento,
    cancelada: false,
    itens: itens.map(({ produto, qtd }) => (
      { produtoId: produto.id, nome: produto.nome, preco: produto.preco, qtd }
    )),
  });
  itens.forEach(({ produto, qtd }) => { produto.qtd -= qtd; });
  carrinho = {};
  salvarDados();
  desenhar();
  // O painel de produtos pode estar mostrando o estoque antigo.
  abrirPainel('novo');
  $('mensagem-venda').textContent = 'Venda registrada. Estoque atualizado.';
});

// ---------- Caixa ----------

// Venda que está esperando o segundo clique para ser cancelada.
let confirmarVenda = null;

function valorDaVenda(venda) {
  return venda.itens.reduce((soma, item) => soma + item.preco * item.qtd, 0);
}

// Devolve os itens ao estoque. Produtos já excluídos não voltam, e o app avisa.
function cancelarVenda(venda) {
  const semProduto = [];
  venda.itens.forEach((item) => {
    const produto = dados.produtos.find((p) => p.id === item.produtoId);
    if (produto) produto.qtd += item.qtd;
    else semProduto.push(item.qtd + '× ' + item.nome);
  });
  venda.cancelada = true;
  salvarDados();
  desenhar();
  // O painel de produtos pode estar mostrando o estoque antigo.
  abrirPainel('novo');
  $('aviso-caixa').textContent = semProduto.length === 0
    ? 'Venda cancelada. Itens devolvidos ao estoque.'
    : 'Venda cancelada. Não voltou ao estoque (produto excluído): ' + semProduto.join(', ') + '.';
}

function linhaVenda(venda) {
  const linha = document.createElement('tr');
  if (venda.cancelada) linha.className = 'cancelada';

  linha.insertCell().textContent =
    new Date(venda.data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const itens = linha.insertCell();
  itens.className = 'riscar';
  itens.textContent = venda.itens.map((item) => item.qtd + '× ' + item.nome).join(', ');

  linha.insertCell().append(
    elemento('strong', real(valorDaVenda(venda)), 'riscar'),
    elemento('span', venda.forma, 'detalhe'),
  );

  const acao = linha.insertCell();
  if (venda.cancelada) {
    acao.append(elemento('span', 'Cancelada', 'marca-cancelada'));
  } else {
    const confirmando = confirmarVenda === venda.id;
    const botao = elemento('button', confirmando ? 'Confirmar' : 'Cancelar', confirmando ? 'botao perigo' : 'botao');
    botao.type = 'button';
    botao.addEventListener('click', () => {
      $('aviso-caixa').textContent = '';
      if (confirmarVenda === venda.id) {
        confirmarVenda = null;
        cancelarVenda(venda);
      } else {
        confirmarVenda = venda.id;
        desenharCaixa();
      }
    });
    acao.append(botao);
  }
  return linha;
}

function desenharCaixa() {
  const hoje = dados.vendas.filter((venda) => ehHoje(venda.data));
  const validas = hoje.filter((venda) => !venda.cancelada);
  const somar = (lista) => real(lista.reduce((soma, venda) => soma + valorDaVenda(venda), 0));

  $('total-dia').textContent = somar(validas);
  $('total-pix').textContent = somar(validas.filter((v) => v.forma === 'Pix'));
  $('total-dinheiro').textContent = somar(validas.filter((v) => v.forma === 'Dinheiro'));
  $('total-cartao').textContent = somar(validas.filter((v) => v.forma === 'Cartão'));

  $('sem-vendas').hidden = hoje.length > 0;
  $('com-vendas').hidden = hoje.length === 0;
  $('lista-vendas').replaceChildren(...hoje.map(linhaVenda));
}

// ---------- Backup ----------

// Backup lido do arquivo, esperando o clique de confirmação.
let backupPendente = null;

function limparBackup() {
  backupPendente = null;
  $('arquivo').value = ''; // permite escolher o mesmo arquivo de novo
  $('importar').textContent = 'Importar';
  $('importar').className = 'botao';
  $('desistir').hidden = true;
  $('erro-backup').textContent = '';
  $('aviso-backup').textContent = '';
}

function contagem(n, singular, plural) {
  return n + ' ' + (n === 1 ? singular : plural);
}

$('exportar').addEventListener('click', () => {
  limparBackup();
  const conteudo = JSON.stringify({ produtos: dados.produtos, vendas: dados.vendas }, null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([conteudo], { type: 'application/json' }));
  // "sv-SE" escreve a data como AAAA-MM-DD, no horário do aparelho.
  link.download = 'organizaai-backup-' + new Date().toLocaleDateString('sv-SE') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  $('aviso-backup').textContent = 'Arquivo de backup gerado: ' + link.download;
});

$('arquivo').addEventListener('change', async () => {
  const arquivo = $('arquivo').files[0];
  if (!arquivo) return;
  let backup = null;
  try {
    backup = JSON.parse(await arquivo.text());
  } catch (erro) {
    console.warn(erro);
  }
  limparBackup();
  if (!backupValido(backup)) {
    $('erro-backup').textContent = 'Esse arquivo não é um backup válido do OrganizaAí. Nada foi alterado.';
    return;
  }
  backupPendente = backup;
  $('importar').textContent = 'Confirmar substituição';
  $('importar').className = 'botao perigo';
  $('desistir').hidden = false;
  $('erro-backup').textContent = 'O arquivo tem '
    + contagem(backup.produtos.length, 'produto', 'produtos') + ' e '
    + contagem(backup.vendas.length, 'venda', 'vendas')
    + '. Importar apaga os dados atuais.';
});

$('importar').addEventListener('click', () => {
  if (!backupPendente) {
    limparBackup();
    $('arquivo').click();
    return;
  }
  dados = { produtos: backupPendente.produtos, vendas: backupPendente.vendas };
  salvarDados();
  carrinho = {};
  confirmarVenda = null;
  limparBackup();
  desenhar();
  abrirPainel('novo');
  $('mensagem-venda').textContent = '';
  $('aviso-caixa').textContent = '';
  $('aviso-backup').textContent = 'Backup importado.';
});

$('desistir').addEventListener('click', limparBackup);

$('carregar-exemplo').addEventListener('click', () => {
  carregarExemplo();
  desenhar();
});

desenhar();
