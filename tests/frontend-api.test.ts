import assert from "node:assert/strict";
import test from "node:test";
import {
  apiRequestBlob,
  ApiClientError,
  apiRequest,
  apiRequestVoid,
  clearSession,
  getAccessToken,
  setAccessToken,
} from "../frontend/js/api.js";
import {
  assinarFormulario,
  baixarAnexoFormulario,
  enviarAnexoFormulario,
  listarFormularios,
  obterFormulario,
  salvarSecaoFormulario,
} from "../frontend/js/formularios-api.js";
import {
  atualizarStatusSolicitacao,
  classificarSolicitacao,
  criarDesignacao,
  criarSolicitacao,
  listarAlunos,
  listarAlunosDesignados,
  listarDesignacoes,
  listarHistoricoAluno,
  listarSolicitacoes,
  listarUsuarios,
  obterSolicitacao,
} from "../frontend/js/solicitacoes-api.js";
import {
  baixarAnexoRelatorio,
  criarRelatorio,
  enviarAnexoRelatorio,
  finalizarRelatorio,
  listarRelatorios,
  listarRelatoriosHistoricoAluno,
  obterAnexoRelatorio,
  obterEstatisticasAluno,
  obterEstatisticasGerais,
  revisarRelatorio,
} from "../frontend/js/relatorios-api.js";
import type {
  CriarRelatorioInput,
  RelatorioDto,
} from "../frontend/js/relatorios-api.js";
import {
  enviarFeedback,
  listarFeedback,
} from "../frontend/js/feedback-api.js";

function installBrowserGlobals() {
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const originalStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  const events: Event[] = [];
  const storage = {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };

  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: storage,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      dispatchEvent(event: Event) {
        events.push(event);
        return true;
      },
    },
  });

  return {
    events,
    values,
    restore() {
      if (originalFetch) {
        Object.defineProperty(globalThis, "fetch", originalFetch);
      } else {
        Reflect.deleteProperty(globalThis, "fetch");
      }

      if (originalStorage) {
        Object.defineProperty(globalThis, "sessionStorage", originalStorage);
      } else {
        Reflect.deleteProperty(globalThis, "sessionStorage");
      }

      if (originalWindow) {
        Object.defineProperty(globalThis, "window", originalWindow);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    },
  };
}

test("cliente usa a API versionada, mantém headers e envia bearer token", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");

  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "/api/v1/itens");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), "Bearer token-de-teste");
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.equal(headers.get("X-Trace-Id"), "trace-de-teste");

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const result = await apiRequest<{ ok: boolean }>("/itens", {
    method: "POST",
    headers: { "X-Trace-Id": "trace-de-teste" },
    body: JSON.stringify({ nome: "item" }),
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(getAccessToken(), "token-de-teste");
});

test("módulo de solicitações usa rotas versionadas e payloads contratuais", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");
  const requests: Array<{
    url: string;
    method: string;
    body: string | undefined;
  }> = [];

  globalThis.fetch = async (input, init) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    return new Response("[]", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  await criarSolicitacao({ motivo: "Apoio nas atividades" });
  await listarSolicitacoes();
  await obterSolicitacao("sol_11111111-1111-4111-8111-111111111111");
  await atualizarStatusSolicitacao(
    "sol_11111111-1111-4111-8111-111111111111",
    "EM_ANALISE",
  );
  await classificarSolicitacao(
    "sol_11111111-1111-4111-8111-111111111111",
    {
      deficiencia: "Transtorno do espectro autista - nível 1",
      categoria_deficiencia: "AUTISMO",
    },
  );
  await listarAlunos();
  await listarAlunosDesignados();
  await listarUsuarios();
  await listarHistoricoAluno("alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  await criarDesignacao({
    aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    assistente_id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    data_inicio: "2026-02-01",
    data_fim: null,
  });
  await listarDesignacoes();

  assert.deepEqual(
    requests.map(({ url, method }) => [url, method]),
    [
      ["/api/v1/solicitacoes", "POST"],
      ["/api/v1/solicitacoes", "GET"],
      ["/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111", "GET"],
      ["/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111/status", "PATCH"],
      ["/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111/classificacao", "PATCH"],
      ["/api/v1/alunos", "GET"],
      ["/api/v1/alunos-designados", "GET"],
      ["/api/v1/usuarios", "GET"],
      ["/api/v1/alunos/alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/historico", "GET"],
      ["/api/v1/designacoes", "POST"],
      ["/api/v1/designacoes", "GET"],
    ],
  );
  assert.deepEqual(JSON.parse(requests[0]?.body ?? "null"), {
    motivo: "Apoio nas atividades",
  });
  assert.deepEqual(JSON.parse(requests[3]?.body ?? "null"), {
    status: "EM_ANALISE",
  });
  assert.deepEqual(JSON.parse(requests[4]?.body ?? "null"), {
    deficiencia: "Transtorno do espectro autista - nível 1",
    categoria_deficiencia: "AUTISMO",
  });
  assert.deepEqual(JSON.parse(requests[9]?.body ?? "null"), {
    aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    assistente_id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    data_inicio: "2026-02-01",
    data_fim: null,
  });
});

