import { LOTERIAS, type LoteriaId } from "@/lib/loterias-config";
import type { JogoExportavel } from "@/lib/jogos-export";
import template from "./conferencia-offline.html?raw";

type Parte = {
  loteria_id: string;
  concurso_numero: number;
  data_sorteio?: string | null;
  premio_estimado?: number | null;
  rateio_oficial?: { faixa: string; premio: number }[] | null;
  jogos?: JogoExportavel[] | null;
  resultado_oficial?: unknown;
  resultado_mes_oficial?: number | null;
};

export type BolaoParaDownload = Omit<Parte, "jogos"> & {
  id: string;
  nome: string;
  is_combo?: boolean | null;
  combo_loterias?: unknown;
  game_snapshot?: unknown;
};

export function prepararJogosBolao(bolao: BolaoParaDownload) {
  const partes: Parte[] = bolao.is_combo
    ? Array.isArray(bolao.combo_loterias) ? bolao.combo_loterias : []
    : [{ ...bolao, jogos: bolao.game_snapshot as Parte["jogos"] }];

  return partes.flatMap((parte) => {
    if (!parte || !Object.hasOwn(LOTERIAS, parte.loteria_id) || !Array.isArray(parte.jogos)) return [];
    const cfg = LOTERIAS[parte.loteria_id as LoteriaId];
    const ajustarDezena = (n: number) => cfg.id === "lotomania" && n === 0 ? 100 : n;
    const dezenasValidas = (dezenas: unknown) => Array.isArray(dezenas)
      ? [...new Set(dezenas.filter((n): n is number => Number.isInteger(n))
        .map(ajustarDezena).filter((n) => n >= 1 && n <= cfg.total))]
      : [];
    const jogos = parte.jogos.flatMap((jogo, index) => {
      if (!jogo) return [];
      const dezenas = dezenasValidas(jogo.dezenas);
      const metadata = jogo.metadata as { mes_sorte?: number; time_coracao?: string } | null;
      return dezenas.length ? [{
        numero: index + 1,
        dezenas,
        mes: jogo.mes ?? jogo.mes_sorte ?? metadata?.mes_sorte ?? null,
        time: jogo.time ?? jogo.time_coracao ?? metadata?.time_coracao ?? null,
      }] : [];
    });
    return jogos.length ? [{
      modalidade: cfg.id,
      nome: cfg.nome,
      cor: cfg.cor,
      total: cfg.total,
      tamanho: cfg.tamanho,
      faixas: cfg.faixas,
      concurso: parte.concurso_numero,
      dataSorteio: parte.data_sorteio ?? null,
      premioEstimado: parte.premio_estimado ?? null,
      rateio: Array.isArray(parte.rateio_oficial)
        ? parte.rateio_oficial.map(({ faixa, premio }) => ({ faixa, premio }))
        : [],
      resultado: dezenasValidas(parte.resultado_oficial).slice(0, cfg.tamanho),
      mesOficial: parte.resultado_mes_oficial ?? null,
      jogos,
    }] : [];
  });
}

export type ParteDownload = ReturnType<typeof prepararJogosBolao>[number];

export function criarConferenciaHTML(nome: string, partes: ParteDownload[]) {
  const dados = JSON.stringify({ nome, partes }).replace(/</g, "\\u003c");
  return template.replace("/* DADOS_DO_BOLAO */", () => dados);
}

export function baixarConferenciaHTML(bolao: BolaoParaDownload) {
  const partes = prepararJogosBolao(bolao);
  if (!partes.length) return;
  const blob = new Blob([criarConferenciaHTML(bolao.nome, partes)], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const concursos = partes.map(({ modalidade, concurso }) => `${modalidade}-${concurso}`).join("-");
  link.download = `conferencia-${concursos}-${bolao.id}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
