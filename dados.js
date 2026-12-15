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
// Devolve quantas unidades foram para esse lote novo.
function devolverVenda(venda) {
  let semLote = 0;
  venda.itens.forEach((item) => {
    const devolvidas = item.lotes.reduce((soma, u) => soma + u.qtd, 0);
    let faltam = item.qtd - devolvidas;
    item.lotes.forEach((u) => {
      const lote = dados.lotes.find((l) => l.id === u.loteId);
      if (lote) lote.qtd += u.qtd;
      else faltam += u.qtd;
    });
    if (faltam > 0) {
      const proximo = dados.lotes.reduce((m, l) => Math.max(m, l.id), 0) + 1;
      dados.lotes.push({ id: proximo, produtoId: item.produtoId, qtd: faltam, custo: 0, validade: null, entrada: hojeIso() });
      semLote += faltam;
    }
  });
  return semLote;
}

// ---------- Exemplo ----------
// Provisório: 7 produtos com lotes variados (vencido, vence logo, sem validade, só vencido,
// sem lote) para ver os alertas. O gerador completo de 30 dias vem na etapa 7.
// Datas sempre relativas a hoje.

function dadosDeExemplo() {
  const hoje = hojeIso();
  const em = (n) => somarDias(hoje, n);
  const produtos = [
    { id: 1, nome: 'Brigadeiro', categoria: 'Doces', preco: 350, min: 10 },
    { id: 2, nome: 'Brownie', categoria: 'Doces', preco: 800, min: 15 },
    { id: 3, nome: 'Bolo de pote', categoria: 'Bolos', preco: 1200, min: 10 },
    { id: 4, nome: 'Trufa', categoria: 'Doces', preco: 400, min: 10 },
    { id: 5, nome: 'Cookie', categoria: 'Doces', preco: 500, min: 15 },
    { id: 6, nome: 'Coxinha', categoria: 'Salgados', preco: 700, min: 10 },
    { id: 7, nome: 'Pão de queijo', categoria: 'Salgados', preco: 300, min: 20 },
  ].map((p) => ({ ...p, arquivado: false }));

  // Estoque antes das vendas de hoje. A coxinha fica sem lote (esgotada).
  const lotes = [
    { id: 1, produtoId: 1, qtd: 24, custo: 120, validade: em(3), entrada: em(-9) },
    { id: 2, produtoId: 1, qtd: 30, custo: 125, validade: em(12), entrada: em(-2) },
    { id: 3, produtoId: 2, qtd: 10, custo: 340, validade: em(6), entrada: em(-4) },
    { id: 4, produtoId: 3, qtd: 6, custo: 550, validade: em(-2), entrada: em(-12) },
    { id: 5, produtoId: 4, qtd: 33, custo: 180, validade: em(40), entrada: em(-6) },
    { id: 6, produtoId: 5, qtd: 14, custo: 210, validade: em(25), entrada: em(-5) },
    { id: 7, produtoId: 7, qtd: 40, custo: 100, validade: null, entrada: em(-8) },
  ];

  // Vendas de hoje: a saída sai dos lotes pelo FEFO, como no app.
  function venda(id, hora, minuto, forma, itens) {
    const quando = new Date();
    quando.setHours(hora, minuto, 0, 0);
    return {
      id,
      quando: quando.toISOString(),
      forma,
      cancelada: false,
      itens: itens.map(([produtoId, qtd]) => {
        const produto = produtos.find((p) => p.id === produtoId);
        const saida = saidaFefoEm(lotes, produtoId, qtd);
        return { produtoId, nome: produto.nome, qtd, preco: produto.preco, custoTotal: saida.custoTotal, lotes: saida.usados };
      }),
    };
  }
  const v1 = venda(1, 9, 18, 'Dinheiro', [[5, 2]]);
  const v2 = venda(2, 11, 5, 'Pix', [[1, 4], [4, 1]]);
  const v3 = venda(3, 14, 32, 'Cartão', [[2, 2]]);

  function perda(id, dias, produtoId, qtd, custo, motivo) {
    const dia = lerData(em(dias));
    dia.setHours(10, 0, 0, 0);
    return { id, quando: dia.toISOString(), produtoId, qtd, custoTotal: qtd * custo, motivo };
  }

  return {
    versao: VERSAO,
    produtos,
    lotes,
    vendas: [v3, v2, v1], // a mais recente vem primeiro
    perdas: [perda(1, -5, 3, 4, 550, 'Vencido'), perda(2, -12, 2, 2, 340, 'Danificado')],
  };
}

function carregarExemplo() {
  if (!appVazio()) return;
  dados = dadosDeExemplo();
  salvarDados();
}
