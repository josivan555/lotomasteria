type Parte = {
  loteria_id: string;
  concurso_numero: number;
  data_sorteio: string;
  jogos?: { dezenas?: number[]; mes_sorte?: number; metadata?: { mes_sorte?: number } }[];
  resultado_oficial?: number[];
  resultado_mes_oficial?: number | null;
  rateio_oficial?: { faixa: string; premio: number }[];
};

type Bolao = Omit<Parte, "jogos"> & {
  is_combo?: boolean | null;
  combo_loterias?: unknown;
  game_snapshot?: Parte["jogos"];
};

export function apurarPremiosBolao(bolao: Bolao & { total_cotas?: number }) {
  // Partes (bolão simples = 1 parte; combo = cada loteria)
  const partes: Parte[] = bolao.is_combo
    ? (Array.isArray(bolao.combo_loterias) ? bolao.combo_loterias : [])
    : [{
        loteria_id: bolao.loteria_id,
        concurso_numero: bolao.concurso_numero,
        data_sorteio: bolao.data_sorteio,
        jogos: bolao.game_snapshot ?? [],
        resultado_oficial: bolao.resultado_oficial ?? [],
        resultado_mes_oficial: bolao.resultado_mes_oficial,
        rateio_oficial: bolao.rateio_oficial ?? [],
      }];

  let resultadoCompleto = partes.length > 0;
  let premioTotal = 0;
  const resumoPartes = partes.map((p) => {
    const res: number[] = Array.isArray(p.resultado_oficial) ? p.resultado_oficial : [];
    if (res.length === 0) resultadoCompleto = false;
    const set = new Set(res);
    const premioPorAcerto = new Map<number, number>();
    for (const f of (Array.isArray(p.rateio_oficial) ? p.rateio_oficial : [])) {
      const n = Number(String(f.faixa).match(/\d+/)?.[0]);
      const valor = Number(f.premio);
      if (f.premio != null && Number.isFinite(n) && Number.isFinite(valor) && valor >= 0 && !premioPorAcerto.has(n)) {
        premioPorAcerto.set(n, valor);
      }
    }
    const acertosPorJogo = (Array.isArray(p.jogos) ? p.jogos : []).map(
      (j) => (j.dezenas ?? []).filter((d) => set.has(d)).length,
    );
    const premiados: Record<number, number> = {};
    let premio = 0;
    for (const a of acertosPorJogo) {
      const v = premioPorAcerto.get(a) ?? 0;
      if (v > 0) { premiados[a] = (premiados[a] ?? 0) + 1; premio += v; }
    }
    // Dia de Sorte: prêmio do Mês da Sorte
    let acertosMes = 0;
    const mesOficial = Number(p.resultado_mes_oficial) || 0;
    if (p.loteria_id === "diadesorte" && mesOficial && res.length > 0) {
      const faixaMes = (Array.isArray(p.rateio_oficial) ? p.rateio_oficial : []).find((f) => /m[eê]s/i.test(String(f.faixa)));
      const premioMes = Number(faixaMes?.premio) || 2.5;
      for (const j of (Array.isArray(p.jogos) ? p.jogos : [])) {
        const m = Number(j?.mes_sorte ?? j?.metadata?.mes_sorte) || 0;
        if (m === mesOficial) acertosMes++;
      }
      premio += acertosMes * premioMes;
    }
    premioTotal += premio;
    return {
      loteria_id: p.loteria_id,
      concurso_numero: p.concurso_numero,
      data_sorteio: p.data_sorteio,
      resultado: res,
      total_jogos: acertosPorJogo.length,
      melhor_acerto: acertosPorJogo.length ? Math.max(...acertosPorJogo) : 0,
      premiados,
      acertos_mes: acertosMes,
      premio,
      sem_valores: res.length > 0 && premioPorAcerto.size === 0,
    };
  });

  const totalCotas = Number(bolao.total_cotas);
  const rateioCompleto = resultadoCompleto && resumoPartes.every((parte) => parte.total_jogos > 0 && !parte.sem_valores);
  const premioPorCota = rateioCompleto && totalCotas > 0 ? premioTotal / totalCotas : null;
  return { resumoPartes, resultadoCompleto, premioTotal, premioPorCota };
}
