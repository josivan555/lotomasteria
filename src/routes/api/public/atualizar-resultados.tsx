import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/backend/client.server";
import { buscarConcursoOficial } from "@/lib/caixa.server";
import { bolaoConferidoOficial } from "@/lib/bolao-conferencia";
import { conferirBolaoAutomaticamente, hojeNaCaixa } from "@/lib/conferencia-automatica.server";
import { notifyBolaoSorteado } from "@/lib/notifications.server";

export const Route = createFileRoute("/api/public/atualizar-resultados")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const hoje = hojeNaCaixa();
          const { error: encerramento } = await supabaseAdmin.from("boloes")
            .update({ status: "encerrado" }).eq("status", "em_vendas").lt("prazo_vendas", hoje);
          if (encerramento) console.error("Falha ao encerrar vendas", encerramento);

          const { data: boloes, error } = await supabaseAdmin.from("boloes")
            .select("*")
            .or("is_combo.eq.true,and(data_sorteio.lte." + hoje + ",or(resultado_oficial.is.null,resultado_oficial.eq.{}))");
          if (error) throw error;

          const consultas = new Map<string, ReturnType<typeof buscarConcursoOficial>>();
          const buscar: typeof buscarConcursoOficial = (loteria, concurso) => {
            const chave = `${loteria}/${concurso}`;
            const consulta = consultas.get(chave) ?? buscarConcursoOficial(loteria, concurso);
            consultas.set(chave, consulta);
            return consulta;
          };

          const pendentes = (boloes ?? []).filter(bolao => !bolaoConferidoOficial(bolao));
          let atualizados = 0;
          let falhas = 0;
          for (let i = 0; i < pendentes.length; i += 8) {
            await Promise.all(pendentes.slice(i, i + 8).map(async bolao => {
              try {
                const atualizado = await conferirBolaoAutomaticamente(bolao, hoje, buscar);
                if (!atualizado) return;
                atualizados++;
                if (bolaoConferidoOficial(atualizado)) await notifyBolaoSorteado(bolao.id, bolao.nome);
              } catch (error) {
                falhas++;
                console.error("Falha na conferência automática do bolão", bolao.id, error);
              }
            }));
          }

          return Response.json({
            message: atualizados ? `${atualizados} bolão(ões) atualizado(s).` : "Nenhum resultado novo disponível ainda.",
            atualizados,
            falhas,
          }, { status: falhas || encerramento ? 500 : 200 });
        } catch (error) {
          console.error("Falha na atualização dos resultados", error);
          return Response.json({ message: "Não foi possível atualizar os resultados." }, { status: 500 });
        }
      },
    },
  },
});
