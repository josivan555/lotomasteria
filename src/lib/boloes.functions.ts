import { apurarPremiosBolao } from "./bolao-premios";
import { mesmaIdentidadeReserva, normalizarTelefoneReserva } from "./reserva-identidade";
import { bolaoNoHistorico } from "./bolao-historico";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/backend/auth-middleware";
import { supabase } from "@/integrations/backend/client";
import { supabaseAdmin } from "@/integrations/backend/client.server";
import { LOTERIA_IDS, type LoteriaId } from "./loterias-config";
export { bolaoConferidoOficial } from "./bolao-conferencia";

// Dados leves do bolão para montar o preview de compartilhamento (og: tags).
export const bolaoShareInfo = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => z.object({ id: z.string().uuid() }).parse(raw))
  .handler(async ({ data }) => {
    const { data: bolao, error } = await supabase
      .from("boloes")
      .select("nome, loteria_id, is_combo, combo_loterias, concurso_numero, premio_estimado, valor_cota, capa_url")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !bolao) return null;
    const partes: any[] = Array.isArray(bolao.combo_loterias) ? (bolao.combo_loterias as any[]) : [];
    const loteriaId = bolao.is_combo && partes[0]?.loteria_id ? String(partes[0].loteria_id) : String(bolao.loteria_id);
    return {
      nome: String(bolao.nome),
      loteriaId,
      isCombo: !!bolao.is_combo,
      concurso: Number(bolao.concurso_numero),
      premioEstimado: Number(bolao.premio_estimado ?? 0),
      valorCota: Number(bolao.valor_cota ?? 0),
      capaUrl: (bolao as any).capa_url as string | null,
    };
  });

const loteriaEnum = z.enum(LOTERIA_IDS as [LoteriaId, ...LoteriaId[]]);

export const criarBolao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z
      .object({
        nome: z.string().min(3).max(100),
        loteriaId: loteriaEnum,
        concursoNumero: z.number().int().positive(),
        dataSorteio: z.string(),
        horarioSorteio: z.string(),
        prazoVendas: z.string(),
        horarioEncerramento: z.string().optional(),
        totalCotas: z.number().int().positive(),
        valorCota: z.number().positive(),
        premioEstimado: z.number().optional(),
        jogos: z.array(z.object({
          dezenas: z.array(z.number()),
          score: z.number().optional(),
          metadata: z.object({
            mes_sorte: z.number().int().min(1).max(12).optional(),
            time_coracao: z.string().optional(),
          }).nullable().optional(),
        })).min(1),
      })
      .parse(raw),
  )
  .handler(async ({ data, context }) => {
    // Verificar se é admin
    const { data: roleRow } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleRow) throw new Error("Apenas administradores podem criar bolões.");

    const { data: bolao, error } = await context.supabase
      .from("boloes")
      .insert({
        nome: data.nome,
        loteria_id: data.loteriaId,
        criador_id: context.userId,
        concurso_numero: data.concursoNumero,
        data_sorteio: data.dataSorteio,
        horario_sorteio: data.horarioSorteio,
        prazo_vendas: data.prazoVendas,
        horario_encerramento: data.horarioEncerramento,
        total_jogos: data.jogos.length,
        total_cotas: data.totalCotas,
        valor_cota: data.valorCota,
        valor_total: data.totalCotas * data.valorCota,
        premio_estimado: data.premioEstimado,
        status: "em_vendas",
        game_snapshot: data.jogos as any,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);
    return bolao;
  });

