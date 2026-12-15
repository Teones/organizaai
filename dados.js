// Dados do app (formato versão 2): tudo fica no localStorage deste navegador.
// Dinheiro sempre em centavos (inteiros), para a soma não errar.
// Datas de calendário (AAAA-MM-DD) sempre em horário local: nunca usar
// new Date('AAAA-MM-DD') nem toISOString().slice(0, 10).
const CHAVE = 'organizaai';
const VERSAO = 2;
const CATEGORIA_PADRAO = 'Geral';
const FORMAS = ['Pix', 'Dinheiro', 'Cartão'];
const MOTIVOS_PERDA = ['Danificado', 'Vencido', 'Outro', 'Ajuste de contagem'];
const DIAS_ALERTA = 30;

// ---------- Datas (horário local) ----------

function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

// Date -> 'AAAA-MM-DD' usando ano, mês e dia locais.
function isoDe(data) {
  return data.getFullYear() + '-' + doisDigitos(data.getMonth() + 1) + '-' + doisDigitos(data.getDate());
}

function hojeIso() {
  return isoDe(new Date());
}

// 'AAAA-MM-DD' -> Date à meia-noite local, ou null se não for uma data real.
function lerData(iso) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!partes) return null;
  const [ano, mes, dia] = partes.slice(1).map(Number);
  const data = new Date(ano, mes - 1, dia);
  const confere = data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
  return confere ? data : null;
}

// Dias de hoje até a data (negativo = já passou). Conta dias de calendário.
function diasAte(iso) {
  const alvo = lerData(iso);
  const hoje = lerData(hojeIso());
  return Math.round((alvo - hoje) / 86400000);
}

// Soma n dias a uma data 'AAAA-MM-DD' e devolve 'AAAA-MM-DD'.
function somarDias(iso, n) {
  const data = lerData(iso);
  data.setDate(data.getDate() + n);
  return isoDe(data);
}

// O momento ISO (UTC) cai em que dia local? Compara com hoje.
function ehHoje(quando) {
  return isoDe(new Date(quando)) === hojeIso();
}

// ---------- Texto ----------