test("cliente não define Content-Type em FormData", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async (_input, init) => {
    assert.equal(new Headers(init?.headers).has("Content-Type"), false);
    return new Response(JSON.stringify({ id: "anexo_teste" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  };

  const body = new FormData();
  body.set("arquivo", "conteúdo");
  const result = await apiRequest<{ id: string }>("/anexos", {
    method: "POST",
    body,
  });

  assert.equal(result.id, "anexo_teste");
});

test("módulo de formulários usa contratos versionados para seção, assinatura e anexo", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");

  const formId = "frm_11111111-1111-4111-8111-111111111111";
  const attachmentId = "ane_22222222-2222-4222-8222-222222222222";
  const formDetail = {
    id: formId,
    solicitacao_id: "sol_33333333-3333-4333-8333-333333333333",
    status: "EM_PREENCHIMENTO",
    secoes: [{
      nome: "socializacao",
      conteudo: { nota: 4, comentario: "Boa participação." },
      atualizado_em: "2026-11-24T12:00:00.000Z",
    }],
    assinaturas: [],
    anexo: {
      id: attachmentId,
      nome: "laudo.pdf",
      content_type: "application/pdf",
      tamanho_bytes: 18,
      enviado_em: "2026-11-24T12:00:00.000Z",
    },
  };
  const requests: Array<{
    url: string;
    method: string;
    body: BodyInit | null | undefined;
    headers: Headers;
  }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), "Bearer token-de-teste");
    requests.push({ url, method, body: init?.body, headers });

    if (url === "/api/v1/formularios" && method === "GET") {
      return Response.json([{
        id: formId,
        solicitacao_id: formDetail.solicitacao_id,
        status: formDetail.status,
        criado_em: "2026-11-24T11:00:00.000Z",
        atualizado_em: "2026-11-24T12:00:00.000Z",
      }]);
    }
    if (url === `/api/v1/formularios/${formId}` && method === "GET") {
      return Response.json(formDetail);
    }
    if (url.endsWith("/secoes/socializacao") && method === "PUT") {
      return Response.json(formDetail.secoes[0]);
    }
    if (url.endsWith("/assinaturas") && method === "POST") {
      return Response.json({
        id: "asi_44444444-4444-4444-8444-444444444444",
        papel: "COORDENADOR",
        assinado_em: "2026-11-24T12:05:00.000Z",
      }, { status: 201 });
    }
    if (url.endsWith("/anexos") && method === "POST") {
      return Response.json(formDetail.anexo, { status: 201 });
    }
    if (url.endsWith(`/anexos/${attachmentId}`) && method === "GET") {
      return new Response("%PDF-1.7\nsynthetic", {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      });
    }
    throw new Error(`Chamada inesperada: ${method} ${url}`);
  };

  const summaries = await listarFormularios();
  assert.equal(summaries[0]?.id, formId);
  assert.equal((await obterFormulario(formId)).secoes[0]?.nome, "socializacao");
  await salvarSecaoFormulario(formId, "socializacao", {
    nota: 4,
    comentario: "Boa participação.",
  });
  assert.equal((await assinarFormulario(formId)).papel, "COORDENADOR");

  const file = new File(["%PDF-1.7\nsynthetic"], "laudo.pdf", {
    type: "application/pdf",
  });
  assert.equal(
    (await enviarAnexoFormulario(formId, file)).id,
    attachmentId,
  );
  const downloaded = await baixarAnexoFormulario(formId, attachmentId);
  assert.equal(downloaded.type, "application/pdf");
  assert.match(await downloaded.text(), /synthetic/);

  assert.deepEqual(
    requests.map(({ url, method }) => [url, method]),
    [
      ["/api/v1/formularios", "GET"],
      [`/api/v1/formularios/${formId}`, "GET"],
      [`/api/v1/formularios/${formId}/secoes/socializacao`, "PUT"],
      [`/api/v1/formularios/${formId}/assinaturas`, "POST"],
      [`/api/v1/formularios/${formId}/anexos`, "POST"],
      [`/api/v1/formularios/${formId}/anexos/${attachmentId}`, "GET"],
    ],
  );
  assert.deepEqual(
    JSON.parse(String(requests[2]?.body)),
    { conteudo: { nota: 4, comentario: "Boa participação." } },
  );
  assert.equal(requests[4]?.body instanceof FormData, true);
  assert.equal(requests[4]?.headers.has("Content-Type"), false);
});