export const criarBolaoCombo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) =>
    z
      .object({
        nome: z.string().min(3).max(100),
        prazoVendas: z.string(),
        horarioEncerramento: z.string().optional(),
        totalCotas: z.number().int().positive(),
        valorCota: z.number().positive(),
        bolaoIds: z.array(z.string().uuid()).min(2).max(10),
      })
      .parse(raw),
  )
  .handler(async ({ data, context }) => {
    const { data: roleRow } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();

    if (!roleRow) throw new Error("Apenas administradores podem criar bolões.");

    // Buscar os bolões selecionados
    const { data: boloesExistentes, error: fetchError } = await context.supabase
      .from("boloes")
      .select("*")
      .in("id", data.bolaoIds);

    if (fetchError) throw new Error(fetchError.message);
    if (!boloesExistentes || boloesExistentes.length < 2) {
      throw new Error("Selecione pelo menos 2 bolões válidos.");
    }

    const partes = boloesExistentes.map((b) => ({
      loteria_id: b.loteria_id,
      concurso_numero: b.concurso_numero,
      data_sorteio: b.data_sorteio,
      horario_sorteio: b.horario_sorteio,
      premio_estimado: b.premio_estimado ?? 0,
      jogos: b.game_snapshot || [],
      resultado_oficial: b.resultado_oficial || [],
    }));

    const totalJogos = partes.reduce((acc, p) => acc + (Array.isArray(p.jogos) ? p.jogos.length : 0), 0);
    const premioTotal = partes.reduce((acc, p) => acc + (p.premio_estimado || 0), 0);
    const datas = partes.map((p) => p.data_sorteio).sort();
    const ultimaData = datas[datas.length - 1]!;
    const primeira = partes[0]!;

    const { data: bolao, error } = await context.supabase
      .from("boloes")
      .insert({
        nome: data.nome,
        loteria_id: primeira.loteria_id,
        criador_id: context.userId,
        concurso_numero: primeira.concurso_numero,
        data_sorteio: ultimaData,
        horario_sorteio: primeira.horario_sorteio,
        prazo_vendas: data.prazoVendas,
        horario_encerramento: data.horarioEncerramento,
        total_jogos: totalJogos,
        total_cotas: data.totalCotas,
        valor_cota: data.valorCota,
        valor_total: data.totalCotas * data.valorCota,
        premio_estimado: premioTotal,
        status: "em_vendas",
        game_snapshot: partes.flatMap((p) => p.jogos) as any,
        is_combo: true,
        combo_loterias: partes as any,
      })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    // Opcional: Desativar ou marcar bolões originais para não aparecerem sozinhos na home
    // se o admin desejar. Por enquanto, apenas criamos o combo.
    await context.supabase
      .from("boloes")
      .update({ status: 'encerrado' }) // Ou um novo status 'em_combo'
      .in("id", data.bolaoIds);

    return bolao;
  });

export const listarBoloesPublicos = createServerFn({ method: "GET" })
  .handler(async () => {
    // Ativos: permanecem aqui até completar 12 horas após o último sorteio.
    const { data: todos, error } = await supabase
      .from("boloes")
      .select("*")
      .in("status", ["publicado", "em_vendas", "esgotado", "encerrado", "sorteado", "conferido"])
      .order("data_sorteio", { ascending: true });

    if (error) throw new Error(error.message);
    const agora = Date.now();
    const data = (todos ?? []).filter((b: any) => !bolaoNoHistorico(b, agora));
    
    const boloesComInfo = await Promise.all((data ?? []).map(async (b: any) => {
      const { data: p } = await supabaseAdmin
        .from("bolao_participantes")
        .select("quantidade_cotas, status")
        .eq("bolao_id", b.id);
      
      const compradas = (p ?? [])
        .filter((x: any) => x.status === 'pago')
        .reduce((acc: number, curr: any) => acc + curr.quantidade_cotas, 0);
      const reservadas = (p ?? [])
        .filter((x: any) => x.status === 'reservado')
        .reduce((acc: number, curr: any) => acc + curr.quantidade_cotas, 0);
      
      return {
        ...b,
        cotas_compradas: compradas,
        cotas_reservadas: reservadas,
        cotas_disponiveis: b.total_cotas - compradas - reservadas,
      };
    }));

    return boloesComInfo;
  });

export const listarHistoricoBoloes = createServerFn({ method: "GET" })
  .handler(async () => {
    // Histórico: 12 horas após o sorteio, mesmo sem resultado oficial.
    const { data, error } = await supabase
      .from("boloes")
      .select("*")
      .in("status", ["publicado", "em_vendas", "esgotado", "encerrado", "sorteado", "conferido"])
      .order("data_sorteio", { ascending: false });

    if (error) throw new Error(error.message);

    const agora = Date.now();
    return (data ?? []).filter((b: any) => bolaoNoHistorico(b, agora));
  });

