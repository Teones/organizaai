# OrganizaAí

Sistema web simples para pequenos comércios controlarem **estoque, vendas, caixa e lucro** sem planilha e sem instalar nada.

**Acesse:** https://teones.github.io/organizaai/

> Projeto da disciplina de Inteligência Artificial Generativa (UFCG). Foi desenvolvido com apoio de IA generativa (Claude), a partir de um protótipo e dos ajustes pedidos pelo cliente.

Para ver o sistema funcionando em segundos, abra o site e clique em **Carregar exemplo**: ele cria uma loja de doces e salgados com 30 dias de vendas, lotes vencidos e produtos acabando.

## Telas

### Produtos e estoque
Cadastro com categoria, preço, estoque mínimo e **lotes com validade**. Avisos de lote vencido, lote perto de vencer (30 dias) e produto para repor. Busca por nome e filtro por categoria.

![Produtos e estoque](img/produtos.png)

### Venda
Escolha dos produtos, forma de pagamento (Pix, dinheiro ou cartão) e **troco** no dinheiro. A venda sempre sai primeiro do lote que vence antes (FEFO) e lote vencido não pode ser vendido.

![Nova venda](img/venda.png)

### Caixa
Total do dia por forma de pagamento, lista de vendas com cancelamento (o estoque volta para os lotes de origem) e consulta de outros dias.

![Caixa do dia](img/caixa.png)

### Relatórios
Faturamento, custo, lucro bruto e margem em 7, 14 ou 30 dias, com gráfico por dia, lucro por categoria, desempenho por produto, **cobertura de estoque** (quantos dias o estoque dura no ritmo atual de vendas) e situação do estoque (dinheiro parado, a vencer, vencido e perdas).

![Relatórios](img/relatorios.png)

## Principais recursos

- Estoque por lotes, com custo e validade de cada entrada
- Venda pelo critério primeiro que vence, primeiro que sai
- Alertas de validade e de estoque baixo
- Categorias gerenciáveis (sem duplicatas como "Doce" e "Doces")
- Arquivar produto em vez de excluir, preservando o histórico
- Perdas registradas (vencido, danificado, ajuste de contagem)
- Caixa diário e consulta de dias anteriores
- Relatório de lucro, margem e cobertura de estoque
- Backup: exportar e importar os dados em arquivo, com aviso de "último backup"

## Como os dados são guardados

Tudo fica **no navegador do aparelho** (`localStorage`). Não há servidor, conta nem login, e os dados não saem do seu computador ou celular. Por isso:

- cada aparelho/navegador tem os próprios dados;
- limpar os dados do navegador apaga tudo, então use **Exportar** com frequência;
- para mudar de aparelho, exporte em um e use **Importar** no outro.

## Rodar localmente

Não precisa instalar dependências. Com Python instalado:

```bash
git clone https://github.com/Teones/organizaai.git
cd organizaai
python3 -m http.server 8000 --bind 127.0.0.1
```

Depois abra http://localhost:8000.

## Tecnologias

HTML, CSS e JavaScript puro, sem frameworks nem bibliotecas. Gráficos feitos com CSS. Publicado no GitHub Pages.

| Arquivo | Conteúdo |
|---|---|
| `index.html` | Estrutura das telas |
| `estilo.css` | Visual |
| `dados.js` | Modelo de dados, regras de estoque e validade, migração e backup |
| `app.js` | Telas e interações |

## Limitações

- Uma loja só e sem login, pensado para uso em um único aparelho.
- Sem sincronização entre aparelhos (somente por backup manual).
- Sem controle de despesas por enquanto; o lucro mostrado é o lucro bruto (vendas menos custo dos produtos vendidos).