test("módulo de formulários bloqueia upload inválido antes da chamada HTTP", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return Response.json({});
  };

  const invalidMime = new File(["not a PDF"], "arquivo.txt", {
    type: "text/plain",
  });
  await assert.rejects(
    enviarAnexoFormulario("frm_teste", invalidMime),
    TypeError,
  );
  assert.equal(fetchCalls, 0);

  const oversized = new File(
    [new Uint8Array(10 * 1024 * 1024 + 1)],
    "grande.pdf",
    { type: "application/pdf" },
  );
  await assert.rejects(
    enviarAnexoFormulario("frm_teste", oversized),
    TypeError,
  );
  assert.equal(fetchCalls, 0);
});

test("apiRequestBlob mantém autenticação e propaga erros HTTP sem expor o corpo", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");

  globalThis.fetch = async (_input, init) => {
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer token-de-teste",
    );
    return new Response(
      JSON.stringify({
        erro: { codigo: "ANEXO_NAO_ENCONTRADO", mensagem: "Anexo não encontrado." },
      }),
      { status: 404 },
    );
  };

  await assert.rejects(
    apiRequestBlob("/formularios/frm_teste/anexos/ane_teste"),
    (error: unknown) => {
      assert.ok(error instanceof ApiClientError);
      assert.equal(error.status, 404);
      assert.equal(error.code, "ANEXO_NAO_ENCONTRADO");
      return true;
    },
  );
});

test("cliente converte envelope de erro e mantém detalhes válidos", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        erro: {
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Verifique os campos.",
          detalhes: [
            { campo: "email", mensagem: "Formato inválido." },
            { campo: 42, mensagem: "Detalhe inválido." },
          ],
        },
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(apiRequest("/login"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 400);
    assert.equal(error.code, "VALIDACAO_INVALIDA");
    assert.equal(error.message, "Verifique os campos.");
    assert.deepEqual(error.details, [
      { campo: "email", mensagem: "Formato inválido." },
    ]);
    return true;
  });
});

test("cliente usa erro genérico seguro quando a resposta HTTP não tem envelope", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () =>
    new Response("<html>detalhe interno</html>", { status: 503 });

  await assert.rejects(apiRequest("/health"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 503);
    assert.equal(error.code, "ERRO_HTTP");
    assert.equal(error.message.includes("detalhe interno"), false);
    return true;
  });
});