export const obterBolao = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => z.object({ id: z.string().uuid() }).parse(raw))
  .handler(async ({ data }) => {
    const { data: bolao, error } = await supabase
      .from("boloes")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!bolao) return null;

    // Conferência automática: se o sorteio já ocorreu e ainda não há resultado,
    // busca o resultado oficial na Caixa e persiste no bolão.
    let bolaoAtual: any = bolao;

    // Combo: confere cada loteria do combo separadamente
    if ((bolao as any).is_combo) {
      const partes: any[] = Array.isArray((bolao as any).combo_loterias)
        ? ((bolao as any).combo_loterias as any[])
        : [];
      const { buscarConcursoOficial } = await import("./caixa.server");
      let mudou = false;
      const atualizadas = await Promise.all(
        partes.map(async (parte) => {
          const temResultado = Array.isArray(parte.resultado_oficial) && parte.resultado_oficial.length > 0;
          const passou = new Date(`${parte.data_sorteio}T23:59:59`) < new Date();
          if (temResultado || !passou) return parte;
          const oficial = await buscarConcursoOficial(parte.loteria_id as LoteriaId, parte.concurso_numero);
          if (!oficial) return parte;
          mudou = true;
          return {
            ...parte,
            resultado_oficial: oficial.dezenas,
            resultado_mes_oficial: oficial.mesSorte,
            rateio_oficial: oficial.faixas,
          };
        }),
      );

      const todasConferidas =
        atualizadas.length > 0 &&
        atualizadas.every((p: any) => Array.isArray(p.resultado_oficial) && p.resultado_oficial.length > 0);

      if (mudou) {
        const { data: atualizado } = await supabaseAdmin
          .from("boloes")
          .update({
            combo_loterias: atualizadas as any,
            ...(todasConferidas ? { status: "conferido" } : { status: "encerrado" }),
          })
          .eq("id", bolao.id)
          .select("*")
          .maybeSingle();
        bolaoAtual = atualizado ?? { ...bolao, combo_loterias: atualizadas };
      }
    }
    const jaSorteou = new Date(`${bolao.data_sorteio}T23:59:59`) < new Date();
    if (!(bolao as any).is_combo && jaSorteou && (!bolao.resultado_oficial || (bolao.resultado_oficial as number[]).length === 0)) {
      const { buscarConcursoOficial } = await import("./caixa.server");
      const oficial = await buscarConcursoOficial(
        bolao.loteria_id as LoteriaId,
        bolao.concurso_numero,
      );
      if (oficial) {
        const { data: atualizado } = await supabaseAdmin
          .from("boloes")
          .update({ resultado_oficial: oficial.dezenas, status: "conferido" })
          .eq("id", bolao.id)
          .select("*")
          .maybeSingle();
        bolaoAtual = atualizado ?? { ...bolao, resultado_oficial: oficial.dezenas, status: "conferido" };
        bolaoAtual = { ...bolaoAtual, resultado_mes_oficial: oficial.mesSorte };
      } else if (bolao.status === "em_vendas" || bolao.status === "publicado") {
        const { data: atualizado } = await supabaseAdmin
          .from("boloes")
          .update({ status: "encerrado" })
          .eq("id", bolao.id)
          .select("*")
          .maybeSingle();
        bolaoAtual = atualizado ?? { ...bolao, status: "encerrado" };
      }
    }


    // Inclui os valores oficiais de cada faixa na tela de conferência, inclusive
    // para bolões antigos que foram criados antes desses dados serem armazenados.
    if ((bolaoAtual as any).is_combo) {
      const { buscarConcursoOficial } = await import("./caixa.server");
      const partes = Array.isArray((bolaoAtual as any).combo_loterias)
        ? ((bolaoAtual as any).combo_loterias as any[])
        : [];
      bolaoAtual = {
        ...bolaoAtual,
        combo_loterias: await Promise.all(
          partes.map(async (parte) => {
            if (Array.isArray(parte.rateio_oficial) && parte.rateio_oficial.length > 0) return parte;
            if (!Array.isArray(parte.resultado_oficial) || parte.resultado_oficial.length === 0) return parte;
            const oficial = await buscarConcursoOficial(parte.loteria_id as LoteriaId, parte.concurso_numero);
            return oficial
              ? { ...parte, resultado_mes_oficial: oficial.mesSorte, rateio_oficial: oficial.faixas }
              : parte;
          }),
        ),
      };
    } else if (Array.isArray(bolaoAtual.resultado_oficial) && bolaoAtual.resultado_oficial.length > 0) {
      const { buscarConcursoOficial } = await import("./caixa.server");
      const oficial = await buscarConcursoOficial(
        bolaoAtual.loteria_id as LoteriaId,
        bolaoAtual.concurso_numero,
      );
      if (oficial) {
        bolaoAtual = {
          ...bolaoAtual,
          resultado_mes_oficial: oficial.mesSorte,
          rateio_oficial: oficial.faixas,
        };
      }
    }

    const { data: p } = await supabaseAdmin
      .from("bolao_participantes")
      .select("quantidade_cotas, status")
      .eq("bolao_id", bolao.id);

    const compradas = (p ?? [])
      .filter((x: any) => x.status === "pago")
      .reduce((acc: number, curr: any) => acc + curr.quantidade_cotas, 0);
    const reservadas = (p ?? [])
      .filter((x: any) => x.status === "reservado")
      .reduce((acc: number, curr: any) => acc + curr.quantidade_cotas, 0);

    if (!(bolaoAtual as any).is_combo && bolaoAtual.loteria_id === "diadesorte") {
      const snapshot = Array.isArray(bolaoAtual.game_snapshot) ? bolaoAtual.game_snapshot : [];
      const semMes = snapshot.some((j: any) => !j?.mes_sorte && !j?.metadata?.mes_sorte);
      if (semMes) {
        const { data: jogosOriginais } = await supabaseAdmin
          .from("jogos_salvos")
          .select("dezenas, metadata")
          .eq("user_id", bolaoAtual.criador_id)
          .eq("loteria", "diadesorte");
        const mesesPorDezenas = new Map<string, number[]>();
        for (const jogo of jogosOriginais ?? []) {
          const chave = [...((jogo.dezenas as number[]) ?? [])].sort((a, b) => a - b).join(",");
          const mes = (jogo.metadata as { mes_sorte?: number } | null)?.mes_sorte;
          if (mes) mesesPorDezenas.set(chave, [...(mesesPorDezenas.get(chave) ?? []), mes]);
        }
        bolaoAtual = {
          ...bolaoAtual,
          game_snapshot: snapshot.map((jogo: any) => {
            if (jogo?.mes_sorte || jogo?.metadata?.mes_sorte) return jogo;
            const chave = [...(jogo?.dezenas ?? [])].sort((a: number, b: number) => a - b).join(",");
            const meses = mesesPorDezenas.get(chave) ?? [];
            const mes = meses.shift();
            return mes ? { ...jogo, metadata: { ...(jogo.metadata ?? {}), mes_sorte: mes } } : jogo;
          }),
        };
      }
    }

    const { premioPorCota } = apurarPremiosBolao(bolaoAtual);

    return {
      ...bolaoAtual,
      premioPorCota,
      cotas_compradas: compradas,
      cotas_reservadas: reservadas,
      cotas_disponiveis: bolaoAtual.total_cotas - compradas - reservadas,
    };
  });

