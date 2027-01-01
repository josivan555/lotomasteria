import { supabaseAdmin } from "@/integrations/backend/client.server";
import type { Database } from "@/integrations/supabase/types";
import { buscarConcursoOficial } from "./caixa.server";
import { bolaoConferidoOficial } from "./bolao-conferencia";
import { isLoteriaId, LOTERIAS } from "./loterias-config";

type Bolao = Database["public"]["Tables"]["boloes"]["Row"];
type Concurso = Pick<Bolao, "loteria_id" | "concurso_numero" | "data_sorteio" | "resultado_oficial">;
type BuscarResultado = typeof buscarConcursoOficial;

export function hojeNaCaixa(agora = new Date()) {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

async function resultadoPendente(concurso: Concurso, hoje: string, buscar: BuscarResultado) {
  if (bolaoConferidoOficial(concurso) || !concurso.data_sorteio || concurso.data_sorteio > hoje ||
      !isLoteriaId(concurso.loteria_id)) return null;
  const resultado = await buscar(concurso.loteria_id, concurso.concurso_numero);
  if (!resultado || resultado.numero !== concurso.concurso_numero ||
      !/^\d{4}-\d{2}-\d{2}$/.test(resultado.data_apuracao) || resultado.data_apuracao > hoje ||
      resultado.dezenas.length !== LOTERIAS[concurso.loteria_id].faixaPrincipal ||
      new Set(resultado.dezenas).size !== resultado.dezenas.length) return null;
  return resultado;
}

export async function conferirBolaoAutomaticamente(bolao: Bolao, hoje: string, buscar = buscarConcursoOficial) {
  if (bolaoConferidoOficial(bolao)) return null;
  if (bolao.is_combo) {
    const partes = Array.isArray(bolao.combo_loterias) ? bolao.combo_loterias as (Concurso & Record<string, unknown>)[] : [];
    const atualizadas = await Promise.all(partes.map(async parte => {
      const oficial = await resultadoPendente(parte, hoje, buscar);
      return oficial ? {
        ...parte, resultado_oficial: oficial.dezenas,
        resultado_mes_oficial: oficial.mesSorte, rateio_oficial: oficial.faixas,
      } : parte;
    }));
    if (atualizadas.every((parte, i) => parte === partes[i])) return null;
    const completo = bolaoConferidoOficial({ is_combo: true, combo_loterias: atualizadas });
    const { data, error } = await supabaseAdmin.from("boloes")
      .update({ combo_loterias: atualizadas as Bolao["combo_loterias"], ...(completo ? { status: "conferido" } : {}) })
      .eq("id", bolao.id)
      .filter("combo_loterias", "eq", JSON.stringify(bolao.combo_loterias))
      .select("*").maybeSingle();
    if (error) throw error;
    return data;
  }

  const oficial = await resultadoPendente(bolao, hoje, buscar);
  if (!oficial) return null;
  let update = supabaseAdmin.from("boloes")
    .update({ resultado_oficial: oficial.dezenas, status: "conferido" })
    .eq("id", bolao.id).eq("concurso_numero", bolao.concurso_numero).eq("loteria_id", bolao.loteria_id);
  update = bolao.resultado_oficial == null ? update.is("resultado_oficial", null) : update.filter("resultado_oficial", "eq", "{}");
  const { data, error } = await update.select("*").maybeSingle();
  if (error) throw error;
  return data;
}