function semAcento(texto) {
  return String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Para comparar nomes: sem acento, sem maiúscula, sem espaço duplicado.
function chaveNome(texto) {
  return semAcento(texto).toLowerCase().trim().replace(/\s+/g, ' ');
}

// Para comparar categorias: o mesmo, e sem "s" final (Doce = Doces).
function chaveCategoria(texto) {
  return chaveNome(texto).replace(/s$/, '');
}

// ---------- Migração ----------

function dadosVazios() {
  return { versao: VERSAO, produtos: [], lotes: [], vendas: [], perdas: [] };
}

// Recebe dados em qualquer versão e devolve uma cópia no formato v2.
// Dado que já é v2 passa sem mudar (só completa campos que faltam).
// Formato antigo: produto com "qtd", venda com "data" e itens sem custo.
function migrar(bruto) {
  const antigo = !bruto || bruto.versao !== VERSAO;
  const produtosBrutos = (bruto && bruto.produtos) || [];
  const vendasBrutas = (bruto && bruto.vendas) || [];

  const lotes = antigo ? [] : (bruto.lotes || []).map((l) => ({ ...l }));
  let proximoLote = lotes.reduce((m, l) => Math.max(m, l.id), 0) + 1;

  const produtos = produtosBrutos.map((p) => {
    const novo = {
      id: p.id,
      nome: p.nome,
      categoria: p.categoria && String(p.categoria).trim() ? p.categoria : CATEGORIA_PADRAO,
      preco: p.preco,
      min: p.min,
      arquivado: p.arquivado === true,
    };
    // Estoque antigo vira 1 lote com custo 0 e sem validade.
    if (antigo && p.qtd > 0) {
      lotes.push({ id: proximoLote++, produtoId: p.id, qtd: p.qtd, custo: 0, validade: null, entrada: hojeIso() });
    }
    return novo;
  });

  const vendas = vendasBrutas.map((v) => ({
    id: v.id,
    quando: v.quando || v.data,
    forma: v.forma,
    cancelada: v.cancelada === true,
    itens: (v.itens || []).map((i) => ({
      produtoId: i.produtoId,
      nome: i.nome,
      qtd: i.qtd,
      preco: i.preco,
      custoTotal: Number.isFinite(i.custoTotal) ? i.custoTotal : 0,
      lotes: Array.isArray(i.lotes) ? i.lotes.map((u) => ({ ...u })) : [],
    })),
  }));

  const perdas = antigo ? [] : (bruto.perdas || []).map((x) => ({ ...x }));
  return { versao: VERSAO, produtos, lotes, vendas, perdas };
}

// ---------- Carregar e salvar ----------

function carregarDados() {
  const texto = localStorage.getItem(CHAVE);
  if (!texto) return dadosVazios();
  try {
    const lido = JSON.parse(texto);
    if (lido && Array.isArray(lido.produtos) && Array.isArray(lido.vendas)) {
      const migrado = migrar(lido);
      if (lido.versao !== VERSAO) localStorage.setItem(CHAVE, JSON.stringify(migrado));
      return migrado;
    }
  } catch (erro) {
    console.error(erro);
  }
  // Conteúdo ilegível: guarda uma cópia antes de começar do zero.
  localStorage.setItem(CHAVE + '-corrompido', texto);
  return dadosVazios();
}

let dados = carregarDados();

function salvarDados() {
  localStorage.setItem(CHAVE, JSON.stringify(dados));
}

function appVazio() {
  return dados.produtos.length === 0 && dados.vendas.length === 0;
}

// ---------- Backup ----------

// Confere o conteúdo de um backup (versão 1 ou 2) antes de substituir os dados.
function backupValido(backup) {
  const inteiro = (n, minimo) => Number.isSafeInteger(n) && n >= minimo;
  const texto = (t) => typeof t === 'string' && t.trim() !== '';
  const semRepetir = (lista) => new Set(lista).size === lista.length;
  const dataOk = (d) => lerData(d) !== null;
  const momentoOk = (q) => texto(q) && !Number.isNaN(Date.parse(q));

  if (!backup || !Array.isArray(backup.produtos) || !Array.isArray(backup.vendas)) return false;
  const v2 = backup.versao === VERSAO;
  if (backup.versao !== undefined && !v2) return false;

  if (!v2) {
    // Formato antigo: produto com "qtd", venda com "data".
    const produtosOk = backup.produtos.every((p) => p && inteiro(p.id, 1) && texto(p.nome)
      && inteiro(p.preco, 1) && inteiro(p.qtd, 0) && inteiro(p.min, 0));
    const vendasOk = backup.vendas.every((v) => v && inteiro(v.id, 1) && momentoOk(v.data)
      && FORMAS.includes(v.forma) && typeof v.cancelada === 'boolean'
      && Array.isArray(v.itens) && v.itens.length > 0
      && v.itens.every((i) => i && inteiro(i.produtoId, 1) && texto(i.nome)
        && inteiro(i.preco, 1) && inteiro(i.qtd, 1)));
    return produtosOk && vendasOk
      && semRepetir(backup.produtos.map((p) => p.id))
      && semRepetir(backup.produtos.map((p) => chaveNome(p.nome)))
      && semRepetir(backup.vendas.map((v) => v.id));
  }

  if (!Array.isArray(backup.lotes) || !Array.isArray(backup.perdas)) return false;
  const idsProdutos = new Set(backup.produtos.map((p) => p && p.id));
  const idsLotes = new Set(backup.lotes.map((l) => l && l.id));

  const produtosOk = backup.produtos.every((p) => p && inteiro(p.id, 1) && texto(p.nome)
    && texto(p.categoria) && inteiro(p.preco, 1) && inteiro(p.min, 0) && typeof p.arquivado === 'boolean');
  const lotesOk = backup.lotes.every((l) => l && inteiro(l.id, 1) && idsProdutos.has(l.produtoId)
    && inteiro(l.qtd, 0) && inteiro(l.custo, 0) && (l.validade === null || dataOk(l.validade)) && dataOk(l.entrada));
  const vendasOk = backup.vendas.every((v) => v && inteiro(v.id, 1) && momentoOk(v.quando)
    && FORMAS.includes(v.forma) && typeof v.cancelada === 'boolean'
    && Array.isArray(v.itens) && v.itens.length > 0
    && v.itens.every((i) => i && inteiro(i.produtoId, 1) && texto(i.nome)
      && inteiro(i.preco, 1) && inteiro(i.qtd, 1) && inteiro(i.custoTotal, 0)
      && Array.isArray(i.lotes) && i.lotes.every((u) => u && idsLotes.has(u.loteId) && inteiro(u.qtd, 1))));
  const perdasOk = backup.perdas.every((x) => x && inteiro(x.id, 1) && momentoOk(x.quando)
    && idsProdutos.has(x.produtoId) && inteiro(x.qtd, 1) && inteiro(x.custoTotal, 0)
    && MOTIVOS_PERDA.includes(x.motivo));

  return produtosOk && lotesOk && vendasOk && perdasOk
    && semRepetir(backup.produtos.map((p) => p.id))
    && semRepetir(backup.produtos.map((p) => chaveNome(p.nome)))
    && semRepetir(backup.lotes.map((l) => l.id))
    && semRepetir(backup.vendas.map((v) => v.id))
    && semRepetir(backup.perdas.map((x) => x.id));
}

// Valida um backup (v1 ou v2) e devolve os dados já em v2, ou null se inválido.
function prepararBackup(backup) {
  return backupValido(backup) ? migrar(backup) : null;
}

// ---------- Regras de estoque ----------

// Vendável = qtd > 0 e (sem validade ou validade >= hoje).
function vendavel(lote) {
  return lote.qtd > 0 && (!lote.validade || diasAte(lote.validade) >= 0);
}

// Ordem FEFO: vence antes primeiro; sem validade por último; empate pela entrada.
function fefo(a, b) {
  const va = a.validade || '9999-12-31';
  const vb = b.validade || '9999-12-31';
  if (va !== vb) return va < vb ? -1 : 1;
  if (a.entrada !== b.entrada) return a.entrada < b.entrada ? -1 : 1;
  return a.id - b.id;
}

function lotesDe(produtoId) {
  return dados.lotes.filter((l) => l.produtoId === produtoId);
}

// Estoque do produto: vendável (conta no app), vencido (parado) e total.
function estoqueDe(produtoId) {
  let vendavelQtd = 0;
  let vencido = 0;
  lotesDe(produtoId).forEach((l) => {
    if (l.qtd <= 0) return;
    if (vendavel(l)) vendavelQtd += l.qtd;
    else vencido += l.qtd;
  });
  return { vendavel: vendavelQtd, vencido, total: vendavelQtd + vencido };
}

// Normal, Estoque baixo (<= mínimo), Esgotado ou Só vencido.
function situacao(produto) {
  const e = estoqueDe(produto.id);
  if (e.vendavel === 0) return e.vencido > 0 ? 'Só vencido' : 'Esgotado';
  if (e.vendavel <= produto.min) return 'Estoque baixo';
  return 'Normal';
}

// Próximo id livre de uma lista (maior id + 1).
function proximoId(lista) {
  return lista.reduce((maior, item) => Math.max(maior, item.id), 0) + 1;
}

// Tira qtd unidades do produto pelo FEFO e devolve { usados, custoTotal }.
// Se o vendável não bastar, não mexe em nada e devolve null.
function saidaFefo(produtoId, qtd) {
  return saidaFefoEm(dados.lotes, produtoId, qtd);
}

// O mesmo, sobre uma lista de lotes qualquer (usado também pelo exemplo).
function saidaFefoEm(lotes, produtoId, qtd) {
  const candidatos = lotes.filter((l) => l.produtoId === produtoId).filter(vendavel).sort(fefo);
  if (candidatos.reduce((soma, l) => soma + l.qtd, 0) < qtd) return null;
  let falta = qtd;
  let custoTotal = 0;
  const usados = [];
  candidatos.forEach((l) => {
    if (falta <= 0) return;
    const tirar = Math.min(falta, l.qtd);
    l.qtd -= tirar;
    falta -= tirar;
    custoTotal += tirar * l.custo;
    usados.push({ loteId: l.id, qtd: tirar });
  });
  return { usados, custoTotal };
}

// Cancelar venda: devolve cada quantidade ao lote de onde saiu.
// Unidades sem lote de origem (vendas antigas, ou lote que não existe mais)
// voltam num lote novo: sem validade, custo 0, entrada hoje.
// Se o produto foi excluído (app antigo permitia), não há onde devolver: nada é criado.
// Devolve { novoLote: unidades que foram para um lote novo, semProduto: ['2× Nome', ...] }.
function devolverVenda(venda) {
  let novoLote = 0;
  const semProduto = [];
  venda.itens.forEach((item) => {
    const devolvidas = item.lotes.reduce((soma, u) => soma + u.qtd, 0);
    let faltam = item.qtd - devolvidas;
    item.lotes.forEach((u) => {
      const lote = dados.lotes.find((l) => l.id === u.loteId);
      if (lote) lote.qtd += u.qtd;
      else faltam += u.qtd;
    });
    if (faltam <= 0) return;
    if (dados.produtos.some((p) => p.id === item.produtoId)) {
      dados.lotes.push({ id: proximoId(dados.lotes), produtoId: item.produtoId, qtd: faltam, custo: 0, validade: null, entrada: hojeIso() });
      novoLote += faltam;
    } else {
      semProduto.push(faltam + '× ' + item.nome);
    }
  });
  return { novoLote, semProduto };
}

// ---------- Relatórios ----------

// Números do período (os últimos "dias" dias, contando hoje). Vendas canceladas ficam de fora.
// Tudo em centavos. O dia de cada venda é o dia local do aparelho.
function relatorio(dias) {
  const hoje = hojeIso();
  const inicio = somarDias(hoje, -(dias - 1));
  const diaDe = (quando) => isoDe(new Date(quando));
  const noPeriodo = (quando) => { const d = diaDe(quando); return d >= inicio && d <= hoje; };
  const somar = (lista, f) => lista.reduce((total, x) => total + f(x), 0);
  const receitaDe = (v) => somar(v.itens, (i) => i.preco * i.qtd);
  const custoDe = (v) => somar(v.itens, (i) => i.custoTotal);

  const ativas = dados.vendas.filter((v) => !v.cancelada && noPeriodo(v.quando));
  const receita = somar(ativas, receitaDe);
  const custo = somar(ativas, custoDe);

  const serie = [];
  for (let k = 0; k < dias; k++) {
    const dia = somarDias(inicio, k);
    const doDia = ativas.filter((v) => diaDe(v.quando) === dia);
    serie.push({ dia, receita: somar(doDia, receitaDe), custo: somar(doDia, custoDe) });
  }

  const porForma = FORMAS.map((forma) => ({ forma, receita: somar(ativas.filter((v) => v.forma === forma), receitaDe) }));

  const categoriaDe = {};
  dados.produtos.forEach((p) => { categoriaDe[p.id] = p.categoria; });
  const porCat = {};
  const porProd = {};
  ativas.forEach((v) => v.itens.forEach((i) => {
    const nome = categoriaDe[i.produtoId] || 'Outros';
    if (!porCat[nome]) porCat[nome] = { nome, receita: 0, custo: 0 };
    porCat[nome].receita += i.preco * i.qtd;
    porCat[nome].custo += i.custoTotal;
    if (!porProd[i.produtoId]) porProd[i.produtoId] = { qtd: 0, receita: 0, custo: 0, vendas: 0 };
    const a = porProd[i.produtoId];
    a.qtd += i.qtd;
    a.receita += i.preco * i.qtd;
    a.custo += i.custoTotal;
    a.vendas += 1; // em quantas vendas o produto apareceu
  }));
  const porCategoria = Object.keys(porCat).map((c) => ({ ...porCat[c], lucro: porCat[c].receita - porCat[c].custo }))
    .sort((a, b) => b.lucro - a.lucro);

  // Cobertura = estoque vendável ÷ (vendidas no período ÷ dias do período), em dias.
  const tabela = dados.produtos.filter((p) => !p.arquivado || porProd[p.id]).map((p) => {
    const a = porProd[p.id] || { qtd: 0, receita: 0, custo: 0, vendas: 0 };
    const vend = estoqueDe(p.id).vendavel;
    let motivo = null;
    let diasCobertura = null;
    if (p.arquivado) motivo = 'arquivado';
    else if (a.qtd === 0) motivo = 'sem-vendas';
    else if (vend === 0) motivo = 'sem-estoque';
    else if (a.vendas < 3) motivo = 'poucas-vendas';
    else diasCobertura = Math.round(vend / (a.qtd / dias));
    return { produtoId: p.id, nome: p.nome, categoria: p.categoria, arquivado: p.arquivado, qtd: a.qtd, receita: a.receita,
      lucro: a.receita - a.custo, cobertura: { motivo, dias: diasCobertura } };
  }).sort((x, y) => y.lucro - x.lucro);

  // Estoque de hoje (produtos ativos), a custo.
  const ativos = new Set(dados.produtos.filter((p) => !p.arquivado).map((p) => p.id));
  const lotes = dados.lotes.filter((l) => l.qtd > 0 && ativos.has(l.produtoId));
  const valor = (lista) => somar(lista, (l) => l.qtd * l.custo);
  const dias_ = (l) => (l.validade ? diasAte(l.validade) : null);
  return {
    dias, inicio, temVendas: ativas.length > 0, vendas: ativas.length,
    receita, custo, lucro: receita - custo, margem: receita ? (receita - custo) / receita * 100 : null,
    ticket: ativas.length ? Math.round(receita / ativas.length) : 0,
    serie, porForma, porCategoria, tabela,
    estoque: {
      aCusto: valor(lotes),
      venceEm30: valor(lotes.filter((l) => dias_(l) !== null && dias_(l) >= 0 && dias_(l) <= DIAS_ALERTA)),
      vencido: valor(lotes.filter((l) => dias_(l) !== null && dias_(l) < 0)),
      perdas: somar(dados.perdas.filter((x) => noPeriodo(x.quando)), (x) => x.custoTotal),
    },
  };
}

// ---------- Último backup ----------
// Guardado à parte (não entra no arquivo de backup nem some ao importar).

const CHAVE_BACKUP = CHAVE + '-ultimo-backup';

function registrarBackup() {
  try { localStorage.setItem(CHAVE_BACKUP, hojeIso()); } catch (erro) { console.error(erro); }
}

// Há quantos dias foi o último backup (0 = hoje), ou null se nunca foi feito.
function diasDesdeBackup() {
  let dia = null;
  try { dia = localStorage.getItem(CHAVE_BACKUP); } catch (erro) { console.error(erro); }
  if (!dia || lerData(dia) === null) return null;
  return Math.max(0, -diasAte(dia));
}

// ---------- Exemplo ----------
// 9 produtos em 4 categorias. Lotes com validades variadas: um lote vencido (Suco), um produto
// só com vencido (Bolo de pote), um produto sem lote (Coxinha) e um sem validade (Pão de queijo).
// 29 dias de vendas geradas com semente fixa (sempre as mesmas), mais as vendas de hoje, e algumas perdas.
// Todas as datas são relativas a hoje.

function dadosDeExemplo() {
  const hoje = hojeIso();
  const em = (n) => somarDias(hoje, n);
  const produtos = [
    { id: 1, nome: 'Brigadeiro', categoria: 'Doces', preco: 350, min: 10 },
    { id: 2, nome: 'Brownie', categoria: 'Doces', preco: 800, min: 15 },
    { id: 3, nome: 'Bolo de pote', categoria: 'Bolos', preco: 1200, min: 10 },
    { id: 4, nome: 'Trufa', categoria: 'Doces', preco: 400, min: 10 },
    { id: 5, nome: 'Cookie', categoria: 'Doces', preco: 500, min: 15 },
    { id: 6, nome: 'Suco de laranja 300 ml', categoria: 'Bebidas', preco: 650, min: 12 },
    { id: 7, nome: 'Refrigerante lata', categoria: 'Bebidas', preco: 500, min: 24 },
    { id: 8, nome: 'Coxinha', categoria: 'Salgados', preco: 700, min: 10 },
    { id: 9, nome: 'Pão de queijo', categoria: 'Salgados', preco: 300, min: 20 },
  ].map((p) => ({ ...p, arquivado: false }));

  // Custo médio por unidade (centavos), usado nas vendas dos dias anteriores.
  const custoMedio = { 1: 120, 2: 340, 3: 550, 4: 180, 5: 210, 6: 320, 7: 310, 8: 300, 9: 100 };

  // Estoque antes das vendas de hoje.
  const lotes = [
    { id: 1, produtoId: 1, qtd: 24, custo: 120, validade: em(3), entrada: em(-9) },
    { id: 2, produtoId: 1, qtd: 30, custo: 125, validade: em(12), entrada: em(-2) },
    { id: 3, produtoId: 2, qtd: 10, custo: 340, validade: em(6), entrada: em(-4) },
    { id: 4, produtoId: 3, qtd: 6, custo: 550, validade: em(-2), entrada: em(-12) },
    { id: 5, produtoId: 4, qtd: 33, custo: 180, validade: em(40), entrada: em(-6) },
    { id: 6, produtoId: 5, qtd: 14, custo: 210, validade: em(25), entrada: em(-5) },
    { id: 7, produtoId: 6, qtd: 18, custo: 320, validade: em(18), entrada: em(-3) },
    { id: 8, produtoId: 6, qtd: 4, custo: 310, validade: em(-1), entrada: em(-20) },
    { id: 9, produtoId: 7, qtd: 48, custo: 310, validade: em(120), entrada: em(-7) },
    { id: 10, produtoId: 9, qtd: 40, custo: 100, validade: null, entrada: em(-8) },
  ];

  // Sequência pseudoaleatória com semente fixa: o exemplo é sempre o mesmo.
  let semente = 42;
  const sorteio = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
  const inteiro = (n) => Math.floor(sorteio() * n);
  const momento = (dias, hora, minuto) => {
    const dia = lerData(em(dias));
    dia.setHours(hora, minuto, 0, 0);
    return dia.toISOString();
  };
  const achar = (id) => produtos.find((p) => p.id === id);

  const vendas = [];
  let proxima = 1;
  // Dias anteriores: sem lote de origem (os lotes de hoje são só o que sobrou).
  for (let dia = -29; dia <= -1; dia++) {
    const vezes = 2 + inteiro(3) + (dia > -10 ? 1 : 0);
    for (let k = 0; k < vezes; k++) {
      const itens = [];
      const usados = {};
      const quantos = 1 + inteiro(3);
      for (let j = 0; j < quantos; j++) {
        const id = 1 + inteiro(produtos.length);
        if (usados[id]) continue;
        usados[id] = true;
        const qtd = 1 + inteiro(4);
        itens.push({ produtoId: id, nome: achar(id).nome, qtd, preco: achar(id).preco, custoTotal: qtd * custoMedio[id], lotes: [] });
      }
      const quando = momento(dia, 9 + inteiro(9), inteiro(60));
      vendas.push({ id: proxima++, quando, forma: FORMAS[inteiro(3)], cancelada: false, itens });
    }
  }
  // Uma venda cancelada no meio do período (fica de fora do caixa e dos relatórios).
  vendas[Math.floor(vendas.length / 3)].cancelada = true;

  // Vendas de hoje: saem dos lotes pelo FEFO, como no app.
  function vendaHoje(hora, minuto, forma, itens) {
    return {
      id: proxima++,
      quando: momento(0, hora, minuto),
      forma,
      cancelada: false,
      itens: itens.map(([produtoId, qtd]) => {
        const saida = saidaFefoEm(lotes, produtoId, qtd);
        return { produtoId, nome: achar(produtoId).nome, qtd, preco: achar(produtoId).preco, custoTotal: saida.custoTotal, lotes: saida.usados };
      }),
    };
  }
  vendas.push(vendaHoje(9, 18, 'Dinheiro', [[5, 2]]));
  vendas.push(vendaHoje(11, 5, 'Pix', [[1, 4], [4, 1]]));
  vendas.push(vendaHoje(14, 32, 'Cartão', [[2, 2]]));
  vendas.sort((a, b) => (a.quando < b.quando ? 1 : -1)); // a mais recente vem primeiro

  const perda = (id, dias, produtoId, qtd, custo, motivo) => ({ id, quando: momento(dias, 10, 0), produtoId, qtd, custoTotal: qtd * custo, motivo });
  const perdas = [
    perda(1, -3, 6, 3, 320, 'Outro'),
    perda(2, -5, 3, 4, 550, 'Vencido'),
    perda(3, -8, 1, 1, 120, 'Ajuste de contagem'),
    perda(4, -12, 2, 2, 340, 'Danificado'),
  ];

  return { versao: VERSAO, produtos, lotes, vendas, perdas };
}

function carregarExemplo() {
  if (!appVazio()) return;
  dados = dadosDeExemplo();
  salvarDados();
}