export const comprarCotasBolao = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) =>
    z
      .object({
        bolaoId: z.string().uuid(),
        nome: z.string().trim().min(3).max(200),
        celular: z.string().refine(value => /^\d{10,11}$/.test(normalizarTelefoneReserva(value)), "Informe um telefone válido com DDD."),
        cotas: z.number().int().min(1),
        substituirReservaId: z.string().uuid().optional(),
        modo: z.enum(["comprar", "reservar"]).default("comprar"),
      })
      .parse(raw),
  )
  .handler(async ({ data }) => {
    // Detectar reservas antes de verificar disponibilidade: as próprias cotas podem esgotar o bolão.
    const { data: pendentes, error: erroPendentes } = await supabaseAdmin
      .from("bolao_participantes")
      .select("id, codigo_referencia, nome_completo, celular, quantidade_cotas, valor_total, payment_id")
      .eq("bolao_id", data.bolaoId)
      .eq("status", "reservado")
      .order("created_at", { ascending: false });
    if (erroPendentes) throw new Error("Não foi possível verificar reservas anteriores. Tente novamente.");
    const correspondentes = (pendentes ?? []).filter(reserva => mesmaIdentidadeReserva(reserva, data));
    const anterior = data.substituirReservaId
      ? correspondentes.find(reserva => reserva.id === data.substituirReservaId)
      : undefined;
    if (data.substituirReservaId && !anterior) {
      throw new Error("A reserva anterior mudou ou já foi paga. Consulte sua reserva antes de continuar.");
    }
    if (!data.substituirReservaId && correspondentes.length) {
      return {
        tipo: "reservas_pendentes" as const,
        reservas: correspondentes.map(reserva => ({
          id: reserva.id, codigoReferencia: reserva.codigo_referencia,
          quantidadeCotas: reserva.quantidade_cotas, valorTotal: Number(reserva.valor_total),
        })),
      };
    }

    // 1. Verificar disponibilidade
    const bolao = await obterBolao({ data: { id: data.bolaoId } });
    if (!bolao) throw new Error("Bolão não encontrado.");
    
    if (bolao.status === "rascunho") throw new Error("As vendas deste bolão ainda não foram abertas.");

    // Verificar se o prazo de vendas expirou
    const agora = new Date();
    // Horários do bolão são sempre no fuso de Brasília (UTC-3), independente do servidor
    const horarioRaw = String(bolao.horario_encerramento || '23:59:59');
    const horario = horarioRaw.length === 5 ? `${horarioRaw}:00` : horarioRaw.slice(0, 8);
    const dataPrazo = new Date(`${String(bolao.prazo_vendas).slice(0, 10)}T${horario}-03:00`);
    
    // Buscar perfil para verificar se é admin
    const session = await supabase.auth.getSession();
    const userId = session.data.session?.user.id;
    
    let isAdmin = false;
    if (userId) {
      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin")
        .maybeSingle();
      isAdmin = !!roleRow;
    }

    if (agora > dataPrazo && !isAdmin) {
      throw new Error("O prazo para compra deste bolão já se encerrou.");
    }

    const disponiveis = bolao.cotas_disponiveis + (anterior?.quantidade_cotas ?? 0);
    if (disponiveis <= 0 || ['encerrado', 'sorteado', 'conferido'].includes(bolao.status)) {
      throw new Error("Este bolão já está esgotado ou encerrado.");
    }

    if (data.cotas > disponiveis) {
      throw new Error(`Apenas ${disponiveis} cotas disponíveis, incluindo as da reserva anterior.`);
    }

    const valorTotal = data.cotas * bolao.valor_cota;

    // 2. Cancelar a cobrança antiga antes de substituir a reserva. Nunca cancelar cotas pagas.
    if (anterior?.payment_id) {
      const { cancelarPixPendente } = await import("./pix-bolao.server");
      if (await cancelarPixPendente(anterior.payment_id, anterior.id) === "pago") {
        await supabaseAdmin.from("bolao_participantes")
          .update({ status: "pago", payment_method: "mercadopago_pix" })
          .eq("id", anterior.id).eq("status", "reservado");
        throw new Error("A reserva anterior já foi paga e foi mantida. Consulte sua reserva.");
      }
    }

    const novaReserva = {
      id: crypto.randomUUID(),
      bolao_id: data.bolaoId,
      user_id: userId,
      nome_completo: data.nome,
      celular: data.celular,
      quantidade_cotas: data.cotas,
      valor_total: valorTotal,
      status: "reservado",
      codigo_referencia: `BOL-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`,
      payment_id: null, pix_data: null, payment_method: data.modo === "reservar" ? "reserva_sem_pix" : null,
      created_at: new Date().toISOString(), expires_at: null,
    };
    // Uma única escrita troca a reserva e suas cotas. Novo ID isola notificações do PIX antigo.
    let escrita = anterior
      ? supabaseAdmin.from("bolao_participantes").update(novaReserva)
          .eq("id", anterior.id).eq("status", "reservado")
          .eq("codigo_referencia", anterior.codigo_referencia)
      : supabaseAdmin.from("bolao_participantes").insert(novaReserva);
    if (anterior) {
      escrita = anterior.payment_id
        ? escrita.eq("payment_id", anterior.payment_id)
        : escrita.is("payment_id", null);
    }
    const { data: participante, error } = await escrita.select("id, codigo_referencia").maybeSingle();
    if (error) throw new Error(error.message);
    if (!participante) throw new Error("A reserva mudou durante a operação. Consulte sua reserva e tente novamente.");

    if (data.modo === "reservar") {
      return {
        tipo: "compra" as const,
        somenteReserva: true,
        id: participante.id,
        codigoReferencia: participante.codigo_referencia,
        quantidadeCotas: data.cotas,
        valorTotal,
        pix: null,
      };
    }

    // 3. Gerar PIX via Mercado Pago
    const { gerarPixReserva } = await import("./pix-bolao.server");
    const { pix: pixData } = await gerarPixReserva({
      reservaId: participante.id,
      valor: valorTotal,
      descricao: `Bolão LotoMaster - ${bolao.nome}`,
      nome: data.nome,
      idempotencyKey: participante.id,
    });
    if (pixData) {
      await supabaseAdmin
        .from("bolao_participantes")
        .update({ payment_id: String(pixData.paymentId), pix_data: pixData })
        .eq("id", participante.id);
    }

    return {
      tipo: "compra" as const,
      somenteReserva: false,
      id: participante.id,
      codigoReferencia: participante.codigo_referencia,
      quantidadeCotas: data.cotas,
      valorTotal,
      pix: pixData,
    };
  });