test("cliente diferencia rede indisponível e repassa cancelamento", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () => {
    throw new TypeError("detalhe da rede");
  };

  await assert.rejects(apiRequest("/health"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 0);
    assert.equal(error.code, "REDE_INDISPONIVEL");
    assert.equal(error.message.includes("detalhe da rede"), false);
    return true;
  });

  const abortController = new AbortController();
  abortController.abort();
  const abortError = new DOMException("Aborted", "AbortError");
  globalThis.fetch = async () => {
    throw abortError;
  };

  await assert.rejects(
    apiRequest("/health", { signal: abortController.signal }),
    (error: unknown) => error === abortError,
  );
});

test("apiRequest exige JSON e apiRequestVoid aceita somente 204", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () => new Response(null, { status: 204 });

  await assert.rejects(apiRequest("/recurso"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.code, "RESPOSTA_SEM_CORPO");
    return true;
  });
  await assert.doesNotReject(apiRequestVoid("/recurso"));

  globalThis.fetch = async () => new Response(null, { status: 200 });
  await assert.rejects(apiRequestVoid("/recurso"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.code, "RESPOSTA_INESPERADA");
    return true;
  });
});

test("401 limpa a sessão e notifica que a autenticação expirou", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-expirado");
  sessionStorage.setItem("paee_usuario", "{}");

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        erro: { codigo: "TOKEN_INVALIDO", mensagem: "Sessão expirada." },
      }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(apiRequest("/usuarios/me"), ApiClientError);

  assert.equal(getAccessToken(), null);
  assert.equal(sessionStorage.getItem("paee_usuario"), null);
  assert.equal(browser.events.length, 1);
  assert.equal(browser.events[0]?.type, "paee:session-expired");
});

test("módulo de relatórios envia, consulta e baixa o PDF final sem expor o caminho", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");
  const reportId = "rel_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const studentId = "alu_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const requests: Array<{ url: string; method: string }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    requests.push({ url, method });
    if (method === "POST") {
      assert.ok(init?.body instanceof FormData);
      assert.equal(new Headers(init.headers).get("Content-Type"), null);
      return Response.json({
        nome: "assinado.pdf",
        tamanho_bytes: 128,
        enviado_em: "2026-11-25T12:00:00.000Z",
        etapa: "ENVIADO_COORDENACAO",
      }, { status: 201 });
    }
    if (url.endsWith("/anexo/arquivo")) {
      return new Response("%PDF-1.7\nsynthetic");
    }
    if (url.endsWith("/anexo")) {
      return Response.json({
        anexo: {
          nome: "assinado.pdf",
          tamanho_bytes: 128,
          enviado_em: "2026-11-25T12:00:00.000Z",
          etapa: "ENVIADO_COORDENACAO",
        },
      });
    }
    return Response.json([{
      id: reportId,
      titulo: "Acompanhamento final",
      data_relatorio: "2026-11-25",
      anexo: {
        nome: "assinado.pdf",
        tamanho_bytes: 128,
        enviado_em: "2026-11-25T12:00:00.000Z",
        etapa: "AGUARDANDO_ASSINATURA_ASSISTENTE",
      },
    }]);
  };

  assert.equal(
    await obterAnexoRelatorio(reportId).then(file => file?.nome),
    "assinado.pdf",
  );
  const uploaded = await enviarAnexoRelatorio(
    reportId,
    new File(["%PDF-1.7"], "assinado.pdf", { type: "application/pdf" }),
  );
  assert.equal(uploaded.etapa, "ENVIADO_COORDENACAO");
  assert.match(await (await baixarAnexoRelatorio(reportId)).text(), /%PDF-1.7/);
  const history = await listarRelatoriosHistoricoAluno(studentId);
  assert.equal(history[0]?.anexo.nome, "assinado.pdf");
  assert.deepEqual(
    requests.map(({ url, method }) => [url, method]),
    [
      [`/api/v1/relatorios/${reportId}/anexo`, "GET"],
      [`/api/v1/relatorios/${reportId}/anexo`, "POST"],
      [`/api/v1/relatorios/${reportId}/anexo/arquivo`, "GET"],
      [`/api/v1/relatorios/historico/${studentId}`, "GET"],
    ],
  );
});

