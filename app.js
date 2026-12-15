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
  desenharRelatorios();
  desenharUltimoBackup();
  abrirAba(aba.dataset.aba);
}));

// Recebe centavos e devolve no formato "R$ 1.250,50".
function real(centavos) {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Centavos no formato de campo de formulário: "1.250,50".
function paraCampo(centavos) {
  return (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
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

// ---------- Textos e elementos ----------

const $ = (id) => document.getElementById(id);

// Cria um elemento com texto (nunca interpreta o texto como HTML).
function elemento(tag, texto, classe) {
  const novo = document.createElement(tag);
  novo.textContent = texto;
  if (classe) novo.className = classe;
  return novo;
}

function botaoDe(texto, classe, aoClicar) {
  const botao = elemento('button', texto, classe);
  botao.type = 'button';
  botao.addEventListener('click', aoClicar);
  return botao;
}

function plural(n, singular, varios) {
  return n + ' ' + (n === 1 ? singular : varios);
}

// 'AAAA-MM-DD' -> 'dd/mm/aa' (só texto, sem Date).
function dma(iso) {
  return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4);
}

function dm(iso) {
  return iso.slice(8, 10) + '/' + iso.slice(5, 7);
}

function capitalizar(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Selo de validade: ok (longe), perto (até 30 dias), venc (vencido) ou sem.
function infoValidade(validade) {
  if (!validade) return { k: 'sem', texto: 'Sem validade' };
  const d = diasAte(validade);
  if (d < 0) return { k: 'venc', texto: d === -1 ? 'Venceu ontem' : 'Vencido há ' + (-d) + ' dias' };
  if (d === 0) return { k: 'perto', texto: 'Vence hoje' };
  if (d <= DIAS_ALERTA) return { k: 'perto', texto: d === 1 ? 'Vence amanhã' : 'Vence em ' + d + ' dias' };
  return { k: 'ok', texto: 'Vence em ' + d + ' dias' };
}

const CLASSE_SITUACAO = { 'Normal': 'normal', 'Estoque baixo': 'baixo', 'Esgotado': 'esgotado', 'Só vencido': 'esgotado' };

// Produtos que aparecem nas telas. Arquivados somem, mas as vendas antigas continuam.
function produtosAtivos() {
  return dados.produtos.filter((p) => !p.arquivado);
}

function produtosArquivados() {
  return dados.produtos.filter((p) => p.arquivado);
}

function categoriasDe(produtos) {
  return [...new Set(produtos.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

// Busca por nome (sem acento nem maiúscula) e categoria.
function passaFiltro(produto, busca, categoria) {
  return (!categoria || produto.categoria === categoria)
    && (!busca || chaveNome(produto.nome).includes(chaveNome(busca)));
}

// Alerta = situação diferente de Normal, ou algum lote vencido / perto de vencer.
function temAlerta(produto) {
  if (situacao(produto) !== 'Normal') return true;
  return lotesDe(produto.id).some((l) => {
    const k = infoValidade(l.validade).k;
    return l.qtd > 0 && (k === 'venc' || k === 'perto');
  });
}

// Chips de categoria: "Todas" e uma por categoria. Cada tela guarda a sua escolha.
function desenharChips(destino, categorias, atual, escolher) {
  const nomes = ['', ...categorias];
  $(destino).replaceChildren(...nomes.map((nome) => {
    const botao = botaoDe(nome || 'Todas', 'chip', () => escolher(nome));
    botao.setAttribute('aria-pressed', atual === nome);
    return botao;
  }));
}

// ---------- Lista de produtos ----------

function linhaProduto(produto) {
  const linha = document.createElement('tr');
  const e = estoqueDe(produto.id);
  const lotes = lotesDe(produto.id).filter((l) => l.qtd > 0);

  linha.insertCell().append(
    elemento('strong', produto.nome),
    elemento('span', produto.categoria + ' · ' + real(produto.preco), 'detalhe'),
  );

  const sit = situacao(produto);
  const celulaEstoque = linha.insertCell();
  celulaEstoque.append(
    elemento('strong', e.vendavel + ' un.'),
    elemento('span', sit, 'situacao ' + CLASSE_SITUACAO[sit]),
  );
  if (e.vencido > 0) celulaEstoque.append(elemento('span', '+ ' + e.vencido + ' vencidas', 'texto-perigo'));
  // Preço abaixo do custo do lote mais recente.
  const recente = lotes.slice().sort((a, b) => (a.entrada === b.entrada ? b.id - a.id : a.entrada < b.entrada ? 1 : -1))[0];
  if (recente && produto.preco < recente.custo) celulaEstoque.append(elemento('span', 'Preço abaixo do custo', 'texto-perigo'));

  // Validade do lote que vence primeiro (pode ser um já vencido).
  const proximo = lotes.filter((l) => l.validade).sort(fefo)[0];
  const info = infoValidade(proximo ? proximo.validade : null);
  linha.insertCell().append(
    elemento('span', info.texto, 'situacao ' + info.k),
    elemento('span', proximo ? 'lote de ' + dma(proximo.validade) : '', 'detalhe'),
  );

  const acoes = elemento('div', '', 'acoes');
  if (produto.arquivado) {
    acoes.append(botaoDe('Reativar', 'botao', () => {
      produto.arquivado = false;
      concluir(produto.nome + ' reativado.');
    }));
  } else {
    acoes.append(
      botaoDe('Novo lote', 'botao', () => abrirPainel('lote', produto.id)),
      botaoDe('Lotes', 'botao', () => abrirPainel('lotes', produto.id)),
      botaoDe('Editar', 'botao', () => abrirPainel('editar', produto.id)),
    );
  }
  linha.insertCell().append(acoes);
  return linha;
}

// ---------- Produtos: busca, filtros e arquivados ----------

// Cada tela tem o seu próprio estado de filtro.
const filtroP = { busca: '', categoria: '', soAlerta: false, verArquivados: false };

function desenharProdutos() {
  const ativos = produtosAtivos();
  const arquivados = produtosArquivados();
  if (arquivados.length === 0) filtroP.verArquivados = false;
  const categorias = categoriasDe(ativos);
  if (filtroP.categoria && !categorias.includes(filtroP.categoria)) filtroP.categoria = '';

  const base = filtroP.verArquivados ? arquivados : ativos;
  const linhas = base.filter((p) => passaFiltro(p, filtroP.busca, filtroP.categoria) && (!filtroP.soAlerta || temAlerta(p)));

  const temAlgum = dados.produtos.length > 0;
  $('sem-produtos').hidden = temAlgum;
  $('carregar-exemplo').hidden = !appVazio();
  $('barra-p').hidden = !temAlgum;
  $('com-produtos').hidden = linhas.length === 0;
  $('sem-resultado-p').hidden = !temAlgum || linhas.length > 0;
  $('lista-produtos').replaceChildren(...linhas.map(linhaProduto));

  desenharChips('chips-p', categorias, filtroP.categoria, (c) => { filtroP.categoria = c; desenharProdutos(); });
  $('so-alerta').setAttribute('aria-pressed', filtroP.soAlerta);
  $('alterna-arq').hidden = arquivados.length === 0;
  $('alterna-arq').textContent = filtroP.verArquivados ? 'Ver produtos ativos' : 'Ver arquivados (' + arquivados.length + ')';
  $('contagem-p').textContent = 'Mostrando ' + linhas.length + ' de ' + plural(base.length, 'produto', 'produtos')
    + (filtroP.verArquivados ? ' arquivados' : '');
}

$('busca-p').addEventListener('input', () => { filtroP.busca = $('busca-p').value; desenharProdutos(); });
$('so-alerta').addEventListener('click', () => { filtroP.soAlerta = !filtroP.soAlerta; desenharProdutos(); });
$('alterna-arq').addEventListener('click', () => { filtroP.verArquivados = !filtroP.verArquivados; desenharProdutos(); });
$('abrir-cats').addEventListener('click', () => abrirPainel('cats'));

// Faixa de resumo no topo de Produtos.
function desenharAlertas() {
  const ativos = produtosAtivos();
  const ids = new Set(ativos.map((p) => p.id));
  const lotes = dados.lotes.filter((l) => l.qtd > 0 && ids.has(l.produtoId));
  const vencidos = lotes.filter((l) => infoValidade(l.validade).k === 'venc').length;
  const perto = lotes.filter((l) => infoValidade(l.validade).k === 'perto').length;
  const repor = ativos.filter((p) => situacao(p) !== 'Normal').length;

  const alertas = [];
  if (vencidos) alertas.push([plural(vencidos, 'lote vencido', 'lotes vencidos'), 'perigo']);
  if (perto) alertas.push([plural(perto, 'lote vence', 'lotes vencem') + ' em até 30 dias', 'atencao']);
  if (repor) alertas.push([plural(repor, 'produto', 'produtos') + ' para repor', 'atencao']);
  if (!alertas.length && ativos.length) alertas.push(['Tudo em dia', 'ok']);
  $('alertas').replaceChildren(...alertas.map(([texto, classe]) => elemento('span', texto, 'alerta ' + classe)));
}

// Atualiza a tela com o que está salvo.
function desenhar() {
  desenharProdutos();
  desenharAlertas();
  desenharVenda();
  desenharCaixa();
  desenharRelatorios();
  desenharUltimoBackup();
}

// ---------- Painel lateral: produto, lotes, perda ----------

// Qual formulário está aberto. tipos: novo, editar, lote, lotes, editlote, perda.
let painel = { tipo: 'novo', id: null, loteId: null, deLotes: false };
let confirmarDescarte = false;
let confirmarArquivar = false;
let catEscolhida = '';
let criandoCat = false;

function produtoDoPainel() {
  return dados.produtos.find((p) => p.id === painel.id);
}

function loteDoPainel() {
  return dados.lotes.find((l) => l.id === painel.loteId);
}

function categorias() {
  const nomes = [...new Set(dados.produtos.map((p) => p.categoria))];
  return nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function desenharCategorias() {
  const chip = (nome, ativa, aoClicar) => {
    const botao = botaoDe(nome, 'chip', aoClicar);
    botao.setAttribute('aria-pressed', ativa);
    return botao;
  };
  const botoes = categorias().map((c) => chip(c, !criandoCat && catEscolhida === c, () => {
    catEscolhida = c;
    criandoCat = false;
    $('erro').textContent = '';
    desenharCategorias();
  }));
  botoes.push(chip('+ Nova categoria', criandoCat, () => {
    criandoCat = !criandoCat;
    $('erro').textContent = '';
    desenharCategorias();
  }));
  $('cats-form').replaceChildren(...botoes);
  $('campo-cat-nova').hidden = !criandoCat;
}

function linhaLote(lote) {
  const info = infoValidade(lote.validade);
  const texto = elemento('div', '');
  texto.append(
    elemento('strong', lote.qtd + ' un. · entrada ' + dm(lote.entrada)),
    elemento('span', 'custo ' + real(lote.custo), 'detalhe'),
    elemento('span', info.texto, 'situacao ' + info.k),
  );
  const acoes = elemento('div', '', 'acoes');
  acoes.append(
    botaoDe('Editar', 'botao', () => abrirPainel('editlote', painel.id, lote.id)),
    botaoDe('Perda', 'botao', () => abrirPainel('perda', painel.id, lote.id)),
  );
  const linha = elemento('div', '', 'lote-linha');
  linha.append(texto, acoes);
  return linha;
}

function desenharLotes() {
  const produto = produtoDoPainel();
  const lotes = lotesDe(produto.id).filter((l) => l.qtd > 0).sort(fefo);
  $('sem-lotes').hidden = lotes.length > 0;
  $('lista-lotes').replaceChildren(...lotes.map(linhaLote));
  const temVencido = lotes.some((l) => infoValidade(l.validade).k === 'venc');
  $('descartar').hidden = !temVencido;
  $('descartar').textContent = confirmarDescarte ? 'Clique de novo para descartar' : 'Descartar vencidos';
}

// Lista do painel "Categorias": nome, quantos produtos e o botão Renomear.
function desenharListaCategorias() {
  const linhas = categorias().map((nome) => {
    const doGrupo = dados.produtos.filter((p) => p.categoria === nome);
    const ativos = doGrupo.filter((p) => !p.arquivado).length;
    const arquivados = doGrupo.length - ativos;
    const texto = elemento('div', '');
    texto.append(
      elemento('strong', nome),
      elemento('span', plural(ativos, 'produto', 'produtos') + (arquivados ? ' (+ ' + plural(arquivados, 'arquivado', 'arquivados') + ')' : ''), 'detalhe'),
    );
    const linha = elemento('div', '', 'lote-linha');
    linha.append(texto, botaoDe('Renomear', 'botao', () => abrirPainel('renomear', null, null, false, nome)));
    return linha;
  });
  $('lista-cats').replaceChildren(...linhas);
}

// Ao digitar o novo nome, avisa se vai juntar com outra categoria.
function atualizarInfoRenomear() {
  const nome = $('cat-nome').value.trim();
  const outra = nome && categorias().find((c) => c !== painel.cat && chaveCategoria(c) === chaveCategoria(nome));
  $('cat-info').textContent = outra ? 'Vai juntar com "' + outra + '".' : '';
}

function abrirPainel(tipo, id = null, loteId = null, deLotes = false, cat = null) {
  painel = { tipo, id, loteId, deLotes, cat };
  confirmarDescarte = false;
  confirmarArquivar = false;
  const produto = produtoDoPainel();
  const lote = loteDoPainel();
  const formProduto = tipo === 'novo' || tipo === 'editar';
  const formLote = tipo === 'novo' || tipo === 'lote' || tipo === 'editlote';

  $('form-painel').reset();
  $('erro').textContent = '';
  $('aviso').textContent = '';
  $('painel-titulo').textContent = {
    novo: 'Novo produto', editar: 'Editar produto', lote: 'Novo lote',
    lotes: produto ? 'Lotes de ' + produto.nome : '', perda: 'Registrar perda', editlote: 'Editar lote',
    cats: 'Categorias', renomear: 'Renomear categoria',
  }[tipo];
  $('salvar').textContent = {
    novo: 'Cadastrar', editar: 'Salvar', lote: 'Adicionar lote', perda: 'Confirmar', editlote: 'Salvar lote',
    renomear: 'Renomear',
  }[tipo] || '';

  $('campos-produto').hidden = !formProduto;
  $('campos-lote').hidden = !formLote;
  $('campos-perda').hidden = tipo !== 'perda';
  $('bloco-lotes').hidden = tipo !== 'lotes';
  $('bloco-cats').hidden = tipo !== 'cats';
  $('campos-renomear').hidden = tipo !== 'renomear';
  $('salvar').hidden = tipo === 'lotes' || tipo === 'cats';
  $('arquivar').hidden = tipo !== 'editar';
  $('arquivar').textContent = 'Arquivar produto';
  $('novo-lote').hidden = tipo !== 'lotes';
  $('descartar').hidden = true;
  $('voltar').hidden = tipo === 'novo';
  $('subtitulo').textContent = tipo === 'novo' ? 'Primeiro lote (opcional)' : produto ? produto.nome : '';

  if (formProduto) {
    catEscolhida = produto ? produto.categoria : '';
    criandoCat = tipo === 'novo' && categorias().length === 0;
    desenharCategorias();
  }
  if (tipo === 'editar') {
    $('nome').value = produto.nome;
    $('preco').value = paraCampo(produto.preco);
    $('min').value = produto.min;
  }
  if (tipo === 'editlote') {
    $('qtd').value = lote.qtd;
    $('custo').value = paraCampo(lote.custo);
    $('val').value = lote.validade || '';
  }
  if (tipo === 'perda') $('mov-info').textContent = produto.nome + ' · lote com ' + lote.qtd + ' un.';
  if (tipo === 'lotes') desenharLotes();
  if (tipo === 'cats') desenharListaCategorias();
  if (tipo === 'renomear') $('cat-nome').value = cat;
  if (tipo !== 'novo') $('painel').scrollIntoView({ block: 'nearest' });
}

// Grava, redesenha, abre o próximo painel (por padrão, produto novo) e mostra a mensagem.
function concluir(mensagem, ...proximo) {
  salvarDados();
  desenhar();
  abrirPainel(...(proximo.length ? proximo : ['novo']));
  $('aviso').textContent = mensagem;
}

function falhar(mensagem) {
  $('aviso').textContent = '';
  $('erro').textContent = mensagem;
}

// Lê quantidade, custo e validade do formulário de lote.
// obrigatorio = false no primeiro lote de um produto novo: quantidade 0 significa "sem lote".
function lerLote(obrigatorio) {
  const qtd = lerInteiro($('qtd').value);
  if (Number.isNaN(qtd) || (obrigatorio && qtd <= 0)) {
    return { erro: 'Quantidade deve ser um número inteiro' + (obrigatorio ? ' maior que zero.' : '.') };
  }
  if (qtd === 0) return { vazio: true };
  const custo = lerPreco($('custo').value);
  if (!(custo > 0)) return { erro: 'Informe o custo unitário. Exemplo: 2,50' };
  const validade = $('val').value || null;
  if (validade && lerData(validade) === null) return { erro: 'Validade inválida.' };
  if (validade && diasAte(validade) < 0) return { erro: 'Essa validade já passou.' };
  return { qtd, custo, validade };
}

function avisoCusto(custo, preco) {
  return custo > preco ? ' Atenção: o custo é maior que o preço de venda.' : '';
}

function salvarEditarLote() {
  const produto = produtoDoPainel();
  const lote = loteDoPainel();
  const qtd = lerInteiro($('qtd').value);
  if (Number.isNaN(qtd)) return falhar('Quantidade deve ser um número inteiro, sem negativos.');
  const custo = lerPreco($('custo').value);
  if (!(custo > 0)) return falhar('Informe o custo unitário. Exemplo: 2,50');
  const validade = $('val').value || null;
  if (validade && lerData(validade) === null) return falhar('Validade inválida.');

  // Se a quantidade diminuir, a diferença vira perda "Ajuste de contagem".
  const diferenca = lote.qtd - qtd;
  if (diferenca > 0) {
    dados.perdas.unshift({
      id: proximoId(dados.perdas), quando: new Date().toISOString(), produtoId: produto.id,
      qtd: diferenca, custoTotal: diferenca * lote.custo, motivo: 'Ajuste de contagem',
    });
  }
  Object.assign(lote, { qtd, custo, validade });
  concluir('Lote atualizado.' + (diferenca > 0 ? ' A diferença de ' + diferenca + ' un. entrou como perda (ajuste).' : '')
    + avisoCusto(custo, produto.preco), 'lotes', produto.id);
}

function salvarPerda() {
  const produto = produtoDoPainel();
  const lote = loteDoPainel();
  const n = lerInteiro($('mov').value);
  if (!(n > 0)) return falhar('Digite um número inteiro maior que zero.');
  if (n > lote.qtd) return falhar('A perda é maior que o lote (' + lote.qtd + ' un.).');
  const motivo = $('motivo').value;
  lote.qtd -= n;
  dados.perdas.unshift({
    id: proximoId(dados.perdas), quando: new Date().toISOString(), produtoId: produto.id,
    qtd: n, custoTotal: n * lote.custo, motivo,
  });
  concluir('Perda de ' + n + ' un. registrada (' + motivo.toLowerCase() + ').', 'lotes', produto.id);
}

function salvarNovoLote() {
  const produto = produtoDoPainel();
  const r = lerLote(true);
  if (r.erro) return falhar(r.erro);
  dados.lotes.push({ id: proximoId(dados.lotes), produtoId: produto.id, qtd: r.qtd, custo: r.custo, validade: r.validade, entrada: hojeIso() });
  const mensagem = 'Lote de ' + r.qtd + ' un. adicionado a ' + produto.nome + '.' + avisoCusto(r.custo, produto.preco);
  if (painel.deLotes) concluir(mensagem, 'lotes', produto.id);
  else concluir(mensagem);
}

function salvarProduto() {
  const produto = produtoDoPainel(); // indefinido quando é um produto novo
  const nome = $('nome').value.trim().replace(/\s+/g, ' ');
  const preco = lerPreco($('preco').value);
  const min = lerInteiro($('min').value);

  if (!nome) return falhar('Informe o nome do produto.');
  if (dados.produtos.some((p) => p !== produto && chaveNome(p.nome) === chaveNome(nome))) {
    return falhar('Já existe um produto com esse nome (maiúsculas e acentos não contam).');
  }

  let categoria;
  if (criandoCat) {
    const nova = $('cat-nova').value.trim().replace(/\s+/g, ' ');
    if (!nova) return falhar('Digite o nome da nova categoria.');
    const existente = categorias().find((c) => chaveCategoria(c) === chaveCategoria(nova));
    if (existente) return falhar('Já existe a categoria "' + existente + '". Escolha ela na lista.');
    categoria = capitalizar(nova);
  } else {
    if (!catEscolhida) return falhar('Escolha uma categoria.');
    categoria = catEscolhida;
  }

  if (!(preco > 0)) return falhar('Preço inválido. Exemplo: 1.250,50');
  if (Number.isNaN(min)) return falhar('Estoque mínimo deve ser um número inteiro, sem negativos.');

  if (produto) {
    Object.assign(produto, { nome, categoria, preco, min });
    return concluir(nome + ' atualizado.');
  }
  const r = lerLote(false);
  if (r.erro) return falhar(r.erro);
  const id = proximoId(dados.produtos);
  dados.produtos.push({ id, nome, categoria, preco, min, arquivado: false });
  if (!r.vazio) {
    dados.lotes.push({ id: proximoId(dados.lotes), produtoId: id, qtd: r.qtd, custo: r.custo, validade: r.validade, entrada: hojeIso() });
  }
  concluir(nome + ' cadastrado.' + (r.vazio ? '' : avisoCusto(r.custo, preco)));
}

// Renomear categoria. Se o novo nome for igual ao de outra, as duas se juntam.
function salvarRenomear() {
  const nome = $('cat-nome').value.trim().replace(/\s+/g, ' ');
  if (!nome) return falhar('Digite o novo nome.');
  const antigo = painel.cat;
  const outra = categorias().find((c) => c !== antigo && chaveCategoria(c) === chaveCategoria(nome));
  const final = outra || capitalizar(nome);
  dados.produtos.forEach((p) => { if (p.categoria === antigo) p.categoria = final; });
  concluir(outra ? '"' + antigo + '" foi juntada com "' + outra + '".' : 'Categoria renomeada para "' + final + '".', 'cats');
}

$('cat-nome').addEventListener('input', atualizarInfoRenomear);

$('arquivar').addEventListener('click', () => {
  if (!confirmarArquivar) {
    confirmarArquivar = true;
    $('arquivar').textContent = 'Clique de novo para arquivar';
    return;
  }
  const produto = produtoDoPainel();
  produto.arquivado = true;
  delete carrinho[produto.id];
  concluir(produto.nome + ' arquivado. As vendas antigas continuam nos relatórios.');
});

$('form-painel').addEventListener('submit', (evento) => {
  evento.preventDefault();
  if (painel.tipo === 'renomear') salvarRenomear();
  else if (painel.tipo === 'editlote') salvarEditarLote();
  else if (painel.tipo === 'perda') salvarPerda();
  else if (painel.tipo === 'lote') salvarNovoLote();
  else salvarProduto();
});

// Ao corrigir o campo, a mensagem de erro some.
$('form-painel').addEventListener('input', () => { $('erro').textContent = ''; });

$('voltar').addEventListener('click', () => {
  const volta = painel.tipo === 'perda' || painel.tipo === 'editlote' || (painel.tipo === 'lote' && painel.deLotes);
  if (volta) abrirPainel('lotes', painel.id);
  else if (painel.tipo === 'renomear') abrirPainel('cats');
  else abrirPainel('novo');
});

$('novo-lote').addEventListener('click', () => abrirPainel('lote', painel.id, null, true));

// Descartar vencidos: dois cliques. Baixa os lotes vencidos e registra perda "Vencido".
$('descartar').addEventListener('click', () => {
  if (!confirmarDescarte) {
    confirmarDescarte = true;
    desenharLotes();
    return;
  }
  const produto = produtoDoPainel();
  const vencidos = lotesDe(produto.id).filter((l) => l.qtd > 0 && infoValidade(l.validade).k === 'venc');
  vencidos.forEach((lote) => {
    dados.perdas.unshift({
      id: proximoId(dados.perdas), quando: new Date().toISOString(), produtoId: produto.id,
      qtd: lote.qtd, custoTotal: lote.qtd * lote.custo, motivo: 'Vencido',
    });
    lote.qtd = 0;
  });
  concluir('Lotes vencidos descartados.', 'lotes', produto.id);
});

// ---------- Venda (versão mínima; busca, filtros e troco vêm na etapa 4) ----------

// Carrinho em andamento: { id do produto: quantidade }. Não é salvo.
let carrinho = {};
let formaPagamento = 'Pix';

// Quantidade no carrinho, nunca acima do estoque vendável atual.
function noCarrinho(produto) {
  return Math.min(carrinho[produto.id] || 0, estoqueDe(produto.id).vendavel);
}

function mudarCarrinho(produto, quanto) {
  const vendavelAgora = estoqueDe(produto.id).vendavel;
  carrinho[produto.id] = Math.max(0, Math.min(vendavelAgora, noCarrinho(produto) + quanto));
  $('mensagem-venda').textContent = '';
  desenharVenda();
}

function itensDoCarrinho() {
  return produtosAtivos()
    .filter((produto) => noCarrinho(produto) > 0)
    .map((produto) => ({ produto, qtd: noCarrinho(produto) }));
}

function cartaoVenda(produto) {
  const e = estoqueDe(produto.id);
  const noLimite = noCarrinho(produto) >= e.vendavel;
  const rotulo = e.vendavel === 0 ? (e.vencido > 0 ? 'Só vencido' : 'Esgotado') : noLimite ? 'Limite do estoque' : 'Adicionar';
  const botao = botaoDe(rotulo, 'adicionar', () => mudarCarrinho(produto, 1));
  botao.disabled = noLimite;

  const cartao = elemento('div', '', 'cartao');
  cartao.append(
    elemento('strong', produto.nome),
    elemento('span', real(produto.preco) + ' · ' + e.vendavel + ' em estoque'),
  );
  if (e.vencido > 0) cartao.append(elemento('span', e.vencido + ' vencidas, bloqueadas', 'texto-perigo'));
  cartao.append(botao);
  return cartao;
}

function linhaCarrinho({ produto, qtd }) {
  const menos = botaoDe('−', 'botao', () => mudarCarrinho(produto, -1));
  menos.ariaLabel = 'Remover uma unidade de ' + produto.nome;

  const mais = botaoDe('+', 'botao', () => mudarCarrinho(produto, 1));
  mais.ariaLabel = 'Adicionar uma unidade de ' + produto.nome;
  mais.disabled = qtd >= estoqueDe(produto.id).vendavel;

  const linha = elemento('div', '', 'item');
  linha.append(
    elemento('span', qtd + '× ' + produto.nome),
    elemento('strong', real(produto.preco * qtd)),
    menos,
    mais,
  );
  return linha;
}

// Busca e categoria da tela de Venda (separadas das de Produtos).
const filtroV = { busca: '', categoria: '' };

// Troco: só em Dinheiro. Não bloqueia a venda.
function textoTroco(totalCentavos) {
  const texto = $('recebido').value;
  if (!texto.trim()) return { texto: 'Informe quanto o cliente deu para ver o troco.', falta: false };
  const recebido = lerPreco(texto);
  if (Number.isNaN(recebido)) return { texto: 'Valor inválido. Exemplo: 50,00', falta: false };
  if (recebido >= totalCentavos) return { texto: 'Troco: ' + real(recebido - totalCentavos), falta: false };
  return { texto: 'Faltam ' + real(totalCentavos - recebido), falta: true };
}

function desenharVenda() {
  const ativos = produtosAtivos();
  const itens = itensDoCarrinho();
  const totalCentavos = itens.reduce((soma, i) => soma + i.produto.preco * i.qtd, 0);
  const total = real(totalCentavos);

  const categorias = categoriasDe(ativos);
  if (filtroV.categoria && !categorias.includes(filtroV.categoria)) filtroV.categoria = '';
  const visiveis = ativos.filter((p) => passaFiltro(p, filtroV.busca, filtroV.categoria));

  $('barra-v').hidden = ativos.length === 0;
  desenharChips('chips-v', categorias, filtroV.categoria, (c) => { filtroV.categoria = c; desenharVenda(); });
  $('sem-venda').hidden = ativos.length > 0;
  $('sem-resultado-v').hidden = ativos.length === 0 || visiveis.length > 0;
  $('lista-venda').replaceChildren(...visiveis.map(cartaoVenda));
  $('itens-carrinho').replaceChildren(...itens.map(linhaCarrinho));
  $('carrinho-vazio').hidden = itens.length > 0;
  $('total-venda').textContent = total;
  $('finalizar').disabled = itens.length === 0;
  $('atalho').hidden = itens.length === 0;
  $('atalho').textContent = 'Ver venda · ' + total;

  const mostraTroco = formaPagamento === 'Dinheiro' && itens.length > 0;
  $('bloco-troco').hidden = !mostraTroco;
  if (mostraTroco) {
    const troco = textoTroco(totalCentavos);
    $('troco').textContent = troco.texto;
    $('troco').className = 'troco-txt' + (troco.falta ? ' falta' : '');
  }
}

$('busca-v').addEventListener('input', () => { filtroV.busca = $('busca-v').value; desenharVenda(); });
$('recebido').addEventListener('input', desenharVenda);

document.querySelectorAll('.forma').forEach((botao) => {
  botao.addEventListener('click', () => {
    formaPagamento = botao.dataset.forma;
    document.querySelectorAll('.forma').forEach((b) => b.setAttribute('aria-pressed', b === botao));
    desenharVenda();
  });
});

$('finalizar').addEventListener('click', () => {
  const itens = itensDoCarrinho();
  if (itens.length === 0) return;

  // Cada item sai dos lotes pelo FEFO. Nome, preço, custo e lotes usados ficam
  // copiados na venda, para o histórico não mudar se o produto mudar.
  const itensVenda = itens.map(({ produto, qtd }) => {
    const saida = saidaFefo(produto.id, qtd);
    return { produtoId: produto.id, nome: produto.nome, qtd, preco: produto.preco, custoTotal: saida.custoTotal, lotes: saida.usados };
  });
  dados.vendas.unshift({
    id: proximoId(dados.vendas),
    quando: new Date().toISOString(),
    forma: formaPagamento,
    cancelada: false,
    itens: itensVenda,
  });
  carrinho = {};
  $('recebido').value = '';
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

// Devolve cada item ao lote de onde saiu. O que não tem lote de origem volta em lote novo;
// produto excluído não volta ao estoque, e o app avisa.
function cancelarVenda(venda) {
  const { novoLote, semProduto } = devolverVenda(venda);
  venda.cancelada = true;
  salvarDados();
  desenhar();
  // O painel de produtos pode estar mostrando o estoque antigo.
  abrirPainel('novo');
  const avisos = [];
  if (novoLote) avisos.push(plural(novoLote, 'unidade voltou', 'unidades voltaram') + ' num lote novo (sem validade, custo 0), porque o lote de origem não é conhecido');
  if (semProduto.length) avisos.push('não voltou ao estoque (produto excluído): ' + semProduto.join(', '));
  $('aviso-caixa').textContent = avisos.length === 0
    ? 'Venda cancelada. Itens devolvidos aos lotes.'
    : 'Venda cancelada. ' + avisos.map(capitalizar).join('. ') + '.';
}

// podeCancelar: só no caixa de hoje. Outros dias são somente consulta.
function linhaVenda(venda, podeCancelar) {
  const linha = document.createElement('tr');
  if (venda.cancelada) linha.className = 'cancelada';

  linha.insertCell().textContent =
    new Date(venda.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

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
  } else if (podeCancelar) {
    const confirmando = confirmarVenda === venda.id;
    acao.append(botaoDe(confirmando ? 'Confirmar' : 'Cancelar', confirmando ? 'botao perigo' : 'botao', () => {
      $('aviso-caixa').textContent = '';
      if (confirmarVenda === venda.id) {
        confirmarVenda = null;
        cancelarVenda(venda);
      } else {
        confirmarVenda = venda.id;
        desenharCaixa();
      }
    }));
  }
  return linha;
}

// Dia que o Caixa mostra ('AAAA-MM-DD'). Vazio = hoje.
let diaCaixa = '';

function diaEscolhido() {
  const hoje = hojeIso();
  // Data inválida ou no futuro volta para hoje.
  if (!diaCaixa || lerData(diaCaixa) === null || diaCaixa > hoje) return hoje;
  return diaCaixa;
}

function desenharCaixa() {
  const dia = diaEscolhido();
  const eHoje = dia === hojeIso();
  // O dia é comparado no horário local do aparelho.
  const doDia = dados.vendas
    .filter((venda) => isoDe(new Date(venda.quando)) === dia)
    .sort((a, b) => (a.quando < b.quando ? 1 : -1));
  const validas = doDia.filter((venda) => !venda.cancelada);
  const somar = (lista) => real(lista.reduce((soma, venda) => soma + valorDaVenda(venda), 0));

  $('titulo-caixa').textContent = eHoje ? 'Caixa de hoje' : 'Caixa de ' + dma(dia);
  $('dia-caixa').max = hojeIso();
  $('dia-caixa').value = dia;
  $('voltar-hoje').hidden = eHoje;
  $('nota-caixa').textContent = eHoje ? '' : 'Dias anteriores são só para consulta.';
  $('texto-sem-vendas').textContent = eHoje ? 'Nenhuma venda hoje.' : 'Nenhuma venda neste dia.';

  $('total-dia').textContent = somar(validas);
  $('total-pix').textContent = somar(validas.filter((v) => v.forma === 'Pix'));
  $('total-dinheiro').textContent = somar(validas.filter((v) => v.forma === 'Dinheiro'));
  $('total-cartao').textContent = somar(validas.filter((v) => v.forma === 'Cartão'));

  $('sem-vendas').hidden = doDia.length > 0;
  $('com-vendas').hidden = doDia.length === 0;
  $('lista-vendas').replaceChildren(...doDia.map((venda) => linhaVenda(venda, eHoje)));
}

$('dia-caixa').addEventListener('change', () => {
  diaCaixa = $('dia-caixa').value;
  confirmarVenda = null;
  $('aviso-caixa').textContent = '';
  desenharCaixa();
});

$('voltar-hoje').addEventListener('click', () => {
  diaCaixa = '';
  confirmarVenda = null;
  $('aviso-caixa').textContent = '';
  desenharCaixa();
});

// ---------- Relatórios ----------

let periodoRel = 7;
const ALTURA_GRAFICO = 170;

function pct(valor) {
  return valor.toFixed(1).replace('.', ',') + '%';
}

function cartaoKpi(nome, valor, sub, cor) {
  const cartao = elemento('div', '', 'cartao kpi' + (cor ? ' ' + cor : ''));
  cartao.append(elemento('span', nome), elemento('strong', valor), elemento('small', sub));
  return cartao;
}

// Barra horizontal feita com div: largura em % da maior barra.
function itemBarra(nome, texto, largura) {
  const topo = elemento('div', '', 'barra-topo');
  topo.append(elemento('span', nome), elemento('strong', texto));
  const preenchido = elemento('div', '');
  preenchido.style.width = Math.max(0, Math.min(100, largura)) + '%';
  const trilho = elemento('div', '', 'trilho');
  trilho.append(preenchido);
  const item = elemento('div', '', 'barra-item');
  item.append(topo, trilho);
  return item;
}

// Gráfico de barras por dia: custo (cinza) e lucro (verde) empilhados, com div e CSS.
function colunaGrafico(ponto, indice, dias, escala) {
  const lucro = Math.max(0, ponto.receita - ponto.custo);
  const alturaLucro = elemento('div', '', 'lucro');
  alturaLucro.style.height = Math.round(lucro / escala * ALTURA_GRAFICO) + 'px';
  const alturaCusto = elemento('div', '', 'custo');
  alturaCusto.style.height = Math.round(ponto.custo / escala * ALTURA_GRAFICO) + 'px';
  const pilha = elemento('div', '', 'pilha');
  pilha.append(alturaLucro, alturaCusto);

  // 7 dias: dd/mm em todas; 14: só o dia; 30: dd/mm a cada 7 dias.
  const rotulo = dias === 14 ? ponto.dia.slice(8) : dias === 30 && indice % 7 !== 0 ? '' : dm(ponto.dia);
  const coluna = elemento('div', '', 'coluna');
  coluna.title = dm(ponto.dia) + ': ' + real(ponto.receita) + ' (lucro ' + real(ponto.receita - ponto.custo) + ')';
  coluna.append(pilha, elemento('span', rotulo, 'rotulo-dia'));
  return coluna;
}

function seloCobertura(cobertura) {
  const { motivo, dias } = cobertura;
  if (motivo === 'arquivado') return ['Arquivado', 'sem'];
  if (motivo === 'sem-vendas') return ['Sem vendas', 'sem'];
  if (motivo === 'sem-estoque') return ['Sem estoque', 'esgotado'];
  if (motivo === 'poucas-vendas') return ['Poucas vendas', 'sem'];
  const texto = dias === 0 ? 'Menos de 1 dia' : dias === 1 ? '1 dia' : dias + ' dias';
  return [texto, dias < 7 ? 'baixo' : dias > 60 ? 'sem' : 'normal'];
}

function linhaRelatorio(item, dias) {
  const linha = document.createElement('tr');
  linha.insertCell().append(
    elemento('strong', item.nome + (item.arquivado ? ' (arquivado)' : '')),
    elemento('span', item.categoria, 'detalhe'),
  );
  linha.insertCell().textContent = item.qtd;
  linha.insertCell().textContent = real(item.receita);
  linha.insertCell().append(elemento('strong', real(item.lucro)));
  const margem = linha.insertCell();
  margem.textContent = item.receita ? pct(item.lucro / item.receita * 100) : '—';
  if (item.receita && item.lucro < 0) margem.className = 'negativo';
  const [texto, classe] = seloCobertura(item.cobertura);
  linha.insertCell().append(elemento('span', texto, 'situacao ' + classe));
  return linha;
}

function desenharRelatorios() {
  const r = relatorio(periodoRel);

  $('periodos').replaceChildren(...[7, 14, 30].map((n) => {
    const botao = botaoDe(n + ' dias', 'chip', () => { periodoRel = n; desenharRelatorios(); });
    botao.setAttribute('aria-pressed', n === periodoRel);
    return botao;
  }));

  // Sem vendas no período: só a mensagem, sem gráficos vazios.
  $('bloco-vendas').hidden = !r.temVendas;
  $('sem-vendas-rel').hidden = r.temVendas;
  if (r.temVendas) {
    $('kpis').replaceChildren(
      cartaoKpi('Faturamento', real(r.receita), plural(r.vendas, 'venda', 'vendas')),
      cartaoKpi('Custo das mercadorias vendidas', real(r.custo), 'custo dos lotes vendidos'),
      cartaoKpi('Lucro bruto', real(r.lucro), 'antes de despesas', 'verde'),
      cartaoKpi('Margem', r.margem === null ? '—' : pct(r.margem), 'Ticket médio ' + real(r.ticket)),
    );

    const escala = Math.max(1, ...r.serie.map((x) => Math.max(x.receita, x.custo)));
    $('grafico').setAttribute('aria-label', 'Faturamento por dia nos últimos ' + r.dias + ' dias, dividido em custo e lucro');
    $('grafico').replaceChildren(...r.serie.map((ponto, i) => colunaGrafico(ponto, i, r.dias, escala)));

    $('por-forma').replaceChildren(...r.porForma.map((f) => itemBarra(
      f.forma, real(f.receita) + ' · ' + Math.round(r.receita ? f.receita / r.receita * 100 : 0) + '%', r.receita ? f.receita / r.receita * 100 : 0)));

    const maiorLucro = Math.max(1, ...r.porCategoria.map((c) => c.lucro));
    $('por-categoria').replaceChildren(...r.porCategoria.map((c) => itemBarra(
      c.nome, real(c.lucro) + ' · margem ' + (c.receita ? pct(c.lucro / c.receita * 100) : '—'), c.lucro / maiorLucro * 100)));

    $('lista-relatorio').replaceChildren(...r.tabela.map((item) => linhaRelatorio(item, r.dias)));
  }

  $('kpis-estoque').replaceChildren(
    cartaoKpi('Estoque a custo', real(r.estoque.aCusto), 'dinheiro parado em lotes'),
    cartaoKpi('Vence em até 30 dias', real(r.estoque.venceEm30), 'vender logo ou fazer promoção', 'ambar'),
    cartaoKpi('Vencido em estoque', real(r.estoque.vencido), 'perda provável', 'vermelho'),
    cartaoKpi('Perdas no período', real(r.estoque.perdas), 'perdas registradas nos ' + r.dias + ' dias'),
  );
}

// ---------- Backup ----------

// Backup lido do arquivo (já migrado para v2), esperando o clique de confirmação.
let backupPendente = null;

// Aviso discreto no rodapé: "último backup há X dias". Fica âmbar depois de 7 dias.
function desenharUltimoBackup() {
  const dias = diasDesdeBackup();
  const aviso = $('ultimo-backup');
  if (dias === null) aviso.textContent = 'Ainda sem backup';
  else if (dias === 0) aviso.textContent = 'Último backup: hoje';
  else aviso.textContent = 'Último backup há ' + plural(dias, 'dia', 'dias');
  aviso.className = 'nota' + (dias === null || dias > 7 ? ' atrasado' : '');
}

function limparBackup() {
  backupPendente = null;
  $('arquivo').value = ''; // permite escolher o mesmo arquivo de novo
  $('importar').textContent = 'Importar';
  $('importar').className = 'botao';
  $('desistir').hidden = true;
  $('erro-backup').textContent = '';
  $('aviso-backup').textContent = '';
}

$('exportar').addEventListener('click', () => {
  limparBackup();
  const conteudo = JSON.stringify(dados, null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([conteudo], { type: 'application/json' }));
  link.download = 'organizaai-backup-' + hojeIso() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  registrarBackup();
  desenharUltimoBackup();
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
  const novo = prepararBackup(backup); // aceita formato antigo e novo; devolve v2
  if (!novo) {
    $('erro-backup').textContent = 'Esse arquivo não é um backup válido do OrganizaAí. Nada foi alterado.';
    return;
  }
  backupPendente = novo;
  $('importar').textContent = 'Confirmar substituição';
  $('importar').className = 'botao perigo';
  $('desistir').hidden = false;
  $('erro-backup').textContent = 'O arquivo tem '
    + plural(novo.produtos.length, 'produto', 'produtos') + ' e '
    + plural(novo.vendas.length, 'venda', 'vendas')
    + '. Importar apaga os dados atuais.';
});

$('importar').addEventListener('click', () => {
  if (!backupPendente) {
    limparBackup();
    $('arquivo').click();
    return;
  }
  dados = backupPendente;
  salvarDados();
  carrinho = {};
  $('recebido').value = '';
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
  abrirPainel('novo');
});

desenhar();
abrirPainel('novo');