export const buscarReservaBolao = createServerFn({ method: "GET" })
  .inputValidator((raw: unknown) => z.object({
    codigo: z.string().trim().min(3).max(100),
    bolaoId: z.string().uuid().optional(),
    gerarPix: z.boolean().default(false),
  }).parse(raw))
  .handler(async ({ data }) => {
    // 1. Tentar busca exata por código de referência
    let buscaPorCodigo = supabaseAdmin
      .from("bolao_participantes")
      .select("*, boloes(*)")
      .eq("codigo_referencia", data.codigo.toUpperCase());
    if (data.bolaoId) buscaPorCodigo = buscaPorCodigo.eq("bolao_id", data.bolaoId);

    let { data: reserva, error } = await buscaPorCodigo.maybeSingle();

    if (error) throw new Error(error.message);

    // 2. Se não encontrou por código, tentar por nome completo (busca aproximada)
    if (!reserva) {
      const query = data.codigo.trim();
      // Apenas busca por nome se tiver pelo menos 3 caracteres para evitar resultados demais
      if (query.length >= 3) {
        let buscaPorNome = supabaseAdmin
          .from("bolao_participantes")
          .select("*, boloes(*)")
          .ilike("nome_completo", `%${query}%`);
        if (data.bolaoId) buscaPorNome = buscaPorNome.eq("bolao_id", data.bolaoId);

        const { data: reservasPorNome, error: nameError } = await buscaPorNome
          .order("created_at", { ascending: false })
          .limit(1);

        if (nameError) throw new Error(nameError.message);
        reserva = reservasPorNome?.[0] || null;
      }
    }

    if (!reserva) {
      throw new Error("Reserva não encontrada. Verifique o código ou nome informado.");
    }

    if (reserva.status !== "reservado") return reserva;
    // Consultar uma reserva simples não deve criar uma cobrança sem intenção de pagar.
    if (reserva.payment_method === "reserva_sem_pix" && !data.gerarPix) return reserva;
    const { gerarPixReserva, consultarPagamentoReserva } = await import("./pix-bolao.server");
    const statusPagamento = reserva.payment_id
      ? await consultarPagamentoReserva(reserva.payment_id, reserva.id)
      : null;

    // 3. Confirmar direto no Mercado Pago (caso o aviso automático não tenha chegado)
    if (statusPagamento === "approved" || statusPagamento === "authorized") {
      const { data: paga } = await supabaseAdmin
        .from("bolao_participantes")
        .update({ status: "pago", payment_method: "mercadopago_pix" })
        .eq("id", reserva.id)
        .select("*, boloes(*)")
        .single();
      if (paga) return paga;
    }

    // 4. Gerar PIX se não existe, ou reemitir se expirou (30 min)
    const TRINTA_MINUTOS = 30 * 60 * 1000;
    const agora = Date.now();
    const pixAtual = reserva.pix_data as { qrCode?: string; emitidoEm?: string } | null;
    const emitidoEm = new Date(pixAtual?.emitidoEm ?? reserva.created_at ?? agora).getTime();
    const semPix = !pixAtual?.qrCode;
    const pixCancelado = statusPagamento === "cancelled" || statusPagamento === "rejected";
    if (semPix || pixCancelado || agora - emitidoEm > TRINTA_MINUTOS) {
      const { pix } = await gerarPixReserva({
        reservaId: reserva.id,
        valor: Number(reserva.valor_total),
        descricao: `Bolão LotoMaster - ${reserva.boloes?.nome ?? ""}`,
        nome: reserva.nome_completo,
        idempotencyKey: `${reserva.id}-${pixCancelado ? `${reserva.payment_id}-` : ""}${Math.floor(agora / TRINTA_MINUTOS)}`,
      });
      if (pix) {
        const { data: atualizada } = await supabaseAdmin
          .from("bolao_participantes")
          .update({ payment_id: String(pix.paymentId), pix_data: { ...pix, emitidoEm: new Date().toISOString() }, payment_method: "mercadopago_pix" })
          .eq("id", reserva.id)
          .select("*, boloes(*)")
          .single();
        if (atualizada) return atualizada;
      }
    }

    return reserva;
  });