test("módulos de relatórios e feedback usam os contratos versionados", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");

  const alunoId = "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const report: RelatorioDto = {
    id: "rel_11111111-1111-4111-8111-111111111111",
    aluno_id: alunoId,
    categoria_funcional: "AUTISMO",
    data_relatorio: "2026-11-24",
    materia: "Matemática",
    titulo: "Acompanhamento mensal",
    tipo: "Acompanhamento",
    descricao: "Descrição do acompanhamento.",
    observacao: "",
    situacao: "Em andamento",
    status_envio: "RASCUNHO",
    enviado_em: null,
    coordenador_id: null,
    coordenador_revisou_em: null,
    parecer_coordenacao: null,
    assistente_assinou_em: null,
    criado_em: "2026-11-24T12:00:00.000Z",
    avaliacoes: {
      socializacao: { nota: 4, comentario: "Boa interação." },
      integracao_ambiente: { nota: 5, comentario: "Participa das atividades." },
    },
  };
  const input: CriarRelatorioInput = {
    aluno_id: alunoId,
    data_relatorio: report.data_relatorio,
    materia: report.materia,
    titulo: report.titulo,
    tipo: "Acompanhamento",
    descricao: report.descricao,
    situacao: "Em andamento",
    avaliacoes: report.avaliacoes,
  };
  const statistics = {
    materias: ["Matemática"],
    estatisticas_mensais: [{
      mes: "2026-11",
      quantidade_relatorios: 1,
      media: 4.5,
      medias_aspectos: { socializacao: 4, integracao_ambiente: 5 },
    }, {
      mes: "2026-10",
      quantidade_relatorios: 0,
      media: null,
      medias_aspectos: { socializacao: null },
    }],
  };
  const feedback = {
    id: "fee_22222222-2222-4222-8222-222222222222",
    assunto: "Atendimento",
    avaliacao: 5,
    comentario: "O atendimento foi ótimo.",
    nome_snapshot: "Aluno de teste",
    email_snapshot: "aluno@example.test",
    criado_em: "2026-11-24T12:10:00.000Z",
  };
  const requests: Array<{
    url: string;
    method: string;
    body: string | undefined;
  }> = [];

  globalThis.fetch = async (inputUrl, init) => {
    const url = String(inputUrl);
    const method = init?.method ?? "GET";
    requests.push({
      url,
      method,
      body: typeof init?.body === "string" ? init.body : undefined,
    });

    if (url === "/api/v1/relatorios" && method === "POST") {
      return Response.json(report, { status: 201 });
    }
    if (url.endsWith("/revisao") && method === "POST") {
      const body = JSON.parse(String(init?.body)) as {
        decisao: "ASSINAR" | "REJEITAR";
        parecer?: string;
      };
      return Response.json({
        ...report,
        status_envio: body.decisao === "REJEITAR"
          ? "RASCUNHO"
          : "AGUARDANDO_ASSINATURA_ASSISTENTE",
        coordenador_id: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        coordenador_revisou_em: "2026-11-25T12:00:00.000Z",
        parecer_coordenacao: body.decisao === "REJEITAR"
          ? body.parecer
          : null,
      });
    }
    if (url.endsWith("/finalizar") && method === "POST") {
      return Response.json({
        ...report,
        status_envio: "FINALIZADO",
        coordenador_id: "usr_cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        coordenador_revisou_em: "2026-11-25T12:00:00.000Z",
        assistente_assinou_em: "2026-11-26T12:00:00.000Z",
      });
    }
    if (url === "/api/v1/relatorios?limit=2&cursor=relatorio-cursor") {
      return Response.json({ items: [report], next_cursor: null });
    }
    if (url === "/api/v1/relatorios/estatisticas") {
      return Response.json(statistics);
    }
    if (url === `/api/v1/alunos/${alunoId}/estatisticas?materia=Matem%C3%A1tica`) {
      return Response.json({
        ...statistics,
        aluno: {
          id: alunoId,
          matricula: "MAT-001",
          nome: "Aluno de teste",
          categoria_funcional: "AUTISMO",
        },
        aspectos: [
          { codigo: "socializacao", nome: "Socialização" },
          { codigo: "integracao_ambiente", nome: "Integração ao ambiente" },
        ],
      });
    }
    if (url === "/api/v1/feedback" && method === "POST") {
      return Response.json({
        id: feedback.id,
        assunto: feedback.assunto,
        avaliacao: feedback.avaliacao,
        criado_em: feedback.criado_em,
      }, { status: 201 });
    }
    if (url === "/api/v1/feedback?limit=1&cursor=feedback-cursor") {
      return Response.json({ items: [feedback], next_cursor: null });
    }
    throw new Error(`Chamada inesperada: ${method} ${url}`);
  };

  assert.equal((await criarRelatorio(input)).id, report.id);
  const rejected = await revisarRelatorio(report.id, {
    decisao: "REJEITAR",
    parecer: "Corrija a descrição.",
  });
  assert.equal(rejected.status_envio, "RASCUNHO");
  assert.equal(rejected.parecer_coordenacao, "Corrija a descrição.");
  assert.equal(
    (await revisarRelatorio(report.id, { decisao: "ASSINAR" })).status_envio,
    "AGUARDANDO_ASSINATURA_ASSISTENTE",
  );
  assert.equal((await finalizarRelatorio(report.id)).status_envio, "FINALIZADO");
  assert.equal(
    (await listarRelatorios({ limit: 2, cursor: "relatorio-cursor" })).items[0]?.id,
    report.id,
  );
  const generalStatistics = await obterEstatisticasGerais();
  assert.equal(generalStatistics.estatisticas_mensais[0]?.media, 4.5);
  assert.equal(generalStatistics.estatisticas_mensais[1]?.media, null);
  assert.equal((await obterEstatisticasAluno(alunoId, "Matemática")).aluno.id, alunoId);
  assert.equal(
    (await enviarFeedback({
      assunto: "Atendimento",
      avaliacao: 5,
      comentario: " O atendimento foi ótimo. ",
    })).id,
    feedback.id,
  );
  assert.equal(
    (await listarFeedback({ limit: 1, cursor: "feedback-cursor" })).items[0]?.comentario,
    feedback.comentario,
  );

  assert.deepEqual(
    requests.map(({ url, method }) => [url, method]),
    [
      ["/api/v1/relatorios", "POST"],
      [`/api/v1/relatorios/${report.id}/revisao`, "POST"],
      [`/api/v1/relatorios/${report.id}/revisao`, "POST"],
      [`/api/v1/relatorios/${report.id}/finalizar`, "POST"],
      ["/api/v1/relatorios?limit=2&cursor=relatorio-cursor", "GET"],
      ["/api/v1/relatorios/estatisticas", "GET"],
      [`/api/v1/alunos/${alunoId}/estatisticas?materia=Matem%C3%A1tica`, "GET"],
      ["/api/v1/feedback", "POST"],
      ["/api/v1/feedback?limit=1&cursor=feedback-cursor", "GET"],
    ],
  );
  assert.deepEqual(JSON.parse(requests[0]?.body ?? "null"), input);
  assert.deepEqual(JSON.parse(requests[1]?.body ?? "null"), {
    decisao: "REJEITAR",
    parecer: "Corrija a descrição.",
  });
  assert.deepEqual(JSON.parse(requests[2]?.body ?? "null"), {
    decisao: "ASSINAR",
  });
  assert.deepEqual(JSON.parse(requests[7]?.body ?? "null"), {
    assunto: "Atendimento",
    avaliacao: 5,
    comentario: "O atendimento foi ótimo.",
  });
});

test("clearSession remove somente os dados da sessão PAEE", (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  sessionStorage.setItem("paee_token", "token");
  sessionStorage.setItem("paee_usuario", "{}");
  sessionStorage.setItem("outra_chave", "mantida");

  clearSession();

  assert.equal(sessionStorage.getItem("paee_token"), null);
  assert.equal(sessionStorage.getItem("paee_usuario"), null);
  assert.equal(sessionStorage.getItem("outra_chave"), "mantida");
});
